import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Icon, type IconName } from "./Icon";
import { Segmented } from "./Segmented";
import { taskStatus, type StatusTone } from "./task/TaskStatus";
import { describeError } from "../lib/task";
import type { TaskRecord, TaskState } from "../types";
import "./ActivityFeed.css";

// Mirrors models::ActivityRecord / ActivityFilter in src-tauri/src/models.rs.
export type ActivityRecord = {
  id: string;
  timestamp: string;
  event_type: string;
  summary: string;
  project_id: string | null;
  task_id: string | null;
  agent_id: string | null;
  session_id: string | null;
  iteration: number | null;
  outcome: string;
  dedup_key: string | null;
  metadata: Record<string, unknown> | null;
};

export type ActivityFilter = {
  project_id?: string | null;
  task_id?: string | null;
  event_type?: string | null;
  outcome?: string | null;
  since?: string | null;
  until?: string | null;
  search?: string | null;
  limit?: number;
  offset?: number;
};

type ProjectRef = { id: string; name: string };

type Outcome = "all" | "success" | "failure" | "cancelled" | "info";
type Range = "all" | "day" | "week";

const PAGE = 50;
const RANGE_MS: Record<Range, number | null> = { all: null, day: 86_400_000, week: 7 * 86_400_000 };
const TASK_STATES = new Set<string>(["queued", "planning", "awaiting_approval", "executing", "verifying", "reviewing", "retrying", "completed", "failed", "cancelled"]);

const OUTCOME_OPTIONS: { value: Outcome; label: string }[] = [
  { value: "all", label: "All" },
  { value: "success", label: "Succeeded" },
  { value: "failure", label: "Failed" },
  { value: "cancelled", label: "Cancelled" },
  { value: "info", label: "Info" },
];
const RANGE_OPTIONS: { value: Range; label: string }[] = [
  { value: "all", label: "All time" },
  { value: "day", label: "24 hours" },
  { value: "week", label: "7 days" },
];

// Event types the backend records (workspace.rs record_activity callers, plus the preview fixtures).
const EVENTS: Record<string, { label: string; icon: IconName }> = {
  verification_completed: { label: "Verification", icon: "check-circle" },
  verification_finished: { label: "Verification", icon: "check-circle" },
  review_completed: { label: "Review", icon: "eye" },
  review_finished: { label: "Review", icon: "eye" },
  execution_started: { label: "Execution started", icon: "code" },
  iteration_started: { label: "Attempt started", icon: "refresh" },
  plan_ready: { label: "Plan ready", icon: "sparkle" },
  plan_rejected: { label: "Plan rejected", icon: "x-circle" },
  component_failed: { label: "Step failed", icon: "x-circle" },
  task_state_changed: { label: "Task updated", icon: "info" },
  processstarted: { label: "Process started", icon: "terminal" },
  processcompleted: { label: "Process finished", icon: "terminal" },
  processfailed: { label: "Process failed", icon: "terminal" },
  processtimedout: { label: "Process timed out", icon: "clock" },
  processcancelled: { label: "Process cancelled", icon: "stop" },
  stalldetected: { label: "Stall detected", icon: "alert" },
};

const OUTCOME_TONE: Record<string, StatusTone> = { success: "success", failure: "danger", cancelled: "neutral" };
const OUTCOME_ICON: Record<string, IconName> = { success: "check-circle", failure: "x-circle", cancelled: "stop" };

/** Label, icon and tone for one record; task_<state> events reuse the shared task-state mapping. */
export function describeEvent(record: Pick<ActivityRecord, "event_type" | "outcome">): { label: string; icon: IconName; tone: StatusTone } {
  const state = record.event_type.startsWith("task_") ? record.event_type.slice(5) : "";
  if (TASK_STATES.has(state)) {
    const status = taskStatus({ state: state as TaskState });
    return { label: status.label, icon: status.icon, tone: status.tone };
  }
  const known = EVENTS[record.event_type];
  const label = known?.label ?? humanize(record.event_type);
  // A failure always reads as one: never a check mark tinted red.
  const icon = record.outcome === "failure" ? OUTCOME_ICON.failure : known?.icon ?? OUTCOME_ICON[record.outcome] ?? "activity";
  return { label, icon, tone:OUTCOME_TONE[record.outcome] ?? "neutral" };
}

function humanize(value: string): string {
  const text = value.replace(/_/g, " ").trim();
  return text ? text[0].toUpperCase() + text.slice(1) : "Event";
}

function matches(record: ActivityRecord, query: ActivityFilter): boolean {
  if (query.project_id && record.project_id !== query.project_id) return false;
  if (query.outcome && record.outcome !== query.outcome) return false;
  if (query.since && record.timestamp < query.since) return false;
  if (query.search) {
    const q = query.search.toLowerCase();
    if (!record.summary.toLowerCase().includes(q) && !record.event_type.toLowerCase().includes(q)) return false;
  }
  return true;
}

function dayLabel(date: Date, now: Date): string {
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return date.toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

function timeLabel(date: Date, now: Date): string {
  const mins = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  if (mins < 6 * 60) return `${Math.floor(mins / 60)}h ago`;
  return date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

function groupByDay(records: ActivityRecord[], now: Date) {
  const groups: { key: string; label: string; items: ActivityRecord[] }[] = [];
  for (const record of records) {
    const date = new Date(record.timestamp);
    const key = Number.isNaN(date.getTime()) ? "unknown" : date.toDateString();
    let group = groups[groups.length - 1];
    if (!group || group.key !== key) {
      group = { key, label: key === "unknown" ? "Unknown date" : dayLabel(date, now), items: [] };
      groups.push(group);
    }
    group.items.push(record);
  }
  return groups;
}

function shortName(text: string): string {
  const line = text.trim().split("\n")[0];
  return line.length > 60 ? `${line.slice(0, 57)}…` : line;
}

export function ActivityFeed({
  isOpen,
  onClose,
  projects,
  activeProjectId,
  onNavigateToTask,
}: {
  isOpen: boolean;
  onClose: () => void;
  projects: ProjectRef[];
  activeProjectId: string | null;
  onNavigateToTask?: (taskId: string, projectId: string | null) => void;
}) {
  const [activity, setActivity] = useState<ActivityRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [taskNames, setTaskNames] = useState<Map<string, string>>(new Map());
  const [now, setNow] = useState(() => new Date());

  const [projectId, setProjectId] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome>("all");
  const [range, setRange] = useState<Range>("all");
  const [since, setSince] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  const dialogRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef(0);

  // Each time the panel opens, scope it to the project the user is looking at (if it still exists).
  const [wasOpen, setWasOpen] = useState(false);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setProjectId(activeProjectId && projects.some((p) => p.id === activeProjectId) ? activeProjectId : null);
      setNow(new Date());
      const ms = RANGE_MS[range];
      setSince(ms === null ? null : new Date(Date.now() - ms).toISOString());
    }
  }

  // Debounce typing so every keystroke does not start a request.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const query = useMemo<ActivityFilter>(
    () => ({ project_id: projectId, outcome: outcome === "all" ? null : outcome, since, search: search || null }),
    [projectId, outcome, since, search],
  );

  const fetchPage = useCallback(
    async (offset: number) => {
      const id = ++requestRef.current;
      setLoading(true);
      setError(null);
      try {
        const page = await invoke<ActivityRecord[]>("list_activity", { filter: { ...query, limit: PAGE, offset } });
        if (id !== requestRef.current) return; // a newer filter superseded this request
        setActivity((prev) => {
          if (offset === 0) return page;
          const seen = new Set(prev.map((r) => r.id));
          return [...prev, ...page.filter((r) => !seen.has(r.id))];
        });
        setHasMore(page.length === PAGE);
      } catch (e) {
        if (id === requestRef.current) setError(describeError(e));
      } finally {
        if (id === requestRef.current) setLoading(false);
      }
    },
    [query],
  );

  const loadTaskNames = useCallback(async () => {
    try {
      const tasks = await invoke<TaskRecord[]>("list_task_history");
      setTaskNames(new Map(tasks.map((t) => [t.id, shortName(t.user_task)])));
    } catch {
      // Names are a nicety; rows fall back to a short task id.
    }
  }, []);

  useEffect(() => {
    if (isOpen) void fetchPage(0);
  }, [isOpen, fetchPage]);

  useEffect(() => {
    if (isOpen) void loadTaskNames();
  }, [isOpen, loadTaskNames]);

  // Live: prepend records the backend emits while the panel is open, if they match the filters.
  const queryRef = useRef(query);
  queryRef.current = query;
  const taskNamesRef = useRef(taskNames);
  taskNamesRef.current = taskNames;
  useEffect(() => {
    if (!isOpen) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    listen<ActivityRecord>("activity_created", (event) => {
      const record = event.payload;
      if (!matches(record, queryRef.current)) return;
      setActivity((prev) => (prev.some((r) => r.id === record.id) ? prev : [record, ...prev]));
      if (record.task_id && !taskNamesRef.current.has(record.task_id)) void loadTaskNames();
    })
      .then((fn) => (disposed ? fn() : (unlisten = fn)))
      .catch(() => {
        // Without live updates the panel still works; Refresh picks up new records.
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [isOpen, loadTaskNames]);

  // Keep relative times honest while the panel stays open.
  useEffect(() => {
    if (!isOpen) return;
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, [isOpen]);

  // Move focus in on open and give it back on close.
  useEffect(() => {
    if (!isOpen) return;
    const restore = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = requestAnimationFrame(() => (searchRef.current ?? dialogRef.current)?.focus());
    return () => {
      cancelAnimationFrame(frame);
      restore?.focus?.();
    };
  }, [isOpen]);

  const groups = useMemo(() => groupByDay(activity, now), [activity, now]);

  if (!isOpen) return null;

  const filtered = projectId !== null || outcome !== "all" || range !== "all" || search !== "";
  const projectName = (id: string | null) => (id ? projects.find((p) => p.id === id)?.name ?? "Removed project" : null);
  const taskName = (id: string) => taskNames.get(id) ?? `Task ${id.slice(0, 8)}`;
  const readableSummary = (record: ActivityRecord) => {
    let text = record.summary.replace(/ -> /g, " → ");
    if (record.task_id) text = text.split(record.task_id).join(`“${taskName(record.task_id)}”`);
    return text;
  };

  function changeRange(next: Range) {
    setRange(next);
    const ms = RANGE_MS[next];
    setSince(ms === null ? null : new Date(Date.now() - ms).toISOString());
  }

  function clearFilters() {
    setProjectId(null);
    setOutcome("all");
    changeRange("all");
    setSearchInput("");
    setSearch("");
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose();
    }
  }

  return (
    <div className="config-modal-backdrop" onMouseDown={onClose}>
      <div
        ref={dialogRef}
        className="config-modal af-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="af-title"
        tabIndex={-1}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <div className="config-modal-header">
          <h2 id="af-title" className="af-title">
            <Icon name="activity" size={18} />
            Activity
          </h2>
          <div className="af-header-actions">
            <button
              type="button"
              className="icon-button small"
              onClick={() => {
                setNow(new Date());
                void fetchPage(0);
              }}
              disabled={loading}
              aria-label="Refresh activity"
              title="Refresh"
            >
              {loading ? <span className="spinner" aria-hidden="true" /> : <Icon name="refresh" />}
            </button>
            <button type="button" className="icon-button small" onClick={onClose} aria-label="Close activity" title="Close (Esc)">
              <Icon name="x" />
            </button>
          </div>
        </div>

        <div className="af-toolbar">
          <label className="af-search">
            <Icon name="search" size={14} />
            <input
              ref={searchRef}
              type="search"
              placeholder="Search activity"
              aria-label="Search activity"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </label>
          <select className="af-project" aria-label="Project" value={projectId ?? ""} onChange={(e) => setProjectId(e.target.value || null)}>
            <option value="">All projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <Segmented label="Outcome" value={outcome} options={OUTCOME_OPTIONS} onChange={setOutcome} />
          <Segmented label="Time range" value={range} options={RANGE_OPTIONS} onChange={changeRange} />
        </div>

        <div className="af-body" aria-busy={loading}>
          {error && (
            <div className="inline-error af-error" role="alert">
              <Icon name="alert-circle" size={14} />
              <span>Could not load activity: {error}</span>
              <button type="button" className="ghost-button small" onClick={() => void fetchPage(0)}>
                Retry
              </button>
            </div>
          )}

          {loading && activity.length === 0 && !error && (
            <div className="af-skeletons" aria-label="Loading activity">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="af-skeleton-row">
                  <span className="skeleton af-skeleton-dot" />
                  <span className="skeleton af-skeleton-line" />
                </div>
              ))}
            </div>
          )}

          {!loading && !error && activity.length === 0 && (
            <div className="empty-state">
              <span className="empty-state-icon">
                <Icon name="activity" />
              </span>
              <h3>{filtered ? "No matching activity" : "No activity yet"}</h3>
              <p>
                {filtered
                  ? "Nothing recorded matches these filters."
                  : "Planning, execution, verification and review events appear here as tasks run."}
              </p>
              {filtered && (
                <div className="empty-state-actions">
                  <button type="button" className="secondary-button" onClick={clearFilters}>
                    Clear filters
                  </button>
                </div>
              )}
            </div>
          )}

          {groups.map((group) => (
            <section key={group.key} className="af-group" aria-label={group.label}>
              <h3 className="af-day eyebrow">
                <span>{group.label}</span>
                <span>{group.items.length}</span>
              </h3>
              <ol className="af-list ax-stagger">
                {group.items.map((record, index) => {
                  const event = describeEvent(record);
                  const date = new Date(record.timestamp);
                  const valid = !Number.isNaN(date.getTime());
                  const project = projectId === null ? projectName(record.project_id) : null;
                  const content = (
                    <>
                      <span className="af-icon">
                        <Icon name={event.icon} size={15} />
                      </span>
                      <span className="af-main">
                        <span className="af-event">{event.label}</span>
                        <span className="af-summary">{readableSummary(record)}</span>
                        <span className="af-meta">
                          {project && (
                            <span className="chip">
                              <Icon name="folder" />
                              {project}
                            </span>
                          )}
                          {record.task_id && <span className="af-task truncate">{taskName(record.task_id)}</span>}
                          {record.iteration !== null && record.iteration > 0 && <span>Attempt {record.iteration}</span>}
                          {record.agent_id && <span className="mono">{record.agent_id}</span>}
                        </span>
                      </span>
                      <span className="af-side">
                        <time className="af-time" dateTime={record.timestamp} title={valid ? date.toLocaleString() : record.timestamp}>
                          {valid ? timeLabel(date, now) : record.timestamp}
                        </time>
                        {record.task_id && onNavigateToTask && <Icon name="chevron-right" size={14} className="af-open" />}
                      </span>
                    </>
                  );
                  return (
                    <li key={record.id} className={`af-item af-tone-${event.tone}`} style={{ "--i": index } as CSSProperties}>
                      {record.task_id && onNavigateToTask ? (
                        <button
                          type="button"
                          className="af-row"
                          onClick={() => onNavigateToTask(record.task_id!, record.project_id)}
                          title="Open task report"
                        >
                          {content}
                        </button>
                      ) : (
                        <div className="af-row">{content}</div>
                      )}
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>

        {activity.length > 0 && (
          <div className="config-modal-footer af-footer">
            <span className="muted-note">
              {activity.length} {activity.length === 1 ? "event" : "events"}
              {hasMore ? " shown" : ""}
            </span>
            {hasMore && (
              <button type="button" className="secondary-button small" onClick={() => void fetchPage(activity.length)} disabled={loading}>
                {loading ? "Loading…" : "Load more"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
