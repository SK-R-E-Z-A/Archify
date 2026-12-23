import { useState, useCallback, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { RESPONSIBILITY_LABELS, ALL_RESPONSIBILITIES } from "../types";
import type { AiResponsibilityId, ModelInfo, ModelPreferences, ModelSelection } from "../types";
import { describeError } from "../lib/task";
import { Icon } from "../components/Icon";
import "./settings.css";

export function ModelPreferencesModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [prefs, setPrefs] = useState<ModelPreferences | null>(null);
  const [savedPrefs, setSavedPrefs] = useState<ModelPreferences | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [selectionPreview, setSelectionPreview] = useState<ModelSelection | null>(null);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const loadSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    setError(null);
    setStatus(null);
    try {
      const [m, p] = await Promise.all([
        invoke<ModelInfo[]>("list_available_models"),
        invoke<ModelPreferences>("get_model_preferences"),
      ]);
      if (seq !== loadSeq.current) return;
      setModels(m);
      setPrefs(p);
      setSavedPrefs(p);
    } catch (e) {
      if (seq !== loadSeq.current) return;
      setError(describeError(e));
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) void load();
  }, [isOpen, load]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    void (async () => {
      try {
        const sel = await invoke<ModelSelection | null>("get_model_selection", {
          taskId: null,
          responsibility: "default",
          providerId: null,
        });
        if (!cancelled) {
          setSelectionPreview(sel);
          setSelectionError(null);
        }
      } catch (e) {
        if (!cancelled) {
          setSelectionPreview(null);
          setSelectionError(describeError(e));
        }
      }
    })();
    return () => { cancelled = true; };
  }, [isOpen, savedPrefs]);

  if (!isOpen) return null;

  const modelById = new Map(models.map((m) => [m.id, m]));
  const availableModels = models.filter((m) => m.available !== false && !m.deprecated);
  const unavailableOrDeprecated = models.filter((m) => m.available === false || m.deprecated);

  const setDefault = (modelId: string) => {
    setStatus(null);
    setPrefs((p) => p ? { ...p, default_model_id: modelId || null } : p);
  };

  const setResp = (resp: AiResponsibilityId, modelId: string, autoSelect: boolean) => {
    setStatus(null);
    setPrefs((p) => {
      if (!p) return p;
      const next = { ...p, responsibility_preferences: { ...(p.responsibility_preferences ?? {}) } };
      next.responsibility_preferences[resp] = { model_id: modelId || null, auto_select: autoSelect };
      return next;
    });
  };

  const save = async () => {
    if (!prefs || saving) return;
    setSaving(true);
    setError(null);
    setStatus(null);
    try {
      const next = await invoke<ModelPreferences>("update_model_preferences", { preferences: prefs });
      setPrefs(next);
      setSavedPrefs(next); // reflect backend-returned values, not frontend-only state
      setStatus("Model preferences saved (backend-confirmed).");
    } catch (e) {
      setError(describeError(e));
    } finally {
      setSaving(false);
    }
  };

  const renderModelOption = (m: ModelInfo) => {
    const flags = [
      m.deprecated ? "deprecated" : null,
      m.available === false ? "unavailable" : null,
    ].filter(Boolean).join(", ");
    return `${m.name} (${m.provider_name})${flags ? ` — ${flags}` : ""}`;
  };

  return (
    <div className="config-modal-backdrop" onClick={onClose}>
      <div className="config-modal settings-wide" onClick={(e) => e.stopPropagation()}>
        <div className="config-modal-header">
          <h2>Model Preferences</h2>
          <div className="settings-header-actions">
            <button className="secondary-button" onClick={() => void load()} disabled={loading || saving} aria-busy={loading}>
              {loading && <span className="spinner" aria-hidden="true" />}
              {loading ? "Loading..." : "Refresh"}
            </button>
            <button className="icon-button small" onClick={onClose} title="Close" aria-label="Close model preferences"><Icon name="x" /></button>
          </div>
        </div>

        <div className="config-modal-body">
          <div className="config-hint">
            Preferences are loaded from and saved to the backend. A selected/default model is a preference only;
            the backend/runtime determines actual execution. Project-level overrides and task-level manual selection
            are shown only where backend commands support them (task override is available for existing tasks via
            backend APIs; new-task preselection is not exposed by the current backend contract).
          </div>

          {error && <div className="inline-error" role="alert">{error}</div>}
          {status && <div className="inline-success" role="status">{status}</div>}
          {loading && !prefs && <p className="muted-note">Loading model preferences from backend…</p>}

          {prefs && (
            <>
              <div className="card model-status">
                <strong>Backend selection preview (default context):</strong>{" "}
                {selectionError
                  ? <span>Unavailable ({selectionError})</span>
                  : selectionPreview
                    ? <>{selectionPreview.model_name} ({selectionPreview.provider_name}) · strategy: {selectionPreview.strategy}{selectionPreview.auto_selected ? " · auto-selected" : ""}</>
                    : <span>No model currently selected by backend for the default context.</span>}
                {savedPrefs?.auto_selection_enabled === false && (
                  <div className="config-warning">Automatic selection is disabled in saved backend preferences.</div>
                )}
              </div>

              <div className="card model-section">
                <h3>Global Default Model</h3>
                <div className="model-fields">
                  <label>
                    Default model
                    <select value={prefs.default_model_id ?? ""} onChange={(e) => setDefault(e.target.value)} disabled={saving || loading}>
                      <option value="">None (use backend/default behavior)</option>
                      {models.map((m) => (
                        <option key={m.id} value={m.id} disabled={m.available === false}>
                          {renderModelOption(m)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Automatic selection
                    <select
                      value={prefs.auto_selection_enabled ? "enabled" : "disabled"}
                      onChange={(e) => { setStatus(null); setPrefs((p) => p ? { ...p, auto_selection_enabled: e.target.value === "enabled" } : p); }}
                      disabled={saving || loading}
                    >
                      <option value="enabled">Enabled</option>
                      <option value="disabled">Disabled</option>
                    </select>
                  </label>
                  <div />
                </div>
                {prefs.default_model_id && modelById.get(prefs.default_model_id)?.deprecated && (
                  <div className="config-warning">The saved default model is marked deprecated by the backend catalog. Select a replacement.</div>
                )}
                {prefs.default_model_id && modelById.get(prefs.default_model_id)?.available === false && (
                  <div className="config-warning">The saved default model is marked unavailable by the backend catalog.</div>
                )}
              </div>

              <div className="card model-section">
                <h3>Responsibility-Specific Preferences</h3>
                {ALL_RESPONSIBILITIES.map((resp) => {
                  const rp = prefs.responsibility_preferences?.[resp];
                  const currentId = rp?.model_id ?? "";
                  const current = currentId ? modelById.get(currentId) : undefined;
                  return (
                    <div key={resp} className="model-fields responsibility">
                      <label>
                        Responsibility
                        <input value={RESPONSIBILITY_LABELS[resp]} readOnly />
                      </label>
                      <label>
                        Preferred model
                        <select
                          value={currentId}
                          onChange={(e) => setResp(resp, e.target.value, rp?.auto_select ?? false)}
                          disabled={saving || loading}
                        >
                          <option value="">None (inherit global/default/auto)</option>
                          {models.map((m) => (
                            <option key={m.id} value={m.id} disabled={m.available === false}>
                              {renderModelOption(m)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Auto-select for this responsibility
                        <select
                          value={rp?.auto_select ? "yes" : "no"}
                          onChange={(e) => setResp(resp, currentId, e.target.value === "yes")}
                          disabled={saving || loading}
                        >
                          <option value="no">No</option>
                          <option value="yes">Yes</option>
                        </select>
                      </label>
                      {(current?.deprecated || current?.available === false) && (
                        <div className="config-warning">
                          {RESPONSIBILITY_LABELS[resp]}: selected model is {current.deprecated ? "deprecated" : "unavailable"}.
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="model-columns">
                <div className="card model-section">
                  <h3>Available Models ({availableModels.length})</h3>
                  {availableModels.length === 0 ? (
                    <p className="muted-note">No available models reported by the backend.</p>
                  ) : (
                    <div className="model-catalog-list">
                      {availableModels.map((m) => (
                        <div key={`${m.provider_id}:${m.id}`} className="model-catalog-row">
                          <div className="model-catalog-name">{m.name} <span className="model-chips"><span className="chip success">available</span></span></div>
                          <div className="model-catalog-meta">
                            id: {m.id} · provider: {m.provider_name} ({m.provider_id})
                            {m.context_window ? ` · ctx: ${m.context_window.toLocaleString()}` : ""}
                            {m.capabilities?.length ? ` · capabilities: ${m.capabilities.join(", ")}` : ""}
                            {m.description ? ` · ${m.description}` : ""}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="card model-section">
                  <h3>Deprecated / Unavailable ({unavailableOrDeprecated.length})</h3>
                  {unavailableOrDeprecated.length === 0 ? (
                    <p className="muted-note">No deprecated or unavailable models reported.</p>
                  ) : (
                    <div className="model-catalog-list">
                      {unavailableOrDeprecated.map((m) => (
                        <div key={`${m.provider_id}:${m.id}`} className="model-catalog-row">
                          <div className="model-catalog-name">
                            {m.name}{" "}
                            <span className="model-chips">
                              {m.deprecated && <span className="chip danger">deprecated</span>}
                              {m.available === false && <span className="chip warning">unavailable</span>}
                            </span>
                          </div>
                          <div className="model-catalog-meta">id: {m.id} · provider: {m.provider_name} ({m.provider_id})</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="config-modal-footer">
          <button className="secondary-button" onClick={onClose} disabled={saving}>Close</button>
          <button className="primary-button" onClick={() => void save()} disabled={saving || loading || !prefs} aria-busy={saving}>
            {saving && <span className="spinner" aria-hidden="true" />}
            {saving ? "Saving..." : "Save Preferences"}
          </button>
        </div>
      </div>
    </div>
  );
}
