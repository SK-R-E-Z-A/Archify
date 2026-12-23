// Preview fixtures: notifications, activity feed, execution events and terminal stubs.
import type { ExecutionEvent } from "../../components/EventTimeline";
import type { ActivityRecord } from "../../components/ActivityFeed";
import type { NotificationRecord } from "../../types";
import { ago } from "./workspace";

const NOTIFICATIONS: NotificationRecord[] = [
  ["n1", 1, "verification_failed", "error", "Verification failed", "npm test: 1 failed, 24 passed in archify.", "proj-archify", "task-shortcuts", false],
  ["n2", 5, "planning_completed", "info", "Plan ready for approval", "ledger-api: CSV export endpoint (3 steps).", "proj-ledger", "task-ledger-export", false],
  ["n3", 9, "correction_requested", "warning", "Reviewer requested changes", "Ctrl+N ignores the pinned order shown in the sidebar.", "proj-archify", "task-shortcuts", false],
  ["n4", 26 * 60 - 16, "retry_exhausted", "error", "Task failed", "ledger-api: retry budget exhausted after 3 iterations.", "proj-ledger", "task-ledger-rounding", true],
  ["n5", 2 * 24 * 60 + 36, "task_completed", "success", "Task completed", "marketing-site: pricing page updated and verified.", "proj-site", "task-site-pricing", true],
  ["n6", 5 * 24 * 60 + 10, "task_interrupted", "warning", "Task interrupted by restart", "archify: history migration was not resumed automatically.", "proj-archify", "task-archify-migrate", true],
].map(([id, minutes, category, severity, title, message, projectId, taskId, read]) => ({
  id: id as string,
  created_at: ago(minutes as number),
  category: category as string,
  severity: severity as string,
  title: title as string,
  message: message as string,
  project_id: projectId as string,
  task_id: taskId as string,
  session_id: null,
  agent_id: null,
  read: read as boolean,
  dedup_key: null,
  action: "open_task",
  metadata: null,
}));

const ACTIVITY: ActivityRecord[] = [
  ["a1", 1, "verification_finished", "npm test failed (1 of 25)", "proj-archify", "task-shortcuts", 1, "failure"],
  ["a2", 2, "iteration_started", "Iteration 2 started: fix pinned-project ordering", "proj-archify", "task-shortcuts", 2, "info"],
  ["a3", 5, "plan_ready", "Plan ready: CSV export endpoint", "proj-ledger", "task-ledger-export", null, "info"],
  ["a4", 9, "review_finished", "Reviewer: needs changes", "proj-archify", "task-shortcuts", 1, "failure"],
  ["a5", 14, "execution_started", "Executor started with Claude Code", "proj-archify", "task-shortcuts", 1, "info"],
  ["a6", 26 * 60 - 16, "task_failed", "Retry budget exhausted (3/3)", "proj-ledger", "task-ledger-rounding", 3, "failure"],
  ["a7", 2 * 24 * 60 + 36, "task_completed", "Pricing page updated, build passed", "proj-site", "task-site-pricing", 1, "success"],
  ["a8", 3 * 24 * 60 - 2, "plan_rejected", "Plan rejected: crash reporting", "proj-archify", "task-archify-telemetry", null, "cancelled"],
  ["a9", 5 * 24 * 60 + 10, "task_cancelled", "Interrupted by restart: history migration", "proj-archify", "task-archify-migrate", 1, "cancelled"],
].map(([id, minutes, eventType, summary, projectId, taskId, iteration, outcome]) => ({
  id: id as string,
  timestamp: ago(minutes as number),
  event_type: eventType as string,
  summary: summary as string,
  project_id: projectId as string,
  task_id: taskId as string,
  agent_id: null,
  session_id: null,
  iteration: iteration as number | null,
  outcome: outcome as string,
  dedup_key: null,
  metadata: null,
}));

/** Execution events for the running task, emitted once the app has subscribed. */
export const EXECUTION_EVENTS: ExecutionEvent[] = [
  ["task_created", 17, {}],
  ["planning_started", 17, { agent: "planner" }],
  ["plan_ready", 15, { steps: 5 }],
  ["plan_approved", 15, {}],
  ["execution_started", 14, {}],
  ["iteration_started", 14, { iteration: 1 }],
  ["component_started", 14, { component_id: "shortcut-registry" }],
  ["executor_started", 14, { executable: "claude" }],
  ["executor_finished", 11, { exit_code: 0, duration_ms: 184200 }],
  ["component_completed", 11, { component_id: "shortcut-registry" }],
  ["component_completed", 11, { component_id: "pinned-order" }],
  ["verification_started", 10, { command: "npm test" }],
  ["verification_finished", 10, { status: "failed", exit_code: 1 }],
  ["component_failed", 10, { component_id: "tests" }],
  ["review_started", 10, {}],
  ["review_finished", 9, { verdict: "needs_changes" }],
  ["iteration_retry_scheduled", 9, { next_iteration: 2 }],
  ["iteration_started", 2, { iteration: 2 }],
  ["component_started", 2, { component_id: "shell-wiring" }],
  ["executor_started", 1, { executable: "claude" }],
].map(([phase, minutes, data]) => ({
  timestamp: ago(minutes as number),
  task_id: "task-shortcuts",
  phase: phase as string,
  data: data as Record<string, unknown>,
}));

export const ORCHESTRATION_LOGS = [
  "[planner] plan ready: 5 components",
  "[executor] claude -p --output-format stream-json (iteration 1)",
  "[verify] npm test exited 1: 1 failed, 24 passed",
  "[review] needs_changes: Ctrl+N ignores the pinned order shown in the sidebar",
  "[executor] claude -p --output-format stream-json (iteration 2)",
];

export const handlers: Record<string, (args: any) => unknown> = {
  list_notifications: ({ filter }) => {
    const f = filter ?? {};
    return NOTIFICATIONS.filter(
      (n) =>
        (!f.project_id || n.project_id === f.project_id) &&
        (!f.category || n.category === f.category) &&
        (!f.severity || n.severity === f.severity) &&
        (!f.unread_only || !n.read),
    );
  },
  get_notification_unread_count: ({ projectId }) =>
    NOTIFICATIONS.filter((n) => !n.read && (!projectId || n.project_id === projectId)).length,
  mark_notification_read: ({ id, read }) => {
    const n = NOTIFICATIONS.find((x) => x.id === id);
    if (n) n.read = read;
    return null;
  },
  mark_all_notifications_read: ({ projectId }) => {
    const unread = NOTIFICATIONS.filter((n) => !n.read && (!projectId || n.project_id === projectId));
    unread.forEach((n) => (n.read = true));
    return unread.length;
  },
  delete_notification: ({ id }) => {
    const index = NOTIFICATIONS.findIndex((n) => n.id === id);
    if (index >= 0) NOTIFICATIONS.splice(index, 1);
    return null;
  },
  clear_notifications: ({ projectId }) => {
    const before = NOTIFICATIONS.length;
    for (let i = NOTIFICATIONS.length - 1; i >= 0; i--) {
      if (!projectId || NOTIFICATIONS[i].project_id === projectId) NOTIFICATIONS.splice(i, 1);
    }
    return before - NOTIFICATIONS.length;
  },
  list_activity: ({ filter }) => {
    const f = filter ?? {};
    const search = (f.search ?? "").toLowerCase();
    return ACTIVITY.filter(
      (a) =>
        (!f.project_id || a.project_id === f.project_id) &&
        (!f.task_id || a.task_id === f.task_id) &&
        (!f.event_type || a.event_type === f.event_type) &&
        (!f.outcome || a.outcome === f.outcome) &&
        (!search || a.summary.toLowerCase().includes(search)),
    );
  },
  // The integrated terminal needs a real PTY; the preview opens a tab that explains that.
  terminal_spawn: ({ id, cwd }) => ({ id, shell: "preview", cwd: cwd ?? "C:\\Users\\dev", pid: null }),
  terminal_history: () => ({ data: "The terminal needs the desktop app; this is the browser preview.\r\n", seq: 1 }),
  terminal_write: () => null,
  terminal_resize: () => null,
  terminal_close: () => null,
};
