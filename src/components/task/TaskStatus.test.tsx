import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { AgentLoop, AgentRoles, isInterrupted, loopStage, taskStatus } from "./TaskStatus";

describe("taskStatus", () => {
  it("never presents a failed, cancelled or interrupted task as successful", () => {
    for (const state of ["failed", "cancelled"] as const) {
      const status = taskStatus({ state, error: null });
      expect(status.tone).not.toBe("success");
      expect(status.finished).toBe(true);
    }
    const interrupted = taskStatus({ state: "cancelled", error: "Task was interrupted by an application restart. Retry it." });
    expect(interrupted).toMatchObject({ key: "interrupted", label: "Interrupted", tone: "warning" });
  });

  it("names the acting role and marks only real work as live", () => {
    expect(taskStatus({ state: "planning" })).toMatchObject({ role: "prompt", live: true });
    expect(taskStatus({ state: "executing" })).toMatchObject({ role: "coding", live: true });
    expect(taskStatus({ state: "awaiting_approval" })).toMatchObject({ role: "you", live: false, tone: "highlight" });
    expect(taskStatus({ state: "completed" })).toMatchObject({ role: null, live: false });
    expect(isInterrupted({ state: "failed", error: "interrupted by application restart" })).toBe(false);
  });
});

describe("loop and roles", () => {
  it("maps states to loop stages", () => {
    expect(loopStage({ state: "executing" })).toBe("execute");
    expect(loopStage({ state: "verifying" })).toBe("report");
    expect(loopStage({ state: "reviewing" })).toBe("review");
    expect(loopStage({ state: "retrying" })).toBe("correct");
    expect(loopStage({ state: "planning" })).toBeNull();
    expect(loopStage(null)).toBeNull();
  });

  it("highlights the current stage and the active agent", () => {
    render(
      <>
        <AgentRoles task={{ state: "reviewing" }} />
        <AgentLoop task={{ state: "reviewing" }} />
      </>,
    );
    expect(screen.getByText("Review").closest("li")).toHaveAttribute("aria-current", "step");
    expect(screen.getByText("Prompt Agent").closest("[data-role]")).toHaveClass("active");
    expect(screen.getByText("Coding Agent").closest("[data-role]")).not.toHaveClass("active");
  });
});
