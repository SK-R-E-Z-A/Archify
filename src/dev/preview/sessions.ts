// Preview fixtures: conversations (prompt and CLI sessions) and their messages.
import type { SessionMessage, SessionRecord } from "../../types";
import { ago } from "./workspace";
import { TASKS } from "./tasks";

let nextId = 100;
function msg(role: SessionMessage["role"], content: string, minutesAgo: number, extra: Partial<SessionMessage> = {}): SessionMessage {
  return { id: `msg-${nextId++}`, role, content, created_at: ago(minutesAgo), duration_ms: null, exit_code: null, error: null, ...extra };
}

export const SESSIONS: SessionRecord[] = [
  {
    id: "session-shortcuts",
    title: "Keyboard shortcuts design",
    kind: "prompt",
    project_id: "proj-archify",
    project_root: "C:\\Users\\dev\\code\\archify",
    provider_profile_id: "profile-default",
    cli_preset_id: null,
    cli_executable: null,
    cli_args: [],
    prompt_delivery: "prefixed_stdin",
    messages: [
      msg("user", "Which shortcuts should switch projects? I want them to work like browser tabs.", 34),
      msg(
        "assistant",
        "Use Ctrl+1 to Ctrl+9 for the first nine pinned projects, in sidebar order, and Ctrl+K for the command palette. Skip them while a text field has focus so typing digits still works.",
        33,
        { duration_ms: 4_210 },
      ),
      msg("user", "What happens with more than nine pinned projects?", 31),
      msg(
        "assistant",
        "Ctrl+9 can open the last pinned project, the way browsers treat the last tab. Anything past that is reachable from the palette.",
        30,
        { duration_ms: 2_870 },
      ),
      msg("user", "Good. Turn this into a task.", 18),
      msg("system", "Task created: Add keyboard shortcuts for switching projects (Ctrl+1..9) and opening the command palette (Ctrl+K).", 17),
    ],
    created_at: ago(35),
    updated_at: ago(17),
    busy: false,
    error: null,
  },
  {
    id: "session-ledger-cli",
    title: "Codex: explore export package",
    kind: "cli",
    project_id: "proj-ledger",
    project_root: "C:\\Users\\dev\\code\\ledger-api",
    provider_profile_id: "profile-local",
    cli_preset_id: "codex",
    cli_executable: "codex",
    cli_args: ["exec"],
    prompt_delivery: "argument",
    messages: [
      msg("user", "List the exported functions in internal/export and what calls them.", 70),
      msg(
        "assistant",
        "internal/export exposes WriteStatement(w, rows) and FormatAmount(d). WriteStatement is called from cmd/statements/main.go and internal/http/statements.go; FormatAmount only from WriteStatement.",
        69,
        { duration_ms: 18_400, exit_code: 0 },
      ),
      msg("user", "Run the export tests.", 66),
      msg("tool", "$ go test ./internal/export/...\n--- FAIL: TestExportCSV_Rounding (0.00s)\nFAIL\tgithub.com/acme/ledger-api/internal/export\t0.214s", 65, {
        duration_ms: 3_900,
        exit_code: 1,
      }),
      msg("assistant", "One test fails: amounts lose their trailing zero (1033.3 instead of 1033.30).", 65, { duration_ms: 1_200, exit_code: 0 }),
    ],
    created_at: ago(72),
    updated_at: ago(65),
    busy: false,
    error: null,
  },
  {
    id: "session-site-copy",
    title: "Pricing page copy",
    kind: "prompt",
    project_id: "proj-site",
    project_root: "C:\\Users\\dev\\code\\marketing-site",
    provider_profile_id: "profile-default",
    cli_preset_id: null,
    cli_executable: null,
    cli_args: [],
    prompt_delivery: "prefixed_stdin",
    messages: [
      msg("user", "Write a one-line description for the new Team plan.", 3 * 24 * 60),
      msg("assistant", "Shared projects, pooled usage and one invoice for teams of up to 20.", 3 * 24 * 60 - 1, { duration_ms: 1_640 }),
      msg("user", "Shorter.", 3 * 24 * 60 - 2),
      msg("assistant", "Shared projects and one invoice for your team.", 3 * 24 * 60 - 3, { duration_ms: 980 }),
    ],
    created_at: ago(3 * 24 * 60),
    updated_at: ago(3 * 24 * 60 - 3),
    busy: false,
    error: null,
  },
];

function find(sessionId: string): SessionRecord {
  const session = SESSIONS.find((s) => s.id === sessionId);
  if (!session) throw `Session ${sessionId} was not found.`;
  return session;
}

export const handlers: Record<string, (args: any) => unknown> = {
  list_sessions: ({ projectId }) => (projectId ? SESSIONS.filter((s) => s.project_id === projectId) : SESSIONS),
  list_sessions_including_archived: () => SESSIONS,
  get_session: ({ sessionId }) => find(sessionId),
  get_session_messages: ({ sessionId }) => find(sessionId).messages,
  create_session: ({ options }) => {
    const session: SessionRecord = {
      id: `session-${Date.now()}`,
      title: options.title ?? "New conversation",
      kind: options.kind,
      project_id: options.project_id ?? null,
      project_root: null,
      provider_profile_id: options.provider_profile_id ?? null,
      cli_preset_id: options.cli_preset_id ?? null,
      cli_executable: options.cli_executable ?? null,
      cli_args: options.cli_args ?? [],
      prompt_delivery: "prefixed_stdin",
      messages: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      busy: false,
      error: null,
    };
    SESSIONS.unshift(session);
    return session;
  },
  send_session_message: ({ sessionId, content }) => {
    const session = find(sessionId);
    session.messages.push(msg("user", content, 0));
    session.messages.push(msg("assistant", "This is the browser preview, so no model was called.", 0, { duration_ms: 12 }));
    session.updated_at = new Date().toISOString();
    return session;
  },
  cancel_cli_session_turn: ({ sessionId }) => ({ ...find(sessionId), busy: false }),
  cancel_prompt_session_turn: ({ sessionId }) => ({ ...find(sessionId), busy: false }),
  delete_session: ({ sessionId }) => {
    SESSIONS.splice(SESSIONS.indexOf(find(sessionId)), 1);
    return null;
  },
  start_task_from_session: () => TASKS[0],
};
