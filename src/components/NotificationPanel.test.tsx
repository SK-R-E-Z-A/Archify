import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import type { NotificationRecord } from "../types";
import { NotificationPanel } from "./NotificationPanel";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(() => Promise.resolve(() => {})) }));

const mockInvoke = vi.mocked(invoke);

function note(i: number, overrides: Partial<NotificationRecord> = {}): NotificationRecord {
  return {
    id: `n${i}`,
    created_at: new Date(Date.now() - i * 60000).toISOString(),
    category: "task_failed",
    severity: "error",
    title: `Notification ${i}`,
    message: "Something happened",
    project_id: "p1",
    task_id: `task-${i}`,
    session_id: null,
    agent_id: null,
    read: false,
    dedup_key: null,
    action: null,
    metadata: null,
    ...overrides,
  };
}

let store: NotificationRecord[];

beforeEach(() => {
  store = [];
  mockInvoke.mockImplementation(async (cmd: string, args?: any) => {
    switch (cmd) {
      case "list_notifications": {
        const f = args.filter;
        const rows = store.filter((n) => (!f.project_id || n.project_id === f.project_id) && (!f.unread_only || !n.read));
        return rows.slice(f.offset, f.offset + f.limit);
      }
      case "get_notification_unread_count":
        return store.filter((n) => !n.read && (!args.projectId || n.project_id === args.projectId)).length;
      case "mark_notification_read":
        store.find((n) => n.id === args.id)!.read = args.read;
        return null;
      default:
        return null;
    }
  });
});

const projects = [{ id: "p1", name: "Archify", root: "C:/p1", provider_profile_id: null, created_at: "", last_opened_at: "", pinned: false }];

function listCalls() {
  return mockInvoke.mock.calls.filter(([cmd]) => cmd === "list_notifications");
}

describe("NotificationPanel", () => {
  it("loads once on open, scoped to the active project, and does not refetch in a loop", async () => {
    store = [note(1)];
    render(<NotificationPanel isOpen onClose={() => {}} projects={projects} activeProjectId="p1" />);
    expect(await screen.findByText("Notification 1")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 50));
    expect(listCalls()).toHaveLength(1);
    expect((listCalls()[0][1] as any).filter).toMatchObject({ project_id: "p1", offset: 0, limit: 50 });
    expect(screen.getByText("1 unread")).toBeInTheDocument();
  });

  it("appends the next page on Load more", async () => {
    store = Array.from({ length: 60 }, (_, i) => note(i));
    render(<NotificationPanel isOpen onClose={() => {}} projects={projects} activeProjectId={null} />);
    await screen.findByText("Notification 0");
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByText("Notification 59")).toBeInTheDocument();
    expect(screen.getByText("Notification 0")).toBeInTheDocument();
    const calls = listCalls();
    expect((calls[calls.length - 1][1] as any).filter.offset).toBe(50);
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("marks a notification read, refreshes the count and reports the global count", async () => {
    store = [note(1), note(2)];
    const onUnread = vi.fn();
    render(<NotificationPanel isOpen onClose={() => {}} projects={projects} activeProjectId={null} onUnreadCountChange={onUnread} />);
    await screen.findByText("2 unread");
    fireEvent.click(screen.getByRole("button", { name: 'Mark "Notification 1" as read' }));
    expect(await screen.findByText("1 unread")).toBeInTheDocument();
    expect(onUnread).toHaveBeenLastCalledWith(1);
    expect(screen.getByRole("button", { name: 'Mark "Notification 1" as unread' })).toBeInTheDocument();
  });

  it("closes on Escape", async () => {
    const onClose = vi.fn();
    render(<NotificationPanel isOpen onClose={onClose} projects={projects} activeProjectId={null} />);
    await waitFor(() => expect(listCalls()).toHaveLength(1));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
