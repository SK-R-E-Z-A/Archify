import { useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Icon, type IconName } from "./Icon";
import { TaskStateChip } from "./task/TaskStatus";
import "./TaskTimeline.css";

export type TaskState =
  | "idle"
  | "queued"
  | "planning"
  | "awaiting_approval"
  | "executing"
  | "verifying"
  | "reviewing"
  | "retrying"
  | "completed"
  | "failed"
  | "cancelled";

export type Plan = {
  summary: string;
  steps: string[];
  acceptance_criteria: string[];
};

export type ReviewerVerdict = "complete" | "needs_changes" | "blocked";

export type ReviewerResponse = {
  verdict: ReviewerVerdict;
  findings: string;
  unresolved_issues: string[];
  suggested_fix: string | null;
};

export type ExecutorResult = {
  exit_code: number | null;
  stdout: string;
  stderr: string;
  timed_out: boolean;
  duration_ms: number;
  token_usage?: {
    input_tokens: number | null;
    output_tokens: number | null;
    cache_creation_input_tokens: number | null;
    cache_read_input_tokens: number | null;
    total_cost_usd: string | null;
    model: string | null;
    format: string;
  };
};

export type VerificationStatus = "passed" | "failed" | "skipped" | "unavailable";

export type VerificationResult = {
  command: string;
  status: VerificationStatus;
  exit_code: number | null;
  output: string;
};

export type ChangedFiles = {
  created: string[];
  modified: string[];
  deleted: string[];
};

export type IterationRecord = {
  iteration: number;
  coding_prompt: string;
  executor_result: ExecutorResult | null;
  changed_files: ChangedFiles;
  diff_summary: string | null;
  verification_results: VerificationResult[];
  reviewer_response: ReviewerResponse | null;
  started_at: string;
  completed_at: string | null;
};

export type ComponentState =
  | "pending"
  | "ready"
  | "running"
  | "verifying"
  | "completed"
  | "failed"
  | "retrying"
  | "skipped";

export type Component = {
  id: string;
  description: string;
  state: ComponentState;
  depends_on: string[];
  acceptance_criteria: string[];
  error: string | null;
};

export type TaskGraph = {
  components: Component[];
};

export type TaskRecord = {
  id: string;
  user_task: string;
  project_root: string;
  state: TaskState;
  plan: Plan | null;
  task_graph: TaskGraph | null;
  iteration: number;
  max_iterations: number;
  iterations: IterationRecord[];
  created_at: string;
  updated_at: string;
  error: string | null;
  project_id: string | null;
  provider_profile_id: string | null;
  agent_name: string | null;
  priority: number;
  queued_at: string | null;
  recovery_attempts: number;
  task_level_changes?: ChangedFiles | null;
  task_baseline?: Record<string, unknown> | null;
  execution_config?: {
    planner_type: string;
    executor_type: string;
    cloud_model: string | null;
    cli_executable: string | null;
  } | null;
  planning_context?: string | null;
  source_session_id?: string | null;
  selected_skill_ids?: string[];
  task_model_id?: string | null;
};

type ProjectRecord = {
  id: string;
  name: string;
  root: string;
  provider_profile_id: string | null;
  created_at: string;
  last_opened_at: string;
  pinned: boolean;
  archived?: boolean;
};

type Tone = "" | "accent" | "success" | "warning" | "danger";

const COMPONENT_STATE_LABELS: Record<ComponentState, string> = {
  pending: "Pending",
  ready: "Ready",
  running: "Running",
  verifying: "Verifying",
  completed: "Completed",
  failed: "Failed",
  retrying: "Retrying",
  skipped: "Skipped",
};

const COMPONENT_STATE_TONES: Record<ComponentState, Tone> = {
  pending: "",
  ready: "",
  running: "accent",
  verifying: "accent",
  completed: "success",
  failed: "danger",
  retrying: "warning",
  skipped: "",
};

const VERIFICATION_STATUS_LABELS: Record<VerificationStatus, string> = {
  passed: "Passed",
  failed: "Failed",
  skipped: "Skipped",
  unavailable: "Unavailable",
};

const VERIFICATION_STATUS_TONES: Record<VerificationStatus, Tone> = {
  passed: "success",
  failed: "danger",
  skipped: "",
  unavailable: "",
};

const REVIEW_VERDICT_LABELS: Record<ReviewerVerdict, string> = {
  complete: "Complete",
  needs_changes: "Needs changes",
  blocked: "Blocked",
};

const REVIEW_VERDICT_TONES: Record<ReviewerVerdict, Tone> = {
  complete: "success",
  needs_changes: "warning",
  blocked: "danger",
};

function formatTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

function formatDuration(durationMs: number): string {
  if (durationMs < 1000) return `${durationMs} ms`;
  return `${(durationMs / 1000).toFixed(1)} s`;
}

function shortId(id: string): string {
  return id.slice(0, 8);
}

function projectName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

function changedFilesCount(files: ChangedFiles | null | undefined): number {
  if (!files) return 0;
  return files.created.length + files.modified.length + files.deleted.length;
}

function collectTaskChangedFiles(task: TaskRecord): ChangedFiles {
  const created = new Set<string>();
  const modified = new Set<string>();
  const deleted = new Set<string>();
  for (const iteration of task.iterations) {
    iteration.changed_files.created.forEach((path) => created.add(path));
    iteration.changed_files.modified.forEach((path) => modified.add(path));
    iteration.changed_files.deleted.forEach((path) => deleted.add(path));
  }
  return {
    created: [...created].sort(),
    modified: [...modified].sort(),
    deleted: [...deleted].sort(),
  };
}

function effectiveVerdict(iteration: IterationRecord): ReviewerVerdict | null {
  const verificationFailed = iteration.verification_results.some(
    (verification) => verification.status !== "passed"
  );
  if (verificationFailed) return "needs_changes";
  return iteration.reviewer_response?.verdict ?? null;
}

function verificationBlocksCompletion(iteration: IterationRecord): boolean {
  return iteration.verification_results.some(
    (verification) => verification.status !== "passed"
  );
}

const FILE_GROUPS = [
  { key: "created", label: "Created", tone: "success" },
  { key: "modified", label: "Modified", tone: "warning" },
  { key: "deleted", label: "Deleted", tone: "danger" },
] as const;

function EmptyTab({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  return (
    <div className="empty-state">
      <span className="empty-state-icon">
        <Icon name={icon} />
      </span>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}

function Disclosure({ label, tone = "", children }: { label: string; tone?: Tone; children: ReactNode }) {
  return (
    <details>
      <summary className={`tl-disclosure ${tone}`}>
        <Icon name="chevron-right" size={12} />
        {label}
      </summary>
      {children}
    </details>
  );
}

function TimelineDialog({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <div className="config-modal-backdrop" onClick={onClose}>
      <div
        className="config-modal tl-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-timeline-title"
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" className="icon-button small" onClick={onClose} title="Close" aria-label="Close task timeline">
      <Icon name="x" />
    </button>
  );
}

export function TaskTimeline({
  isOpen,
  onClose,
  taskId,
  projects,
}: {
  isOpen: boolean;
  onClose: () => void;
  taskId: string;
  projects: ProjectRecord[];
  onNavigateToTask?: (taskId: string, projectId: string | null) => void;
}) {
  const [task, setTask] = useState<TaskRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"timeline" | "details" | "verification" | "review" | "files">("timeline");

  const loadTask = async () => {
    setLoading(true);
    setError(null);
    try {
      const record = await invoke<TaskRecord>("get_task_timeline", { taskId });
      if (record) {
        setTask(record);
      } else {
        setError("Task not found");
      }
    } catch (e) {
      setError(typeof e === "string" ? e : "Failed to load task timeline");
    } finally {
      setLoading(false);
    }
  };

  const projectNameById = (id: string | null | undefined) => {
    if (!id) return "Unknown project";
    return projects.find((p) => p.id === id)?.name ?? id;
  };

  if (!isOpen) return null;

  if (loading && !task) {
    return (
      <TimelineDialog onClose={onClose}>
        <div className="config-modal-header">
          <h2 id="task-timeline-title">Task Timeline</h2>
          <CloseButton onClose={onClose} />
        </div>
        <div className="config-modal-body">
          <div className="tl-loading" role="status">
            <span className="spinner" aria-hidden="true" />
            Loading task timeline…
          </div>
        </div>
      </TimelineDialog>
    );
  }

  if (error && !task) {
    return (
      <TimelineDialog onClose={onClose}>
        <div className="config-modal-header">
          <h2 id="task-timeline-title">Task Timeline</h2>
          <CloseButton onClose={onClose} />
        </div>
        <div className="config-modal-body">
          <div className="inline-error tl-error" role="alert">
            <Icon name="alert-circle" />
            <span>{error}</span>
          </div>
          <div>
            <button type="button" className="primary-button" onClick={loadTask}>Retry</button>
          </div>
        </div>
      </TimelineDialog>
    );
  }

  if (!task) return null;

  const taskLevelChanges = task.task_level_changes ?? collectTaskChangedFiles(task);

  return (
    <TimelineDialog onClose={onClose}>
      <div className="config-modal-header tl-header">
        <div>
          <h2 id="task-timeline-title" className="tl-title">
            Task Timeline
            <TaskStateChip task={task} />
          </h2>
          <div className="tl-subtitle">
            Task <span className="mono">{shortId(task.id)}</span> · {projectNameById(task.project_id)} · {projectName(task.project_root)}
          </div>
        </div>
        <div className="tl-header-actions">
          <button type="button" className="secondary-button small" onClick={loadTask} disabled={loading} aria-busy={loading}>
            {loading ? <span className="spinner" aria-hidden="true" /> : <Icon name="refresh" />}
            {loading ? "Refreshing..." : "Refresh"}
          </button>
          <CloseButton onClose={onClose} />
        </div>
      </div>

      <div className="config-modal-body tl-body">
        {error && (
          <div className="inline-error tl-error" role="alert">
            <Icon name="alert-circle" />
            <span>{error}</span>
          </div>
        )}

        <div className="tabs" role="tablist" aria-label="Task timeline sections">
          {[
            { id: "timeline", label: "Timeline", count: task.iterations.length },
            { id: "details", label: "Details" },
            { id: "verification", label: "Verification", count: task.iterations.flatMap((i) => i.verification_results).length },
            { id: "review", label: "Review", count: task.iterations.filter((i) => i.reviewer_response).length },
            { id: "files", label: "Files Changed", count: changedFilesCount(taskLevelChanges) },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className="tab"
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
            >
              {tab.label}
              {tab.count !== undefined && tab.count > 0 && <span className="tab-count">{tab.count}</span>}
            </button>
          ))}
        </div>

        <div className="tl-panel" role="tabpanel">
          {activeTab === "timeline" && <TimelineTab task={task} />}
          {activeTab === "details" && <DetailsTab task={task} />}
          {activeTab === "verification" && <VerificationTab task={task} />}
          {activeTab === "review" && <ReviewTab task={task} />}
          {activeTab === "files" && <FilesTab taskLevelChanges={taskLevelChanges} />}
        </div>
      </div>
    </TimelineDialog>
  );
}

function TimelineTab({ task }: { task: TaskRecord }) {
  if (task.iterations.length === 0) {
    return <EmptyTab icon="history" title="No execution attempts recorded" text="This task has not started executing yet." />;
  }

  return (
    <div className="tl-stack">
      <section className="card tl-section">
        <h3 className="tl-h3">Task Overview</h3>
        <div className="tl-facts">
          <div><strong>Created</strong> <span>{formatTimestamp(task.created_at)}</span></div>
          <div><strong>Updated</strong> <span>{formatTimestamp(task.updated_at)}</span></div>
          <div><strong>Iterations</strong> <span>{task.iteration} / {task.max_iterations}</span></div>
          <div><strong>Total Attempts</strong> <span>{task.iterations.length}</span></div>
          {task.agent_name && <div><strong>Agent</strong> <span>{task.agent_name}</span></div>}
          {task.task_model_id && <div><strong>Model</strong> <span className="mono">{task.task_model_id}</span></div>}
          {task.recovery_attempts > 0 && <div><strong>Recovery Attempts</strong> <span className="tl-warning">{task.recovery_attempts}</span></div>}
          {task.source_session_id && <div><strong>Source Session</strong> <span className="mono">{shortId(task.source_session_id)}</span></div>}
        </div>
      </section>

      <section className="tl-stack">
        <h3 className="tl-h3">Execution Timeline</h3>
        {[...task.iterations].reverse().map((iteration, index) => (
          <TimelineIterationCard
            key={`${iteration.iteration}-${iteration.started_at}`}
            iteration={iteration}
            sequence={task.iterations.length - index}
            isLatest={index === 0}
            totalIterations={task.iterations.length}
          />
        ))}
      </section>
    </div>
  );
}

function iterationStatus(verdict: ReviewerVerdict | null, executor: ExecutorResult | null): { label: string; tone: Tone } {
  if (verdict === "complete") return { label: "Completed", tone: "success" };
  if (verdict === "needs_changes") return { label: "Needs Changes", tone: "warning" };
  if (verdict === "blocked") return { label: "Blocked", tone: "danger" };
  if (executor?.timed_out) return { label: "Timed Out", tone: "danger" };
  if (executor?.exit_code !== null && executor?.exit_code !== 0) return { label: "Failed", tone: "danger" };
  if (executor) return { label: "Executed", tone: "accent" };
  return { label: "Pending", tone: "" };
}

function TimelineIterationCard({
  iteration,
  sequence,
  isLatest,
  totalIterations,
}: {
  iteration: IterationRecord;
  sequence: number;
  isLatest: boolean;
  totalIterations: number;
}) {
  const verdict = effectiveVerdict(iteration);
  const review = iteration.reviewer_response;
  const executor = iteration.executor_result;
  const filesChanged = changedFilesCount(iteration.changed_files);
  const verificationFailed = verificationBlocksCompletion(iteration);
  const status = iterationStatus(verdict, executor);

  return (
    <details className={`card tl-row tl-iteration${isLatest ? " latest" : ""}`} open={isLatest}>
      <summary className="tl-row-summary">
        <div className="tl-seq">
          <span className="tl-seq-num">{sequence}</span>
          <span className="tl-meta">of {totalIterations}</span>
        </div>
        <div className="tl-iter-main">
          <div className="tl-iter-line">
            <span className="tl-row-title">Attempt {iteration.iteration}</span>
            <span className={`chip ${status.tone}`}>{status.label}</span>
            <span className="tl-meta">{filesChanged} files changed</span>
            {executor && (
              <span className="tl-meta">
                {executor.timed_out ? "Timed out" : `Exit ${executor.exit_code ?? "n/a"}`} · {formatDuration(executor.duration_ms)}
              </span>
            )}
            {verificationFailed && (
              <span className="chip danger">
                <Icon name="x-circle" /> Verification failed
              </span>
            )}
          </div>
          <div className="tl-meta">
            Started: {formatTimestamp(iteration.started_at)}
            {iteration.completed_at && ` · Completed: ${formatTimestamp(iteration.completed_at)}`}
          </div>
        </div>
        {isLatest && <span className="chip accent">Latest</span>}
      </summary>

      <div className="tl-row-body">
        <div className="tl-sections">
          <div>
            <h4 className="eyebrow tl-h4">Executor</h4>
            {executor ? (
              <>
                <div className="tl-inline-facts">
                  <span>Exit: {executor.exit_code ?? "n/a"}</span>
                  <span>Duration: {formatDuration(executor.duration_ms)}</span>
                  {executor.timed_out && <span className="tl-danger">Timed out</span>}
                </div>
                {executor.stdout.trim() && (
                  <Disclosure label="stdout" tone="accent">
                    <pre className="tl-pre">{executor.stdout}</pre>
                  </Disclosure>
                )}
                {executor.stderr.trim() && (
                  <Disclosure label="stderr" tone="danger">
                    <pre className="tl-pre danger">{executor.stderr}</pre>
                  </Disclosure>
                )}
                {!executor.stdout.trim() && !executor.stderr.trim() && <p className="muted-note">No output captured</p>}
              </>
            ) : (
              <p className="muted-note">No executor result</p>
            )}
          </div>

          <div>
            <h4 className="eyebrow tl-h4">Changed Files ({filesChanged})</h4>
            {filesChanged > 0 ? (
              <div className="tl-file-groups">
                {FILE_GROUPS.map(({ key, label, tone }) => {
                  const files = iteration.changed_files[key];
                  return (
                    files.length > 0 && (
                      <div key={key}>
                        <div className={`tl-label tl-${tone}`}>{label} ({files.length})</div>
                        <ul className="tl-list tl-files">
                          {files.map((f) => <li key={f}>{f}</li>)}
                        </ul>
                      </div>
                    )
                  );
                })}
              </div>
            ) : (
              <p className="muted-note">No files changed</p>
            )}
          </div>

          <div>
            <h4 className="eyebrow tl-h4">Verification ({iteration.verification_results.length})</h4>
            {iteration.verification_results.length > 0 ? (
              <div className="tl-file-groups">
                {iteration.verification_results.map((v, idx) => (
                  <div key={idx} className="tl-check">
                    <div className="tl-check-head">
                      <span className={`chip ${VERIFICATION_STATUS_TONES[v.status]}`}>{VERIFICATION_STATUS_LABELS[v.status]}</span>
                      <span className="mono tl-row-command">{v.command}</span>
                      {v.exit_code !== null && <span className="tl-meta">exit {v.exit_code}</span>}
                    </div>
                    {v.output.trim() && <pre className="tl-pre">{v.output}</pre>}
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted-note">No verification configured</p>
            )}
          </div>

          <div>
            <h4 className="eyebrow tl-h4">Review</h4>
            {review ? (
              <div className="tl-file-groups">
                <div className="tl-iter-line">
                  <span className={`chip ${REVIEW_VERDICT_TONES[review.verdict]}`}>{REVIEW_VERDICT_LABELS[review.verdict]}</span>
                  {verificationFailed && verdict === "needs_changes" && review.verdict === "complete" && (
                    <span className="tl-meta tl-danger">Verification failed → treated as Needs Changes</span>
                  )}
                </div>
                <p className="tl-text">{review.findings}</p>
                {review.unresolved_issues.length > 0 && (
                  <div>
                    <div className="tl-label tl-danger">Unresolved Issues</div>
                    <ul className="tl-list">
                      {review.unresolved_issues.map((issue, i) => <li key={i}>{issue}</li>)}
                    </ul>
                  </div>
                )}
                {review.suggested_fix && (
                  <Disclosure label="Suggested Fix" tone="accent">
                    <p className="tl-text tl-pre-wrap">{review.suggested_fix}</p>
                  </Disclosure>
                )}
              </div>
            ) : (
              <p className="muted-note">No review yet</p>
            )}
          </div>
        </div>

        <Disclosure label="Coding Prompt Sent to Executor">
          <pre className="tl-pre tall wrap">{iteration.coding_prompt}</pre>
        </Disclosure>
      </div>
    </details>
  );
}

function DetailsTab({ task }: { task: TaskRecord }) {
  return (
    <div className="tl-stack">
      <section className="card tl-section">
        <h3 className="tl-h3">Task Request</h3>
        <p className="tl-text tl-pre-wrap">{task.user_task}</p>
      </section>

      {task.plan && (
        <section className="card tl-section">
          <h3 className="tl-h3">Plan</h3>
          <p className="tl-text">{task.plan.summary}</p>
          {task.plan.steps.length > 0 && (
            <>
              <h4 className="eyebrow tl-h4 tl-gap">Steps</h4>
              <ol className="tl-list">
                {task.plan.steps.map((step, i) => <li key={i}>{step}</li>)}
              </ol>
            </>
          )}
          {task.plan.acceptance_criteria.length > 0 && (
            <>
              <h4 className="eyebrow tl-h4 tl-gap">Acceptance Criteria</h4>
              <ul className="tl-list">
                {task.plan.acceptance_criteria.map((c, i) => <li key={i}>{c}</li>)}
              </ul>
            </>
          )}
        </section>
      )}

      {task.task_graph && (
        <section className="card tl-section">
          <h3 className="tl-h3">Execution Graph</h3>
          <ol className="tl-list">
            {task.task_graph.components.map((component) => (
              <li key={component.id}>
                <strong className="mono">{component.id}:</strong> {component.description}{" "}
                <span className={`chip ${COMPONENT_STATE_TONES[component.state]}`}>{COMPONENT_STATE_LABELS[component.state]}</span>
                {component.error && <div className="tl-text tl-danger">{component.error}</div>}
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="card tl-section">
        <h3 className="tl-h3">Metadata</h3>
        <div className="tl-facts">
          <div><strong>Task ID</strong> <span className="mono">{task.id}</span></div>
          <div><strong>Project</strong> <span>{projectName(task.project_root)}</span></div>
          <div><strong>Project ID</strong> <span className="mono">{task.project_id ?? "none"}</span></div>
          <div><strong>Provider Profile</strong> <span>{task.provider_profile_id ?? "none"}</span></div>
          <div><strong>Agent</strong> <span>{task.agent_name ?? "none"}</span></div>
          <div><strong>Model</strong> <span className="mono">{task.task_model_id ?? "default"}</span></div>
          <div><strong>Priority</strong> <span>{task.priority}</span></div>
          <div><strong>Max Iterations</strong> <span>{task.max_iterations}</span></div>
          <div><strong>Recovery Attempts</strong> <span>{task.recovery_attempts}</span></div>
          <div><strong>Created</strong> <span>{formatTimestamp(task.created_at)}</span></div>
          <div><strong>Updated</strong> <span>{formatTimestamp(task.updated_at)}</span></div>
          {task.queued_at && <div><strong>Queued</strong> <span>{formatTimestamp(task.queued_at)}</span></div>}
          {task.source_session_id && <div><strong>Source Session</strong> <span className="mono">{shortId(task.source_session_id)}</span></div>}
          {task.planning_context && (
            <div className="tl-span-all">
              <Disclosure label="Planning Context">
                <pre className="tl-pre wrap">{task.planning_context}</pre>
              </Disclosure>
            </div>
          )}
          {!!task.selected_skill_ids?.length && (
            <div className="tl-span-all">
              <strong>Selected Skills</strong>
              <ul className="tl-list">
                {task.selected_skill_ids.map((s) => <li key={s}>{s}</li>)}
              </ul>
            </div>
          )}
        </div>
      </section>

      {task.error && (
        <section className="card tl-section danger" role="alert">
          <h3 className="tl-h3">Error</h3>
          <p className="tl-text tl-danger">{task.error}</p>
        </section>
      )}
    </div>
  );
}

function VerificationTab({ task }: { task: TaskRecord }) {
  const allVerifications = task.iterations.flatMap((i, idx) =>
    i.verification_results.map((v) => ({ ...v, iteration: idx + 1, attempt: i.iteration }))
  );

  if (allVerifications.length === 0) {
    return (
      <EmptyTab
        icon="check-circle"
        title="No verification runs recorded"
        text="Verification commands have not been executed for this task."
      />
    );
  }

  return (
    <div className="tl-stack">
      <div className="tl-panel-head">
        <h3 className="tl-h3">Verification Results ({allVerifications.length})</h3>
        <div className="tl-chips">
          {(["passed", "failed", "skipped", "unavailable"] as const).map((status) => {
            const count = allVerifications.filter((v) => v.status === status).length;
            return (
              count > 0 && (
                <span key={status} className={`chip ${VERIFICATION_STATUS_TONES[status]}`}>
                  {status}: {count}
                </span>
              )
            );
          })}
        </div>
      </div>
      {allVerifications.map((v, idx) => (
        <details key={`${v.iteration}-${v.attempt}-${idx}`} className="card tl-row">
          <summary className="tl-row-summary">
            <span className={`chip ${VERIFICATION_STATUS_TONES[v.status]}`}>{VERIFICATION_STATUS_LABELS[v.status]}</span>
            <span className="mono tl-row-command">{v.command}</span>
            <span className="tl-meta">Iteration {v.iteration} (attempt {v.attempt})</span>
            {v.exit_code !== null && <span className="tl-meta">exit {v.exit_code}</span>}
          </summary>
          <div className="tl-row-body">
            {v.output.trim() ? (
              <pre className="tl-pre tall">{v.output}</pre>
            ) : (
              <p className="muted-note">No output captured</p>
            )}
          </div>
        </details>
      ))}
    </div>
  );
}

function ReviewTab({ task }: { task: TaskRecord }) {
  const reviews = task.iterations
    .map((i, idx) => ({ ...i, iteration: idx + 1 }))
    .filter((i) => i.reviewer_response);

  if (reviews.length === 0) {
    return (
      <EmptyTab icon="eye" title="No review evaluations recorded" text="The reviewer has not evaluated any attempts yet." />
    );
  }

  return (
    <div className="tl-stack">
      {reviews.map((iteration) => {
        const review = iteration.reviewer_response!;
        const verdict = effectiveVerdict(iteration);
        const verificationFailed = verificationBlocksCompletion(iteration);

        return (
          <details key={iteration.iteration} open className="card tl-row">
            <summary className="tl-row-summary">
              <span className="tl-row-title">Iteration {iteration.iteration} Review</span>
              <span className={`chip ${REVIEW_VERDICT_TONES[review.verdict]}`}>{REVIEW_VERDICT_LABELS[review.verdict]}</span>
              {verificationFailed && verdict === "needs_changes" && review.verdict === "complete" && (
                <span className="tl-meta tl-danger">Verification failed → treated as Needs Changes</span>
              )}
              <span className="tl-meta tl-push">Started: {formatTimestamp(iteration.started_at)}</span>
            </summary>
            <div className="tl-row-body">
              <p className="tl-text">{review.findings}</p>
              {review.unresolved_issues.length > 0 && (
                <div>
                  <div className="tl-label tl-danger">Unresolved Issues</div>
                  <ul className="tl-list">
                    {review.unresolved_issues.map((issue, i) => <li key={i}>{issue}</li>)}
                  </ul>
                </div>
              )}
              {review.suggested_fix && (
                <Disclosure label="Suggested Fix" tone="accent">
                  <p className="tl-text tl-pre-wrap">{review.suggested_fix}</p>
                </Disclosure>
              )}
              {review.verdict === "needs_changes" && (
                <p className="tl-text tl-warning">Correction requested — the next attempt includes this feedback.</p>
              )}
            </div>
          </details>
        );
      })}
    </div>
  );
}

function FilesTab({ taskLevelChanges }: { taskLevelChanges: ChangedFiles }) {
  const totalFiles = changedFilesCount(taskLevelChanges);

  if (totalFiles === 0) {
    return <EmptyTab icon="file" title="No files changed" text="This task has not modified any files." />;
  }

  return (
    <div className="tl-stack">
      <h3 className="tl-h3">Files Changed ({totalFiles})</h3>
      {FILE_GROUPS.map(({ key, label, tone }) => {
        const files = taskLevelChanges[key];
        return (
          files.length > 0 && (
            <div key={key} className="card tl-group">
              <div className={`tl-group-head ${tone}`}>
                <strong>{label} ({files.length})</strong>
              </div>
              <ul className="tl-list tl-files">
                {files.map((f) => <li key={f}>{f}</li>)}
              </ul>
            </div>
          )
        );
      })}
    </div>
  );
}
