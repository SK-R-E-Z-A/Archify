import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ActivityFeed, describeEvent, type ActivityRecord } from "./ActivityFeed";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));

const mockInvoke = vi.mocked(invoke);
const mockListen = vi.mocked(listen);

function record(id: string, minutesAgo: number, overrides: Partial<ActivityRecord> = {}): ActivityRecord {
  return {
    id,
    timestamp: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
    event_type: "task_completed",
    summary: "Task task-1 transitioned verifying -> completed",
    project_id: "p1",
    task_id: "task-1",
    agent_id: null,
    session_id: null,
    iteration: 1,
    outcome: "success",
    dedup_key: null,
    metadata: null,
    ...overrides,
  };
}

const projects = [{ id: "p1", name: "Archify" }];
let pages: ActivityRecord[][];
let liveHandler: ((event: { payload: ActivityRecord }) => void) | null;

beforeEach(() => {
  pages = [[record("a1", 1)]];
  liveHandler = null;
  mockInvoke.mockImplementation(async (cmd, args) => {
    if (cmd === "list_task_history") return [{ id: "task-1", user_task: "Add keyboard shortcuts" }];
    if (cmd === "list_activity") {
      const offset = (args as { filter: { offset: number } }).filter.offset;
      return pages[offset === 0 ? 0 : 1] ?? [];
    }
    throw new Error(`unexpected ${cmd}`);
  });
  mockListen.mockImplementation(async (_event, handler) => {
    liveHandler = handler as typeof liveHandler;
    return () => {};
  });
});

const activityCalls = () => mockInvoke.mock.calls.filter(([cmd]) => cmd === "list_activity");

describe("ActivityFeed", () => {
  it("loads once on open, scoped to the active project, and shows task names", async () => {
    render(<ActivityFeed isOpen onClose={() => {}} projects={projects} activeProjectId="p1" />);
    expect(await screen.findByText("Task “Add keyboard shortcuts” transitioned verifying → completed")).toBeInTheDocument();
    expect(screen.getByText("Today")).toBeInTheDocument();
    // The old effect reset the filter on every run and refetched forever.
    await new Promise((r) => setTimeout(r, 50));
    expect(activityCalls()).toHaveLength(1);
    expect(activityCalls()[0][1]).toEqual({ filter: { project_id: "p1", outcome: null, since: null, search: null, limit: 50, offset: 0 } });
  });

  it("appends the next page with Load more instead of resetting", async () => {
    pages = [Array.from({ length: 50 }, (_, i) => record(`a${i}`, i)), [record("b1", 500)]];
    render(<ActivityFeed isOpen onClose={() => {}} projects={projects} activeProjectId={null} />);
    fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
    await screen.findByText("51 events");
    expect(activityCalls()[activityCalls().length - 1][1]).toMatchObject({ filter: { offset: 50 } });
  });

  it("opens a task, closes on Escape and prepends matching live events", async () => {
    const onClose = vi.fn();
    const onNavigate = vi.fn();
    render(<ActivityFeed isOpen onClose={onClose} projects={projects} activeProjectId="p1" onNavigateToTask={onNavigate} />);
    await screen.findByText("Completed");
    await waitFor(() => expect(liveHandler).not.toBeNull());

    act(() => liveHandler!({ payload: record("live", 0, { event_type: "task_failed", outcome: "failure", summary: "boom" }) }));
    act(() => liveHandler!({ payload: record("other", 0, { project_id: "p2", summary: "elsewhere" }) }));
    expect(screen.getByText("boom")).toBeInTheDocument();
    expect(screen.queryByText("elsewhere")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("boom"));
    expect(onNavigate).toHaveBeenCalledWith("task-1", "p1");

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("describes real backend event types", () => {
    expect(describeEvent({ event_type: "task_awaiting_approval", outcome: "info" })).toMatchObject({ label: "Needs your approval", tone: "highlight" });
    expect(describeEvent({ event_type: "processtimedout", outcome: "failure" })).toMatchObject({ label: "Process timed out", tone: "danger" });
    expect(describeEvent({ event_type: "something_new", outcome: "cancelled" })).toMatchObject({ label: "Something new", tone: "neutral" });
  });
});
