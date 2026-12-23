// Dev-only stand-in for the Tauri backend so the UI can run in a normal browser with sample data.
// main.tsx imports this only when import.meta.env.DEV is true and Tauri is absent.
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { handlers as activity, EXECUTION_EVENTS, ORCHESTRATION_LOGS } from "./preview/activity";
import { handlers as reports } from "./preview/reports";
import { handlers as sessions } from "./preview/sessions";
import { handlers as settings } from "./preview/settings";
import { handlers as tasks } from "./preview/tasks";
import { handlers as workspace } from "./preview/workspace";

type Handler = (args: any) => unknown;

// Events replayed to each new listener of that event, so the live views have something to show.
const REPLAY: Record<string, unknown[]> = {
  orchestration_event: EXECUTION_EVENTS,
  orchestration_log: ORCHESTRATION_LOGS,
};

const plugins: Record<string, Handler> = {
  // The folder picker "chooses" a sample folder so the add-project flow can be tried.
  "plugin:dialog|open": () => "C:\\Users\\dev\\code\\new-project",
  "plugin:window|set_theme": () => null,
};

type Internals = {
  invoke: (cmd: string, args?: any, options?: unknown) => Promise<unknown>;
  callbacks: Map<number, (data: unknown) => void>;
};

export function installPreviewBackend() {
  const all: Record<string, Handler> = { ...workspace, ...tasks, ...sessions, ...reports, ...settings, ...activity, ...plugins };

  mockWindows("main");
  mockIPC(
    (cmd, args) => {
      const handler = all[cmd];
      if (!handler) {
        console.warn("[preview] unhandled command", cmd, args);
        return null;
      }
      return handler(args ?? {});
    },
    { shouldMockEvents: true },
  );

  // Replay sample events to new listeners. The mock keeps callbacks in internals.callbacks;
  // a listener removed before the replay (React StrictMode mounts twice) is skipped.
  const internals = (window as unknown as { __TAURI_INTERNALS__: Internals }).__TAURI_INTERNALS__;
  const invoke = internals.invoke;
  internals.invoke = async (cmd, args, options) => {
    const result = await invoke(cmd, args, options);
    const replay = cmd === "plugin:event|listen" ? REPLAY[args?.event] : undefined;
    if (replay) {
      window.setTimeout(() => {
        for (const payload of replay) {
          internals.callbacks.get(args.handler)?.({ event: args.event, id: args.handler, payload });
        }
      }, 300);
    }
    return result;
  };
}
