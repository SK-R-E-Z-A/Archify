// Preview fixtures: coding agents, models and preferences, token usage, instructions and skills.
import type {
  DetectionReport,
  ModelInfo,
  ModelPreferences,
  ModelSelection,
  RegisteredCodingAgent,
  TokenUsageRecord,
  TokenUsageStats,
  UsageBucketStats,
} from "../../types";
import { ago } from "./workspace";

const AGENTS: RegisteredCodingAgent[] = [
  {
    id: "claude_code",
    agent_type: "claude_code",
    name: "Claude Code",
    kind: "known",
    executable: "claude",
    resolved_path: "C:\\Users\\dev\\AppData\\Roaming\\npm\\claude.cmd",
    version: "2.1.4",
    detection_method: "auto",
    availability: "installed",
    status_message: null,
    default_args: ["-p", "--output-format", "stream-json"],
    prompt_delivery: "prefixed_stdin",
    created_at: ago(40 * 24 * 60),
    updated_at: ago(60),
  },
  {
    id: "codex",
    agent_type: "codex",
    name: "Codex CLI",
    kind: "known",
    executable: "codex",
    resolved_path: "C:\\Users\\dev\\AppData\\Roaming\\npm\\codex.cmd",
    version: "0.48.0",
    detection_method: "auto",
    availability: "installed",
    status_message: null,
    default_args: ["exec"],
    prompt_delivery: "argument",
  },
  {
    id: "gemini",
    agent_type: "gemini",
    name: "Gemini CLI",
    kind: "known",
    executable: "gemini",
    resolved_path: null,
    version: null,
    detection_method: "auto",
    availability: "unavailable",
    status_message: "'gemini' was not found on PATH.",
    default_args: ["-p"],
    prompt_delivery: "argument",
  },
  {
    id: "custom-aider",
    agent_type: "custom",
    name: "Aider (custom)",
    kind: "custom",
    executable: "C:\\tools\\aider\\aider.exe",
    resolved_path: "C:\\tools\\aider\\aider.exe",
    version: "0.86.1",
    detection_method: "manual",
    availability: "installed",
    status_message: null,
    default_args: ["--yes", "--message"],
    prompt_delivery: "argument",
  },
];

const MODELS: ModelInfo[] = [
  {
    id: "claude-sonnet-4-5",
    name: "Claude Sonnet 4.5",
    description: "Balanced model for planning and review.",
    provider_id: "profile-default",
    provider_name: "Claude Code + cloud planner",
    context_window: 200_000,
    max_output_tokens: 64_000,
    available: true,
    capabilities: ["all"],
  },
  {
    id: "claude-haiku-4-5",
    name: "Claude Haiku 4.5",
    description: "Fast model for prompt generation and chat.",
    provider_id: "profile-default",
    provider_name: "Claude Code + cloud planner",
    context_window: 200_000,
    max_output_tokens: 32_000,
    available: true,
    capabilities: ["prompt_generation", "chat"],
  },
  {
    id: "qwen2.5-coder:14b",
    name: "Qwen2.5 Coder 14B",
    description: "Local model served by Ollama.",
    provider_id: "profile-local",
    provider_name: "Ollama (local)",
    context_window: 32_768,
    max_output_tokens: 8_192,
    available: true,
    capabilities: ["code_generation", "code_review", "planning"],
  },
  {
    id: "llama3.1:8b",
    name: "Llama 3.1 8B",
    provider_id: "profile-local",
    provider_name: "Ollama (local)",
    context_window: 131_072,
    available: false,
    deprecated: true,
    capabilities: ["chat"],
  },
];

let preferences: ModelPreferences = {
  default_model_id: "claude-sonnet-4-5",
  responsibility_preferences: {
    planning: { model_id: "claude-sonnet-4-5", auto_select: false },
    prompt_generation: { model_id: "claude-haiku-4-5", auto_select: false },
    code_review: { model_id: null, auto_select: true },
  },
  manual_overrides: {},
  auto_selection_enabled: true,
};

function bucket(input: number, output: number, requests: number): UsageBucketStats {
  return { input_tokens: input, output_tokens: output, total_tokens: input + output, request_count: requests };
}

const USAGE_STATS: TokenUsageStats = {
  total_input_tokens: 412_880,
  total_output_tokens: 96_310,
  total_tokens: 509_190,
  request_count: 143,
  unknown_request_count: 6,
  by_provider: {
    "Claude Code + cloud planner": bucket(331_200, 78_040, 104),
    "Ollama (local)": bucket(81_680, 18_270, 39),
  },
  by_model: {
    "claude-sonnet-4-5": bucket(268_400, 61_900, 71),
    "claude-haiku-4-5": bucket(62_800, 16_140, 33),
    "qwen2.5-coder:14b": bucket(81_680, 18_270, 39),
  },
  by_project: {
    "proj-archify": bucket(244_100, 55_820, 77),
    "proj-ledger": bucket(118_300, 27_030, 48),
    "proj-site": bucket(50_480, 13_460, 18),
  },
  by_task: {
    "task-shortcuts": { ...bucket(41_200, 9_880, 12), task_id: "task-shortcuts" },
    "task-ledger-rounding": { ...bucket(73_900, 16_400, 27), task_id: "task-ledger-rounding" },
    "task-site-pricing": { ...bucket(18_300, 4_920, 6), task_id: "task-site-pricing" },
  },
  by_responsibility: {
    planning: bucket(98_400, 21_700, 22),
    coding: bucket(201_300, 52_100, 64),
    code_review: bucket(81_500, 14_260, 31),
    chat: bucket(31_680, 8_250, 26),
  },
  by_date: {
    [ago(2 * 24 * 60).slice(0, 10)]: bucket(120_300, 27_900, 41),
    [ago(24 * 60).slice(0, 10)]: bucket(201_100, 46_010, 63),
    [ago(0).slice(0, 10)]: bucket(91_480, 22_400, 39),
  },
};

const USAGE_RECORDS: TokenUsageRecord[] = [
  ["task-shortcuts", "proj-archify", "archify", "claude-sonnet-4-5", "coding", 18_200, 4_310, 4],
  ["task-shortcuts", "proj-archify", "archify", "claude-sonnet-4-5", "code_review", 9_400, 1_220, 9],
  ["task-shortcuts", "proj-archify", "archify", "claude-sonnet-4-5", "planning", 6_100, 2_050, 16],
  ["task-ledger-rounding", "proj-ledger", "ledger-api", "qwen2.5-coder:14b", "coding", 21_300, 5_200, 26 * 60],
  ["task-site-pricing", "proj-site", "marketing-site", "claude-haiku-4-5", "chat", 1_900, 380, 2 * 24 * 60],
].map(([taskId, projectId, projectName, model, responsibility, input, output, minutes], i) => ({
  id: `usage-${i + 1}`,
  usage: {
    input_tokens: input as number,
    output_tokens: output as number,
    total_tokens: (input as number) + (output as number),
    tokens_unknown: false,
    timestamp: ago(minutes as number),
    duration_ms: 3_000 + i * 1_700,
  },
  context: {
    provider_id: model === "qwen2.5-coder:14b" ? "profile-local" : "profile-default",
    provider_name: model === "qwen2.5-coder:14b" ? "Ollama (local)" : "Claude Code + cloud planner",
    model_id: model as string,
    model_name: model as string,
    project_id: projectId as string,
    project_name: projectName as string,
    task_id: taskId as string,
    session_id: null,
    responsibility: responsibility as string,
  },
  operation_type: responsibility === "coding" ? "executor" : "planner",
  is_retry: i === 0,
  count_towards_totals: true,
  created_at: ago(minutes as number),
}));

const INSTRUCTIONS = [
  {
    id: "instr-global",
    title: "House rules",
    content: "- Prefer small, reviewable diffs.\n- Never commit secrets.\n- Run the project's tests before finishing.",
    scope: "global",
    project_root: null,
    project_id: null,
    task_id: null,
    format: "markdown",
    enabled: true,
    agent_targets: ["all"],
    priority: 0,
    tags: ["style"],
    created_at: ago(30 * 24 * 60),
    updated_at: ago(4 * 24 * 60),
    source_path: null,
    managed: true,
    read_error: null,
  },
  {
    id: "instr-archify-md",
    title: "ARCHIFY.md",
    content: "Scratch data goes under target/scratch, never the OS temp directory.\nKeep App.tsx changes mechanical.",
    scope: "project",
    project_root: "C:\\Users\\dev\\code\\archify",
    project_id: "proj-archify",
    task_id: null,
    format: "discovered_file",
    enabled: true,
    agent_targets: ["executor"],
    priority: 10,
    tags: [],
    created_at: ago(12 * 24 * 60),
    updated_at: ago(2 * 24 * 60),
    source_path: "C:\\Users\\dev\\code\\archify\\ARCHIFY.md",
    managed: false,
    read_error: null,
  },
];

const SKILLS = [
  {
    id: "skill-tdd",
    name: "test-first",
    description: "Write a failing test before changing behaviour.",
    category: "workflow",
    supported_agents: ["planner", "executor"],
    tags: ["testing"],
    enabled: true,
    source: "managed",
    managed: true,
    content: "1. Write the failing test.\n2. Make it pass with the smallest change.\n3. Refactor.",
    raw_frontmatter: "name: test-first\ncategory: workflow",
    source_path: null,
    directory: null,
    created_at: ago(20 * 24 * 60),
    updated_at: ago(20 * 24 * 60),
    read_error: null,
    validation_issues: [],
  },
  {
    id: "skill-sql-review",
    name: "sql-review",
    description: "Check migrations for locking and missing indexes.",
    category: "review",
    supported_agents: ["executor"],
    tags: ["postgres"],
    enabled: false,
    source: "imported",
    managed: true,
    content: "Review each migration for long locks, missing indexes and irreversible steps.",
    raw_frontmatter: "name: sql-review",
    source_path: "C:\\Users\\dev\\skills\\sql-review\\SKILL.md",
    directory: "C:\\Users\\dev\\skills\\sql-review",
    created_at: ago(8 * 24 * 60),
    updated_at: ago(8 * 24 * 60),
    read_error: null,
    validation_issues: [{ skill_id: "skill-sql-review", level: "warning", message: "No supported_agents for planner." }],
  },
];

export const handlers: Record<string, (args: any) => unknown> = {
  list_registered_agents: () => AGENTS,
  refresh_coding_agents: (): DetectionReport => ({ agents: AGENTS, warnings: ["Gemini CLI: 'gemini' was not found on PATH."] }),
  detect_coding_agents: (): DetectionReport => ({ agents: AGENTS, warnings: [] }),
  register_coding_agent: ({ input }) => {
    const agent: RegisteredCodingAgent = {
      id: input.id ?? `custom-${AGENTS.length + 1}`,
      agent_type: "custom",
      name: input.name ?? input.executable,
      kind: "custom",
      executable: input.executable,
      resolved_path: input.executable,
      detection_method: "manual",
      availability: "installed",
      default_args: input.default_args ?? [],
      prompt_delivery: input.prompt_delivery ?? "argument",
    };
    AGENTS.push(agent);
    return agent;
  },
  remove_coding_agent: ({ id }) => {
    const index = AGENTS.findIndex((a) => a.id === id);
    if (index >= 0) AGENTS.splice(index, 1);
    return null;
  },
  list_available_models: () => MODELS,
  get_model_preferences: () => preferences,
  update_model_preferences: ({ preferences: next }) => (preferences = next),
  get_model_selection: ({ responsibility }): ModelSelection => ({
    model_id: "claude-sonnet-4-5",
    model_name: "Claude Sonnet 4.5",
    provider_id: "profile-default",
    provider_name: "Claude Code + cloud planner",
    responsibility: responsibility ?? "default",
    strategy: "default_model",
    auto_selected: false,
  }),
  get_token_usage_stats: () => USAGE_STATS,
  get_token_usage_records: ({ projectId, modelId, providerId, taskId }) =>
    USAGE_RECORDS.filter(
      (r) =>
        (!projectId || r.context.project_id === projectId) &&
        (!modelId || r.context.model_id === modelId) &&
        (!providerId || r.context.provider_id === providerId) &&
        (!taskId || r.context.task_id === taskId),
    ),
  clear_token_usage: () => null,
  list_instructions: () => INSTRUCTIONS,
  upsert_instruction: ({ input }) => ({ ...INSTRUCTIONS[0], ...input, id: input.id ?? `instr-${Date.now()}` }),
  set_instruction_enabled: ({ id, enabled }) => ({ ...INSTRUCTIONS.find((i) => i.id === id), enabled }),
  delete_instruction: () => null,
  preview_instruction_application: () => ({
    refs: INSTRUCTIONS.map((i) => ({ id: i.id, title: i.title, scope: i.scope, source: i.source_path ?? "managed" })),
    text: INSTRUCTIONS.map((i) => `## ${i.title}\n${i.content}`).join("\n\n"),
    warnings: [],
    truncated: false,
  }),
  list_skills: () => SKILLS,
  upsert_skill: ({ input }) => ({ ...SKILLS[0], ...input, id: input.id ?? `skill-${Date.now()}` }),
  set_skill_enabled: ({ id, enabled }) => ({ ...SKILLS.find((s) => s.id === id), enabled }),
  delete_skill: () => null,
  import_skill: () => SKILLS[1],
  preview_skill_application: ({ skillIds }) => {
    const chosen = SKILLS.filter((s) => (skillIds ?? []).includes(s.id));
    return {
      refs: chosen.map((s) => ({ id: s.id, name: s.name, category: s.category, source: s.source })),
      text: chosen.map((s) => `## Skill: ${s.name}\n${s.content}`).join("\n\n"),
      warnings: [],
      truncated: false,
    };
  },
};
