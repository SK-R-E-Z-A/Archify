import { describe, expect, it } from "vitest";
import type { ProjectRecord, SessionRecord, TaskRecord } from "../../types";
import { belongsToProject, buildProjectMap, neighbourhood, topArea } from "./mapModel";

const project: ProjectRecord = { id: "p1", name: "Alpha", root: "C:\\code\\alpha", provider_profile_id: "prof", created_at: "1", last_opened_at: "1", pinned: false };

function task(id: string, patch: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id, user_task: `Task ${id}`, project_root: "C:\\code\\alpha", state: "completed", plan: null, task_graph: null,
    iteration: 1, max_iterations: 3, created_at: id, updated_at: id, error: null, project_id: "p1",
    provider_profile_id: null, agent_name: "claude", priority: 0, queued_at: null, recovery_attempts: 0,
    iterations: [{
      iteration: 1, coding_prompt: "", executor_result: null, diff_summary: null, verification_results: [], reviewer_response: null,
      started_at: "1", completed_at: null,
      changed_files: { created: ["src/a.ts"], modified: ["C:\\code\\alpha\\src\\b.ts", "README.md"], deleted: [] },
    }],
    ...patch,
  };
}

describe("project map", () => {
  it("groups changed files into top-level areas, never single files", () => {
    expect(topArea("src/a/b.ts", "C:/x")).toBe("src/");
    expect(topArea("C:\\code\\alpha\\src\\b.ts", "C:\\code\\alpha")).toBe("src/");
    expect(topArea("README.md", "C:/x")).toBe("(project root)");
  });

  it("keeps other projects' tasks and conversations out", () => {
    const other = task("o", { project_id: "p2" });
    expect(belongsToProject(other, project)).toBe(false);
    expect(belongsToProject({ project_id: null, project_root: "c:\\code\\alpha\\" }, project)).toBe(true);
    const sessions = [{ id: "s1", title: "Chat", project_id: "p2", messages: [], kind: "prompt", updated_at: "1", error: null }] as unknown as SessionRecord[];
    const map = buildProjectMap({ project, tasks: [task("a"), other], sessions, profiles: [], instructions: [] });
    expect(map.nodes.filter((n) => n.column === "tasks")).toHaveLength(1);
    expect(map.nodes.some((n) => n.column === "conversations")).toBe(false);
  });

  it("links tasks to the areas, profile and agent they really used", () => {
    const map = buildProjectMap({ project, tasks: [task("a"), task("b")], sessions: [], profiles: [], instructions: [] });
    const src = map.edges.find((e) => e.to === "area:src/" && e.from === "task:a");
    expect(src?.weight).toBe(2);
    expect(map.edges).toContainEqual({ from: "task:a", to: "profile:prof", weight: 1 });
    expect(map.nodes.find((n) => n.id === "area:src/")?.sub).toBe("2 files changed");
    expect([...neighbourhood(map.edges, "agent:claude")].sort()).toEqual(["agent:claude", "task:a", "task:b"]);
  });
});
