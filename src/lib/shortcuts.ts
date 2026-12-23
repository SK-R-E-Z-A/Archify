import { useEffect, useRef } from "react";

// The one list of keyboard shortcuts: the handler hook, the command palette hints and the Help screen all
// read it, so a shortcut is never documented in one place and wired differently in another.
// Browser accelerators that WebView2 may claim (Ctrl+N/T/W/R/P, F5) are deliberately not used.
export type ShortcutId =
  | "palette"
  | "go-dashboard"
  | "go-conversations"
  | "go-tasks"
  | "go-reports"
  | "go-settings"
  | "go-help"
  | "toggle-sidebar"
  | "toggle-terminal"
  | "toggle-agent"
  | "focus-composer";

export type Shortcut = {
  id: ShortcutId;
  combo: string; // "mod" is Ctrl on Windows and Linux, Cmd on macOS
  description: string;
  group: "General" | "Navigate" | "Panels";
  allowInInputs?: boolean;
};

export const SHORTCUTS: Shortcut[] = [
  { id: "palette", combo: "mod+k", description: "Open the command palette", group: "General", allowInInputs: true },
  { id: "focus-composer", combo: "/", description: "Write a new task", group: "General" },
  { id: "go-help", combo: "f1", description: "Help and keyboard shortcuts", group: "General", allowInInputs: true },
  { id: "go-dashboard", combo: "mod+1", description: "Dashboard", group: "Navigate", allowInInputs: true },
  { id: "go-conversations", combo: "mod+2", description: "Conversations", group: "Navigate", allowInInputs: true },
  { id: "go-tasks", combo: "mod+3", description: "Tasks", group: "Navigate", allowInInputs: true },
  { id: "go-reports", combo: "mod+4", description: "Reports", group: "Navigate", allowInInputs: true },
  { id: "go-settings", combo: "mod+,", description: "Settings", group: "Navigate", allowInInputs: true },
  { id: "toggle-sidebar", combo: "mod+b", description: "Show or hide the sidebar", group: "Panels", allowInInputs: true },
  { id: "toggle-terminal", combo: "mod+j", description: "Show or hide the terminal", group: "Panels", allowInInputs: true },
  { id: "toggle-agent", combo: "mod+alt+b", description: "Show or hide the agent panel", group: "Panels", allowInInputs: true },
];

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export function comboKeys(combo: string): string[] {
  return combo.split("+").map((part) => {
    if (part === "mod") return isMac ? "⌘" : "Ctrl";
    if (part === "alt") return isMac ? "⌥" : "Alt";
    if (part === "shift") return "Shift";
    if (part.length === 1) return part.toUpperCase();
    return part.toUpperCase();
  });
}

export function shortcutLabel(id: ShortcutId): string {
  const shortcut = SHORTCUTS.find((item) => item.id === id);
  return shortcut ? comboKeys(shortcut.combo).join("+") : "";
}

export function matchesCombo(event: KeyboardEvent, combo: string): boolean {
  const parts = combo.toLowerCase().split("+");
  const key = parts[parts.length - 1];
  const wantMod = parts.includes("mod");
  const wantAlt = parts.includes("alt");
  const wantShift = parts.includes("shift");
  const mod = isMac ? event.metaKey : event.ctrlKey;
  if (mod !== wantMod || event.altKey !== wantAlt) return false;
  // "/" and "," are typed with Shift on some layouts; only enforce Shift when the combo names it.
  if (wantShift && !event.shiftKey) return false;
  const pressed = event.key.toLowerCase();
  if (pressed === key) return true;
  // Letter and digit shortcuts should still fire when Alt or a layout changes the character produced.
  const physical = /^[a-z]$/.test(key) ? `key${key}` : /^[0-9]$/.test(key) ? `digit${key}` : null;
  return physical !== null && event.code.toLowerCase() === physical;
}

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const type = (target as HTMLInputElement).type;
    return !["checkbox", "radio", "button", "submit", "range"].includes(type);
  }
  // xterm captures keys through its own hidden textarea; never steal plain keys from a terminal.
  return Boolean(target.closest(".xterm"));
}

export function useShortcuts(handlers: Partial<Record<ShortcutId, () => void>>) {
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return;
      const typing = isTypingTarget(event.target);
      for (const shortcut of SHORTCUTS) {
        const handler = latest.current[shortcut.id];
        if (!handler) continue;
        if (typing && !shortcut.allowInInputs) continue;
        if (!matchesCombo(event, shortcut.combo)) continue;
        event.preventDefault();
        handler();
        return;
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
