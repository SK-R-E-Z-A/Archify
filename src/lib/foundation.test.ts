import { describe, expect, it } from "vitest";
import { DEFAULT_APPEARANCE, sanitizeAppearance } from "./appearance";
import { matchesCombo } from "./shortcuts";
import { rankCommands, type Command } from "../components/CommandPalette";

const key = (init: KeyboardEventInit) => new KeyboardEvent("keydown", init);

describe("sanitizeAppearance", () => {
  it("defaults to Dark Red, medium text and comfortable density", () => {
    expect(sanitizeAppearance(undefined)).toEqual(DEFAULT_APPEARANCE);
    expect(DEFAULT_APPEARANCE).toMatchObject({ theme: "dark", fontSize: "m", density: "comfortable" });
  });

  it("keeps valid values and replaces unknown ones field by field", () => {
    expect(sanitizeAppearance({ theme: "light", fontSize: "xl", density: "focus", motion: 3 })).toEqual({
      theme: "light",
      fontSize: "m",
      density: "focus",
      motion: "system",
    });
  });
});

describe("matchesCombo", () => {
  it("matches modifier shortcuts exactly", () => {
    expect(matchesCombo(key({ key: "k", code: "KeyK", ctrlKey: true }), "mod+k")).toBe(true);
    expect(matchesCombo(key({ key: "k", code: "KeyK" }), "mod+k")).toBe(false);
    expect(matchesCombo(key({ key: "b", code: "KeyB", ctrlKey: true, altKey: true }), "mod+b")).toBe(false);
    expect(matchesCombo(key({ key: "b", code: "KeyB", ctrlKey: true, altKey: true }), "mod+alt+b")).toBe(true);
    expect(matchesCombo(key({ key: ",", code: "Comma", ctrlKey: true }), "mod+,")).toBe(true);
    expect(matchesCombo(key({ key: "F1", code: "F1" }), "f1")).toBe(true);
  });

  it("falls back to the physical key only for letters and digits", () => {
    expect(matchesCombo(key({ key: "∫", code: "KeyB", ctrlKey: true, altKey: true }), "mod+alt+b")).toBe(true);
    expect(matchesCombo(key({ key: "!", code: "Digit1", ctrlKey: true }), "mod+1")).toBe(true);
    // A key with no code must not match a punctuation shortcut.
    expect(matchesCombo(key({ key: "a", code: "" }), "/")).toBe(false);
  });
});

describe("rankCommands", () => {
  const command = (title: string, keywords = ""): Command => ({ id: title, title, group: "Go to", keywords, run: () => {} });
  const commands = [command("Open settings"), command("Settings: Appearance", "theme dark light"), command("Tasks")];

  it("returns everything in order for an empty query", () => {
    expect(rankCommands(commands, "  ").map((c) => c.title)).toEqual(["Open settings", "Settings: Appearance", "Tasks"]);
  });

  it("ranks title prefixes above word prefixes and keyword matches", () => {
    expect(rankCommands(commands, "set").map((c) => c.title)).toEqual(["Settings: Appearance", "Open settings"]);
    expect(rankCommands(commands, "theme").map((c) => c.title)).toEqual(["Settings: Appearance"]);
    expect(rankCommands(commands, "zzz")).toEqual([]);
  });
});
