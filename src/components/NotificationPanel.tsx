import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { NotificationRecord, ProjectRecord } from "../types";
import { describeError, formatTimestamp } from "../lib/task";
import { Icon, type IconName } from "./Icon";
import { Segmented } from "./Segmented";
import "./NotificationPanel.css";

const PAGE_SIZE = 50;

const SEVERITY: Record<string, { label: string; icon: IconName; tone: string }> = {
  info: { label: "Info", icon: "info", tone: "" },
  success: { label: "Success", icon: "check-circle", tone: "success" },
  warning: { label: "Warning", icon: "alert", tone: "warning" },
  error: { label: "Error", icon: "x-circle", tone: "danger" },
};

const CATEGORY_LABELS: Record<string, string> = {
  task_submitted: "Task submitted",
  task_queued: "Task queued",
  planning_started: "Planning started",
  planning_completed: "Planning completed",
  execution_started: "Execution started",
  agent_assigned: "Agent assigned",
  verification_started: "Verification started",
  verification_completed: "Verification completed",
  verification_failed: "Verification failed",
  review_completed: "Review completed",
  correction_requested: "Correction requested",
  retry_started: "Retry started",
  retry_exhausted: "Retry exhausted",
  task_completed: "Task completed",
  task_failed: "Task failed",
  task_cancelled: "Task cancelled",
  task_interrupted: "Task interrupted",
  task_recovered: "Task recovered",
  task_blocked: "Task blocked",
  provider_failure: "Provider failure",
  project_error: "Project error",
  task_progress: "Task progress",
};

export function formatRelativeTime(value: string, now = Date.now()): string {
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return value;
  const mins = Math.floor((now - time) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  if (mins < 24 * 60) return `${Math.floor(mins / 60)}h ago`;
  if (mins < 7 * 24 * 60) return `${Math.floor(mins / 1440)}d ago`;
  return formatTimestamp(value);
}

export function NotificationPanel({
  isOpen,
  onClose,
  projects,
  activeProjectId,
  onNavigateToTask,
  onUnreadCountChange,
}: {
  isOpen: boolean;
  onClose: () => void;
  projects: ProjectRecord[];
  activeProjectId: string | null;
  onNavigateToTask?: (taskId: string, projectId: string | null) => void;
  /** Receives the unread count across all projects after every change, so a badge can stay in sync. */
  onUnreadCountChange?: (count: number) => void;
}) {
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [projectId, setProjectId] = useState<string | null>(activeProjectId);
  const [category, setCategory] = useState<string | null>(null);
  const [severity, setSeverity] = useState<string | null>(null);
  const [unreadOnly, setUnreadOnly] = useState(false);

  // Each open starts scoped to the project the user is looking at.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setProjectId(activeProjectId);
      setConfirmClear(false);
    }
  }

  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelClearRef = useRef<HTMLButtonElement>(null);
  const requestId = useRef(0);
  const itemCount = useRef(0);
  itemCount.current = items.length;
  const onUnreadRef = useRef(onUnreadCountChange);
  onUnreadRef.current = onUnreadCountChange;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const confirmClearRef = useRef(confirmClear);
  confirmClearRef.current = confirmClear;

  const load = useCallback(
    async (append: boolean) => {
      const id = ++requestId.current;
      setLoading(true);
      setError(null);
      try {
        const page = await invoke<NotificationRecord[]>("list_notifications", {
          filter: {
            project_id: projectId,
            category,
            severity,
            unread_only: unreadOnly,
            limit: PAGE_SIZE,
            offset: append ? itemCount.current : 0,
          },
        });
        if (id !== requestId.current) return; // a newer request owns the list
        setItems((previous) => (append ? [...previous, ...page] : page));
        setHasMore(page.length === PAGE_SIZE);
      } catch (e) {
        if (id === requestId.current) setError(describeError(e));
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [projectId, category, severity, unreadOnly],
  );

  const refreshCounts = useCallback(async () => {
    try {
      const scoped = await invoke<number>("get_notification_unread_count", { projectId });
      setUnreadCount(scoped);
      const report = onUnreadRef.current;
      if (report) {
        report(projectId ? await invoke<number>("get_notification_unread_count", { projectId: null }) : scoped);
      }
    } catch {
      // The list request reports backend errors; a stale count is not worth a second alert.
    }
  }, [projectId]);

  useEffect(() => {
    if (!isOpen) return;
    void load(false);
    void refreshCounts();
  }, [isOpen, load, refreshCounts]);

  // New notifications appear while the panel is open.
  useEffect(() => {
    if (!isOpen) return;
    let unlisten: (() => void) | undefined;
    let disposed = false;
    void listen("notification_created", () => {
      void load(false);
      void refreshCounts();
    })
      .then((fn) => (disposed ? fn() : (unlisten = fn)))
      .catch(() => undefined);
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [isOpen, load, refreshCounts]);

  // Focus moves into the dialog, Escape closes it, and focus returns to where it was.
  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      if (confirmClearRef.current) setConfirmClear(false);
      else onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [isOpen]);

  useEffect(() => {
    if (confirmClear) cancelClearRef.current?.focus();
  }, [confirmClear]);

  async function run(action: () => Promise<void>) {
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(describeError(e));
    }
    void refreshCounts();
  }

  const setRead = (id: string, read: boolean) =>
    run(async () => {
      await invoke("mark_notification_read", { id, read });
      setItems((previous) => previous.map((n) => (n.id === id ? { ...n, read } : n)));
    });

  const markAllRead = () =>
    run(async () => {
      await invoke<number>("mark_all_notifications_read", { projectId });
      // Every listed item is inside the project scope that was just marked read.
      setItems((previous) => previous.map((n) => ({ ...n, read: true })));
    });

  const remove = (id: string) =>
    run(async () => {
      await invoke("delete_notification", { id });
      setItems((previous) => previous.filter((n) => n.id !== id));
    });

  const clearAll = () =>
    run(async () => {
      setConfirmClear(false);
      await invoke<number>("clear_notifications", { projectId });
      await load(false);
    });

  const open = (n: NotificationRecord) => {
    if (!n.task_id || !onNavigateToTask) return;
    if (!n.read) void setRead(n.id, true);
    onNavigateToTask(n.task_id, n.project_id);
    onClose();
  };

  const projectName = (id: string | null) =>
    (id && projects.find((p) => p.id === id)?.name) || id || "";

  if (!isOpen) return null;

  const filtered = Boolean(category || severity || unreadOnly);
  const scopeName = projectId ? projectName(projectId) : "all projects";

  return (
    <div className="config-modal-backdrop" onClick={onClose}>
      <div
        ref={dialogRef}
        className="config-modal notifications-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="notifications-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="config-modal-header">
          <div className="notif-title">
            <h2 id="notifications-title">Notifications</h2>
            {unreadCount > 0 && <span className="chip accent notif-count">{unreadCount} unread</span>}
          </div>
          <div className="notif-header-actions">
            <button
              type="button"
              className="ghost-button small"
              onClick={markAllRead}
              disabled={unreadCount === 0}
              title={unreadCount === 0 ? "Nothing is unread" : `Mark every notification in ${scopeName} as read`}
            >
              <Icon name="check" /> Mark all read
            </button>
            <button
              type="button"
              className="icon-button small"
              onClick={() => {
                void load(false);
                void refreshCounts();
              }}
              disabled={loading}
              aria-label="Refresh notifications"
              title="Refresh"
            >
              {loading ? <span className="spinner" aria-hidden="true" /> : <Icon name="refresh" />}
            </button>
            <button type="button" className="icon-button small" onClick={onClose} aria-label="Close notifications" title="Close">
              <Icon name="x" />
            </button>
          </div>
        </div>

        <div className="notif-toolbar">
          <Segmented
            label="Show"
            value={unreadOnly ? "unread" : "all"}
            options={[
              { value: "all", label: "All" },
              { value: "unread", label: "Unread" },
            ]}
            onChange={(value) => setUnreadOnly(value === "unread")}
          />
          <select aria-label="Project" value={projectId ?? ""} onChange={(e) => setProjectId(e.target.value || null)}>
            <option value="">All projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select aria-label="Category" value={category ?? ""} onChange={(e) => setCategory(e.target.value || null)}>
            <option value="">All categories</option>
            {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select aria-label="Severity" value={severity ?? ""} onChange={(e) => setSeverity(e.target.value || null)}>
            <option value="">All severities</option>
            {Object.entries(SEVERITY).map(([value, s]) => (
              <option key={value} value={value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div className="notif-scroll">
          {error && (
            <div className="inline-error" role="alert">
              <Icon name="alert-circle" />
              <span className="notif-error-text">{error}</span>
              <button type="button" className="secondary-button small" onClick={() => void load(false)}>
                Retry
              </button>
            </div>
          )}

          {loading && items.length === 0 && (
            <div className="notif-skeletons" aria-label="Loading notifications">
              {[0, 1, 2].map((i) => (
                <span key={i} className="skeleton notif-skeleton" />
              ))}
            </div>
          )}

          {!loading && !error && items.length === 0 && (
            <div className="empty-state">
              <span className="empty-state-icon">
                <Icon name="bell" />
              </span>
              <h3>{filtered ? "Nothing matches these filters" : "You're all caught up"}</h3>
              <p>
                {filtered
                  ? "Try another category or severity, or show every notification."
                  : "Task events such as plans ready for approval, failures and completions appear here."}
              </p>
              {filtered && (
                <div className="empty-state-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      setCategory(null);
                      setSeverity(null);
                      setUnreadOnly(false);
                    }}
                  >
                    Clear filters
                  </button>
                </div>
              )}
            </div>
          )}

          {items.length > 0 && (
            <ul className="notif-list ax-stagger">
              {items.map((n, index) => {
                const sev = SEVERITY[n.severity] ?? { label: n.severity, icon: "info" as IconName, tone: "" };
                const canOpen = Boolean(n.task_id && onNavigateToTask);
                const body = (
                  <>
                    <span className={`notif-icon ${sev.tone}`}>
                      <Icon name={sev.icon} />
                    </span>
                    <span className="notif-body">
                      <span className="notif-top">
                        {!n.read && <span className="notif-dot" aria-hidden="true" />}
                        <span className="notif-item-title">{n.title}</span>
                        {!n.read && <span className="sr-only">Unread.</span>}
                        <time className="notif-time" dateTime={n.created_at} title={formatTimestamp(n.created_at)}>
                          {formatRelativeTime(n.created_at)}
                        </time>
                      </span>
                      {n.message && <span className="notif-message">{n.message}</span>}
                      <span className="notif-meta">
                        <span className={`chip ${sev.tone}`}>
                          <Icon name={sev.icon} /> {sev.label}
                        </span>
                        <span>{CATEGORY_LABELS[n.category] ?? n.category}</span>
                        {n.project_id && !projectId && <span>{projectName(n.project_id)}</span>}
                        {n.task_id && <span className="mono">{n.task_id.slice(0, 8)}</span>}
                      </span>
                    </span>
                  </>
                );
                return (
                  <li
                    key={n.id}
                    className={`notif-item${n.read ? "" : " unread"}`}
                    style={{ "--i": index } as CSSProperties}
                  >
                    {canOpen ? (
                      <button type="button" className="notif-main" onClick={() => open(n)} title="Open task report">
                        {body}
                      </button>
                    ) : (
                      <div className="notif-main">{body}</div>
                    )}
                    <div className="notif-actions">
                      <button
                        type="button"
                        className="icon-button small"
                        onClick={() => void setRead(n.id, !n.read)}
                        aria-label={n.read ? `Mark "${n.title}" as unread` : `Mark "${n.title}" as read`}
                        title={n.read ? "Mark as unread" : "Mark as read"}
                      >
                        <Icon name={n.read ? "eye" : "check"} />
                      </button>
                      <button
                        type="button"
                        className="icon-button small"
                        onClick={() => void remove(n.id)}
                        aria-label={`Delete "${n.title}"`}
                        title="Delete"
                      >
                        <Icon name="trash" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {hasMore && items.length > 0 && (
            <div className="notif-more">
              <button type="button" className="secondary-button" onClick={() => void load(true)} disabled={loading}>
                {loading ? "Loading…" : "Load more"}
              </button>
            </div>
          )}
        </div>

        <div className="config-modal-footer notif-footer">
          {confirmClear ? (
            <div className="notif-confirm" role="alertdialog" aria-label="Confirm clearing notifications">
              <span>Delete every notification in {scopeName}? This cannot be undone.</span>
              <button ref={cancelClearRef} type="button" className="secondary-button small" onClick={() => setConfirmClear(false)}>
                Cancel
              </button>
              <button type="button" className="danger-button small" onClick={clearAll}>
                Clear notifications
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                className="danger-button small"
                onClick={() => setConfirmClear(true)}
                disabled={items.length === 0}
                title={items.length === 0 ? "There is nothing to clear" : undefined}
              >
                <Icon name="trash" /> Clear all
              </button>
              <button type="button" className="secondary-button" onClick={onClose}>
                Close
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
