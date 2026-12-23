import { describe, expect, it } from "vitest";
import type { IterationRecord, TaskRecord } from "../../types";
import { buildGraph } from "./model";
import { clampPan, descendants, layoutTree, NODE_H, NODE_W, wheelIntent } from "./layout";

function task(patch: Partial<TaskRecord>): TaskRecord {
  return {
    id: "t1", user_task: "Add search", project_root: "C:/p", state: "executing", plan: null, task_graph: null,
    iteration: 1, max_iterations: 3, iterations: [], created_at: "1", updated_at: "1", error: null,
    project_id: null, provider_profile_id: null, agent_name: null, priority: 0, queued_at: null, recovery_attempts: 0,
    ...patch,
  };
}

function attempt(exit: number, verify: "passed" | "failed", verdict: "complete" | "needs_changes"): IterationRecord {
  return {
    iteration: 1, coding_prompt: "", diff_summary: null, started_at: "1", completed_at: "2",
    executor_result: { exit_code: exit, stdout: "", stderr: "", timed_out: false, duration_ms: 1000 },
    changed_files: { created: ["a.ts"], modified: [], deleted: [] },
    verification_results: [{ command: "npm test", status: verify, exit_code: verify === "passed" ? 0 : 1, output: "" }],
    reviewer_response: { verdict, findings: "ok", unresolved_issues: [], suggested_fix: null },
  };
}

describe("buildGraph", () => {
  it("never shows flat plan steps as done and has no outcome while running", () => {
    const { nodes } = buildGraph(task({ plan: { summary: "s", steps: ["one", "two"], acceptance_criteria: [] } }));
    expect(nodes.filter((n) => n.kind === "step").map((n) => n.state)).toEqual(["planned", "planned"]);
    expect(nodes.some((n) => n.kind === "outcome")).toBe(false);
  });

  it("hangs graph steps under their dependency and keeps extra dependencies as dashed edges", () => {
    const { nodes, edges } = buildGraph(task({
      plan: { summary: "s", steps: [], acceptance_criteria: [] },
      task_graph: { components: [
        { id: "a", description: "A", state: "completed", depends_on: [], acceptance_criteria: [], error: null },
        { id: "b", description: "B", state: "running", depends_on: [], acceptance_criteria: [], error: null },
        { id: "c", description: "C", state: "pending", depends_on: ["a", "b", "ghost"], acceptance_criteria: [], error: null },
      ] },
    }));
    expect(nodes.find((n) => n.id === "step:c")?.parent).toBe("step:b");
    expect(edges).toContainEqual({ from: "step:a", to: "step:c", dependency: true });
    expect(edges.some((e) => e.from.includes("ghost"))).toBe(false);
  });

  it("shows retries as corrections and a failed outcome, never a completion", () => {
    const { nodes } = buildGraph(task({ state: "failed", error: "budget spent", iterations: [attempt(1, "failed", "needs_changes"), attempt(0, "failed", "needs_changes")] }));
    expect(nodes.filter((n) => n.kind === "attempt").map((n) => n.label)).toEqual(["Attempt 1", "Correction 1"]);
    expect(nodes.find((n) => n.kind === "outcome")).toMatchObject({ label: "Failed", state: "failed" });
    expect(nodes.find((n) => n.kind === "review")?.state).toBe("failed");
  });

  it("labels an interrupted task and only completes a really completed one", () => {
    const interrupted = buildGraph(task({ state: "cancelled", error: "Task was interrupted by an application restart" }));
    expect(interrupted.nodes.find((n) => n.kind === "outcome")?.label).toBe("Interrupted");
    const done = buildGraph(task({ state: "completed", iterations: [attempt(0, "passed", "complete")] }));
    expect(done.nodes.find((n) => n.kind === "outcome")).toMatchObject({ label: "Completed", state: "completed" });
  });
});

describe("layoutTree", () => {
  const nodes = [
    { id: "r", parent: null }, { id: "a", parent: "r" }, { id: "b", parent: "r" }, { id: "a1", parent: "a" },
  ];

  it("centres parents over children without overlaps", () => {
    const { positions } = layoutTree(nodes, "down");
    const p = (id: string) => positions.get(id)!;
    expect(p("r").x).toBe((p("a").x + p("b").x) / 2);
    expect(p("a1").y).toBeGreaterThan(p("a").y);
    const placed = [...positions.values()];
    for (const one of placed) for (const two of placed) {
      if (one === two) continue;
      expect(Math.abs(one.x - two.x) >= NODE_W || Math.abs(one.y - two.y) >= NODE_H).toBe(true);
    }
  });

  it("swaps axes for left-to-right and hides collapsed subtrees", () => {
    const right = layoutTree(nodes, "right");
    expect(right.positions.get("a1")!.x).toBeGreaterThan(right.positions.get("a")!.x);
    const folded = layoutTree(nodes.filter((n) => !descendants(nodes, "a").has(n.id)), "down", new Set(["a"]));
    expect(folded.positions.has("a1")).toBe(false);
  });
});

describe("graph navigation", () => {
  it("pans on a touchpad scroll and zooms on a pinch or a mouse wheel", () => {
    expect(wheelIntent({ deltaX: 3, deltaY: 7.5, deltaMode: 0, ctrlKey: false })).toBe("pan");
    expect(wheelIntent({ deltaX: 0, deltaY: 4, deltaMode: 0, ctrlKey: false })).toBe("pan");
    expect(wheelIntent({ deltaX: 0, deltaY: -12.2, deltaMode: 0, ctrlKey: true })).toBe("zoom");
    expect(wheelIntent({ deltaX: 0, deltaY: 100, deltaMode: 0, ctrlKey: false })).toBe("zoom");
    expect(wheelIntent({ deltaX: 0, deltaY: 3, deltaMode: 1, ctrlKey: false })).toBe("zoom");
  });

  it("never lets the tree leave the viewport", () => {
    // A wide tree (1000 px) in a 400 px viewport: its edges may not pull inside the padding.
    expect(clampPan(500, 1000, 400, 40)).toBe(40);
    expect(clampPan(-2000, 1000, 400, 40)).toBe(400 - 40 - 1000);
    expect(clampPan(-100, 1000, 400, 40)).toBe(-100);
    // A small tree (100 px) stays inside the viewport.
    expect(clampPan(-50, 100, 400, 40)).toBe(40);
    expect(clampPan(900, 100, 400, 40)).toBe(400 - 40 - 100);
  });
});
