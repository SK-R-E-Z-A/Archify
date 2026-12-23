import { useState, useCallback, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { PromptDelivery, RegisteredCodingAgent, ManualAgentInput, DetectionReport } from "../types";
import { describeError, parseList } from "../lib/task";
import { Icon } from "../components/Icon";
import "./settings.css";

export function CodingAgentsModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const [agents, setAgents] = useState<RegisteredCodingAgent[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [manualName, setManualName] = useState("");
  const [manualExecutable, setManualExecutable] = useState("");
  const [manualArgs, setManualArgs] = useState("");
  const [manualPromptDelivery, setManualPromptDelivery] = useState<PromptDelivery>("prefixed_stdin");
  const [submitting, setSubmitting] = useState(false);

  const loadAgents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await invoke<RegisteredCodingAgent[]>("list_registered_agents");
      setAgents(list);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      void loadAgents();
    }
  }, [isOpen, loadAgents]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setError(null);
    setSuccessMessage(null);
    try {
      const report = await invoke<DetectionReport>("refresh_coding_agents");
      setAgents(report.agents);
      const installedCount = report.agents.filter((a) => a.availability === "installed").length;
      setSuccessMessage(`Scan complete. Found ${installedCount} installed agent(s).`);
      setTimeout(() => setSuccessMessage(null), 4000);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setRefreshing(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualExecutable.trim()) {
      setError("Executable path or command is required.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const input: ManualAgentInput = {
        name: manualName.trim() || null,
        executable: manualExecutable.trim(),
        default_args: parseList(manualArgs),
        prompt_delivery: manualPromptDelivery,
      };
      await invoke<RegisteredCodingAgent>("register_coding_agent", { input });
      setManualName("");
      setManualExecutable("");
      setManualArgs("");
      setShowAddForm(false);
      setSuccessMessage("Coding agent registered successfully.");
      setTimeout(() => setSuccessMessage(null), 4000);
      await loadAgents();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemove = async (id: string) => {
    setError(null);
    try {
      await invoke("remove_coding_agent", { id });
      setSuccessMessage("Agent registration removed.");
      setTimeout(() => setSuccessMessage(null), 4000);
      await loadAgents();
    } catch (e) {
      setError(describeError(e));
    }
  };

  if (!isOpen) return null;

  return (
    <div className="config-modal-backdrop" onClick={onClose}>
      <div
        className="config-modal settings-wide"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="config-modal-header">
          <h2>Coding-Agent Registry</h2>
          <button className="icon-button small" onClick={onClose} title="Close" aria-label="Close coding agents">
            <Icon name="x" />
          </button>
        </div>

        <div className="agents-body">
          <div className="agents-intro">
            <p>
              CLI coding agents execute tasks in your project repositories. Identity is separate from AI provider APIs. Use <strong>Scan / Refresh Agents</strong> to detect installed tools, or register a custom executable manually.
            </p>
            <div className="settings-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={refreshing}
                aria-busy={refreshing}
                onClick={() => void handleRefresh()}
              >
                {refreshing ? <span className="spinner" aria-hidden="true" /> : <Icon name="refresh" />}
                {refreshing ? "Scanning…" : "Scan / Refresh Agents"}
              </button>
              <button
                type="button"
                className="primary-button"
                aria-expanded={showAddForm}
                onClick={() => setShowAddForm(!showAddForm)}
              >
                {showAddForm ? "Cancel" : <><Icon name="plus" />Register Custom Agent</>}
              </button>
            </div>
          </div>

          {error && <div className="inline-error" role="alert">{error}</div>}
          {successMessage && <div className="inline-success" role="status">{successMessage}</div>}

          {showAddForm && (
            <form onSubmit={handleRegister} className="card settings-form agents-form">
              <h3>Register Custom Coding Agent</h3>
              <div className="settings-grid">
                <label>
                  Display Name
                  <input
                    type="text"
                    value={manualName}
                    onChange={(event) => setManualName(event.target.value)}
                    placeholder="e.g. My Custom Agent"
                  />
                </label>
                <label>
                  Executable Path or Command *
                  <input
                    type="text"
                    value={manualExecutable}
                    onChange={(event) => setManualExecutable(event.target.value)}
                    placeholder="e.g. my-agent or C:\tools\agent.exe"
                  />
                </label>
              </div>
              <div className="settings-grid">
                <label>
                  Default Arguments (comma separated)
                  <input
                    type="text"
                    value={manualArgs}
                    onChange={(event) => setManualArgs(event.target.value)}
                    placeholder="e.g. --run, --non-interactive"
                  />
                </label>
                <label>
                  Prompt Delivery
                  <select
                    value={manualPromptDelivery}
                    onChange={(event) => setManualPromptDelivery(event.target.value as PromptDelivery)}
                  >
                    <option value="prefixed_stdin">Prefixed Stdin (-p + stdin)</option>
                    <option value="stdin">Stdin Only</option>
                    <option value="argument">Final Argument</option>
                  </select>
                </label>
              </div>
              <div className="settings-actions end">
                <button type="button" className="secondary-button" onClick={() => setShowAddForm(false)}>Cancel</button>
                <button type="submit" className="primary-button" disabled={submitting} aria-busy={submitting}>
                  {submitting && <span className="spinner" aria-hidden="true" />}
                  {submitting ? "Registering…" : "Save Registration"}
                </button>
              </div>
            </form>
          )}

          <div className="agents-list">
            {loading ? (
              <div className="agents-loading">
                <span className="spinner" aria-hidden="true" />
                Loading registered agents…
              </div>
            ) : agents.length === 0 ? (
              <div className="empty-state">
                <span className="empty-state-icon"><Icon name="code" /></span>
                <h3>No registered coding agents</h3>
                <p>Click <strong>Scan / Refresh Agents</strong> to detect installed tools.</p>
              </div>
            ) : (
              agents.map((agent) => {
                const tone = agent.availability === "installed" ? " success" : agent.availability === "detection_error" ? " danger" : "";
                return (
                  <div key={agent.id} className="card agent-row">
                    <div className="agent-info">
                      <div className="agent-title">
                        <span className="agent-name truncate">{agent.name}</span>
                        <span className={`chip${tone}`}>{agent.availability.replace("_", " ")}</span>
                        <span className="chip">{agent.kind} · {agent.detection_method}</span>
                      </div>
                      <div className="agent-meta mono">
                        Executable: {agent.executable} {agent.resolved_path && agent.resolved_path !== agent.executable ? `(${agent.resolved_path})` : ""}
                      </div>
                      {agent.version && <div className="agent-meta">Version: {agent.version}</div>}
                      {agent.status_message && <div className="agent-meta error">{agent.status_message}</div>}
                    </div>
                    {agent.kind === "custom" && (
                      <button
                        type="button"
                        className="danger-button small"
                        onClick={() => void handleRemove(agent.id)}
                        title="Remove this custom agent registration"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
