// Preview fixtures: projects, workspace snapshot, provider status and profiles, presets.
import type {
  CliAgentPreset,
  FileEntry,
  LocalModelPreset,
  ProjectRecord,
  ProviderProfile,
  ProviderStatus,
  WorkspaceSettings,
  WorkspaceSnapshot,
} from "../../types";

/** ISO timestamp `minutes` before the page loaded. */
export function ago(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}
const DAY = 24 * 60;

// The backend also sends description and tags; the frontend types do not declare them yet.
type PreviewProject = ProjectRecord & { description: string | null; tags: string[] };

export const PROJECTS: PreviewProject[] = [
  {
    id: "proj-archify",
    name: "archify",
    root: "C:\\Users\\dev\\code\\archify",
    provider_profile_id: "profile-default",
    created_at: ago(40 * DAY),
    last_opened_at: ago(3),
    pinned: true,
    archived: false,
    description: "Desktop AI coding assistant: Tauri shell, Rust orchestrator, React UI.",
    tags: ["tauri", "rust", "react"],
  },
  {
    id: "proj-ledger",
    name: "ledger-api",
    root: "C:\\Users\\dev\\code\\ledger-api",
    provider_profile_id: "profile-local",
    created_at: ago(21 * DAY),
    last_opened_at: ago(55),
    pinned: false,
    archived: false,
    description: "Double-entry bookkeeping service with a REST API and Postgres storage.",
    tags: ["go", "postgres", "api"],
  },
  {
    id: "proj-site",
    name: "marketing-site",
    root: "C:\\Users\\dev\\code\\marketing-site",
    provider_profile_id: null,
    created_at: ago(9 * DAY),
    last_opened_at: ago(2 * DAY),
    pinned: false,
    archived: false,
    description: "Public website and documentation, built with Astro.",
    tags: ["astro", "docs"],
  },
  {
    id: "proj-billing",
    name: "billing-v1",
    root: "D:\\archive\\billing-v1",
    provider_profile_id: null,
    created_at: ago(180 * DAY),
    last_opened_at: ago(60 * DAY),
    pinned: false,
    archived: true,
    description: "Retired PHP billing monolith, kept for its task history.",
    tags: ["php", "legacy"],
  },
];

export const PROFILES: ProviderProfile[] = [
  {
    id: "profile-default",
    name: "Claude Code + cloud planner",
    project_id: null,
    is_default: true,
    config: {
      planner_type: "cloud_http",
      executor_type: "process_cli",
      test_planner_scenario: null,
      test_executor_scenario: null,
      cloud_endpoint: "https://api.anthropic.com/v1",
      cloud_model: "claude-sonnet-4-5",
      cli_executable: "claude",
      cli_args: ["-p", "--output-format", "stream-json"],
      cli_preset: "claude_code",
      prompt_delivery: "prefixed_stdin",
      verification_command: "npm test",
      max_iterations: 3,
      ignored_dirs: ["node_modules", "target", "dist"],
    },
    created_at: ago(40 * DAY),
    updated_at: ago(6 * DAY),
  },
  {
    id: "profile-local",
    name: "Ollama (local)",
    project_id: "proj-ledger",
    is_default: false,
    config: {
      planner_type: "cloud_http",
      executor_type: "process_cli",
      test_planner_scenario: null,
      test_executor_scenario: null,
      cloud_endpoint: "http://localhost:11434/v1",
      cloud_model: "qwen2.5-coder:14b",
      cli_executable: "codex",
      cli_args: ["exec"],
      cli_preset: "codex",
      prompt_delivery: "argument",
      verification_command: "go test ./...",
      max_iterations: 4,
      ignored_dirs: ["vendor", "bin"],
    },
    created_at: ago(20 * DAY),
    updated_at: ago(20 * DAY),
  },
];

let settings: WorkspaceSettings = {
  max_concurrent_tasks: 2,
  max_concurrent_sessions: 3,
  scheduler_paused: false,
  auto_retry_interrupted: false,
  max_recovery_attempts: 2,
};

export function snapshot(): WorkspaceSnapshot {
  return {
    projects: PROJECTS,
    provider_profiles: PROFILES,
    settings,
    active_task_ids: ["task-shortcuts", "task-ledger-export"],
    queued_task_ids: [],
  };
}

export const PROVIDER_STATUS: ProviderStatus = {
  planner_type: "cloud_http",
  executor_type: "process_cli",
  is_test_mode: false,
  cloud_configured: true,
  cli_configured: true,
  model_name: "claude-sonnet-4-5",
  cli_executable: "claude",
  max_iterations: 3,
  has_api_key: true,
  cloud_endpoint: "https://api.anthropic.com/v1",
  cli_args: ["-p", "--output-format", "stream-json"],
  cli_preset: "claude_code",
  prompt_delivery: "prefixed_stdin",
  verification_command: "npm test",
  ignored_dirs: ["node_modules", "target", "dist"],
};

function statusFor(profileId: string | undefined): ProviderStatus {
  const profile = PROFILES.find((p) => p.id === profileId) ?? PROFILES[0];
  const c = profile.config;
  return {
    ...PROVIDER_STATUS,
    model_name: c.cloud_model ?? "",
    cloud_endpoint: c.cloud_endpoint,
    cli_executable: c.cli_executable ?? "",
    cli_args: c.cli_args ?? [],
    cli_preset: c.cli_preset,
    prompt_delivery: c.prompt_delivery,
    verification_command: c.verification_command ?? "",
    max_iterations: c.max_iterations,
    ignored_dirs: c.ignored_dirs,
    has_api_key: !c.cloud_endpoint?.includes("localhost"),
  };
}

export const CLI_PRESETS: CliAgentPreset[] = [
  {
    id: "claude_code",
    name: "Claude Code",
    description: "Anthropic's coding agent CLI, run in print mode.",
    default_executable: "claude",
    default_args: ["-p", "--output-format", "stream-json"],
    prompt_delivery: "prefixed_stdin",
    available: true,
  },
  {
    id: "codex",
    name: "Codex CLI",
    description: "OpenAI Codex CLI in non-interactive exec mode.",
    default_executable: "codex",
    default_args: ["exec"],
    prompt_delivery: "argument",
    available: true,
  },
  {
    id: "gemini",
    name: "Gemini CLI",
    description: "Google Gemini CLI with a prompt argument.",
    default_executable: "gemini",
    default_args: ["-p"],
    prompt_delivery: "argument",
    available: false,
  },
];

const LOCAL_MODEL_PRESETS: LocalModelPreset[] = [
  {
    id: "ollama",
    name: "Ollama",
    description: "Local models served by Ollama's OpenAI-compatible API.",
    endpoint: "http://localhost:11434/v1",
    suggested_models: ["qwen2.5-coder:14b", "llama3.1:8b", "deepseek-coder-v2:16b"],
    requires_api_key: false,
  },
  {
    id: "lm_studio",
    name: "LM Studio",
    description: "LM Studio's local server.",
    endpoint: "http://localhost:1234/v1",
    suggested_models: ["qwen2.5-coder-7b-instruct"],
    requires_api_key: false,
  },
];

const TREE: Record<string, FileEntry[]> = {
  "": [
    { name: "src", path: "src", is_dir: true },
    { name: "src-tauri", path: "src-tauri", is_dir: true },
    { name: "docs", path: "docs", is_dir: true },
    { name: "package.json", path: "package.json", is_dir: false },
    { name: "README.md", path: "README.md", is_dir: false },
    { name: "vite.config.ts", path: "vite.config.ts", is_dir: false },
  ],
  src: [
    { name: "components", path: "src/components", is_dir: true },
    { name: "lib", path: "src/lib", is_dir: true },
    { name: "App.tsx", path: "src/App.tsx", is_dir: false },
    { name: "App.css", path: "src/App.css", is_dir: false },
    { name: "main.tsx", path: "src/main.tsx", is_dir: false },
  ],
  "src-tauri": [
    { name: "src", path: "src-tauri/src", is_dir: true },
    { name: "Cargo.toml", path: "src-tauri/Cargo.toml", is_dir: false },
    { name: "tauri.conf.json", path: "src-tauri/tauri.conf.json", is_dir: false },
  ],
};

export const handlers: Record<string, (args: any) => unknown> = {
  get_workspace: () => snapshot(),
  list_projects: () => PROJECTS,
  get_project: ({ projectId }) => PROJECTS.find((p) => p.id === projectId) ?? null,
  select_project: ({ projectId }) => {
    const project = PROJECTS.find((p) => p.id === projectId);
    if (!project) throw `Project ${projectId} was not found.`;
    project.last_opened_at = new Date().toISOString();
    return project;
  },
  add_project: ({ root }) => {
    const path = String(root ?? "C:\\Users\\dev\\code\\new-project");
    const existing = PROJECTS.find((p) => p.root === path);
    if (existing) return existing;
    const project: PreviewProject = {
      id: `proj-${PROJECTS.length + 1}`,
      name: path.split(/[\\/]/).filter(Boolean).pop() ?? "project",
      root: path,
      provider_profile_id: null,
      created_at: new Date().toISOString(),
      last_opened_at: new Date().toISOString(),
      pinned: false,
      archived: false,
      description: null,
      tags: [],
    };
    PROJECTS.push(project);
    return project;
  },
  update_project: ({ projectId, name, pinned, description, tags }) => {
    const project = PROJECTS.find((p) => p.id === projectId);
    if (!project) throw `Project ${projectId} was not found.`;
    if (name != null) project.name = name;
    if (pinned != null) project.pinned = pinned;
    if (description != null) project.description = description;
    if (tags != null) project.tags = tags;
    return project;
  },
  archive_project: ({ projectId, archived }) => {
    const project = PROJECTS.find((p) => p.id === projectId);
    if (!project) throw `Project ${projectId} was not found.`;
    project.archived = archived;
    return project;
  },
  update_workspace_settings: ({ settings: next }) => {
    settings = next;
    return snapshot();
  },
  list_directory: ({ projectRoot, directoryPath }) => {
    const rel = directoryPath ? String(directoryPath).replace(String(projectRoot), "").replace(/^[\\/]+/, "") : "";
    return TREE[rel.replace(/\\/g, "/")] ?? [];
  },
  get_provider_status: () => PROVIDER_STATUS,
  get_provider_status_for: ({ profileId }) => statusFor(profileId),
  get_session_provider_status: ({ profileId }) => statusFor(profileId),
  configure_providers: () => PROVIDER_STATUS,
  list_provider_profiles: () => PROFILES,
  create_provider_profile: ({ name, projectId, isDefault, config }) => {
    const profile: ProviderProfile = {
      id: `profile-${PROFILES.length + 1}`,
      name,
      project_id: projectId ?? null,
      is_default: Boolean(isDefault),
      config: { ...PROFILES[0].config, ...config },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    PROFILES.push(profile);
    return profile;
  },
  update_provider_profile: ({ profileId }) => PROFILES.find((p) => p.id === profileId) ?? PROFILES[0],
  delete_provider_profile: () => null,
  delete_provider_credential: () => null,
  list_cli_agent_presets: () => CLI_PRESETS,
  list_local_model_presets: () => LOCAL_MODEL_PRESETS,
  check_cli_availability: ({ executable }) => ({
    ok: executable !== "gemini",
    path: executable === "gemini" ? null : `C:\\Users\\dev\\AppData\\Roaming\\npm\\${executable}.cmd`,
    error: executable === "gemini" ? `'${executable}' was not found on PATH.` : null,
  }),
  test_provider_connection: () => "Connected: claude-sonnet-4-5 answered in 412 ms.",
};
