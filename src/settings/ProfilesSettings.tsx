import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { ProviderStatus, PromptDelivery, ProviderConfigInput, ProjectRecord, ProviderProfile, LocalModelPreset } from "../types";
import { describeError, isLocalEndpointUrl, parseList } from "../lib/task";
import { Icon } from "../components/Icon";
import "./settings.css";

export function ProfilesModal({
  isOpen,
  onClose,
  projects,
  profiles,
  onChanged,
}: {
  isOpen: boolean;
  onClose: () => void;
  projects: ProjectRecord[];
  profiles: ProviderProfile[];
  onChanged: () => Promise<void>;
}) {
  const [selectedId, setSelectedId] = useState<string>("");
  const [name, setName] = useState("New profile");
  const [scope, setScope] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [plannerType, setPlannerType] = useState("test");
  const [executorType, setExecutorType] = useState("test");
  const [endpoint, setEndpoint] = useState("");
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [cliExecutable, setCliExecutable] = useState("");
  const [cliArgs, setCliArgs] = useState("");
  const [promptDelivery, setPromptDelivery] =
    useState<PromptDelivery>("prefixed_stdin");
  const [verificationCmd, setVerificationCmd] = useState("");
  const [maxIterations, setMaxIterations] = useState(3);
  const [ignoredDirs, setIgnoredDirs] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [localModels, setLocalModels] = useState<LocalModelPreset[]>([]);
  const [profileHasKey, setProfileHasKey] = useState<boolean | null>(null);
  const [providerTestStatus, setProviderTestStatus] = useState<
    "idle" | "testing" | "success" | "error"
  >("idle");
  const [providerTestMessage, setProviderTestMessage] = useState<string>("");

  useEffect(() => {
    if (!isOpen) return;
    invoke<LocalModelPreset[]>("list_local_model_presets")
      .then(setLocalModels)
      .catch(() => setLocalModels([]));
  }, [isOpen]);

  useEffect(() => {
    setProfileHasKey(null);
    setProviderTestStatus("idle");
    setProviderTestMessage("");
    if (!isOpen || !selectedId) {
      return;
    }
    let disposed = false;
    invoke<ProviderStatus>("get_provider_status_for", { profileId: selectedId })
      .then((status) => {
        if (!disposed) setProfileHasKey(status.has_api_key);
      })
      .catch(() => {
        if (!disposed) setProfileHasKey(null);
      });
    return () => {
      disposed = true;
    };
  }, [isOpen, selectedId, profiles]);

  useEffect(() => {
    if (!isOpen) return;
    const profile = profiles.find((candidate) => candidate.id === selectedId);
    if (!profile) {
      setName("New profile");
      setScope("");
      setIsDefault(false);
      setPlannerType("test");
      setExecutorType("test");
      setEndpoint("");
      setModel("");
      setApiKey("");
      setCliExecutable("");
      setCliArgs("");
      setPromptDelivery("prefixed_stdin");
      setVerificationCmd("");
      setMaxIterations(3);
      setIgnoredDirs("");
      return;
    }
    setName(profile.name);
    setScope(profile.project_id ?? "");
    setIsDefault(profile.is_default);
    setPlannerType(profile.config.planner_type);
    setExecutorType(profile.config.executor_type);
    setEndpoint(profile.config.cloud_endpoint ?? "");
    setModel(profile.config.cloud_model ?? "");
    setApiKey("");
    setCliExecutable(profile.config.cli_executable ?? "");
    setCliArgs((profile.config.cli_args ?? []).join(", "));
    setPromptDelivery(profile.config.prompt_delivery ?? "prefixed_stdin");
    setVerificationCmd(profile.config.verification_command ?? "");
    setMaxIterations(profile.config.max_iterations);
    setIgnoredDirs(profile.config.ignored_dirs.join(", "));
  }, [isOpen, selectedId, profiles]);

  if (!isOpen) return null;

  async function clearSavedCredential() {
    if (!selectedId) return;
    setSaving(true);
    setError(null);
    try {
      await invoke("delete_provider_credential", { profileId: selectedId });
      setApiKey("");
      await onChanged();
      const status = await invoke<ProviderStatus>("get_provider_status_for", {
        profileId: selectedId,
      });
      setProfileHasKey(status.has_api_key);
    } catch (clearError) {
      setError(describeError(clearError));
    } finally {
      setSaving(false);
    }
  }

  async function saveProfile() {
    if (!name.trim()) {
      setError("Give the profile a name.");
      return;
    }
    if (plannerType === "cloud_http" && !endpoint.trim()) {
      setError("Cloud HTTP planner requires an endpoint URL.");
      return;
    }
    if (executorType === "process_cli" && !cliExecutable.trim()) {
      setError("Process CLI executor requires an executable.");
      return;
    }
    setSaving(true);
    setError(null);
    const config: ProviderConfigInput = {
      planner_type: plannerType,
      executor_type: executorType,
      cloud_endpoint: endpoint.trim(),
      cloud_model: model.trim(),
      api_key: apiKey.trim() || null,
      cli_executable: cliExecutable.trim(),
      cli_args: parseList(cliArgs),
      prompt_delivery: promptDelivery,
      verification_command: verificationCmd.trim(),
      max_iterations: Math.max(1, Math.min(10, maxIterations)),
      ignored_dirs: parseList(ignoredDirs),
    };
    try {
      if (selectedId) {
        await invoke("update_provider_profile", {
          profileId: selectedId,
          name: name.trim(),
          isDefault,
          config,
        });
      } else {
        await invoke("create_provider_profile", {
          name: name.trim(),
          projectId: scope || null,
          isDefault,
          config,
        });
      }
      await onChanged();
      setApiKey("");
      setSelectedId("");
    } catch (saveError) {
      setError(describeError(saveError));
    } finally {
      setSaving(false);
    }
  }

  async function deleteProfile() {
    if (!selectedId) return;
    setSaving(true);
    setError(null);
    try {
      await invoke("delete_provider_profile", { profileId: selectedId });
      await onChanged();
      setSelectedId("");
    } catch (deleteError) {
      setError(describeError(deleteError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="config-modal-backdrop" onClick={onClose}>
      <div
        className="config-modal settings-wide"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="config-modal-header">
          <h2>Provider Profiles</h2>
          <button className="icon-button small" onClick={onClose} title="Close" aria-label="Close provider profiles">
            <Icon name="x" />
          </button>
        </div>

        <div className="profiles-body">
          <div className="profiles-nav">
            {profiles.map((profile) => (
              <button
                key={profile.id}
                type="button"
                className="profile-row"
                aria-pressed={selectedId === profile.id}
                onClick={() => setSelectedId(profile.id)}
              >
                <span className="profile-row-name">
                  <span className="truncate">{profile.name}</span>
                  {profile.is_default && <Icon name="star" title="Default profile" />}
                </span>
                <small>
                  {profile.project_id
                    ? projects.find((p) => p.id === profile.project_id)?.name ??
                      "Project"
                    : "All projects"}
                </small>
              </button>
            ))}
            <button
              type="button"
              className="profile-row new"
              aria-pressed={selectedId === ""}
              onClick={() => setSelectedId("")}
            >
              <Icon name="plus" />
              New profile
            </button>
          </div>

          <div className="settings-form">
            <div className="settings-grid">
              <label>
                Name
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <label>
                Scope
                <select
                  value={scope}
                  onChange={(event) => setScope(event.target.value)}
                  disabled={Boolean(selectedId)}
                >
                  <option value="">All projects</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="settings-check">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(event) => setIsDefault(event.target.checked)}
              />
              Default profile for this scope
            </label>

            <div className="settings-grid">
              <label>
                Planner
                <select
                  value={plannerType}
                  onChange={(event) => setPlannerType(event.target.value)}
                >
                  <option value="test">Test (simulated)</option>
                  <option value="cloud_http">Cloud / local HTTP</option>
                </select>
              </label>
              <label>
                Executor
                <select
                  value={executorType}
                  onChange={(event) => setExecutorType(event.target.value)}
                >
                  <option value="test">Test (simulated)</option>
                  <option value="process_cli">CLI coding agent</option>
                </select>
              </label>
            </div>

            <label>
              HTTP endpoint (cloud or local model server)
              <input
                value={endpoint}
                onChange={(event) => setEndpoint(event.target.value)}
                placeholder="http://127.0.0.1:11434/v1"
              />
            </label>
            <div className="settings-grid">
              <label>
                Model
                <input
                  value={model}
                  onChange={(event) => setModel(event.target.value)}
                  placeholder="qwen2.5-coder"
                />
                <select
                  value=""
                  onChange={(event) => {
                    const preset = localModels.find(
                      (candidate) => candidate.id === event.target.value,
                    );
                    if (preset) {
                      setEndpoint(preset.endpoint);
                      if (preset.suggested_models[0]) {
                        setModel(preset.suggested_models[0]);
                      }
                    }
                  }}
                >
                  <option value="">Use a local model preset…</option>
                  {localModels.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                API key (saved securely on this device)
                <input
                  type="password"
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  placeholder="leave blank to keep"
                />
                <span className="config-hint">
                  {endpoint.trim() && !isLocalEndpointUrl(endpoint)
                    ? profileHasKey
                      ? "A key is available for this profile (secure storage or environment). Leave blank to keep it."
                      : profileHasKey === false
                        ? "No key is currently available for this remote endpoint. Enter one to use it."
                        : "Credential availability could not be confirmed. Check secure storage or environment settings."
                    : "Only needed for remote endpoints; local servers can run without a key."}
                </span>
              </label>
              <div className="settings-inline">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={providerTestStatus === "testing" || !endpoint.trim()}
                  aria-busy={providerTestStatus === "testing"}
                  onClick={() => {
                    setProviderTestStatus("testing");
                    setProviderTestMessage("");
                    void invoke<string>("test_provider_connection", {
                      endpoint: endpoint.trim(),
                      model: model.trim(),
                      apiKey: apiKey.trim() || null,
                    })
                      .then((msg) => {
                        setProviderTestStatus("success");
                        setProviderTestMessage(msg);
                      })
                      .catch((e) => {
                        setProviderTestStatus("error");
                        setProviderTestMessage(describeError(e));
                      });
                  }}
                >
                  {providerTestStatus === "testing" && <span className="spinner" aria-hidden="true" />}
                  {providerTestStatus === "testing" ? "Testing…" : "Test connection"}
                </button>
                {providerTestStatus !== "idle" && providerTestMessage && (
                  <span
                    className={providerTestStatus === "success" ? "inline-success" : "inline-error"}
                    role={providerTestStatus === "success" ? "status" : "alert"}
                  >
                    {providerTestMessage}
                  </span>
                )}
              </div>
            </div>

            <div className="settings-grid">
              <label>
                CLI executable
                <input
                  value={cliExecutable}
                  onChange={(event) => setCliExecutable(event.target.value)}
                  placeholder="claude"
                />
              </label>
              <label>
                CLI args (comma separated)
                <input
                  value={cliArgs}
                  onChange={(event) => setCliArgs(event.target.value)}
                />
              </label>
            </div>
            {selectedId && (
              <button
                type="button"
                className="secondary-button"
                disabled={saving}
                onClick={clearSavedCredential}
              >
                Remove saved key
              </button>
            )}

            <div className="settings-grid">
              <label>
                Prompt delivery
                <select
                  value={promptDelivery}
                  onChange={(event) =>
                    setPromptDelivery(event.target.value as PromptDelivery)
                  }
                >
                  <option value="prefixed_stdin">-p + stdin</option>
                  <option value="stdin">stdin only</option>
                  <option value="argument">prompt as argument</option>
                </select>
              </label>
              <label>
                Max iterations
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={maxIterations}
                  onChange={(event) =>
                    setMaxIterations(Number(event.target.value))
                  }
                />
              </label>
            </div>

            <label>
              Verification command
              <input
                value={verificationCmd}
                onChange={(event) => setVerificationCmd(event.target.value)}
                placeholder="cargo test"
              />
            </label>
            <label>
              Ignored directories (comma separated)
              <input
                value={ignoredDirs}
                onChange={(event) => setIgnoredDirs(event.target.value)}
              />
            </label>

            {error && <div className="inline-error" role="alert">{error}</div>}

            <div className="settings-actions">
              <button
                type="button"
                className="primary-button"
                onClick={() => void saveProfile()}
                disabled={saving}
                aria-busy={saving}
              >
                {saving && <span className="spinner" aria-hidden="true" />}
                {saving ? "Saving..." : selectedId ? "Update profile" : "Create profile"}
              </button>
              {selectedId && (
                <button
                  type="button"
                  className="danger-button"
                  onClick={() => void deleteProfile()}
                  disabled={saving}
                >
                  Delete
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
