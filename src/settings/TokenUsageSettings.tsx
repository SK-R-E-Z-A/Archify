import { useState, useCallback, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { ProjectRecord, TokenUsageRecord, UsageBucketStats, TokenUsageStats } from "../types";
import { describeError, formatTimestamp, formatTokenCount, usageBucketRows } from "../lib/task";
import { Icon } from "../components/Icon";

export function UsageSection({
  title,
  buckets,
  labelFor,
  emptyText,
}: {
  title: string;
  buckets: Record<string, UsageBucketStats>;
  labelFor?: (key: string, bucket: UsageBucketStats) => string;
  emptyText: string;
}) {
  const rows = usageBucketRows(buckets);
  return (
    <section className="usage-section">
      <h3>{title}</h3>
      {rows.length === 0 ? (
        <p className="muted-note">{emptyText}</p>
      ) : (
        <div className="usage-table-wrap">
          <table className="usage-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Input</th>
                <th>Output</th>
                <th>Total</th>
                <th>Requests</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([key, bucket]) => (
                <tr key={key}>
                  <td title={key}>{labelFor ? labelFor(key, bucket) : key}</td>
                  <td>{bucket.input_tokens.toLocaleString()}</td>
                  <td>{bucket.output_tokens.toLocaleString()}</td>
                  <td><strong>{bucket.total_tokens.toLocaleString()}</strong></td>
                  <td>{bucket.request_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}


export function TokenUsageModal({
  isOpen,
  onClose,
  projects,
}: {
  isOpen: boolean;
  onClose: () => void;
  projects: ProjectRecord[];
}) {
  const [stats, setStats] = useState<TokenUsageStats | null>(null);
  const [records, setRecords] = useState<TokenUsageRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [filterProject, setFilterProject] = useState("");
  const [filterModel, setFilterModel] = useState("");
  const [filterProvider, setFilterProvider] = useState("");
  const loadSeq = useRef(0);

  const load = useCallback(async (overrides?: { projectId?: string; modelId?: string; providerId?: string }) => {
    const seq = ++loadSeq.current;
    setLoading(true);
    setError(null);
    const projectId = overrides?.projectId ?? filterProject;
    const modelId = overrides?.modelId ?? filterModel;
    const providerId = overrides?.providerId ?? filterProvider;
    try {
      const [s, r] = await Promise.all([
        invoke<TokenUsageStats>("get_token_usage_stats"),
        invoke<TokenUsageRecord[]>("get_token_usage_records", {
          taskId: null,
          providerId: providerId || null,
          modelId: modelId || null,
          projectId: projectId || null,
          startTime: null,
          endTime: null,
        }),
      ]);
      if (seq !== loadSeq.current) return; // stale response
      setStats(s);
      setRecords(r);
    } catch (e) {
      if (seq !== loadSeq.current) return;
      setError(describeError(e));
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [filterProject, filterModel, filterProvider]);

  useEffect(() => {
    if (!isOpen) return;
    setStatus(null);
    void load();
  }, [isOpen, load]);

  useEffect(() => {
    if (!isOpen) return;
    void load({ projectId: filterProject, modelId: filterModel, providerId: filterProvider });
  }, [isOpen, filterProject, filterModel, filterProvider, load]);

  const handleClear = async () => {
    if (clearing) return;
    if (!window.confirm("Clear all token usage records? This cannot be undone.")) return;
    setClearing(true);
    setError(null);
    setStatus(null);
    try {
      await invoke("clear_token_usage");
      await load();
      setStatus("Token usage history cleared (backend-confirmed).");
    } catch (e) {
      setError(describeError(e));
    } finally {
      setClearing(false);
    }
  };

  if (!isOpen) return null;

  const projectName = (id: string | null | undefined) => {
    if (!id) return "Unknown project";
    return projects.find((p) => p.id === id)?.name ?? id;
  };

  return (
    <div className="config-modal-backdrop" onClick={onClose}>
      <div
        className="config-modal token-usage-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="config-modal-header">
          <h2>Token Usage & Analytics</h2>
          <div className="history-header-actions">
            <button className="secondary-button" onClick={() => void load()} disabled={loading || clearing}>
              {loading ? "Loading..." : "Refresh"}
            </button>
            <button className="danger-button" onClick={() => void handleClear()} disabled={loading || clearing}>
              {clearing ? "Clearing..." : "Clear Usage"}
            </button>
            <button type="button" className="icon-button small" onClick={onClose} title="Close (Esc)" aria-label="Close"><Icon name="x" size={14} /></button>
          </div>
        </div>

        <div className="config-modal-body token-usage-body">
          <div className="config-hint">
            Totals and breakdowns come from backend-reported usage records. Missing provider/model/project/task
            values are shown as unknown/missing and are not counted as zero.
          </div>

          {error && <div className="inline-error" role="alert">{error}</div>}
          {status && <div className="inline-success" role="status">{status}</div>}
          {loading && !stats && <p className="muted-note">Loading token usage from backend…</p>}

          {stats && !loading && stats.request_count === 0 && records.length === 0 && (
            <p className="muted-note">No token usage recorded yet. Usage appears here when backend-reported token records are available.</p>
          )}

          {stats && (
            <>
              <div className="usage-stats-grid">
                <div className="usage-stat-card">
                  <div className="usage-stat-label">Total Tokens</div>
                  <div className="usage-stat-value">{stats.total_tokens.toLocaleString()}</div>
                </div>
                <div className="usage-stat-card">
                  <div className="usage-stat-label">Input Tokens</div>
                  <div className="usage-stat-value accent-blue">{stats.total_input_tokens.toLocaleString()}</div>
                </div>
                <div className="usage-stat-card">
                  <div className="usage-stat-label">Output Tokens</div>
                  <div className="usage-stat-value accent-green">{stats.total_output_tokens.toLocaleString()}</div>
                </div>
                <div className="usage-stat-card">
                  <div className="usage-stat-label">Requests</div>
                  <div className="usage-stat-value accent-amber">{stats.request_count.toLocaleString()}</div>
                </div>
                <div className="usage-stat-card">
                  <div className="usage-stat-label">Unknown Token Requests</div>
                  <div className="usage-stat-value accent-muted">{stats.unknown_request_count.toLocaleString()}</div>
                </div>
              </div>

              <UsageSection title="By Provider" buckets={stats.by_provider} emptyText="No provider-attributed usage." />
              <UsageSection title="By Model" buckets={stats.by_model} emptyText="No model-attributed usage." />
              <UsageSection
                title="By Project"
                buckets={stats.by_project}
                labelFor={(key) => projectName(key)}
                emptyText="No project-attributed usage."
              />
              <UsageSection
                title="By Task"
                buckets={stats.by_task as Record<string, UsageBucketStats>}
                labelFor={(key) => `Task ${key.slice(0, 8)}…`}
                emptyText="No task-attributed usage."
              />
            </>
          )}

          <section className="usage-section">
            <h3>Recent Records</h3>
            <div className="usage-filters">
              <label>
                Project
                <select value={filterProject} onChange={(e) => setFilterProject(e.target.value)} disabled={loading || clearing}>
                  <option value="">All projects</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </label>
              <label>
                Provider
                <input value={filterProvider} onChange={(e) => setFilterProvider(e.target.value)} placeholder="provider id" disabled={loading || clearing} />
              </label>
              <label>
                Model
                <input value={filterModel} onChange={(e) => setFilterModel(e.target.value)} placeholder="model id" disabled={loading || clearing} />
              </label>
            </div>
            {records.length === 0 ? (
              <p className="muted-note">No records match the current filters.</p>
            ) : (
              <div className="usage-records">
                {[...records].reverse().slice(0, 100).map((rec) => (
                  <div key={rec.id} className="usage-record">
                    <div className="usage-record-main">
                      <strong>{rec.operation_type || "operation"}</strong>
                      <span className="usage-record-meta">
                        {formatTimestamp(rec.created_at)}
                        {rec.context.provider_id || rec.context.provider_name ? ` · ${rec.context.provider_name ?? rec.context.provider_id}` : " · provider unknown"}
                        {rec.context.model_id || rec.context.model_name ? ` · ${rec.context.model_name ?? rec.context.model_id}` : " · model unknown"}
                        {rec.context.project_id ? ` · ${projectName(rec.context.project_id)}` : " · project missing"}
                        {rec.context.task_id ? ` · task ${rec.context.task_id.slice(0, 8)}…` : " · task missing"}
                        {rec.context.responsibility ? ` · ${rec.context.responsibility}` : ""}
                        {rec.is_retry ? " · retry" : ""}
                        {!rec.count_towards_totals ? " · not counted in totals" : ""}
                      </span>
                    </div>
                    <div className="usage-record-tokens">
                      {rec.usage.tokens_unknown ? (
                        <span className="usage-unknown">Token counts unknown</span>
                      ) : (
                        <>
                          <span>In: {formatTokenCount(rec.usage.input_tokens)}</span>
                          <span>Out: {formatTokenCount(rec.usage.output_tokens)}</span>
                          <span><strong>Total: {formatTokenCount(rec.usage.total_tokens)}</strong></span>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="config-modal-footer">
          <button className="secondary-button" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
