import type { TaskRecord } from "../../types";
import type { IconName } from "../Icon";
import { isInterrupted } from "../task/TaskStatus";

// The Live Work Graph model: a tree built only from what the task record actually contains
// (docs/GRAPH_HISTORY.md: "Use actual application relationships... Never invent nodes or dependencies").
export type NodeKind = "task" | "plan" | "step" | "attempt" | "verification" | "review" | "files" | "outcome";
export type NodeState = "pending" | "queued" | "running" | "completed" | "failed" | "blocked" | "cancelled" | "attention" | "planned";

export type GraphNode = {
  id: string;
  parent: string | null;
  kind: NodeKind;
  label: string;
  state: NodeState;
  agent?: "Prompt Agent" | "Coding Agent" | "Archify";
  /** Facts Archify observed itself (exit codes, verification, file changes). */
  observed?: string[];
  /** Text the agents wrote about their own work (not independently verified). */
  claimed?: string[];
};

export type GraphEdge = { from: string; to: string; dependency?: boolean };

export const KIND_INFO: Record<NodeKind, { label: string; icon: IconName }> = {
  task: { label: "Task", icon: "layers" },
  plan: { label: "Plan", icon: "sparkle" },
  step: { label: "Steps", icon: "tasks" },
  attempt: { label: "Attempts", icon: "code" },
  verification: { label: "Verification", icon: "check-circle" },
  review: { label: "Reviews", icon: "eye" },
  files: { label: "Files", icon: "file" },
  outcome: { label: "Outcome", icon: "star" },
};

export const STATE_INFO: Record<NodeState, { label: string; icon: IconName }> = {
  pending: { label: "Pending", icon: "clock" },
  planned: { label: "Planned", icon: "clock" },
  queued: { label: "Queued", icon: "clock" },
  running: { label: "Running", icon: "activity" },
  completed: { label: "Done", icon: "check" },
  failed: { label: "Failed", icon: "x-circle" },
  blocked: { label: "Blocked", icon: "alert" },
  cancelled: { label: "Cancelled", icon: "stop" },
  attention: { label: "Needs you", icon: "alert-circle" },
};

const LIVE_TASK = new Set(["planning", "executing", "verifying", "reviewing", "retrying"]);

function taskNodeState(task: TaskRecord): NodeState {
  if (isInterrupted(task)) return "cancelled";
  switch (task.state) {
    case "completed": return "completed";
    case "failed": return "failed";
    case "cancelled": return "cancelled";
    case "awaiting_approval": return "attention";
    case "queued": return "queued";
    case "idle": return "pending";
    default: return "running";
  }
}

const COMPONENT_STATE: Record<string, NodeState> = {
  pending: "pending", ready: "queued", running: "running", verifying: "running",
  retrying: "running", completed: "completed", failed: "failed", skipped: "cancelled",
};

export function buildGraph(task: TaskRecord): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const add = (node: GraphNode) => {
    nodes.push(node);
    if (node.parent) edges.push({ from: node.parent, to: node.id });
  };
  const live = LIVE_TASK.has(task.state);

  add({ id: "task", parent: null, kind: "task", label: task.user_task, state: taskNodeState(task), observed: [`State: ${task.state}`, `Created ${task.created_at}`] });

  if (task.plan || task.task_graph) {
    add({
      id: "plan",
      parent: "task",
      kind: "plan",
      label: task.plan?.summary || "Plan",
      state: task.state === "planning" ? "running" : task.state === "awaiting_approval" ? "attention" : "completed",
      agent: "Prompt Agent",
      claimed: task.plan ? [task.plan.summary, ...task.plan.acceptance_criteria.map((c) => `Accept: ${c}`)] : undefined,
    });
  } else if (task.state === "planning") {
    add({ id: "plan", parent: "task", kind: "plan", label: "Drafting the plan", state: "running", agent: "Prompt Agent" });
  }

  if (task.task_graph) {
    const ids = new Set(task.task_graph.components.map((c) => c.id));
    for (const component of task.task_graph.components) {
      const deps = component.depends_on.filter((dep) => ids.has(dep));
      // Hang each step under its last real dependency so the tree depth follows the dependency order;
      // any other dependency is drawn as an extra dashed edge.
      const parent = deps.length ? `step:${deps[deps.length - 1]}` : "plan";
      add({
        id: `step:${component.id}`,
        parent,
        kind: "step",
        label: component.description,
        state: COMPONENT_STATE[component.state] ?? "pending",
        agent: "Coding Agent",
        observed: [`Step state: ${component.state}`, ...(component.error ? [`Error: ${component.error}`] : [])],
        claimed: component.acceptance_criteria.map((c) => `Accept: ${c}`),
      });
      for (const dep of deps.slice(0, -1)) edges.push({ from: `step:${dep}`, to: `step:${component.id}`, dependency: true });
    }
  } else if (task.plan) {
    // A flat plan's steps have no recorded per-step state, so they are shown as planned, never as done.
    task.plan.steps.forEach((step, index) =>
      add({ id: `step:${index}`, parent: "plan", kind: "step", label: step, state: "planned", agent: "Coding Agent" }),
    );
  }

  task.iterations.forEach((record, index) => {
    const id = `attempt:${record.iteration}:${index}`;
    const last = index === task.iterations.length - 1;
    const exit = record.executor_result?.exit_code;
    const attemptState: NodeState = !record.executor_result
      ? last && live ? "running" : "pending"
      : record.executor_result.timed_out || (exit !== null && exit !== 0) ? "failed" : "completed";
    add({
      id,
      parent: "task",
      kind: "attempt",
      label: index === 0 ? "Attempt 1" : `Correction ${index}`,
      state: attemptState,
      agent: "Coding Agent",
      observed: record.executor_result
        ? [`Exit code: ${exit ?? "none"}`, `Duration: ${Math.round(record.executor_result.duration_ms / 1000)} s`, ...(record.executor_result.timed_out ? ["Timed out"] : [])]
        : ["No executor result recorded yet"],
    });
    record.verification_results.forEach((result, vIndex) =>
      add({
        id: `${id}:verify:${vIndex}`,
        parent: id,
        kind: "verification",
        label: result.command,
        state: result.status === "passed" ? "completed" : result.status === "failed" ? "failed" : "cancelled",
        agent: "Archify",
        observed: [`Status: ${result.status}`, `Exit code: ${result.exit_code ?? "none"}`, ...(result.output ? [result.output.slice(0, 600)] : [])],
      }),
    );
    const files = [...record.changed_files.created, ...record.changed_files.modified, ...record.changed_files.deleted];
    if (files.length) {
      add({
        id: `${id}:files`,
        parent: id,
        kind: "files",
        label: `${files.length} file${files.length === 1 ? "" : "s"} changed`,
        state: "completed",
        agent: "Archify",
        observed: [
          ...record.changed_files.created.map((f) => `+ ${f}`),
          ...record.changed_files.modified.map((f) => `~ ${f}`),
          ...record.changed_files.deleted.map((f) => `- ${f}`),
        ],
      });
    }
    if (record.reviewer_response) {
      const verdict = record.reviewer_response.verdict;
      add({
        id: `${id}:review`,
        parent: id,
        kind: "review",
        label: verdict === "complete" ? "Review: complete" : verdict === "blocked" ? "Review: blocked" : "Review: needs changes",
        state: verdict === "complete" ? "completed" : verdict === "blocked" ? "blocked" : "failed",
        agent: "Prompt Agent",
        claimed: [record.reviewer_response.findings, ...record.reviewer_response.unresolved_issues.map((i) => `Unresolved: ${i}`)].filter(Boolean),
      });
    }
  });

  // An outcome node appears only once the task has really finished; completion only after verified completion.
  if (task.state === "completed") {
    add({ id: "outcome", parent: "task", kind: "outcome", label: "Completed", state: "completed", agent: "Archify" });
  } else if (task.state === "failed" || task.state === "cancelled") {
    add({
      id: "outcome",
      parent: "task",
      kind: "outcome",
      label: isInterrupted(task) ? "Interrupted" : task.state === "failed" ? "Failed" : "Cancelled",
      state: task.state === "failed" ? "failed" : "cancelled",
      agent: "Archify",
      observed: task.error ? [task.error] : undefined,
    });
  }

  return { nodes, edges };
}
