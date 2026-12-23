import { useState, useEffect, useRef, type KeyboardEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Icon } from "./Icon";
import "./ReportModal.css";
import { ExportMarkdownButton } from "./ExportMarkdownButton";

export type ProjectReport = {
  project_id: string;
  name: string;
  total_tasks: number;
  completed_tasks: number;
  failed_tasks: number;
  cancelled_tasks: number;
  queued_tasks: number;
  active_tasks: number;
  completion_rate: number;
  execution_attempts: number;
  retries: number;
  verification_passed: number;
  verification_failed: number;
  token_input: number | null;
  token_output: number | null;
  token_total: number | null;
  recent_failures: string[];
  recent_tasks: string[];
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

function formatTokenCount(value: number | null): string {
  if (value == null) return "Unavailable";
  return value.toLocaleString();
}

function shortId(id: string): string {
  return id.slice(0, 8);
}

export function ProjectReportModal({
  isOpen,
  onClose,
  projectId,
  projects,
  onRefresh,
}: {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
  projects: ProjectRecord[];
  onRefresh?: () => void;
}) {
  const [report, setReport] = useState<ProjectReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen && projectId) {
      setLoading(true);
      setError(null);
      invoke<ProjectReport>("get_project_report", { projectId })
        .then(setReport)
        .catch((e) => setError(typeof e === "string" ? e : "Failed to load project report"))
        .finally(() => setLoading(false));
    }
  }, [isOpen, projectId]);

  useEffect(() => {
    if (isOpen) dialogRef.current?.focus();
  }, [isOpen]);

  const project = projects.find((p) => p.id === projectId);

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
        className="config-modal report-modal rm-modal project"
        role="dialog"
        aria-modal="true"
        aria-labelledby="project-report-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <div className="config-modal-header">
          <div className="rm-heading">
            <h2 id="project-report-title" className="rm-title">Project report</h2>
            {ready && <div className="rm-subtitle">{project?.name || report.name}</div>}
          </div>
          <div className="rm-header-actions">
            {ready && <ExportMarkdownButton command="export_project_report_markdown" args={{ projectId }} defaultName={`archify-${(project?.name || report.name || "project").replace(/[^\w.-]+/g, "-").toLowerCase()}-report.md`} />}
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
              Loading project report…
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
          {ready && <ProjectReportContent report={report} />}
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

function ProjectReportContent({ report }: { report: ProjectReport }) {
  const completionRatePercent = (report.completion_rate * 100).toFixed(1);
  return (
    <>
      <div className="rm-stats">
        <ReportCard title="Total tasks" value={report.total_tasks} />
        <ReportCard title="Completed" value={report.completed_tasks} tone="success" />
        <ReportCard title="Failed" value={report.failed_tasks} tone="danger" />
        <ReportCard title="Cancelled" value={report.cancelled_tasks} />
        <ReportCard title="Queued" value={report.queued_tasks} />
        <ReportCard title="Active" value={report.active_tasks} tone="accent" />
        <ReportCard title="Completion rate" value={`${completionRatePercent}%`} />
        <ReportCard title="Attempts" value={report.execution_attempts} />
        <ReportCard title="Retries" value={report.retries} tone="warning" />
      </div>

      <div className="card rm-card">
        <h4>Verification summary</h4>
        <div className="rm-numbers">
          <div className="rm-number success">
            <span className="rm-number-value">{report.verification_passed}</span>
            <span className="rm-number-label">Passed</span>
          </div>
          <div className="rm-number danger">
            <span className="rm-number-value">{report.verification_failed}</span>
            <span className="rm-number-label">Failed</span>
          </div>
          <div className="rm-number">
            <span className="rm-number-value">{report.verification_passed + report.verification_failed}</span>
            <span className="rm-number-label">Total runs</span>
          </div>
        </div>
      </div>

      <div className="card rm-card">
        <h4>Aggregate token usage</h4>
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

      {report.recent_failures.length > 0 && (
        <div className="card rm-card danger">
          <div className="rm-card-head">
            <Icon name="x-circle" size={16} />
            <h4>Recent failures ({report.recent_failures.length})</h4>
          </div>
          <ul className="rm-list mono">
            {report.recent_failures.map((taskId, idx) => <li key={idx}>{shortId(taskId)}</li>)}
          </ul>
        </div>
      )}

      {report.recent_tasks.length > 0 && (
        <div className="card rm-card">
          <h4>Recent tasks ({report.recent_tasks.length})</h4>
          <ul className="rm-list mono">
            {report.recent_tasks.map((taskId, idx) => <li key={idx}>{shortId(taskId)}</li>)}
          </ul>
        </div>
      )}

      {report.recent_failures.length === 0 && report.recent_tasks.length === 0 && (
        <div className="empty-state">
          <span className="empty-state-icon">
            <Icon name="report" />
          </span>
          <h3>No recent activity</h3>
          <p>No recent task activity recorded for this project.</p>
        </div>
      )}
    </>
  );
}

type StatTone = "accent" | "success" | "warning" | "danger";

function ReportCard({ title, value, tone }: { title: string; value: string | number; tone?: StatTone }) {
  return (
    <div className={`card rm-stat ${tone ?? ""}`}>
      <span className="rm-stat-value">{value}</span>
      <span className="rm-stat-label">{title}</span>
    </div>
  );
}
