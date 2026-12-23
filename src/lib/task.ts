import type { TaskState, ReviewerVerdict, VerificationStatus, ChangedFiles, IterationRecord, TaskRecord, ComponentState, TaskGraph, UsageBucketStats, TaskProblem } from "../types";

export const TASK_STATE_LABELS: Record<TaskState, string> = {
  idle: "Idle",
  queued: "Queued",
  planning: "Planning",
  awaiting_approval: "Awaiting approval",
  executing: "Executing",
  verifying: "Verifying",
  reviewing: "Reviewing",
  retrying: "Retrying",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
};

export const TERMINAL_TASK_STATES: TaskState[] = ["completed", "failed", "cancelled"];

export const COMPONENT_STATE_LABELS: Record<ComponentState, string> = {
  pending: "Pending",
  ready: "Ready",
  running: "Running",
  verifying: "Verifying",
  completed: "Completed",
  failed: "Failed",
  retrying: "Retrying",
  skipped: "Skipped",
};

export const VERIFICATION_STATUS_LABELS: Record<VerificationStatus, string> = {
  passed: "Passed",
  failed: "Failed",
  skipped: "Skipped",
  unavailable: "Unavailable",
};

export const REVIEW_VERDICT_LABELS: Record<ReviewerVerdict, string> = {
  complete: "Complete",
  needs_changes: "Needs changes",
  blocked: "Blocked",
};

export function describeError(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return "Unknown error";
}

/** True for loopback endpoints, which do not require an API key. */
export function isLocalEndpointUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

export function isTerminalTask(task: TaskRecord) {
  return TERMINAL_TASK_STATES.includes(task.state);
}

export function isBlockedFailure(task: TaskRecord) {
  return (
    task.state === "failed" &&
    ((task.error ?? "").startsWith("Reviewer reported unresolvable blocker") ||
      (task.error ?? "").startsWith("Graph is blocked"))
  );
}

export function taskStateClass(state: TaskState) {
  switch (state) {
    case "completed":
      return "state-completed";
    case "failed":
      return "state-failed";
    case "cancelled":
      return "state-cancelled";
    case "awaiting_approval":
      return "state-awaiting";
    default:
      return "state-active";
  }
}

export function componentStateClass(state: ComponentState) {
  switch (state) {
    case "completed":
      return "component-completed";
    case "failed":
      return "component-failed";
    case "skipped":
      return "component-skipped";
    case "running":
    case "verifying":
    case "retrying":
      return "component-active";
    default:
      return "component-idle";
  }
}

export function verificationStatusClass(status: VerificationStatus) {
  return `verification-${status}`;
}

export function verdictClass(verdict: ReviewerVerdict | null) {
  if (verdict === "complete") return "verdict-complete";
  if (verdict === "needs_changes") return "verdict-needs-changes";
  if (verdict === "blocked") return "verdict-blocked";
  return "verdict-none";
}

export function changedFilesAll(files: ChangedFiles | null | undefined): string[] {
  if (!files) return [];
  return [...files.created, ...files.modified, ...files.deleted];
}

export function changedFilesCount(files: ChangedFiles | null | undefined): number {
  return changedFilesAll(files).length;
}

export function collectTaskChangedFiles(task: TaskRecord): ChangedFiles {
  const created = new Set<string>();
  const modified = new Set<string>();
  const deleted = new Set<string>();
  for (const iteration of task.iterations) {
    iteration.changed_files.created.forEach((path) => created.add(path));
    iteration.changed_files.modified.forEach((path) => modified.add(path));
    iteration.changed_files.deleted.forEach((path) => deleted.add(path));
  }
  return {
    created: [...created].sort(),
    modified: [...modified].sort(),
    deleted: [...deleted].sort(),
  };
}

export function verificationBlocksCompletion(iteration: IterationRecord) {
  return iteration.verification_results.some(
    (verification) => verification.status !== "passed",
  );
}

export function effectiveVerdict(iteration: IterationRecord): ReviewerVerdict | null {
  if (verificationBlocksCompletion(iteration)) return "needs_changes";
  return iteration.reviewer_response?.verdict ?? null;
}

export function graphProgress(graph: TaskGraph | null) {
  const components = graph?.components ?? [];
  const completed = components.filter((c) => c.state === "completed").length;
  const skipped = components.filter((c) => c.state === "skipped").length;
  const failed = components.filter((c) => c.state === "failed").length;
  const done = completed;
  const total = components.length;
  return {
    total,
    completed,
    skipped,
    failed,
    done,
    percent: total === 0 ? 0 : Math.round((done / total) * 100),
  };
}

export function dependencyLabel(graph: TaskGraph, id: string) {
  const index = graph.components.findIndex((component) => component.id === id);
  return index >= 0 ? `step ${index + 1}` : id;
}

export function taskProgressLabel(task: TaskRecord) {
  if (task.state === "awaiting_approval") return "awaiting approval";
  if (task.task_graph) {
    const progress = graphProgress(task.task_graph);
    return `${progress.done}/${progress.total} steps complete`;
  }
  return `iteration ${task.iteration}/${task.max_iterations}`;
}

export function formatDuration(durationMs: number) {
  if (durationMs < 1000) return `${durationMs} ms`;
  return `${(durationMs / 1000).toFixed(1)} s`;
}

export function formatTimestamp(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

export function shortId(id: string) {
  return id.slice(0, 8);
}

export function projectName(path: string) {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

export function parseList(value: string): string[] {
  return value
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function taskResultTitle(task: TaskRecord) {
  if (task.state === "completed") {
    return task.task_graph
      ? "Task completed"
      : `Task completed on iteration ${task.iteration}`;
  }
  if (task.state === "cancelled") return "Task cancelled";

  const error = task.error ?? "";
  if (error.startsWith("Graph is blocked")) return "Execution blocked";
  if (error.startsWith("Reviewer reported unresolvable blocker")) {
    return "Blocked by the reviewer";
  }
  if (error.startsWith("Iteration limit reached")) return "Iteration limit reached";
  if (error.startsWith("Repeated failure")) return "Repeated failure detected";
  return "Task failed";
}

export function taskResultClass(task: TaskRecord) {
  if (task.state === "completed") return "result-success";
  if (task.state === "cancelled") return "result-neutral";
  if (isBlockedFailure(task)) return "result-blocked";
  return "result-error";
}

export function taskNextStep(task: TaskRecord) {
  if (task.state === "completed") {
    return "Review the changed files below, then start a new task when you are ready for the next change.";
  }
  if (task.state === "cancelled") {
    if ((task.error ?? "").includes("interrupted by application restart")) {
      return "The app restarted while this task was running, so it was not resumed. Review the workspace, then start a new task.";
    }
    return "The task was stopped before completion. Start a new task when you are ready.";
  }
  const error = task.error ?? "";
  if (error.startsWith("Reviewer reported unresolvable blocker")) {
    return "The reviewer found a blocker that another iteration cannot resolve. Clarify the task or reduce its scope, then start a new task.";
  }
  if (error.startsWith("Graph is blocked")) {
    return "No runnable steps remain because a prerequisite failed or was skipped. Review the failed step below, then start a new task.";
  }
  if (error.startsWith("Iteration limit reached")) {
    return "Raise Max Iterations in Provider Configuration, or narrow the task, then start a new task.";
  }
  if (error.startsWith("Repeated failure")) {
    return "The same issue persisted across iterations. Review the unresolved issues below and clarify the task before retrying.";
  }
  return "Review the error above, fix any environment or provider issue, then start a new task.";
}

export function collectTaskProblems(task: TaskRecord): TaskProblem[] {
  const problems: TaskProblem[] = [];

  if (task.error) {
    problems.push({ title: "Task error", detail: task.error });
  }

  task.task_graph?.components.forEach((component) => {
    if (component.error) {
      problems.push({
        title: `${component.id} failed`,
        detail: component.error,
      });
    }
  });

  task.iterations.forEach((iteration) => {
    iteration.verification_results
      .filter((verification) => verification.status !== "passed")
      .forEach((verification) => {
        const exit =
          verification.exit_code === null
            ? ""
            : ` (exit ${verification.exit_code})`;
        problems.push({
          title: `Iteration ${iteration.iteration}: verification ${VERIFICATION_STATUS_LABELS[verification.status].toLowerCase()}`,
          detail: `${verification.command}${exit}${verification.output ? `\n${verification.output}` : ""}`,
        });
      });

    const review = iteration.reviewer_response;
    if (review) {
      if (review.verdict === "blocked") {
        problems.push({
          title: `Iteration ${iteration.iteration}: reviewer blocked the task`,
          detail: review.findings,
        });
      }
      review.unresolved_issues.forEach((issue) => {
        problems.push({
          title: `Iteration ${iteration.iteration}: unresolved issue`,
          detail: issue,
        });
      });
    }

    const executor = iteration.executor_result;
    if (
      executor &&
      (executor.timed_out ||
        (executor.exit_code !== null && executor.exit_code !== 0))
    ) {
      problems.push({
        title: `Iteration ${iteration.iteration}: executor ${
          executor.timed_out
            ? "timed out"
            : `exited with code ${executor.exit_code}`
        }`,
        detail:
          executor.stderr.trim() ||
          executor.stdout.trim() ||
          "No executor output was captured.",
      });
    }
  });

  return problems;
}

export function latestExecutorOutput(task: TaskRecord | null): string {
  const iteration = task?.iterations[task.iterations.length - 1];
  const executor = iteration?.executor_result;
  if (!executor) return "";

  const sections: string[] = [
    `$ executor (exit ${executor.exit_code ?? "n/a"} · ${formatDuration(executor.duration_ms)}${
      executor.timed_out ? " · timed out" : ""
    })`,
  ];
  if (executor.stdout.trim()) sections.push(executor.stdout.trimEnd());
  if (executor.stderr.trim()) sections.push(`[stderr]\n${executor.stderr.trimEnd()}`);
  return sections.join("\n\n");
}



export function formatTokenCount(value: number | null | undefined): string {
  if (value == null) return "unknown";
  return value.toLocaleString();
}

export function usageBucketRows(
  buckets: Record<string, UsageBucketStats>,
): Array<[string, UsageBucketStats]> {
  return Object.entries(buckets).sort((a, b) => b[1].total_tokens - a[1].total_tokens);
}
