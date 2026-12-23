import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { describeError } from "../lib/task";
import { Icon } from "./Icon";

/** Asks where to save, then has the backend write the report as Markdown. */
export function ExportMarkdownButton({ command, args, defaultName }: {
  command: "export_task_report_markdown" | "export_project_report_markdown";
  args: Record<string, string>;
  defaultName: string;
}) {
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function exportReport() {
    setError(null);
    setSaved(null);
    const path = await save({ defaultPath: defaultName, filters: [{ name: "Markdown", extensions: ["md"] }] });
    if (!path) return;
    setBusy(true);
    try {
      const written = await invoke<string>(command, { ...args, path });
      setSaved(written || path);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="secondary-button small" onClick={() => void exportReport()} disabled={busy} aria-busy={busy}>
        {busy ? <span className="spinner" aria-hidden="true" /> : <Icon name="download" size={12} />} Export Markdown
      </button>
      {saved && <span className="inline-success compact" role="status" title={saved}>Saved {saved.split(/[\\/]/).pop()}</span>}
      {error && <span className="inline-error compact" role="alert">{error}</span>}
    </>
  );
}
