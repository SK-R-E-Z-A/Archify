// Preview fixtures: tasks in every state, with graphs, iterations, verification and reviews.
import type { IterationRecord, TaskRecord } from "../../types";
import { ago } from "./workspace";

const ROOT_ARCHIFY = "C:\\Users\\dev\\code\\archify";
const ROOT_LEDGER = "C:\\Users\\dev\\code\\ledger-api";
const ROOT_SITE = "C:\\Users\\dev\\code\\marketing-site";
const ROOT_BILLING = "D:\\archive\\billing-v1";

const NPM_TEST_FAIL = ` RUN  v5.1.0 C:/Users/dev/code/archify

 ✓ src/lib/foundation.test.ts (14 tests) 38ms
 ✓ src/components/ExecutionMonitor.test.tsx (6 tests) 112ms
 ✗ src/lib/shortcuts.test.ts (5 tests | 1 failed) 21ms
   × resolves Ctrl+1..9 to the pinned projects in order
     → expected 'proj-ledger' to be 'proj-archify'

 Test Files  1 failed | 2 passed (3)
      Tests  1 failed | 24 passed (25)
   Duration  2.31s`;

const GO_TEST_FAIL = `--- FAIL: TestExportCSV_Rounding (0.00s)
    export_test.go:48: row 3: got "1033.3" want "1033.30"
--- FAIL: TestExportCSV_HeaderOrder (0.00s)
    export_test.go:71: header mismatch: got [date account debit credit memo] want [date account memo debit credit]
FAIL
FAIL	github.com/acme/ledger-api/internal/export	0.214s
ok  	github.com/acme/ledger-api/internal/journal	0.388s
ok  	github.com/acme/ledger-api/internal/accounts	(cached)
FAIL`;

const ASTRO_BUILD_PASS = `> marketing-site@1.4.0 build
> astro check && astro build

Result (38 files):
- 0 errors
- 0 warnings
- 0 hints

12:41:07 [build] 24 page(s) built in 3.92s
12:41:07 [build] Complete!`;

const shortcutsIterations: IterationRecord[] = [
  {
    iteration: 1,
    coding_prompt:
      "Implement Ctrl+1..9 to switch to the Nth pinned project and Ctrl+K for the command palette. Register the bindings in src/lib/shortcuts.ts and cover them with unit tests.",
    executor_result: {
      exit_code: 0,
      stdout:
        "Read src/lib/shortcuts.ts\nEdited src/lib/shortcuts.ts (+42 -3)\nCreated src/lib/shortcuts.test.ts\nEdited src/App.tsx (+18 -2)\nAll edits applied.",
      stderr: "",
      timed_out: false,
      duration_ms: 184_200,
    },
    changed_files: {
      created: ["src/lib/shortcuts.test.ts"],
      modified: ["src/lib/shortcuts.ts", "src/App.tsx"],
      deleted: [],
    },
    diff_summary: "3 files changed, 97 insertions(+), 5 deletions(-)",
    verification_results: [{ command: "npm test", status: "failed", exit_code: 1, output: NPM_TEST_FAIL }],
    reviewer_response: {
      verdict: "needs_changes",
      findings:
        "Pinned projects are sorted by last_opened_at before the shortcut index is applied, so Ctrl+1 opens the most recent project instead of the first pinned one.",
      unresolved_issues: ["Ctrl+N ignores the pinned order shown in the sidebar."],
      suggested_fix: "Sort pinned projects by their sidebar order (pinned first, then name) before indexing.",
    },
    started_at: ago(14),
    completed_at: ago(9),
  },
  {
    iteration: 2,
    coding_prompt:
      "Fix the pinned-project ordering used by Ctrl+1..9 so it matches the sidebar (pinned first, then name). Keep the existing tests passing.",
    executor_result: null,
    changed_files: { created: [], modified: [], deleted: [] },
    diff_summary: null,
    verification_results: [],
    reviewer_response: null,
    started_at: ago(2),
    completed_at: null,
  },
];

export const TASKS: TaskRecord[] = [
  {
    id: "task-shortcuts",
    user_task: "Add keyboard shortcuts for switching projects (Ctrl+1..9) and opening the command palette (Ctrl+K).",
    project_root: ROOT_ARCHIFY,
    state: "executing",
    plan: {
      summary: "Add a shortcut registry entry per pinned project and a palette shortcut, wire them into the shell, and test the ordering.",
      steps: [
        "Extend src/lib/shortcuts.ts with project-switch and palette bindings",
        "Expose the pinned project order from the workspace snapshot",
        "Handle the bindings in App.tsx without stealing focus from inputs",
        "Add unit tests for binding resolution and ordering",
        "List the shortcuts in the keyboard shortcuts help",
      ],
      acceptance_criteria: [
        "Ctrl+1..9 opens the Nth pinned project in sidebar order",
        "Ctrl+K opens the command palette from anywhere except text inputs",
        "npm test passes",
      ],
    },
    task_graph: {
      components: [
        {
          id: "shortcut-registry",
          description: "Add project-switch and palette bindings to the shortcut registry",
          state: "completed",
          depends_on: [],
          acceptance_criteria: ["Bindings resolve for Ctrl+1..9 and Ctrl+K"],
          error: null,
        },
        {
          id: "pinned-order",
          description: "Expose pinned project order from the workspace snapshot",
          state: "completed",
          depends_on: [],
          acceptance_criteria: ["Order matches the sidebar"],
          error: null,
        },
        {
          id: "shell-wiring",
          description: "Handle the new bindings in the app shell",
          state: "running",
          depends_on: ["shortcut-registry", "pinned-order"],
          acceptance_criteria: ["Shortcuts do nothing while a text field has focus"],
          error: null,
        },
        {
          id: "tests",
          description: "Unit tests for binding resolution and ordering",
          state: "failed",
          depends_on: ["shortcut-registry", "pinned-order"],
          acceptance_criteria: ["npm test passes"],
          error: "1 failing test: resolves Ctrl+1..9 to the pinned projects in order",
        },
        {
          id: "help-list",
          description: "List the new shortcuts in the keyboard shortcuts help",
          state: "pending",
          depends_on: ["shell-wiring"],
          acceptance_criteria: ["Both shortcuts appear in Settings > Keyboard shortcuts"],
          error: null,
        },
      ],
    },
    iteration: 2,
    max_iterations: 3,
    iterations: shortcutsIterations,
    created_at: ago(17),
    updated_at: ago(1),
    error: null,
    project_id: "proj-archify",
    provider_profile_id: "profile-default",
    agent_name: "Claude Code",
    priority: 1,
    queued_at: null,
    recovery_attempts: 0,
  },
  {
    id: "task-ledger-export",
    user_task: "Add a CSV export endpoint for journal entries filtered by date range and account.",
    project_root: ROOT_LEDGER,
    state: "awaiting_approval",
    plan: {
      summary: "Add GET /v1/journal/export returning CSV, reusing the existing journal query and a streaming writer.",
      steps: [
        "Add an export package with a streaming CSV writer",
        "Add the GET /v1/journal/export handler with from, to and account filters",
        "Format amounts with two decimals and a fixed header order",
        "Add handler and writer tests",
      ],
      acceptance_criteria: [
        "Export streams rows without loading the whole range in memory",
        "Header order is date, account, memo, debit, credit",
        "go test ./... passes",
      ],
    },
    task_graph: {
      components: [
        { id: "csv-writer", description: "Streaming CSV writer", state: "pending", depends_on: [], acceptance_criteria: ["Writes rows as they are read"], error: null },
        { id: "export-handler", description: "GET /v1/journal/export handler", state: "pending", depends_on: ["csv-writer"], acceptance_criteria: ["Validates from, to and account"], error: null },
        { id: "export-tests", description: "Handler and writer tests", state: "pending", depends_on: ["export-handler"], acceptance_criteria: ["go test ./... passes"], error: null },
      ],
    },
    iteration: 0,
    max_iterations: 4,
    iterations: [],
    created_at: ago(6),
    updated_at: ago(5),
    error: null,
    project_id: "proj-ledger",
    provider_profile_id: "profile-local",
    agent_name: "Codex CLI",
    priority: 0,
    queued_at: null,
    recovery_attempts: 0,
  },
  {
    id: "task-site-pricing",
    user_task: "Update the pricing page with the new Team plan and fix the broken FAQ anchors.",
    project_root: ROOT_SITE,
    state: "completed",
    plan: {
      summary: "Add the Team plan card, update the comparison table and repair FAQ heading ids.",
      steps: ["Add the Team plan to src/data/plans.ts", "Update the comparison table", "Generate stable ids for FAQ headings"],
      acceptance_criteria: ["Pricing shows three plans", "Every FAQ link scrolls to its answer", "astro check passes"],
    },
    task_graph: null,
    iteration: 1,
    max_iterations: 3,
    iterations: [
      {
        iteration: 1,
        coding_prompt: "Add the Team plan, update the comparison table, and give each FAQ heading a stable id.",
        executor_result: {
          exit_code: 0,
          stdout: "Edited src/data/plans.ts (+14)\nEdited src/pages/pricing.astro (+31 -9)\nEdited src/components/Faq.astro (+6 -2)",
          stderr: "",
          timed_out: false,
          duration_ms: 96_400,
        },
        changed_files: {
          created: [],
          modified: ["src/data/plans.ts", "src/pages/pricing.astro", "src/components/Faq.astro"],
          deleted: [],
        },
        diff_summary: "3 files changed, 51 insertions(+), 11 deletions(-)",
        verification_results: [{ command: "npm run build", status: "passed", exit_code: 0, output: ASTRO_BUILD_PASS }],
        reviewer_response: {
          verdict: "complete",
          findings: "Team plan renders with the right price; FAQ anchors resolve. No regressions found.",
          unresolved_issues: [],
          suggested_fix: null,
        },
        started_at: ago(2 * 24 * 60 + 40),
        completed_at: ago(2 * 24 * 60 + 37),
      },
    ],
    created_at: ago(2 * 24 * 60 + 45),
    updated_at: ago(2 * 24 * 60 + 36),
    error: null,
    project_id: "proj-site",
    provider_profile_id: "profile-default",
    agent_name: "Claude Code",
    priority: 0,
    queued_at: null,
    recovery_attempts: 0,
  },
  {
    id: "task-ledger-rounding",
    user_task: "Fix rounding in the monthly statement export so totals always show two decimals.",
    project_root: ROOT_LEDGER,
    state: "failed",
    plan: {
      summary: "Format amounts with a fixed two-decimal formatter in the export package.",
      steps: ["Replace strconv.FormatFloat with a decimal formatter", "Align header order with the statement spec"],
      acceptance_criteria: ["Amounts always have two decimals", "go test ./... passes"],
    },
    task_graph: null,
    iteration: 3,
    max_iterations: 3,
    iterations: [1, 2, 3].map((n) => ({
      iteration: n,
      coding_prompt:
        n === 1
          ? "Format export amounts with exactly two decimals."
          : "Tests still fail on rounding and header order. Use decimal.StringFixed(2) and the header order from docs/statement.md.",
      executor_result: {
        exit_code: 0,
        stdout: `Edited internal/export/csv.go (+${4 + n} -${2 + n})`,
        stderr: n === 3 ? "warning: docs/statement.md not found; kept existing header order" : "",
        timed_out: false,
        duration_ms: 61_000 + n * 9_000,
      },
      changed_files: { created: [], modified: ["internal/export/csv.go"], deleted: [] },
      diff_summary: "1 file changed",
      verification_results: [{ command: "go test ./...", status: "failed" as const, exit_code: 1, output: GO_TEST_FAIL }],
      reviewer_response: {
        verdict: n === 3 ? ("blocked" as const) : ("needs_changes" as const),
        findings:
          n === 3
            ? "The header order depends on docs/statement.md, which is not in the repository."
            : "Rounding still drops trailing zeros for whole-cent values.",
        unresolved_issues: ["TestExportCSV_Rounding fails", "TestExportCSV_HeaderOrder fails"],
        suggested_fix: n === 3 ? "Add docs/statement.md or state the header order in the task." : "Use decimal.StringFixed(2).",
      },
      started_at: ago(26 * 60 - n * 4),
      completed_at: ago(26 * 60 - n * 4 - 3),
    })),
    created_at: ago(26 * 60 + 5),
    updated_at: ago(26 * 60 - 16),
    error: "Retry budget exhausted after 3 iterations: verification still failing (go test ./...).",
    project_id: "proj-ledger",
    provider_profile_id: "profile-local",
    agent_name: "Codex CLI",
    priority: 0,
    queued_at: null,
    recovery_attempts: 0,
  },
  {
    id: "task-archify-telemetry",
    user_task: "Add opt-in anonymous crash reporting.",
    project_root: ROOT_ARCHIFY,
    state: "cancelled",
    plan: {
      summary: "Add a crash-report opt-in to Privacy settings and a reporter that is off by default.",
      steps: ["Add the setting", "Add the reporter", "Document what is sent"],
      acceptance_criteria: ["Nothing is sent unless the user opts in"],
    },
    task_graph: null,
    iteration: 0,
    max_iterations: 3,
    iterations: [],
    created_at: ago(3 * 24 * 60),
    updated_at: ago(3 * 24 * 60 - 2),
    error: "Plan rejected: we are not adding any network reporting before 1.0.",
    project_id: "proj-archify",
    provider_profile_id: "profile-default",
    agent_name: "Claude Code",
    priority: 0,
    queued_at: null,
    recovery_attempts: 0,
  },
  {
    id: "task-archify-migrate",
    user_task: "Migrate task history storage to one JSON file per task with atomic writes.",
    project_root: ROOT_ARCHIFY,
    state: "cancelled",
    plan: {
      summary: "Write each task to its own file via temp file and rename, and migrate the old single file on startup.",
      steps: ["Add per-task files", "Migrate history.json", "Remove the old writer"],
      acceptance_criteria: ["No history is lost across a crash", "cargo test passes"],
    },
    task_graph: null,
    iteration: 1,
    max_iterations: 3,
    iterations: [
      {
        iteration: 1,
        coding_prompt: "Store each task record in history/<id>.json using temp file + rename.",
        executor_result: null,
        changed_files: { created: ["src-tauri/src/history.rs"], modified: ["src-tauri/src/orchestrator.rs"], deleted: [] },
        diff_summary: null,
        verification_results: [],
        reviewer_response: null,
        started_at: ago(5 * 24 * 60 + 30),
        completed_at: null,
      },
    ],
    created_at: ago(5 * 24 * 60 + 35),
    updated_at: ago(5 * 24 * 60 + 10),
    error:
      "Task was interrupted by application restart while in state Executing and was not resumed automatically. Review the workspace and start a new task to continue.",
    project_id: "proj-archify",
    provider_profile_id: "profile-default",
    agent_name: "Claude Code",
    priority: 0,
    queued_at: null,
    recovery_attempts: 1,
  },
  {
    id: "task-billing-invoices",
    user_task: "Export all 2025 invoices as PDF before the billing system is retired.",
    project_root: ROOT_BILLING,
    state: "completed",
    plan: null,
    task_graph: null,
    iteration: 1,
    max_iterations: 2,
    iterations: [],
    created_at: ago(62 * 24 * 60),
    updated_at: ago(62 * 24 * 60 - 20),
    error: null,
    project_id: "proj-billing",
    provider_profile_id: null,
    agent_name: "Claude Code",
    priority: 0,
    queued_at: null,
    recovery_attempts: 0,
  },
];

export function findTask(taskId: string): TaskRecord {
  const task = TASKS.find((t) => t.id === taskId);
  if (!task) throw `Task ${taskId} was not found.`;
  return task;
}

function update(taskId: string, patch: Partial<TaskRecord>): TaskRecord {
  const task = findTask(taskId);
  Object.assign(task, patch, { updated_at: new Date().toISOString() });
  return task;
}

const newest = (list: TaskRecord[]) => [...list].sort((a, b) => b.created_at.localeCompare(a.created_at));

export const handlers: Record<string, (args: any) => unknown> = {
  list_tasks: ({ projectId } = {}) => newest(projectId ? TASKS.filter((t) => t.project_id === projectId) : TASKS),
  list_task_history: () => newest(TASKS),
  get_task_status: ({ taskId } = {}) => (taskId ? (TASKS.find((t) => t.id === taskId) ?? null) : TASKS[0]),
  get_task_timeline: ({ taskId }) => TASKS.find((t) => t.id === taskId) ?? null,
  start_task: ({ userTask, projectRoot, options }) => {
    const task: TaskRecord = {
      ...TASKS[1],
      id: `task-${Date.now()}`,
      user_task: userTask,
      project_root: projectRoot,
      state: "planning",
      plan: null,
      task_graph: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      project_id: options?.project_id ?? null,
    };
    TASKS.unshift(task);
    return task;
  },
  approve_plan: ({ taskId }) => update(taskId, { state: "executing", iteration: 1 }),
  reject_plan: ({ taskId, reason }) => update(taskId, { state: "cancelled", error: reason ? `Plan rejected: ${reason}` : "Plan rejected." }),
  cancel_task: ({ taskId }) => update(taskId, { state: "cancelled", error: "Cancelled by user." }),
  retry_task: ({ taskId }) => update(taskId, { state: "queued", error: null, recovery_attempts: 0, queued_at: new Date().toISOString() }),
};
