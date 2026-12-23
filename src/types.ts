export type Message = {
  role: "user" | "assistant";
  content: string;
};

export type FileEntry = {
  name: string;
  path: string;
  is_dir: boolean;
};

export type AvailabilityCheck = {
  ok: boolean;
  path: string | null;
  error: string | null;
};

export type TaskState =
  | "idle"
  | "queued"
  | "planning"
  | "awaiting_approval"
  | "executing"
  | "verifying"
  | "reviewing"
  | "retrying"
  | "completed"
  | "failed"
  | "cancelled";

export type Plan = {
  summary: string;
  steps: string[];
  acceptance_criteria: string[];
};

export type ReviewerVerdict = "complete" | "needs_changes" | "blocked";

export type ReviewerResponse = {
  verdict: ReviewerVerdict;
  findings: string;
  unresolved_issues: string[];
  suggested_fix: string | null;
};

export type ExecutorResult = {
  exit_code: number | null;
  stdout: string;
  stderr: string;
  timed_out: boolean;
  duration_ms: number;
};

export type VerificationStatus = "passed" | "failed" | "skipped" | "unavailable";

export type VerificationResult = {
  command: string;
  status: VerificationStatus;
  exit_code: number | null;
  output: string;
};

export type ChangedFiles = {
  created: string[];
  modified: string[];
  deleted: string[];
};

export type IterationRecord = {
  iteration: number;
  coding_prompt: string;
  executor_result: ExecutorResult | null;
  changed_files: ChangedFiles;
  diff_summary: string | null;
  verification_results: VerificationResult[];
  reviewer_response: ReviewerResponse | null;
  started_at: string;
  completed_at: string | null;
};

export type TaskRecord = {
  id: string;
  user_task: string;
  project_root: string;
  state: TaskState;
  plan: Plan | null;
  task_graph: TaskGraph | null;
  iteration: number;
  max_iterations: number;
  iterations: IterationRecord[];
  created_at: string;
  updated_at: string;
  error: string | null;
  project_id: string | null;
  provider_profile_id: string | null;
  agent_name: string | null;
  priority: number;
  queued_at: string | null;
  recovery_attempts: number;
};

export type NotificationRecord = {
  id: string;
  created_at: string;
  category: string;
  severity: string;
  title: string;
  message: string;
  project_id: string | null;
  task_id: string | null;
  session_id: string | null;
  agent_id: string | null;
  read: boolean;
  dedup_key: string | null;
  action: string | null;
  metadata: Record<string, unknown> | null;
};

export type TaskReport = {
  task_id: string;
  project_id: string | null;
  project_name: string | null;
  original_request: string;
  status: string;
  created_at: string;
  updated_at: string;
  elapsed_ms: number | null;
  planning_summary: string | null;
  agents: string[];
  models: string[];
  execution_attempts: number;
  verification_results: unknown[];
  review_results: unknown[];
  corrections: number;
  retries: number;
  files_changed: { created: string[]; modified: string[]; deleted: string[] };
  tests_and_commands: string[];
  final_outcome: string;
  remaining_issues: string[];
  token_input: number | null;
  token_output: number | null;
  token_total: number | null;
  known_facts: string[];
  unavailable: string[];
};

export type ProjectReport = {
  project_id: string;
  name: string;
  total_tasks: number;
  completed_tasks: number;
  failed_tasks: number;
  cancelled_tasks: number;
  queued_tasks: number;
  active_tasks: number;
  completion_rate: number;
  execution_attempts: number;
  retries: number;
  verification_passed: number;
  verification_failed: number;
  token_input: number | null;
  token_output: number | null;
  token_total: number | null;
  recent_failures: string[];
  recent_tasks: string[];
};

export type ComponentState =
  | "pending"
  | "ready"
  | "running"
  | "verifying"
  | "completed"
  | "failed"
  | "retrying"
  | "skipped";

export type Component = {
  id: string;
  description: string;
  state: ComponentState;
  depends_on: string[];
  acceptance_criteria: string[];
  error: string | null;
};

export type TaskGraph = {
  components: Component[];
};

export type ProviderStatus = {
  planner_type: string;
  executor_type: string;
  is_test_mode: boolean;
  cloud_configured: boolean;
  cli_configured: boolean;
  model_name: string;
  cli_executable: string;
  max_iterations: number;
  has_api_key: boolean;
  cloud_endpoint: string | null;
  cli_args: string[];
  cli_preset: string | null;
  prompt_delivery: PromptDelivery;
  verification_command: string;
  ignored_dirs: string[];
};

export type PromptDelivery = "prefixed_stdin" | "stdin" | "argument";

export type ProviderConfigInput = {
  planner_type?: string;
  executor_type?: string;
  test_planner_scenario?: string | null;
  test_executor_scenario?: string | null;
  cloud_endpoint?: string;
  cloud_model?: string;
  api_key?: string | null;
  cli_executable?: string;
  cli_args?: string[];
  cli_preset?: string | null;
  prompt_delivery?: PromptDelivery;
  verification_command?: string;
  max_iterations?: number;
  ignored_dirs?: string[];
};

export type ProjectRecord = {
  id: string;
  name: string;
  root: string;
  provider_profile_id: string | null;
  created_at: string;
  last_opened_at: string;
  pinned: boolean;
  archived?: boolean;
  description?: string | null;
  tags?: string[];
};

export type ProviderProfile = {
  id: string;
  name: string;
  project_id: string | null;
  is_default: boolean;
  config: {
    planner_type: string;
    executor_type: string;
    test_planner_scenario: string | null;
    test_executor_scenario: string | null;
    cloud_endpoint: string | null;
    cloud_model: string | null;
    cli_executable: string | null;
    cli_args: string[] | null;
    cli_preset: string | null;
    prompt_delivery: PromptDelivery;
    verification_command: string | null;
    max_iterations: number;
    ignored_dirs: string[];
  };
  created_at: string;
  updated_at: string;
};

export type WorkspaceSettings = {
  max_concurrent_tasks: number;
  max_concurrent_sessions: number;
  scheduler_paused: boolean;
  auto_retry_interrupted: boolean;
  max_recovery_attempts: number;
};

export type WorkspaceSnapshot = {
  projects: ProjectRecord[];
  provider_profiles: ProviderProfile[];
  settings: WorkspaceSettings;
  active_task_ids: string[];
  queued_task_ids: string[];
};

// ---------------------------------------------------------------------------
// Token Usage Types
// ---------------------------------------------------------------------------

export type TokenUsage = {
  input_tokens: number | null;
  output_tokens: number | null;
  total_tokens: number | null;
  tokens_unknown: boolean;
  timestamp: string;
  duration_ms: number | null;
};

export type UsageContext = {
  provider_id: string | null;
  provider_name: string | null;
  model_id: string | null;
  model_name: string | null;
  project_id: string | null;
  project_name: string | null;
  task_id: string | null;
  session_id: string | null;
  responsibility: string | null;
};

export type TokenUsageRecord = {
  id: string;
  usage: TokenUsage;
  context: UsageContext;
  operation_type: string;
  is_retry: boolean;
  count_towards_totals: boolean;
  created_at: string;
};

export type UsageBucketStats = {
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  request_count: number;
};

export type TokenUsageStats = {
  total_input_tokens: number;
  total_output_tokens: number;
  total_tokens: number;
  request_count: number;
  unknown_request_count: number;
  by_provider: Record<string, UsageBucketStats>;
  by_model: Record<string, UsageBucketStats>;
  by_project: Record<string, UsageBucketStats>;
  by_task: Record<string, UsageBucketStats & { task_id?: string }>;
  by_responsibility: Record<string, UsageBucketStats>;
  by_date: Record<string, UsageBucketStats>;
};

// Model selection (backend-owned; frontend reflects returned values)
export type AiResponsibilityId =
  | "planning"
  | "prompt_generation"
  | "code_review"
  | "coding"
  | "chat"
  | "default";

export type ModelCapability =
  | "planning"
  | "prompt_generation"
  | "code_review"
  | "code_generation"
  | "chat"
  | "tool_execution"
  | "all";

export type ModelInfo = {
  id: string;
  name: string;
  description?: string;
  provider_id: string;
  provider_name: string;
  context_window?: number | null;
  max_output_tokens?: number | null;
  available?: boolean;
  deprecated?: boolean;
  capabilities?: ModelCapability[];
};

export type ResponsibilityModelPreference = {
  model_id?: string | null;
  auto_select: boolean;
};

export type ModelPreferences = {
  default_model_id?: string | null;
  responsibility_preferences: Partial<Record<AiResponsibilityId, ResponsibilityModelPreference>>;
  manual_overrides: Record<string, string>;
  auto_selection_enabled: boolean;
};

export type SelectionStrategy =
  | "manual_override"
  | "responsibility_preference"
  | "default_model"
  | "auto_selected";

export type ModelSelection = {
  model_id: string;
  model_name: string;
  provider_id: string;
  provider_name: string;
  responsibility: AiResponsibilityId;
  strategy: SelectionStrategy;
  auto_selected: boolean;
};

export const RESPONSIBILITY_LABELS: Record<AiResponsibilityId, string> = {
  planning: "Planning & Reasoning",
  prompt_generation: "Prompt Generation",
  code_review: "Code Review & Analysis",
  coding: "Coding & Execution",
  chat: "Chat & Conversation",
  default: "Default",
};

export const ALL_RESPONSIBILITIES: AiResponsibilityId[] = [
  "planning",
  "prompt_generation",
  "code_review",
  "coding",
  "chat",
  "default",
];
// Session and preset types (backend-shaped)
export type SessionKind = "prompt" | "cli";

export type SessionMessage = {
  id: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  created_at: string;
  duration_ms: number | null;
  exit_code: number | null;
  error: string | null;
  attachments?: { name: string; path: string; bytes: number }[];
};

export type SessionRecord = {
  id: string;
  title: string;
  kind: SessionKind;
  project_id: string | null;
  project_root: string | null;
  provider_profile_id: string | null;
  cli_preset_id: string | null;
  cli_executable: string | null;
  cli_args: string[];
  prompt_delivery: PromptDelivery;
  messages: SessionMessage[];
  created_at: string;
  updated_at: string;
  busy: boolean;
  error: string | null;
};

export type CliAgentPreset = {
  id: string;
  name: string;
  description: string;
  default_executable: string;
  default_args: string[];
  prompt_delivery: PromptDelivery;
  available: boolean;
};

export type LocalModelPreset = {
  id: string;
  name: string;
  description: string;
  endpoint: string;
  suggested_models: string[];
  requires_api_key: boolean;
};


// Coding-agent registry (backend shape; read-only display/registration in frontend)
export type AgentAvailability = "installed" | "unavailable" | "unsupported" | "detection_error";
export type DetectionMethod = "auto" | "manual";
export type AgentKind = "known" | "custom";

export type RegisteredCodingAgent = {
  id: string;
  agent_type: string;
  name: string;
  kind: AgentKind;
  executable: string;
  resolved_path?: string | null;
  version?: string | null;
  detection_method: DetectionMethod;
  availability: AgentAvailability;
  status_message?: string | null;
  default_args: string[];
  prompt_delivery: PromptDelivery;
  version_args?: string[];
  created_at?: string;
  updated_at?: string;
};

export type ManualAgentInput = {
  id?: string | null;
  name?: string | null;
  executable?: string | null;
  default_args?: string[] | null;
  prompt_delivery?: PromptDelivery | null;
};

export type DetectionReport = {
  agents: RegisteredCodingAgent[];
  warnings: string[];
};



export type PendingAction = "start" | "approve" | "reject" | "cancel";

export type TaskProblem = {
  title: string;
  detail: string;
};
