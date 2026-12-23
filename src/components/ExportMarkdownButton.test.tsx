import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { ExportMarkdownButton } from "./ExportMarkdownButton";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ save: vi.fn() }));

const mockInvoke = vi.mocked(invoke);
const mockSave = vi.mocked(save);

describe("ExportMarkdownButton", () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    mockSave.mockReset();
  });

  it("asks where to save, then exports to that path", async () => {
    mockSave.mockResolvedValue("C:\\Reports\\task.md");
    mockInvoke.mockResolvedValue("C:\\Reports\\task.md");
    render(<ExportMarkdownButton command="export_task_report_markdown" args={{ taskId: "t1" }} defaultName="task-t1.md" />);

    fireEvent.click(screen.getByRole("button", { name: /export markdown/i }));

    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith("export_task_report_markdown", { taskId: "t1", path: "C:\\Reports\\task.md" }),
    );
    expect(mockSave).toHaveBeenCalledWith(expect.objectContaining({ defaultPath: "task-t1.md" }));
    expect(await screen.findByRole("status")).toHaveTextContent("task.md");
  });

  it("does nothing when the save dialog is cancelled", async () => {
    mockSave.mockResolvedValue(null);
    render(<ExportMarkdownButton command="export_project_report_markdown" args={{ projectId: "p1" }} defaultName="p.md" />);

    fireEvent.click(screen.getByRole("button", { name: /export markdown/i }));

    await waitFor(() => expect(mockSave).toHaveBeenCalled());
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it("shows the backend error", async () => {
    mockSave.mockResolvedValue("C:\\x.txt");
    mockInvoke.mockRejectedValue("Choose a .md or .markdown file.");
    render(<ExportMarkdownButton command="export_task_report_markdown" args={{ taskId: "t1" }} defaultName="t.md" />);

    fireEvent.click(screen.getByRole("button", { name: /export markdown/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Choose a .md or .markdown file.");
  });
});
