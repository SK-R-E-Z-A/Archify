import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { AvailabilityCheck, ProviderStatus } from "../types";
import { describeError, isLocalEndpointUrl, parseList } from "../lib/task";
import { Icon } from "../components/Icon";
import "./settings.css";

// Provider Configuration Modal
export function ProviderConfigModal({
  isOpen,
  onClose,
  providerStatus,
  onSaved,
}: {
  isOpen: boolean;
  onClose: () => void;
  providerStatus: ProviderStatus | null;
  onSaved: (status: ProviderStatus) => void;
}) {
  const [plannerType, setPlannerType] = useState(
    providerStatus?.planner_type ?? "test",
  );
  const [executorType, setExecutorType] = useState(
    providerStatus?.executor_type ?? "test",
  );
  const [cloudEndpoint, setCloudEndpoint] = useState(
    providerStatus?.cloud_endpoint ?? "",
  );
  const [cloudModel, setCloudModel] = useState(
    providerStatus?.model_name === "default"
      ? ""
      : (providerStatus?.model_name ?? ""),
  );
  const [apiKey, setApiKey] = useState("");
  const [cliExecutable, setCliExecutable] = useState(
    providerStatus?.cli_executable === "none"
      ? ""
      : (providerStatus?.cli_executable ?? ""),
  );
  const [cliArgs, setCliArgs] = useState("");
  const [verificationCmd, setVerificationCmd] = useState("");
  const [ignoredDirs, setIgnoredDirs] = useState("");
  const [maxIterations, setMaxIterations] = useState(
    providerStatus?.max_iterations ?? 3,
  );
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cliPresets, setCliPresets] = useState<{ id: string; name: string; default_executable: string }[]>([]);
  const [selectedExecutorPreset, setSelectedExecutorPreset] = useState<{ id: string; name: string; default_executable: string } | null>(null);

  useEffect(() => {
    if (providerStatus) {
      setPlannerType(providerStatus.planner_type);
      setExecutorType(providerStatus.executor_type);
      setCloudEndpoint(providerStatus.cloud_endpoint ?? "");
      setCloudModel(
        providerStatus.model_name === "default" ? "" : providerStatus.model_name,
      );
      setCliExecutable(
        providerStatus.cli_executable === "none"
          ? ""
          : providerStatus.cli_executable,
      );
      setCliArgs((providerStatus.cli_args ?? []).join(", "));
      setVerificationCmd(providerStatus.verification_command ?? "");
      setIgnoredDirs((providerStatus.ignored_dirs ?? []).join(", "));
      setMaxIterations(providerStatus.max_iterations);
    }
    // Fetch presets from backend
    invoke<{ id: string; name: string; default_executable: string }[]>("list_cli_agent_presets")
      .then(setCliPresets)
      .catch(() => setCliPresets([]));
  }, [providerStatus]);

  if (!isOpen) return null;

  async function handleSave() {
    setError(null);

    // Mirror the backend's hard requirements with immediate, actionable feedback.
    if (plannerType === "cloud_http" && !cloudEndpoint.trim()) {
      setError(
        "Cloud HTTP planner requires an endpoint URL. For a local model use a URL such as http://127.0.0.1:11434/v1.",
      );
      return;
    }
    if (executorType === "process_cli" && !cliExecutable.trim()) {
      setError(
        "Process CLI executor requires a CLI executable (a command on PATH or a full file path).",
      );
      return;
    }

    setIsSaving(true);
    try {
      const status = await invoke<ProviderStatus>("configure_providers", {
        config: {
          planner_type: plannerType,
          executor_type: executorType,
          // Empty strings intentionally clear optional settings; null means
          // "leave unchanged" and is reserved for the secret API key.
          cloud_endpoint: cloudEndpoint.trim(),
          cloud_model: cloudModel.trim(),
          api_key: apiKey.trim() || null,
          cli_executable: cliExecutable.trim(),
          cli_args: parseList(cliArgs),
          verification_command: verificationCmd.trim(),
          ignored_dirs: parseList(ignoredDirs),
          max_iterations: Math.max(1, Math.min(10, maxIterations)),
        },
      });
      onSaved(status);
      setApiKey("");
      onClose();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="config-modal-backdrop" onClick={onClose}>
      <div className="config-modal" onClick={(e) => e.stopPropagation()}>
        <div className="config-modal-header">
          <h2>Provider Configuration</h2>
          <button
            className="icon-button small"
            onClick={onClose}
            title="Close"
            aria-label="Close provider configuration"
          >
            <Icon name="x" />
          </button>
        </div>

        <div className="config-modal-body">
          {providerStatus && (
            <div className="settings-inline">
              {providerStatus.is_test_mode && (
                <span className="chip warning">TEST MODE</span>
              )}
              {!providerStatus.is_test_mode && (
                <span className="chip">PRODUCTION MODE</span>
              )}
            </div>
          )}

          <div className="config-form-row">
            <label>Planner Type</label>
            <div className="settings-radio-group">
              <label>
                <input
                  type="radio"
                  name="planner_type"
                  value="test"
                  checked={plannerType === "test"}
                  onChange={() => setPlannerType("test")}
                />
                Test (default simulator)
              </label>
              <label>
                <input
                  type="radio"
                  name="planner_type"
                  value="cloud_http"
                  checked={plannerType === "cloud_http"}
                  onChange={() => setPlannerType("cloud_http")}
                />
                Cloud HTTP (OpenAI-compatible)
              </label>
            </div>
          </div>

          <div className="config-form-row">
            <label>Executor Type</label>
            <div className="settings-radio-group">
              <label>
                <input
                  type="radio"
                  name="executor_type"
                  value="test"
                  checked={executorType === "test"}
                  onChange={() => setExecutorType("test")}
                />
                Test (default simulator)
              </label>
              <label>
                <input
                  type="radio"
                  name="executor_type"
                  value="process_cli"
                  checked={executorType === "process_cli"}
                  onChange={() => setExecutorType("process_cli")}
                />
                Process CLI
              </label>
            </div>
          </div>

          {cliPresets.length > 0 && (
            <>
              <div className="config-form-row">
                <label>Executor Preset</label>
                <select
                  value={selectedExecutorPreset?.id ?? ""}
                  onChange={(e) => {
                    const id = e.target.value;
                    const preset = cliPresets.find((p) => p.id === id);
                    if (preset) {
                      setSelectedExecutorPreset(preset);
                      setCliExecutable(preset.default_executable);
                    }
                  }}
                  className="config-input"
                >
                  <option value="">None</option>
                  {cliPresets.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.name}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {executorType === "process_cli" && (
            <>
              <div className="config-form-row">
                <label>CLI Executable</label>
                <div className="settings-inline">
                  <input
                    type="text"
                    className="config-input"
                    placeholder="/path/to/coding-agent"
                    value={cliExecutable}
                    onChange={(e) => setCliExecutable(e.target.value)}
                  />
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      void invoke<AvailabilityCheck>("check_cli_availability", {
                        executable: cliExecutable.trim(),
                      }).then((result) => {
                        if (result.ok) {
                          setError(null);
                          setNotice(`Available: ${result.path}`);
                          setTimeout(() => setNotice(null), 3000);
                        } else {
                          setNotice(null);
                          setError(result.error || "Executable not found");
                        }
                      }).catch((e) => setError(describeError(e)));
                    }}
                  >
                    Check availability
                  </button>
                </div>
                <div className="config-hint">
                  The program must exist on PATH or be an absolute file path.
                  Arguments belong in the next field, not here.
                </div>
              </div>

              <div className="config-form-row">
                <label>CLI Args (comma-separated)</label>
                <input
                  type="text"
                  className="config-input"
                  placeholder="--mode edit, --max-tokens, 4000"
                  value={cliArgs}
                  onChange={(e) => setCliArgs(e.target.value)}
                />
                <div className="config-hint">
                  Each comma-separated entry becomes one argument; arguments with
                  spaces are passed as a single value.
                </div>
              </div>
            </>
          )}

          {plannerType === "cloud_http" && (
            <>
              <div className="config-form-row">
                <label>Endpoint URL</label>
                <input
                  type="text"
                  className="config-input"
                  placeholder="https://api.openai.com/v1"
                  value={cloudEndpoint}
                  onChange={(e) => setCloudEndpoint(e.target.value)}
                />
                <div className="config-hint">
                  Local OpenAI-compatible servers (Ollama, LM Studio) need no API
                  key; use a loopback URL such as http://127.0.0.1:11434/v1.
                </div>
              </div>

              <div className="config-form-row">
                <label>Model Name</label>
                <input
                  type="text"
                  className="config-input"
                  placeholder="gpt-4o-mini"
                  value={cloudModel}
                  onChange={(e) => setCloudModel(e.target.value)}
                />
              </div>

              <div className="config-form-row">
                <label>API Key</label>
                <input
                  type="password"
                  className="config-input"
                  placeholder={
                    providerStatus?.has_api_key
                      ? "Key already configured — leave blank to keep it"
                      : "Enter API key"
                  }
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                />
                <div className="config-hint">
                  Kept in memory only and never written to disk. After a restart,
                  re-enter it or use PLANNER_API_KEY / OPENAI_API_KEY /
                  GEMINI_API_KEY.
                </div>
                {cloudEndpoint.trim() &&
                  !isLocalEndpointUrl(cloudEndpoint) &&
                  !providerStatus?.has_api_key &&
                  !apiKey.trim() && (
                    <div className="config-warning">
                      No API key is configured. Requests to a remote endpoint will
                      fail until you enter a key or set one of the environment
                      variables above.
                    </div>
                  )}
              </div>
            </>
          )}

          {executorType === "process_cli" && (
            <>
              <div className="config-form-row">
                <label>CLI Executable</label>
                <input
                  type="text"
                  className="config-input"
                  placeholder="/path/to/coding-agent"
                  value={cliExecutable}
                  onChange={(e) => setCliExecutable(e.target.value)}
                />
                <div className="config-hint">
                  The program must exist on PATH or be an absolute file path.
                  Arguments belong in the next field, not here.
                </div>
              </div>

              <div className="config-form-row">
                <label>CLI Args (comma-separated)</label>
                <input
                  type="text"
                  className="config-input"
                  placeholder="--mode edit, --max-tokens, 4000"
                  value={cliArgs}
                  onChange={(e) => setCliArgs(e.target.value)}
                />
                <div className="config-hint">
                  Each comma-separated entry becomes one argument; arguments with
                  spaces are passed as a single value.
                </div>
              </div>
            </>
          )}

          <div className="config-form-row">
            <label>Verification Command</label>
            <input
              type="text"
              className="config-input"
              placeholder="cargo test (or left blank)"
              value={verificationCmd}
              onChange={(e) => setVerificationCmd(e.target.value)}
            />
          </div>

          <div className="config-form-row">
            <label>Ignored Directories (comma-separated)</label>
            <input
              type="text"
              className="config-input"
              placeholder="node_modules, target, dist"
              value={ignoredDirs}
              onChange={(e) => setIgnoredDirs(e.target.value)}
            />
          </div>

          <div className="config-form-row">
            <label>Max Iterations</label>
            <input
              type="number"
              className="config-input"
              min={1}
              max={10}
              value={maxIterations}
              onChange={(e) =>
                setMaxIterations(
                  Math.max(1, Math.min(10, parseInt(e.target.value) || 3)),
                )
              }
            />
          </div>

          {notice && <div className="inline-success" role="status">{notice}</div>}
          {error && (
            <div className="inline-error" role="alert">{error}</div>
          )}
        </div>

        <div className="config-modal-footer">
          <button className="secondary-button" onClick={onClose} disabled={isSaving}>
            Cancel
          </button>
          <button
            className="primary-button"
            onClick={handleSave}
            disabled={isSaving}
            aria-busy={isSaving}
          >
            {isSaving && <span className="spinner" aria-hidden="true" />}
            {isSaving ? "Saving..." : "Save Configuration"}
          </button>
        </div>
      </div>
    </div>
  );
}
