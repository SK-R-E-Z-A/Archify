import { useState, useCallback, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { TaskRecord, ProviderStatus, ProjectRecord, ProviderProfile, SessionKind, SessionRecord, CliAgentPreset } from "../../types";
import { describeError, isLocalEndpointUrl } from "../../lib/task";
import { Icon } from "../Icon";

export function SessionsModal({
  isOpen,
  onClose,
  projects,
  profiles,
  cliPresets,
  activeProjectId,
  onChanged,
  onConfigureProviders,
  onTaskCreated,
}: {
  isOpen: boolean;
  onClose: () => void;
  projects: ProjectRecord[];
  profiles: ProviderProfile[];
  cliPresets: CliAgentPreset[];
  activeProjectId: string | null;
  onChanged: () => Promise<void>;
  onConfigureProviders: () => void;
  onTaskCreated: (task: TaskRecord) => void;
}) {
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [kind, setKind] = useState<SessionKind>("prompt");
  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState(activeProjectId ?? "");
  const [profileId, setProfileId] = useState("");
  const [presetId, setPresetId] = useState("claude");
  const [executable, setExecutable] = useState("");
  const [message, setMessage] = useState("");
  const [attachments, setAttachments] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [sending, setSending] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [planningConversation, setPlanningConversation] = useState(false);
  const [sessionProviderStatus, setSessionProviderStatus] =
    useState<ProviderStatus | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await invoke<SessionRecord[]>("list_sessions", {
        projectId: null,
      });
      setSessions(list);
      setSelectedId((current) =>
        current && list.some((session) => session.id === current)
          ? current
          : (list[0]?.id ?? null),
      );
    } catch (loadError) {
      setError(describeError(loadError));
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setProjectId(activeProjectId ?? "");
    void load();
  }, [isOpen, activeProjectId, load]);

  useEffect(() => {
    if (!isOpen) return;
    let disposed = false;
    let unlisten: UnlistenFn | null = null;
    listen<SessionRecord>("session_update", (event) => {
      setSessions((previous) => {
        const next = previous.filter(
          (session) => session.id !== event.payload.id,
        );
        return [event.payload, ...next].sort((a, b) =>
          b.updated_at.localeCompare(a.updated_at),
        );
      });
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    let disposed = false;
    let unlisten: UnlistenFn | null = null;
    listen<{
      session_id: string;
      message_id: string;
      turn_id: string;
      kind: string;
      delta?: string | null;
      content?: string | null;
      error?: string | null;
    }>("session_stream", (event) => {
      const p = event.payload;
      setSessions((previous) =>
        previous.map((session) => {
          if (session.id !== p.session_id) return session;
          const messages = [...session.messages];
          const idx = messages.findIndex((m) => m.id === p.message_id);
          if (p.kind === "started") {
            if (idx === -1) {
              messages.push({
                id: p.message_id,
                role: "assistant",
                content: "",
                created_at: new Date().toISOString(),
                duration_ms: null,
                exit_code: null,
                error: null,
              });
            }
          } else if (p.kind === "delta") {
            const delta = p.delta ?? "";
            if (idx >= 0) {
              messages[idx] = {
                ...messages[idx],
                content: messages[idx].content + delta,
              };
            } else {
              messages.push({
                id: p.message_id,
                role: "assistant",
                content: delta,
                created_at: new Date().toISOString(),
                duration_ms: null,
                exit_code: null,
                error: null,
              });
            }
          } else if (p.kind === "completed") {
            if (idx >= 0) {
              messages[idx] = {
                ...messages[idx],
                content: p.content ?? messages[idx].content,
              };
            }
          } else if (p.kind === "failed" || p.kind === "cancelled") {
            if (idx >= 0) {
              messages[idx] = {
                ...messages[idx],
                content: p.content ?? messages[idx].content,
                error: p.kind === "failed" ? (p.error ?? null) : messages[idx].error,
              };
            }
          }
          const stillBusy =
            p.kind === "started" || p.kind === "delta"
              ? session.busy
              : false;
          return { ...session, messages, busy: stillBusy };
        }),
      );
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [isOpen]);

  const selected =
    sessions.find((session) => session.id === selectedId) ?? null;

  useEffect(() => {
    setSessionProviderStatus(null);
    if (!isOpen || !selected || selected.kind !== "prompt") {
      return;
    }
    let disposed = false;
    invoke<ProviderStatus>("get_session_provider_status", {
      sessionId: selected.id,
    })
      .then((status) => {
        if (!disposed) setSessionProviderStatus(status);
      })
      .catch(() => {
        if (!disposed) setSessionProviderStatus(null);
      });
    return () => {
      disposed = true;
    };
  }, [isOpen, selected]);

  // Keep the "Cancelling…" label only until the backend confirms the turn
  // actually stopped.
  useEffect(() => {
    if (!cancellingId) return;
    const target = sessions.find((session) => session.id === cancellingId);
    if (!target || !target.busy) {
      setCancellingId(null);
    }
  }, [sessions, cancellingId]);

  if (!isOpen) return null;

  const promptNeedsCredential =
    selected?.kind === "prompt" &&
    sessionProviderStatus !== null &&
    Boolean(sessionProviderStatus.cloud_endpoint) &&
    !isLocalEndpointUrl(sessionProviderStatus.cloud_endpoint ?? "") &&
    !sessionProviderStatus.has_api_key;

  const hasUserRequirement =
    selected?.messages.some(
      (entry) =>
        entry.role === "user" &&
        entry.error === null &&
        entry.content.trim().length > 0,
    ) ?? false;
  const canPlanConversation =
    selected?.kind === "prompt" &&
    Boolean(selected.project_id) &&
    hasUserRequirement &&
    !selected.busy;

  async function planConversation() {
    if (!selected || planningConversation) return;
    setPlanningConversation(true);
    setError(null);
    try {
      const created = await invoke<TaskRecord>("start_task_from_session", {
        sessionId: selected.id,
        objective: null,
      });
      onTaskCreated(created);
    } catch (planError) {
      setError(describeError(planError));
    } finally {
      setPlanningConversation(false);
    }
  }

  async function createSession() {
    setCreating(true);
    setError(null);
    try {
      const created = await invoke<SessionRecord>("create_session", {
        options: {
          kind,
          title: title.trim() || null,
          project_id: projectId || null,
          provider_profile_id: profileId || null,
          cli_preset_id: kind === "cli" ? presetId || null : null,
          cli_executable: kind === "cli" ? executable.trim() || null : null,
          cli_args: null,
        },
      });
      setSessions((previous) => [created, ...previous]);
      setSelectedId(created.id);
      setTitle("");
      await onChanged();
    } catch (createError) {
      setError(describeError(createError));
    } finally {
      setCreating(false);
    }
  }

  async function attachFiles() {
    const picked = await open({ multiple: true, directory: false, title: "Attach text files" });
    if (!picked) return;
    const paths = Array.isArray(picked) ? picked : [picked];
    setAttachments((previous) => [...new Set([...previous, ...paths])]);
  }

  async function sendMessage() {
    const text = message.trim();
    if (!selected || !text || sending || selected.busy) return;
    const files = attachments;
    setSending(true);
    setError(null);
    setMessage("");
    setAttachments([]);
    try {
      const updated = await invoke<SessionRecord>("send_session_message", {
        sessionId: selected.id,
        content: text,
        attachments: files.length ? files : null,
      });
      setSessions((previous) =>
        previous.map((session) =>
          session.id === updated.id ? updated : session,
        ),
      );
    } catch (sendError) {
      setError(describeError(sendError));
      setMessage(text);
      setAttachments(files);
      await load();
    } finally {
      setSending(false);
    }
  }

  async function cancelTurn() {
    if (!selected || !selected.busy) return;
    if (selected.kind !== "cli" && selected.kind !== "prompt") return;
    const targetId = selected.id;
    setCancellingId(targetId);
    setError(null);
    try {
      const cmd =
        selected.kind === "cli"
          ? "cancel_cli_session_turn"
          : "cancel_prompt_session_turn";
      await invoke<SessionRecord>(cmd, {
        sessionId: targetId,
      });
    } catch (cancelError) {
      setCancellingId(null);
      setError(describeError(cancelError));
    }
  }

  async function deleteSession(sessionId: string) {
    try {
      await invoke("delete_session", { sessionId });
      setSessions((previous) =>
        previous.filter((session) => session.id !== sessionId),
      );
      if (selectedId === sessionId) setSelectedId(null);
      await onChanged();
    } catch (deleteError) {
      setError(describeError(deleteError));
    }
  }

  return (
    <div className="config-modal-backdrop" onClick={onClose}>
      <div
        className="config-modal sessions-modal"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="config-modal-header">
          <h2>Independent Sessions</h2>
          <button type="button" className="icon-button small" onClick={onClose} title="Close (Esc)" aria-label="Close"><Icon name="x" size={14} /></button>
        </div>

        <div className="sessions-layout">
          <div className="sessions-list">
            {sessions.map((session) => (
              <button
                key={session.id}
                type="button"
                className={`session-item ${
                  selectedId === session.id ? "selected" : ""
                }`}
                onClick={() => setSelectedId(session.id)}
              >
                <span className="session-item-title">
                  {session.kind === "cli" ? "⌘" : "✳"} {session.title}
                </span>
                <small>
                  {session.busy
                    ? "working…"
                    : `${session.messages.length} messages`}
                </small>
              </button>
            ))}
            {sessions.length === 0 && (
              <p className="muted-note">No sessions yet. Create one below.</p>
            )}

            <div className="session-create">
              <div className="form-row">
                <label>
                  Type
                  <select
                    value={kind}
                    onChange={(event) =>
                      setKind(event.target.value as SessionKind)
                    }
                  >
                    <option value="prompt">Prompt AI</option>
                    <option value="cli">CLI coding agent</option>
                  </select>
                </label>
                <label>
                  Project
                  <select
                    value={projectId}
                    onChange={(event) => setProjectId(event.target.value)}
                  >
                    <option value="">No project</option>
                    {projects.map((project) => (
                      <option key={project.id} value={project.id}>
                        {project.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Title
                <input
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Optional title"
                />
              </label>
              {kind === "prompt" ? (
                <label>
                  Provider profile
                  <select
                    value={profileId}
                    onChange={(event) => setProfileId(event.target.value)}
                  >
                    <option value="">Project default</option>
                    {profiles.map((profile) => (
                      <option key={profile.id} value={profile.id}>
                        {profile.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <>
                  <label>
                    CLI agent
                    <select
                      value={presetId}
                      onChange={(event) => setPresetId(event.target.value)}
                    >
                      {cliPresets.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.name}
                          {preset.available ? "" : " (not found)"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Executable override
                    <input
                      value={executable}
                      onChange={(event) => setExecutable(event.target.value)}
                      placeholder="Use preset default"
                    />
                  </label>
                </>
              )}
              <button
                type="button"
                className="primary-button full-width"
                onClick={() => void createSession()}
                disabled={creating}
              >
                {creating ? "Creating..." : "Create session"}
              </button>
            </div>
          </div>

          <div className="session-detail">
            {selected ? (
              <>
                <div className="session-detail-header">
                  <div>
                    <strong>{selected.title}</strong>
                    <small>
                      {selected.kind === "cli"
                        ? `CLI · ${selected.cli_executable ?? "no executable"}`
                        : `Prompt · ${
                            profiles.find(
                              (profile) =>
                                profile.id === selected.provider_profile_id,
                            )?.name ?? "default profile"
                          }`}
                    </small>
                  </div>
                  <div className="session-detail-actions">
                    {selected.kind === "prompt" && (
                      <button
                        type="button"
                        className="primary-button compact"
                        onClick={() => void planConversation()}
                        disabled={!canPlanConversation || planningConversation}
                        title={
                          !selected.project_id
                            ? "Create a Prompt session with a project selected before planning the conversation."
                            : !hasUserRequirement
                              ? "Send a message describing what you want before planning."
                              : "Create a task from this conversation. The plan still needs approval."
                        }
                      >
                        {planningConversation
                          ? "Creating task…"
                          : "Plan this conversation"}
                      </button>
                    )}
                    {(selected.kind === "cli" || selected.kind === "prompt") &&
                      selected.busy && (
                      <button
                        type="button"
                        className="secondary-button compact"
                        onClick={() => void cancelTurn()}
                        disabled={cancellingId === selected.id}
                        title="Stop the running session."
                      >
                        {cancellingId === selected.id ? "Cancelling…" : "Cancel"}
                      </button>
                    )}
                    <button
                      type="button"
                      className="secondary-button compact"
                      onClick={() => void deleteSession(selected.id)}
                      disabled={planningConversation}
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {selected.kind === "prompt" && (
                  <p className="muted-note session-handoff-note">
                    Planning uses this conversation as context and creates a task
                    through the existing planner. You review and approve the plan
                    before any CLI work starts.
                  </p>
                )}

                <div className="session-messages">
                  {selected.messages.length === 0 ? (
                    <p className="muted-note">
                      {selected.kind === "cli"
                        ? "Send a prompt to run this coding agent in the project folder."
                        : "Ask anything — this session keeps its own conversation history."}
                    </p>
                  ) : (
                    selected.messages.map((entry) => (
                      <div
                        key={entry.id}
                        className={`session-message ${entry.role}`}
                      >
                        <div className="message-label">
                          {entry.role === "user"
                            ? "YOU"
                            : entry.role === "assistant"
                              ? "ASSISTANT"
                              : "SYSTEM"}
                        </div>
                        <p>{entry.content}</p>
                        {entry.attachments?.length ? (
                          <ul className="session-attachments" aria-label="Attached files">
                            {entry.attachments.map((file) => (
                              <li key={file.path} className="chip" title={file.path}>
                                <Icon name="paperclip" size={11} /> {file.name}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                        {entry.duration_ms !== null && (
                          <small>
                            {(entry.duration_ms / 1000).toFixed(1)}s
                            {entry.exit_code !== null
                              ? ` · exit ${entry.exit_code}`
                              : ""}
                          </small>
                        )}
                      </div>
                    ))
                  )}
                  {selected.busy && (
                    <div className="session-busy">
                      {cancellingId === selected.id
                        ? "Cancelling…"
                        : "Waiting for response…"}
                    </div>
                  )}
                </div>

                {error && <div className="inline-error">{error}</div>}

                {promptNeedsCredential && (
                  <div className="config-warning">
                    No API key is available for this Prompt session's provider
                    profile. Keys are memory-only and are cleared on restart.{" "}
                    <button
                      type="button"
                      className="secondary-button compact"
                      onClick={onConfigureProviders}
                    >
                      Open Provider Profiles
                    </button>{" "}
                    to re-enter it, or set PLANNER_API_KEY / OPENAI_API_KEY /
                    GEMINI_API_KEY. Your conversation will be kept.
                  </div>
                )}

                {attachments.length > 0 && (
                  <ul className="session-attachments pending" aria-label="Files to attach">
                    {attachments.map((path) => (
                      <li key={path} className="chip" title={path}>
                        <Icon name="paperclip" size={11} /> {path.split(/[\\/]/).pop()}
                        <button
                          type="button"
                          className="icon-button small"
                          aria-label={`Remove ${path.split(/[\\/]/).pop()}`}
                          onClick={() => setAttachments((previous) => previous.filter((p) => p !== path))}
                        >
                          <Icon name="x" size={10} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="session-composer">
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="Attach files"
                    title="Attach text files (up to 10, 512 KB each)"
                    onClick={() => void attachFiles()}
                    disabled={sending || selected.busy}
                  >
                    <Icon name="paperclip" size={14} />
                  </button>
                  <textarea
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        void sendMessage();
                      }
                    }}
                    placeholder="Message this session…"
                    rows={3}
                  />
                  <button
                    type="button"
                    className="primary-button ax-send"
                    aria-label="Send message"
                    title="Send message"
                    aria-busy={sending}
                    onClick={() => void sendMessage()}
                    disabled={
                      !message.trim() ||
                      sending ||
                      selected.busy ||
                      planningConversation
                    }
                  >
                    {sending ? <span className="spinner" aria-hidden="true" /> : <Icon name="send" size={14} />}
                  </button>
                </div>
              </>
            ) : (
              <p className="muted-note">
                Select or create a session to start an independent conversation.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
