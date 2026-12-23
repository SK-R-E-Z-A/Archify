import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Icon } from "../components/Icon";
import "./features.css";

type InstructionScope = "global" | "project" | "agent" | "task";
type InstructionFormat = "markdown" | "plain_text" | "discovered_file";

type InstructionRecord = {
  id: string;
  title: string;
  content: string;
  scope: InstructionScope;
  project_root: string | null;
  project_id: string | null;
  task_id: string | null;
  format: InstructionFormat;
  enabled: boolean;
  agent_targets: string[];
  priority: number;
  tags: string[];
  created_at: string;
  updated_at: string;
  source_path: string | null;
  managed: boolean;
  read_error: string | null;
};

type AppliedInstructionBlock = {
  refs: { id: string; title: string; scope: InstructionScope; source: string }[];
  text: string;
  warnings: string[];
  truncated: boolean;
};

type Props = {
  projectRoot?: string | null;
  projectId?: string | null;
  taskId?: string | null;
  onClose?: () => void;
};

function errMsg(e: unknown): string {
  if (typeof e === "string") return e;
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  try { return JSON.stringify(e); } catch { return String(e); }
}

// A save error that names a field is shown under that field; anything else above the form actions.
type FormField = "title" | "content" | "task" | "targets" | "scope" | "form";
const FIELD_HINTS: [string, FormField][] = [
  ["task_id", "task"],
  ["agent_targets", "targets"],
  ["project_root", "scope"],
  ["title", "title"],
  ["content", "content"],
];

function fieldOf(message: string): FormField {
  const lower = message.toLowerCase();
  return FIELD_HINTS.find(([word]) => lower.includes(word))?.[1] ?? "form";
}

function FieldError({ message }: { message: string }) {
  return (
    <p className="inline-error" role="alert">
      <Icon name="alert-circle" />
      <span>Error: {message}</span>
    </p>
  );
}

const DISCOVERED_NOTICE =
  "Discovered files are read-only references. Create a managed instruction to customize behavior.";

const EMPTY_FORM = {
  title: "",
  content: "",
  scope: "global" as InstructionScope,
  enabled: true,
  priority: 0,
  agent_targets: "",
  tags: "",
  format: "markdown" as InstructionFormat,
  task_id: "",
};

export default function InstructionManager({ projectRoot, projectId, taskId, onClose }: Props) {
  const [items, setItems] = useState<InstructionRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [preview, setPreview] = useState<AppliedInstructionBlock | null>(null);
  const [previewAgent, setPreviewAgent] = useState<"planner" | "executor">(
    "planner",
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const uid = useId();
  const errorField = formError ? fieldOf(formError) : null;

  const selected = useMemo(() => items.find((i) => i.id === selectedId) ?? null, [items, selectedId]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await invoke<InstructionRecord[]>("list_instructions", {
        projectRoot: projectRoot ?? null,
        projectId: projectId ?? null,
      });
      setItems(list);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [projectRoot, projectId]);

  useEffect(() => { void refresh(); }, [refresh]);

  function startCreate() {
    setEditingId(null);
    setSelectedId(null);
    setForm({ ...EMPTY_FORM, scope: projectRoot ? "project" : "global", task_id: taskId ?? "" });
    setPreview(null);
    setNotice(null);
    setFormError(null);
  }

  function startEdit(rec: InstructionRecord) {
    if (!rec.managed) { setNotice(DISCOVERED_NOTICE); return; }
    setEditingId(rec.id);
    setSelectedId(rec.id);
    setForm({
      title: rec.title,
      content: rec.content,
      scope: rec.scope,
      enabled: rec.enabled,
      priority: rec.priority,
      agent_targets: rec.agent_targets.join(", "),
      tags: rec.tags.join(", "),
      format: rec.format === "plain_text" ? "plain_text" : "markdown",
      task_id: rec.task_id ?? "",
    });
    setPreview(null);
    setFormError(null);
  }

  async function save() {
    setSaving(true);
    setError(null);
    setFormError(null);
    setNotice(null);
    try {
      const payload = {
        id: editingId,
        title: form.title,
        content: form.content,
        scope: form.scope,
        project_root: form.scope === "project" ? (projectRoot ?? null) : null,
        project_id: form.scope === "project" ? (projectId ?? null) : null,
        task_id: form.scope === "task" ? (form.task_id.trim() || taskId || null) : null,
        format: form.format,
        enabled: form.enabled,
        agent_targets: form.agent_targets.split(",").map((s) => s.trim()).filter(Boolean),
        priority: Number(form.priority) || 0,
        tags: form.tags.split(",").map((s) => s.trim()).filter(Boolean),
      };
      const saved = await invoke<InstructionRecord>("upsert_instruction", { input: payload });
      setNotice(editingId ? "Instruction updated." : "Instruction created.");
      setPreview(null);
      setEditingId(saved.id);
      await refresh();
      setSelectedId(saved.id);
    } catch (e) {
      setFormError(errMsg(e));
    } finally {
      setSaving(false);
    }
  }

  async function toggleEnabled(rec: InstructionRecord) {
    if (!rec.managed) return;
    setError(null);
    try {
      await invoke<InstructionRecord>("set_instruction_enabled", { id: rec.id, enabled: !rec.enabled });
      await refresh();
    } catch (e) { setError(errMsg(e)); }
  }

  async function doDelete(id: string) {
    setError(null);
    try {
      await invoke("delete_instruction", { id });
      setConfirmDeleteId(null);
      if (selectedId === id) setSelectedId(null);
      if (editingId === id) { setEditingId(null); setForm(EMPTY_FORM); }
      setPreview(null);
      setNotice("Instruction deleted.");
      await refresh();
    } catch (e) { setError(errMsg(e)); }
  }

  async function runPreview() {
    setError(null);
    try {
      const block = await invoke<AppliedInstructionBlock>("preview_instruction_application", {
        projectRoot: projectRoot ?? null,
        projectId: projectId ?? null,
        agentKind: previewAgent,
      });
      setPreview(block);
    } catch (e) { setError(errMsg(e)); }
  }


  const id = (name: string) => `${uid}-${name}`;

  return (
    <div className="fm">
      <header className="config-modal-header fm-header">
        <div className="fm-heading">
          <h2 id={id("heading")}>Instruction Manager</h2>
          <p className="muted-note">Managed instructions are stored in app data and applied predictably. Existing CLAUDE.md/AGENTS.md files are discovered read-only and never overwritten.</p>
        </div>
        <div className="fm-header-actions">
          <button type="button" className="secondary-button small" onClick={startCreate}>
            <Icon name="plus" />New
          </button>
          <button type="button" className="ghost-button small" onClick={() => void refresh()} disabled={loading} aria-busy={loading || undefined}>
            {loading ? <span className="spinner" aria-hidden="true" /> : <Icon name="refresh" />}
            {loading ? "Loading…" : "Refresh"}
          </button>
          {onClose && (
            <button type="button" className="icon-button small" onClick={onClose} aria-label="Close" title="Close">
              <Icon name="x" />
            </button>
          )}
        </div>
      </header>

      <div className="fm-body">
        {error && (
          <div className="inline-error" role="alert">
            <Icon name="alert-circle" />
            <span>Error: {error}</span>
          </div>
        )}
        {notice && <p className={notice === DISCOVERED_NOTICE ? "fm-info" : "inline-success"} role="status">{notice}</p>}

        <div className="fm-layout">
          <section className="fm-list-pane" aria-label="Instructions">
            <div className="fm-list-head">
              <span className="eyebrow">Instructions ({items.length})</span>
              <span className="truncate" title={projectRoot ?? undefined}>project: {projectRoot || "none"}</span>
            </div>
            {loading && items.length === 0 ? (
              <div className="fm-list" aria-label="Loading instructions">
                {[0, 1, 2].map((i) => <span key={i} className="skeleton fm-skeleton" />)}
              </div>
            ) : !loading && items.length === 0 ? (
              <div className="empty-state fm-empty">
                <span className="empty-state-icon"><Icon name="book" /></span>
                <h3>No instructions yet</h3>
                <p>Write one in the form. Open a project to list its CLAUDE.md and AGENTS.md files here.</p>
              </div>
            ) : (
              <ul className="fm-list">
                {items.map((r) => (
                  <li key={r.id} className={`fm-row${selectedId === r.id ? " selected" : ""}${r.enabled ? "" : " is-disabled"}`}>
                    <div className="fm-row-top">
                      <button
                        type="button"
                        className="fm-row-main"
                        aria-current={selectedId === r.id || undefined}
                        onClick={() => { setSelectedId(r.id); setPreview(null); if (!r.managed) setNotice(DISCOVERED_NOTICE); }}
                      >
                        <span className="fm-row-title">
                          <span className="fm-row-name">{r.title}</span>
                          {!r.managed && <span className="fm-source">(discovered)</span>}
                          {!r.enabled && <span className="chip">Disabled</span>}
                        </span>
                        <span className="fm-row-meta">{r.scope} · {r.enabled ? "enabled" : "disabled"} · p{r.priority}{r.agent_targets.length ? ` · ${r.agent_targets.join(",")}` : ""}</span>
                      </button>
                    </div>
                    {r.managed && (
                      <div className="fm-row-actions">
                        <button type="button" className="ghost-button small" onClick={() => startEdit(r)}>Edit</button>
                        <button type="button" className="secondary-button small" onClick={() => void toggleEnabled(r)}>{r.enabled ? "Disable" : "Enable"}</button>
                        <button type="button" className="danger-button small" onClick={() => setConfirmDeleteId(r.id)}>Delete</button>
                      </div>
                    )}
                    {confirmDeleteId === r.id && (
                      <div className="fm-confirm" role="alertdialog" aria-label={`Delete ${r.title}`}>
                        <span>Delete this managed instruction?</span>
                        <div className="fm-confirm-actions">
                          <button type="button" className="secondary-button small" onClick={() => setConfirmDeleteId(null)} autoFocus>Cancel</button>
                          <button type="button" className="danger-button small" onClick={() => void doDelete(r.id)}>Confirm Delete</button>
                        </div>
                      </div>
                    )}
                    {r.read_error && <p className="fm-row-error">{r.read_error}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="fm-detail">
            <section className="card fm-section" aria-labelledby={id("form")}>
              <div className="fm-section-head">
                <h3 id={id("form")}>{editingId ? "Edit Managed Instruction" : "Create Managed Instruction"}</h3>
              </div>
              <div className="fm-form">
                <div className="form-row">
                  <label htmlFor={id("title")}>Title</label>
                  <input id={id("title")} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} aria-invalid={errorField === "title" || undefined} />
                  {errorField === "title" && <FieldError message={formError!} />}
                </div>
                <div className="fm-grid-2">
                  <div className="form-row">
                    <label htmlFor={id("scope")}>Scope</label>
                    <select id={id("scope")} value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value as InstructionScope })} aria-invalid={errorField === "scope" || undefined}>
                      <option value="global">global</option>
                      <option value="project" disabled={!projectRoot}>project {projectRoot ? "" : "(open project first)"}</option>
                      <option value="agent">agent</option>
                      <option value="task">task</option>
                    </select>
                    {errorField === "scope" && <FieldError message={formError!} />}
                  </div>
                  <div className="form-row">
                    <label htmlFor={id("format")}>Format</label>
                    <select id={id("format")} value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value as InstructionFormat })}>
                      <option value="markdown">markdown</option>
                      <option value="plain_text">plain_text</option>
                    </select>
                  </div>
                  <div className="form-row">
                    <label htmlFor={id("priority")}>Priority</label>
                    <input id={id("priority")} type="number" value={form.priority} onChange={(e) => setForm({ ...form, priority: Number(e.target.value) })} />
                    <span className="config-hint">Lower applies first.</span>
                  </div>
                  <div className="form-row">
                    <label htmlFor={id("tags")}>Tags</label>
                    <input id={id("tags")} value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
                    <span className="config-hint">Comma-separated.</span>
                  </div>
                </div>
                <div className="form-row">
                  <label htmlFor={id("targets")}>Agent targets</label>
                  <input id={id("targets")} value={form.agent_targets} onChange={(e) => setForm({ ...form, agent_targets: e.target.value })} placeholder="planner, executor, reviewer, claude, codex" aria-invalid={errorField === "targets" || undefined} />
                  {errorField === "targets" ? <FieldError message={formError!} /> : <span className="config-hint">Comma-separated; empty applies to all agents.</span>}
                </div>
                {form.scope === "task" && (
                  <div className="form-row">
                    <label htmlFor={id("task")}>Task ID</label>
                    <input id={id("task")} value={form.task_id} onChange={(e) => setForm({ ...form, task_id: e.target.value })} placeholder="task id" aria-invalid={errorField === "task" || undefined} />
                    {errorField === "task" && <FieldError message={formError!} />}
                  </div>
                )}
                <label className="fm-switch">
                  <input type="checkbox" className="switch" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
                  Enabled
                </label>
                <div className="form-row">
                  <label htmlFor={id("content")}>Content</label>
                  <textarea id={id("content")} className="fm-code" value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} rows={10} aria-invalid={errorField === "content" || undefined} />
                  {errorField === "content" && <FieldError message={formError!} />}
                </div>
                {(errorField === "form" || (errorField === "task" && form.scope !== "task")) && <FieldError message={formError!} />}
                <div className="fm-form-actions">
                  <button type="button" className="primary-button" onClick={() => void save()} disabled={saving} aria-busy={saving || undefined}>
                    {saving && <span className="spinner" aria-hidden="true" />}
                    {saving ? "Saving…" : (editingId ? "Save Changes" : "Create")}
                  </button>
                  <button type="button" className="ghost-button" onClick={startCreate}>Clear</button>
                </div>
              </div>
            </section>

            <section className="card fm-section" aria-labelledby={id("preview")}>
              <div className="fm-section-head">
                <h3 id={id("preview")}>Preview</h3>
                <div className="fm-controls">
                  <select
                    value={previewAgent}
                    onChange={(e) => {
                      setPreviewAgent(e.target.value as "planner" | "executor");
                      setPreview(null);
                    }}
                    title="Agent stage to preview"
                    aria-label="Agent stage to preview"
                  >
                    <option value="planner">planner</option>
                    <option value="executor">executor</option>
                  </select>
                  <button type="button" className="secondary-button small" onClick={() => void runPreview()}>Preview Apply</button>
                </div>
              </div>
              {selected && !preview ? <pre className="fm-pre">{selected.content || "(empty)"}</pre> : null}
              {preview ? (
                <>
                  <p className="fm-meta-line">Applied refs: {preview.refs.map((r) => r.title).join(", ") || "(none)"}{preview.truncated ? " · truncated" : ""}</p>
                  {preview.warnings.map((w, i) => <p key={i} className="config-warning">Warning: {w}</p>)}
                  <pre className="fm-pre">{preview.text || "(no managed instructions would be applied)"}</pre>
                </>
              ) : !selected ? <p className="muted-note">Select an instruction or click Preview Apply.</p> : null}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
