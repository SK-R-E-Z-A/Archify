import { useState, useCallback, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { PromptDelivery, RegisteredCodingAgent, ManualAgentInput, DetectionReport } from "../types";
import { describeError, parseList } from "../lib/task";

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
        className="config-modal profiles-modal"
        onClick={(event) => event.stopPropagation()}
        style={{ maxWidth: 860 }}
      >
        <div className="config-modal-header">
          <h2>Coding-Agent Registry</h2>
          <button className="icon-button small" onClick={onClose} title="Close">×</button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16, padding: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: 13, color: "#9aa0ad" }}>
              CLI coding agents execute tasks in your project repositories. Identity is separate from AI provider APIs. Use <code style={{ background: "#21252d", padding: "1px 4px", borderRadius: 4, color: "#73c69c" }}>Scan / Refresh Agents</code> to detect installed tools, or register a custom executable manually.
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="secondary-button"
                disabled={refreshing}
                onClick={() => void handleRefresh()}
              >
                {refreshing ? "Scanning…" : "Scan / Refresh Agents"}
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => setShowAddForm(!showAddForm)}
              >
                {showAddForm ? "Cancel" : "＋ Register Custom Agent"}
              </button>
            </div>
          </div>

          {error && <div style={{ color: "#ff8a8a", fontSize: 13 }}>{error}</div>}
          {successMessage && <div style={{ color: "#73c69c", fontSize: 13 }}>{successMessage}</div>}

          {showAddForm && (
            <form onSubmit={handleRegister} style={{ background: "#1a1d24", padding: 16, borderRadius: 8, display: "flex", flexDirection: "column", gap: 12, border: "1px solid #2f3542" }}>
              <h3 style={{ margin: 0, fontSize: 14, color: "#e3e5ec" }}>Register Custom Coding Agent</h3>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <label style={{ display: "flex", flexDirection: "column", fontSize: 12, gap: 4, color: "#9aa0ad" }}>
                  Display Name
                  <input
                    type="text"
                    value={manualName}
                    onChange={(event) => setManualName(event.target.value)}
                    placeholder="e.g. My Custom Agent"
                    style={{ background: "#21252d", border: "1px solid #2f3542", borderRadius: 4, padding: "6px 8px", color: "#e3e5ec" }}
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", fontSize: 12, gap: 4, color: "#9aa0ad" }}>
                  Executable Path or Command *
                  <input
                    type="text"
                    value={manualExecutable}
                    onChange={(event) => setManualExecutable(event.target.value)}
                    placeholder="e.g. my-agent or C:\tools\agent.exe"
                    style={{ background: "#21252d", border: "1px solid #2f3542", borderRadius: 4, padding: "6px 8px", color: "#e3e5ec" }}
                  />
                </label>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <label style={{ display: "flex", flexDirection: "column", fontSize: 12, gap: 4, color: "#9aa0ad" }}>
                  Default Arguments (comma separated)
                  <input
                    type="text"
                    value={manualArgs}
                    onChange={(event) => setManualArgs(event.target.value)}
                    placeholder="e.g. --run, --non-interactive"
                    style={{ background: "#21252d", border: "1px solid #2f3542", borderRadius: 4, padding: "6px 8px", color: "#e3e5ec" }}
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", fontSize: 12, gap: 4, color: "#9aa0ad" }}>
                  Prompt Delivery
                  <select
                    value={manualPromptDelivery}
                    onChange={(event) => setManualPromptDelivery(event.target.value as PromptDelivery)}
                    style={{ background: "#21252d", border: "1px solid #2f3542", borderRadius: 4, padding: "6px 8px", color: "#e3e5ec" }}
                  >
                    <option value="prefixed_stdin">Prefixed Stdin (-p + stdin)</option>
                    <option value="stdin">Stdin Only</option>
                    <option value="argument">Final Argument</option>
                  </select>
                </label>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="secondary-button" onClick={() => setShowAddForm(false)}>Cancel</button>
                <button type="submit" className="primary-button" disabled={submitting}>
                  {submitting ? "Registering…" : "Save Registration"}
                </button>
              </div>
            </form>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 440, overflowY: "auto" }}>
            {loading ? (
              <div style={{ padding: 24, textAlign: "center", color: "#9aa0ad" }}>Loading registered agents…</div>
            ) : agents.length === 0 ? (
              <div style={{ padding: 24, textAlign: "center", color: "#9aa0ad", background: "#1a1d24", borderRadius: 8 }}>
                No registered coding agents found. Click <code style={{ background: "#21252d", padding: "1px 4px", borderRadius: 4, color: "#73c69c" }}>Scan / Refresh Agents</code> to detect installed tools.
              </div>
            ) : (
              agents.map((agent) => {
                const isInstalled = agent.availability === "installed";
                const badgeColor = isInstalled ? "#73c69c" : agent.availability === "detection_error" ? "#ff8a8a" : "#9aa0ad";
                const badgeBg = isInstalled ? "#173322" : agent.availability === "detection_error" ? "#3a1c1c" : "#232731";
                return (
                  <div
                    key={agent.id}
                    style={{ background: "#1a1d24", border: "1px solid #2f3542", borderRadius: 8, padding: 14, display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}
                  >
                    <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontWeight: 650, color: "#e3e5ec", fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{agent.name}</span>
                        <span style={{ fontSize: 11, padding: "2px 6px", borderRadius: 4, background: badgeBg, color: badgeColor, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {agent.availability.replace("_", " ")}
                        </span>
                        <span style={{ fontSize: 11, color: "#9aa0ad", background: "#21252d", padding: "2px 6px", borderRadius: 4 }}>
                          {agent.kind} · {agent.detection_method}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: "#9aa0ad", fontFamily: "monospace" }}>
                        Executable: {agent.executable} {agent.resolved_path && agent.resolved_path !== agent.executable ? `(${agent.resolved_path})` : ""}
                      </div>
                      {agent.version && (
                        <div style={{ fontSize: 12, color: "#73c69c" }}>Version: {agent.version}</div>
                      )}
                      {agent.status_message && (
                        <div style={{ fontSize: 12, color: "#ff8a8a" }}>{agent.status_message}</div>
                      )}
                    </div>
                    {agent.kind === "custom" && (
                      <button
                        type="button"
                        className="secondary-button"
                        style={{ color: "#ff8a8a", borderColor: "#ff8a8a33" }}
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
