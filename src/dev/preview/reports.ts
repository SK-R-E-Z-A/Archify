// Preview fixtures: task and project reports, derived from the task fixtures.
import type { ProjectReport, TaskRecord, TaskReport } from "../../types";
import { findTask, TASKS } from "./tasks";
import { PROJECTS } from "./workspace";

function taskReport(task: TaskRecord): TaskReport {
  const files = { created: new Set<string>(), modified: new Set<string>(), deleted: new Set<string>() };
  for (const it of task.iterations) {
    it.changed_files.created.forEach((f) => files.created.add(f));
    it.changed_files.modified.forEach((f) => files.modified.add(f));
    it.changed_files.deleted.forEach((f) => files.deleted.add(f));
  }
  const verifications = task.iterations.flatMap((it) => it.verification_results);
  const reviews = task.iterations.flatMap((it) => (it.reviewer_response ? [it.reviewer_response] : []));
  const project = PROJECTS.find((p) => p.id === task.project_id);
  const tokens = task.iterations.length * 18_400;
  return {
    task_id: task.id,
    project_id: task.project_id,
    project_name: project?.name ?? null,
    original_request: task.user_task,
    status: task.state,
    created_at: task.created_at,
    updated_at: task.updated_at,
    elapsed_ms: new Date(task.updated_at).getTime() - new Date(task.created_at).getTime(),
    planning_summary: task.plan?.summary ?? null,
    agents: task.agent_name ? [task.agent_name] : [],
    models: [task.provider_profile_id === "profile-local" ? "qwen2.5-coder:14b" : "claude-sonnet-4-5"],
    execution_attempts: task.iterations.length,
    verification_results: verifications,
    review_results: reviews,
    corrections: reviews.filter((r) => r.verdict === "needs_changes").length,
    retries: Math.max(0, task.iterations.length - 1),
    files_changed: { created: [...files.created], modified: [...files.modified], deleted: [...files.deleted] },
    tests_and_commands: [...new Set(verifications.map((v) => v.command))],
    final_outcome: task.error ?? (task.state === "completed" ? "Completed and verified." : `Task is ${task.state.replace("_", " ")}.`),
    remaining_issues: reviews[reviews.length - 1]?.unresolved_issues ?? [],
    token_input: tokens ? Math.round(tokens * 0.8) : null,
    token_output: tokens ? Math.round(tokens * 0.2) : null,
    token_total: tokens || null,
    known_facts: [`Project root: ${task.project_root}`, `Max iterations: ${task.max_iterations}`],
    unavailable: tokens ? [] : ["Token usage was not reported for this task."],
  };
}

function projectReport(projectId: string): ProjectReport {
  const project = PROJECTS.find((p) => p.id === projectId);
  if (!project) throw `Project ${projectId} was not found.`;
  const tasks = TASKS.filter((t) => t.project_id === projectId);
  const count = (...states: TaskRecord["state"][]) => tasks.filter((t) => states.includes(t.state)).length;
  const verifications = tasks.flatMap((t) => t.iterations.flatMap((it) => it.verification_results));
  const completed = count("completed");
  const finished = completed + count("failed", "cancelled");
  return {
    project_id: project.id,
    name: project.name,
    total_tasks: tasks.length,
    completed_tasks: completed,
    failed_tasks: count("failed"),
    cancelled_tasks: count("cancelled"),
    queued_tasks: count("queued"),
    active_tasks: tasks.length - finished - count("queued"),
    completion_rate: finished ? completed / finished : 0,
    execution_attempts: tasks.reduce((n, t) => n + t.iterations.length, 0),
    retries: tasks.reduce((n, t) => n + Math.max(0, t.iterations.length - 1), 0),
    verification_passed: verifications.filter((v) => v.status === "passed").length,
    verification_failed: verifications.filter((v) => v.status === "failed").length,
    token_input: 88_320,
    token_output: 21_910,
    token_total: 110_230,
    recent_failures: tasks.filter((t) => t.state === "failed").map((t) => `${t.user_task} (${t.error})`),
    recent_tasks: tasks.map((t) => t.user_task),
  };
}

export const handlers: Record<string, (args: any) => unknown> = {
  get_task_report: ({ taskId }) => taskReport(findTask(taskId)),
  get_project_report: ({ projectId }) => projectReport(projectId),
};
