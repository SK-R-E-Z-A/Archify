import { useState, useEffect, useRef, type KeyboardEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Icon } from "./Icon";
import { TaskStateChip } from "./task/TaskStatus";
import type { TaskState } from "../types";
import "./ReportModal.css";
import { ExportMarkdownButton } from "./ExportMarkdownButton";

export type TaskReport = {
  task_id: string;
  project_id: string | null;
  project_name: string | null;
  original_request: string;
  status: string;
  created_at: string;
  updated_at: string;
  elapsed_ms: number | null;
  planning_summary: string | null;
  agents: string[];
  models: string[];
  execution_attempts: number;
  verification_results: VerificationResult[];
  review_results: ReviewerResponse[];
  corrections: number;
  retries: number;
  files_changed: ChangedFiles;
  tests_and_commands: string[];
  final_outcome: string;
  remaining_issues: string[];
  token_input: number | null;
  token_output: number | null;
  token_total: number | null;
  known_facts: string[];
  unavailable: string[];
  /** Archify's own error for the task, if any (the backend also folds it into remaining_issues). */
  error?: string | null;
};

export type VerificationResult = {
  command: string;
  status: string;
  exit_code: number | null;
  output: string;
};

export type ReviewerResponse = {
  verdict: string;
  findings: string;
  unresolved_issues: string[];
  suggested_fix: string | null;
};

export type ChangedFiles = {
  created: string[];
  modified: string[];
  deleted: string[];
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

// Status tones come from the shared .chip classes (base.css); anything unknown stays neutral.
const VERIFICATION_TONE: Record<string, string> = { passed: "success", failed: "danger" };
const REVIEW_TONE: Record<string, string> = { complete: "success", needs_changes: "warning", blocked: "danger" };

function sentence(value: string): string {
  const text = value.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The backend sends the state's Debug name lowercased ("awaitingapproval"); map it to the TaskState key. */
function reportState(status: string): TaskState {
  return (status === "awaitingapproval" ? "awaiting_approval" : status) as TaskState;
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

function formatDuration(ms: number | null): string {
  if (ms == null) return "Unknown";
  if (ms < 1000) return `${ms} ms`;
  const secs = Math.floor(ms / 1000);
  const mins = Math.floor(secs / 60);
  const hours = Math.floor(mins / 60);
  if (hours > 0) return `${hours}h ${mins % 60}m`;
  if (mins > 0) return `${mins}m ${secs % 60}s`;
  return `${secs}s`;
}

function formatTokenCount(value: number | null): string {
  if (value == null) return "Unavailable";
  return value.toLocaleString();
}

function shortId(id: string): string {
  return id.slice(0, 8);
}

export function TaskReportModal({
  isOpen,
  onClose,
  taskId,
  projects,
  onRefresh,
}: {
  isOpen: boolean;
  onClose: () => void;
  taskId: string;
  projects: ProjectRecord[];
  onRefresh?: () => void;
}) {
  const [report, setReport] = useState<TaskReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen && taskId) {
      setLoading(true);
      setError(null);
      invoke<TaskReport>("get_task_report", { taskId })
        .then(setReport)
        .catch((e) => setError(typeof e === "string" ? e : "Failed to load task report"))
        .finally(() => setLoading(false));
    }
  }, [isOpen, taskId]);

  useEffect(() => {
    if (isOpen) dialogRef.current?.focus();
  }, [isOpen]);

  const projectName = (id: string | null | undefined) => {
    if (!id) return "Unknown project";
    return projects.find((p) => p.id === id)?.name ?? id;
  };

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose();
    }
  }

  if (!isOpen) return null;
  if (!loading && !error && !report) return null;

  const ready = !loading && !error && report;

  return (
    <div className="config-modal-backdrop" onClick={onClose}>
      <div
        ref={dialogRef}
        className="config-modal report-modal rm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-report-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <div className="config-modal-header">
          <div className="rm-heading">
            <h2 id="task-report-title" className="rm-title">
              Task execution report
              {ready && <TaskStateChip task={{ state: reportState(report.status), error: report.error }} />}
            </h2>
            {ready && <div className="rm-subtitle mono">Task {shortId(report.task_id)}</div>}
          </div>
          <div className="rm-header-actions">
            {ready && <ExportMarkdownButton command="export_task_report_markdown" args={{ taskId: report.task_id }} defaultName={`archify-task-${shortId(report.task_id)}.md`} />}
            {ready && (
              <button type="button" className="secondary-button small" onClick={() => { if (onRefresh) onRefresh(); }} disabled={loading} aria-busy={loading}>
                {loading ? "Refreshing..." : "Refresh"}
              </button>
            )}
            <button type="button" className="icon-button small" onClick={onClose} aria-label="Close report" title="Close">
              <Icon name="x" />
            </button>
          </div>
        </div>

        <div className="config-modal-body" aria-busy={loading}>
          {loading && (
            <div className="rm-loading" role="status">
              <span className="spinner" aria-hidden="true" />
              Loading task report…
            </div>
          )}
          {!loading && error && (
            <div className="rm-error">
              <div className="inline-error" role="alert">
                <Icon name="alert-circle" size={14} />
                {error}
              </div>
              <button type="button" className="primary-button" onClick={() => window.location.reload()}>Retry</button>
            </div>
          )}
          {ready && <TaskReportContent report={report} projectName={projectName} />}
        </div>

        {ready && (
          <div className="config-modal-footer">
            <button type="button" className="secondary-button" onClick={onClose}>Close</button>
          </div>
        )}
      </div>
    </div>
  );
}

function TaskReportContent({ report, projectName }: { report: TaskReport; projectName: (id: string | null | undefined) => string }) {
  const files = report.files_changed;
  const fileCount = files.created.length + files.modified.length + files.deleted.length;
  // remaining_issues = the last review's unresolved issues (agent claim) plus Archify's own error (observed).
  const claimedIssues = report.remaining_issues.filter((issue) => issue !== report.error);
  const fileGroups = [
    { label: "Created", tone: "success", items: files.created },
    { label: "Modified", tone: "warning", items: files.modified },
    { label: "Deleted", tone: "danger", items: files.deleted },
  ].filter((group) => group.items.length > 0);
  const hasClaims = Boolean(report.planning_summary) || report.review_results.length > 0 || claimedIssues.length > 0;

  return (
    <>
      <section className="rm-group" aria-labelledby="rm-observed">
        <div className="rm-group-head">
          <Icon name="eye" size={14} />
          <h3 id="rm-observed" className="eyebrow">Observed by Archify</h3>
        </div>

        <div className="card rm-card">
          <dl className="rm-facts">
            <div className="rm-fact wide">
              <dt>Original request</dt>
              <dd className="rm-text">{report.original_request}</dd>
            </div>
            <div className="rm-fact">
              <dt>Final outcome</dt>
              <dd className="rm-outcome">{report.final_outcome}</dd>
            </div>
            <div className="rm-fact">
              <dt>Project</dt>
              <dd>{report.project_name || projectName(report.project_id)}</dd>
            </div>
            <div className="rm-fact">
              <dt>Created</dt>
              <dd>{formatTimestamp(report.created_at)}</dd>
            </div>
            <div className="rm-fact">
              <dt>Updated</dt>
              <dd>{formatTimestamp(report.updated_at)}</dd>
            </div>
            <div className="rm-fact">
              <dt>Elapsed time</dt>
              <dd>{formatDuration(report.elapsed_ms)}</dd>
            </div>
            <div className="rm-fact">
              <dt>Execution attempts</dt>
              <dd>{report.execution_attempts}</dd>
            </div>
            <div className="rm-fact">
              <dt>Retries</dt>
              <dd>{report.retries}</dd>
            </div>
            <div className="rm-fact">
              <dt>Corrections</dt>
              <dd>{report.corrections}</dd>
            </div>
            <div className="rm-fact">
              <dt>Files changed</dt>
              <dd>{fileCount}</dd>
            </div>
          </dl>
        </div>

        {report.error && (
          <div className="card rm-card danger">
            <div className="rm-card-head">
              <Icon name="x-circle" size={16} />
              <h4>Error</h4>
            </div>
            <p className="rm-text">{report.error}</p>
          </div>
        )}

        {report.verification_results.length > 0 && (
          <div className="card rm-card">
            <h4>Verification results ({report.verification_results.length})</h4>
            <div className="rm-stack">
              {report.verification_results.map((v, idx) => (
                <details key={idx} className="rm-disclosure">
                  <summary className="rm-summary">
                    <span className={`chip ${VERIFICATION_TONE[v.status] ?? ""}`}>{sentence(v.status)}</span>
                    <span className="mono truncate rm-command">{v.command}</span>
                    {v.exit_code !== null && <span className="rm-meta">exit {v.exit_code}</span>}
                    <Icon name="chevron-down" size={14} className="rm-chevron" />
                  </summary>
                  {v.output.trim() ? (
                    <pre className="rm-output">{v.output}</pre>
                  ) : (
                    <p className="muted-note rm-output-empty">No output captured</p>
                  )}
                </details>
              ))}
            </div>
          </div>
        )}

        {fileGroups.length > 0 && (
          <div className="card rm-card">
            <h4>Files changed</h4>
            {fileGroups.map((group) => (
              <div key={group.label} className="rm-file-group">
                <span>
                  <span className={`chip ${group.tone}`}>
                    {group.label} ({group.items.length})
                  </span>
                </span>
                <ul className="rm-list mono">
                  {group.items.map((f) => <li key={f}>{f}</li>)}
                </ul>
              </div>
            ))}
          </div>
        )}

        {report.tests_and_commands.length > 0 && (
          <div className="card rm-card">
            <h4>Tests and commands executed</h4>
            <ul className="rm-list mono">
              {report.tests_and_commands.map((cmd, idx) => <li key={idx}>{cmd}</li>)}
            </ul>
          </div>
        )}

        {(report.agents.length > 0 || report.models.length > 0) && (
          <div className="card rm-card">
            <h4>Agents and models</h4>
            <div className="rm-columns">
              <div className="rm-column">
                <span className="rm-label">Agents</span>
                <ul className="rm-list">
                  {report.agents.map((a) => <li key={a}>{a}</li>)}
                  {report.agents.length === 0 && <li className="rm-none">None recorded</li>}
                </ul>
              </div>
              <div className="rm-column">
                <span className="rm-label">Models</span>
                <ul className="rm-list">
                  {report.models.map((m) => <li key={m}>{m}</li>)}
                  {report.models.length === 0 && <li className="rm-none">None recorded</li>}
                </ul>
              </div>
            </div>
          </div>
        )}

        <div className="card rm-card">
          <h4>Token usage</h4>
          <div className="rm-numbers">
            <div className="rm-number">
              <span className="rm-number-value">{formatTokenCount(report.token_input)}</span>
              <span className="rm-number-label">Input tokens</span>
            </div>
            <div className="rm-number">
              <span className="rm-number-value">{formatTokenCount(report.token_output)}</span>
              <span className="rm-number-label">Output tokens</span>
            </div>
            <div className="rm-number">
              <span className="rm-number-value">{formatTokenCount(report.token_total)}</span>
              <span className="rm-number-label">Total tokens</span>
            </div>
          </div>
        </div>

        {report.known_facts.length > 0 && (
          <div className="card rm-card">
            <h4>Known facts</h4>
            <ul className="rm-list">
              {report.known_facts.map((fact, idx) => <li key={idx}>{fact}</li>)}
            </ul>
          </div>
        )}

        {report.unavailable.length > 0 && (
          <div className="card rm-card warning">
            <div className="rm-card-head">
              <Icon name="alert" size={16} />
              <h4>Unavailable data</h4>
            </div>
            <ul className="rm-list">
              {report.unavailable.map((item, idx) => <li key={idx}>{item}</li>)}
            </ul>
          </div>
        )}
      </section>

      {hasClaims && (
        <section className="rm-group" aria-labelledby="rm-claimed">
          <div className="rm-group-head">
            <Icon name="sparkle" size={14} />
            <h3 id="rm-claimed" className="eyebrow">Reported by the agents</h3>
            <span className="rm-group-note">(not independently verified)</span>
          </div>

          {report.planning_summary && (
            <div className="card rm-card claimed">
              <h4>Planning summary</h4>
              <p className="rm-text">{report.planning_summary}</p>
            </div>
          )}

          {report.review_results.length > 0 && (
            <div className="card rm-card claimed">
              <h4>Review results ({report.review_results.length})</h4>
              {report.review_results.map((r, idx) => (
                <div key={idx} className="rm-review">
                  <span>
                    <span className={`chip ${REVIEW_TONE[r.verdict] ?? ""}`}>{sentence(r.verdict)}</span>
                  </span>
                  <p className="rm-text">{r.findings}</p>
                  {r.unresolved_issues.length > 0 && (
                    <div className="rm-review-issues">
                      <h5>Unresolved issues</h5>
                      <ul className="rm-list">
                        {r.unresolved_issues.map((issue, i) => <li key={i}>{issue}</li>)}
                      </ul>
                    </div>
                  )}
                  {r.suggested_fix && (
                    <details className="rm-fix">
                      <summary>
                        <Icon name="chevron-right" size={12} />
                        Suggested fix
                      </summary>
                      <p className="rm-text">{r.suggested_fix}</p>
                    </details>
                  )}
                </div>
              ))}
            </div>
          )}

          {claimedIssues.length > 0 && (
            <div className="card rm-card claimed">
              <h4>Remaining issues ({claimedIssues.length})</h4>
              <ul className="rm-list">
                {claimedIssues.map((issue, idx) => <li key={idx}>{issue}</li>)}
              </ul>
            </div>
          )}
        </section>
      )}
    </>
  );
}
