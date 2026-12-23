import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Icon } from "../components/Icon";
import "./features.css";

type SkillSource = "managed" | "imported" | "discovered";

type SkillValidationIssue = {
  skill_id: string | null;
  level: string;
  message: string;
};

type SkillRecord = {
  id: string;
  name: string;
  description: string;
  category: string;
  supported_agents: string[];
  tags: string[];
  enabled: boolean;
  source: SkillSource;
  managed: boolean;
  content: string;
  raw_frontmatter: string;
  source_path: string | null;
  directory: string | null;
  created_at: string;
  updated_at: string;
  read_error: string | null;
  validation_issues: SkillValidationIssue[];
};

type AppliedSkillBlock = {
  refs: { id: string; name: string; category: string; source: string }[];
  text: string;
  warnings: string[];
  truncated: boolean;
};

type Props = {
  projectRoot?: string | null;
  onClose?: () => void;
};

type SkillForm = {
  name: string;
  description: string;
  category: string;
  supported_agents: string;
  tags: string;
  enabled: boolean;
  content: string;
};

const EMPTY_FORM: SkillForm = {
  name: "",
  description: "",
  category: "",
  supported_agents: "",
  tags: "",
  enabled: true,
  content: "",
};

const AGENT_OPTIONS = [
  "planner",
  "executor",
  "reviewer",
  "claude",
  "codex",
  "aider",
  "gemini",
  "opencode",
  "cursor-agent",
  "custom",
];

function errMsg(e: unknown): string {
  if (typeof e === "string") return e;
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  try {
    return JSON.stringify(e);
  } catch {
    return String(e);
  }
}

function splitList(value: string): string[] {
  return value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

// A save error that names a field is shown under that field; anything else above the form actions.
type FormField = "name" | "description" | "content" | "form";
const FIELD_HINTS: [string, FormField][] = [
  ["description", "description"],
  ["name", "name"],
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

const SOURCE_CHIP: Record<SkillSource, string> = {
  managed: "chip",
  imported: "chip",
  discovered: "chip",
};

const DISCOVERED_NOTICE =
  "Discovered skills are read-only references. Import one to edit and enable it in Archify.";

function issueCount(record: SkillRecord, level: string): number {
  return record.validation_issues.filter((i) => i.level === level).length;
}

export default function SkillManager({ projectRoot, onClose }: Props) {
  const [items, setItems] = useState<SkillRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState<SkillForm>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [importPath, setImportPath] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedForPreview, setSelectedForPreview] = useState<string[]>([]);
  const [previewAgent, setPreviewAgent] = useState("planner");
  const [preview, setPreview] = useState<AppliedSkillBlock | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "enabled" | "disabled">("all");
  const [formError, setFormError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const uid = useId();
  const errorField = formError ? fieldOf(formError) : null;

  const selected = useMemo(
    () => items.find((i) => i.id === selectedId) ?? null,
    [items, selectedId],
  );

  const visibleItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === "enabled" && !item.enabled) return false;
      if (filter === "disabled" && item.enabled) return false;
      if (!term) return true;
      return (
        item.name.toLowerCase().includes(term) ||
        item.description.toLowerCase().includes(term) ||
        item.category.toLowerCase().includes(term) ||
        item.tags.some((tag) => tag.includes(term))
      );
    });
  }, [items, search, filter]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await invoke<SkillRecord[]>("list_skills", {
        projectRoot: projectRoot ?? null,
      });
      setItems(list);
      setSelectedForPreview((current) =>
        current.filter((id) => list.some((item) => item.id === id && item.managed)),
      );
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [projectRoot]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  function startCreate() {
    setEditingId(null);
    setSelectedId(null);
    setForm(EMPTY_FORM);
    setPreview(null);
    setNotice(null);
    setError(null);
    setFormError(null);
  }

  function startEdit(record: SkillRecord) {
    if (!record.managed) {
      setNotice(DISCOVERED_NOTICE);
      return;
    }
    setEditingId(record.id);
    setSelectedId(record.id);
    setForm({
      name: record.name,
      description: record.description,
      category: record.category,
      supported_agents: record.supported_agents.join(", "),
      tags: record.tags.join(", "),
      enabled: record.enabled,
      content: record.content,
    });
    setPreview(null);
    setNotice(null);
    setError(null);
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
        name: form.name,
        description: form.description,
        category: form.category,
        supported_agents: splitList(form.supported_agents),
        tags: splitList(form.tags),
        enabled: form.enabled,
        content: form.content,
      };
      const saved = await invoke<SkillRecord>("upsert_skill", { input: payload });
      setNotice(editingId ? "Skill updated and saved to the library." : "Skill created.");
      setEditingId(saved.id);
      setSelectedId(saved.id);
      setForm({
        name: saved.name,
        description: saved.description,
        category: saved.category,
        supported_agents: saved.supported_agents.join(", "),
        tags: saved.tags.join(", "),
        enabled: saved.enabled,
        content: saved.content,
      });
      await refresh();
    } catch (e) {
      setFormError(errMsg(e));
    } finally {
      setSaving(false);
    }
  }

  async function toggleEnabled(record: SkillRecord) {
    if (!record.managed) return;
    setError(null);
    try {
      await invoke<SkillRecord>("set_skill_enabled", {
        id: record.id,
        enabled: !record.enabled,
      });
      await refresh();
    } catch (e) {
      setError(errMsg(e));
    }
  }

  async function doDelete(id: string) {
    setError(null);
    try {
      await invoke("delete_skill", { id });
      setConfirmDeleteId(null);
      setSelectedForPreview((current) => current.filter((item) => item !== id));
      if (selectedId === id) setSelectedId(null);
      if (editingId === id) {
        setEditingId(null);
        setForm(EMPTY_FORM);
      }
      setNotice("Skill deleted.");
      await refresh();
    } catch (e) {
      setError(errMsg(e));
    }
  }

  async function doImport(path?: string) {
    const sourcePath = (path ?? importPath).trim();
    if (!sourcePath) {
      setImportError("Enter a path to a SKILL.md file or a skill directory to import.");
      return;
    }
    setImporting(true);
    setError(null);
    setImportError(null);
    setNotice(null);
    try {
      const imported = await invoke<SkillRecord>("import_skill", { sourcePath });
      setImportPath("");
      setNotice(`Imported '${imported.name}' into the skill library.`);
      setSelectedId(imported.id);
      setEditingId(null);
      await refresh();
    } catch (e) {
      setImportError(errMsg(e));
    } finally {
      setImporting(false);
    }
  }

  async function runPreview() {
    setError(null);
    try {
      const block = await invoke<AppliedSkillBlock>("preview_skill_application", {
        skillIds: selectedForPreview,
        agentKind: previewAgent,
      });
      setPreview(block);
    } catch (e) {
      setError(errMsg(e));
    }
  }

  function togglePreviewSelection(id: string) {
    setSelectedForPreview((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  const activePreviewCount = selectedForPreview.length;

  const id = (name: string) => `${uid}-${name}`;

  return (
    <div className="fm">
      <header className="config-modal-header fm-header">
        <div className="fm-heading">
          <h2>Skills Manager</h2>
          <p className="muted-note">
            Skills are reusable, task-specific procedures stored as SKILL.md files (Agent Skills
            format). They are separate from instructions and are never applied unless explicitly
            selected for a task.
          </p>
        </div>
        <div className="fm-header-actions">
          <button type="button" className="secondary-button small" onClick={startCreate}>
            <Icon name="plus" />
            New Skill
          </button>
          <button
            type="button"
            className="ghost-button small"
            onClick={() => void refresh()}
            disabled={loading}
            aria-busy={loading || undefined}
          >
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
        {notice && (
          <p className={notice === DISCOVERED_NOTICE ? "fm-info" : "inline-success"} role="status">
            {notice}
          </p>
        )}

        <div className="fm-toolbar">
          <div className="fm-toolbar-row">
            <div className="fm-search">
              <Icon name="search" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, description, category, tag"
                aria-label="Search skills"
              />
            </div>
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as typeof filter)}
              aria-label="Filter skills"
            >
              <option value="all">all skills</option>
              <option value="enabled">enabled only</option>
              <option value="disabled">disabled only</option>
            </select>
            <span className="fm-count">
              {visibleItems.length} of {items.length}
              {projectRoot ? " · includes project discoveries" : " · open a project to discover skills"}
            </span>
          </div>
        </div>

        <div className="fm-toolbar">
          <div className="fm-toolbar-row">
            <label htmlFor={id("import")}>Import existing skill</label>
            <input
              id={id("import")}
              value={importPath}
              onChange={(e) => setImportPath(e.target.value)}
              placeholder="Path to a SKILL.md or skill directory"
              aria-invalid={importError ? true : undefined}
            />
            <button
              type="button"
              className="secondary-button small"
              onClick={() => void doImport()}
              disabled={importing}
              aria-busy={importing || undefined}
            >
              {importing && <span className="spinner" aria-hidden="true" />}
              {importing ? "Importing…" : "Import"}
            </button>
          </div>
          {importError && <FieldError message={importError} />}
        </div>

        <div className="fm-layout">
          <section className="fm-list-pane" aria-label="Skills">
            {loading && items.length === 0 ? (
              <div className="fm-list" aria-label="Loading skills">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="skeleton fm-skeleton" />
                ))}
              </div>
            ) : !loading && visibleItems.length === 0 ? (
              <div className="empty-state fm-empty">
                <span className="empty-state-icon">
                  <Icon name="layers" />
                </span>
                <h3>{items.length === 0 ? "No skills yet" : "No matching skills"}</h3>
                <p>
                  {items.length === 0
                    ? "No skills yet. Create a procedure or import an existing SKILL.md."
                    : "No skills match this search/filter."}
                </p>
                {projectRoot ? (
                  <p className="muted-note">
                    Project skills in <code>.agents/skills</code> and <code>.claude/skills</code> appear
                    here as read-only discoveries.
                  </p>
                ) : null}
              </div>
            ) : (
              <ul className="fm-list">
                {visibleItems.map((record) => {
                  const errors = issueCount(record, "error");
                  const warnings = issueCount(record, "warning");
                  const isSelected = selectedId === record.id;
                  return (
                    <li
                      key={record.id}
                      className={`fm-row${isSelected ? " selected" : ""}${record.enabled ? "" : " is-disabled"}`}
                    >
                      <div className="fm-row-top">
                        <button
                          type="button"
                          className="fm-row-main"
                          aria-current={isSelected || undefined}
                          onClick={() => {
                            setSelectedId(record.id);
                            setPreview(null);
                          }}
                        >
                          <span className="fm-row-title">
                            <span className="fm-row-name">{record.name}</span>
                            <span className={SOURCE_CHIP[record.source]}>{record.source}</span>
                            {!record.enabled && <span className="chip">Disabled</span>}
                          </span>
                          <span className="fm-row-meta">
                            {record.category || "uncategorized"} ·{" "}
                            {record.enabled ? "enabled" : "disabled"}
                            {record.supported_agents.length
                              ? ` · ${record.supported_agents.join(", ")}`
                              : " · all agents"}
                          </span>
                          {record.description ? (
                            <span className="fm-row-desc">{record.description}</span>
                          ) : null}
                          {errors || warnings ? (
                            <span className="fm-row-flags">
                              {errors ? <span className="chip danger">{errors} error(s)</span> : null}
                              {warnings ? <span className="chip warning">{warnings} warning(s)</span> : null}
                            </span>
                          ) : null}
                        </button>
                        {record.managed ? (
                          <input
                            type="checkbox"
                            title="Select for application preview"
                            aria-label={`Select ${record.name} for application preview`}
                            checked={selectedForPreview.includes(record.id)}
                            onChange={() => togglePreviewSelection(record.id)}
                          />
                        ) : null}
                      </div>
                      <div className="fm-row-actions">
                        <button type="button" className="ghost-button small" onClick={() => startEdit(record)}>
                          {record.managed ? "Edit" : "Import to edit"}
                        </button>
                        {record.managed ? (
                          <button
                            type="button"
                            className="secondary-button small"
                            onClick={() => void toggleEnabled(record)}
                          >
                            {record.enabled ? "Disable" : "Enable"}
                          </button>
                        ) : null}
                        {record.managed ? (
                          <button
                            type="button"
                            className="danger-button small"
                            onClick={() => setConfirmDeleteId(record.id)}
                          >
                            Delete
                          </button>
                        ) : null}
                        {!record.managed && record.source_path ? (
                          <button
                            type="button"
                            className="secondary-button small"
                            onClick={() => void doImport(record.directory ?? record.source_path ?? "")}
                            disabled={importing}
                          >
                            Import
                          </button>
                        ) : null}
                      </div>
                      {confirmDeleteId === record.id && (
                        <div className="fm-confirm" role="alertdialog" aria-label={`Delete ${record.name}`}>
                          <span>Delete this skill and its managed SKILL.md directory?</span>
                          <div className="fm-confirm-actions">
                            <button
                              type="button"
                              className="secondary-button small"
                              onClick={() => setConfirmDeleteId(null)}
                              autoFocus
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              className="danger-button small"
                              onClick={() => void doDelete(record.id)}
                            >
                              Confirm Delete
                            </button>
                          </div>
                        </div>
                      )}
                      {record.read_error && <p className="fm-row-error">{record.read_error}</p>}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <div className="fm-detail">
            <section className="card fm-section" aria-labelledby={id("form")}>
              <div className="fm-section-head">
                <h3 id={id("form")}>{editingId ? "Edit Skill" : "Create Skill"}</h3>
              </div>
              <div className="fm-form">
                <div className="form-row">
                  <label htmlFor={id("name")}>Name</label>
                  <input
                    id={id("name")}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. tdd"
                    aria-invalid={errorField === "name" || undefined}
                  />
                  {errorField === "name" ? (
                    <FieldError message={formError!} />
                  ) : (
                    <span className="config-hint">Lowercase letters, numbers, -, _ and .</span>
                  )}
                </div>
                <div className="form-row">
                  <label htmlFor={id("description")}>Description</label>
                  <textarea
                    id={id("description")}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    rows={2}
                    aria-invalid={errorField === "description" || undefined}
                  />
                  {errorField === "description" ? (
                    <FieldError message={formError!} />
                  ) : (
                    <span className="config-hint">When should an agent use this?</span>
                  )}
                </div>
                <div className="fm-grid-2">
                  <div className="form-row">
                    <label htmlFor={id("category")}>Category</label>
                    <input
                      id={id("category")}
                      value={form.category}
                      onChange={(e) => setForm({ ...form, category: e.target.value })}
                      placeholder="engineering"
                    />
                  </div>
                  <div className="form-row">
                    <label htmlFor={id("tags")}>Tags</label>
                    <input
                      id={id("tags")}
                      value={form.tags}
                      onChange={(e) => setForm({ ...form, tags: e.target.value })}
                      placeholder="testing, workflow"
                    />
                    <span className="config-hint">Comma-separated.</span>
                  </div>
                </div>
                <div className="form-row">
                  <label htmlFor={id("agents")}>Supported agents</label>
                  <input
                    id={id("agents")}
                    value={form.supported_agents}
                    onChange={(e) => setForm({ ...form, supported_agents: e.target.value })}
                    placeholder={AGENT_OPTIONS.join(", ")}
                  />
                  <span className="config-hint">Comma-separated; empty applies to all agents.</span>
                </div>
                <label className="fm-switch">
                  <input
                    type="checkbox"
                    className="switch"
                    checked={form.enabled}
                    onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                  />
                  Enabled
                </label>
                <div className="form-row">
                  <label htmlFor={id("content")}>Procedure / Markdown body</label>
                  <textarea
                    id={id("content")}
                    className="fm-code"
                    value={form.content}
                    onChange={(e) => setForm({ ...form, content: e.target.value })}
                    rows={12}
                    placeholder={"# Procedure\n\n1. Inspect the code.\n2. Make the change.\n3. Verify."}
                    aria-invalid={errorField === "content" || undefined}
                  />
                  {errorField === "content" && <FieldError message={formError!} />}
                </div>
                {errorField === "form" && <FieldError message={formError!} />}
                <div className="fm-form-actions">
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => void save()}
                    disabled={saving}
                    aria-busy={saving || undefined}
                  >
                    {saving && <span className="spinner" aria-hidden="true" />}
                    {saving ? "Saving…" : editingId ? "Save Changes" : "Create"}
                  </button>
                  <button
                    type="button"
                    className="ghost-button"
                    onClick={() => {
                      setEditingId(null);
                      setForm(EMPTY_FORM);
                      setFormError(null);
                    }}
                  >
                    Clear
                  </button>
                </div>
              </div>
            </section>

            <section className="card fm-section" aria-labelledby={id("skill-preview")}>
              <div className="fm-section-head">
                <h3 id={id("skill-preview")}>Skill Preview</h3>
              </div>
              {selected ? (
                <>
                  <div className="fm-section-head">
                    <div className="fm-section-title">
                      <strong className="fm-row-name">{selected.name}</strong>
                      <span className={SOURCE_CHIP[selected.source]}>{selected.source}</span>
                      <span className="fm-meta-line">{selected.category || "uncategorized"}</span>
                    </div>
                    <div className="fm-controls">
                      {selected.managed ? (
                        <button type="button" className="ghost-button small" onClick={() => startEdit(selected)}>
                          Edit
                        </button>
                      ) : null}
                      {!selected.managed && selected.source_path ? (
                        <button
                          type="button"
                          className="secondary-button small"
                          onClick={() => void doImport(selected.directory ?? selected.source_path ?? "")}
                        >
                          Import into library
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <p className="fm-desc">{selected.description || "(no description)"}</p>
                  <p className="fm-meta-line">
                    agents: {selected.supported_agents.join(", ") || "all"}
                    {selected.tags.length ? ` · tags: ${selected.tags.join(", ")}` : ""}
                  </p>
                  {selected.directory ? (
                    <p className="fm-meta-line mono">directory: {selected.directory}</p>
                  ) : null}
                  {selected.validation_issues.length ? (
                    <ul className="fm-issues">
                      {selected.validation_issues.map((issue, index) => (
                        <li
                          key={`${issue.level}-${index}`}
                          className={issue.level === "error" ? "inline-error" : "config-warning"}
                        >
                          {issue.level}: {issue.message}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <pre className="fm-pre">{selected.content || "(empty procedure)"}</pre>
                </>
              ) : (
                <p className="muted-note">Select a skill to preview its procedure, or edit the form above.</p>
              )}
            </section>

            <section className="card fm-section" aria-labelledby={id("apply-preview")}>
              <div className="fm-section-head">
                <h3 id={id("apply-preview")}>Application Preview (not applied)</h3>
                <div className="fm-controls">
                  <select
                    value={previewAgent}
                    onChange={(e) => setPreviewAgent(e.target.value)}
                    aria-label="Agent to preview"
                  >
                    {AGENT_OPTIONS.map((agent) => (
                      <option key={agent} value={agent}>
                        {agent}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="secondary-button small"
                    onClick={() => void runPreview()}
                    disabled={activePreviewCount === 0}
                  >
                    Preview Selected ({activePreviewCount})
                  </button>
                  {activePreviewCount > 0 ? (
                    <button type="button" className="ghost-button small" onClick={() => setSelectedForPreview([])}>
                      Clear Selection
                    </button>
                  ) : null}
                </div>
              </div>
              <p className="muted-note">
                Skills are selected per task in a future integration. This preview shows exactly what
                would be passed to an agent; it does not modify prompts or start a task.
              </p>
              {activePreviewCount === 0 ? (
                <p className="muted-note">Select one or more managed skills using the checkboxes in the list.</p>
              ) : null}
              {preview ? (
                <>
                  <p className="fm-meta-line">
                    Applied refs: {preview.refs.map((ref) => ref.name).join(", ") || "(none)"}
                    {preview.truncated ? " · truncated" : ""}
                  </p>
                  {preview.warnings.map((warning, index) => (
                    <p key={index} className="config-warning">
                      Warning: {warning}
                    </p>
                  ))}
                  <pre className="fm-pre">{preview.text || "(no skills would be applied)"}</pre>
                </>
              ) : null}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
