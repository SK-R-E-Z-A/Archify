<p align="center">
  <img src="public/archify.svg" alt="Archify logo" width="96" height="96">
</p>

<h1 align="center">Archify</h1>

<p align="center">
  <strong>A desktop AI coding assistant that plans first, asks before it acts, and proves what it changed.</strong>
</p>

<p align="center">
  <img alt="Version 0.1.1" src="https://img.shields.io/badge/version-0.1.1-d6163b">
  <img alt="Windows 10 and 11" src="https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-1f1f1f">
  <img alt="Tauri v2" src="https://img.shields.io/badge/Tauri-v2-24c8db">
  <img alt="Rust" src="https://img.shields.io/badge/backend-Rust-b7410e">
  <img alt="React 19" src="https://img.shields.io/badge/frontend-React%2019-149eca">
  <img alt="Apache 2.0 License" src="https://img.shields.io/badge/license-Apache%202.0-c9a96e">
</p>

<p align="center">
  <img src="docs/screenshots/archify.png" alt="Archify running a task: the Live Work Graph, agent loop, terminal and Prompt Agent panel" width="900">
</p>

---

## What it does

You describe a change in plain words. Archify's **Prompt Agent** turns it into a plan and waits for
your approval. Only then does the **Coding Agent** (Claude Code, Codex, Aider or any CLI you choose)
run in your project. Archify watches the files it changes, runs your tests, has the Prompt Agent review
the result and sends it back for corrections until the work passes or the retry budget runs out.

```
 describe ──► plan ──► you approve ──► execute ──► verify ──► review ──┬──► done
                                          ▲                            │
                                          └──────── correct ◄──────────┘
```

Every step is saved, streamed to the UI and survives a restart. Nothing runs without your approval.

## Features

**Work with agents**
- **Approval-gated tasks.** No command runs until you approve the plan; you can reject it with a reason.
- **Any coding agent.** Claude Code, Codex, Gemini CLI, Aider or a custom executable, detected
  automatically or registered by hand.
- **Any model.** OpenAI-compatible cloud endpoints, or local servers such as Ollama and LM Studio
  with no API key.
- **Conversations** per project, with text files attached, that can be handed off as a task.
- **Skills and instructions.** Reusable `SKILL.md` procedures and managed instructions, applied in a
  fixed order to the planner and executor.

**See what happened**
- **Live Work Graph.** Plan, steps, attempts, corrections, verification, changed files and reviews as
  a tree that updates while the task runs. Pan, zoom and pinch with a mouse, touchpad or touchscreen;
  filter, search, focus mode, a minimap, and Replay to watch a past task rebuild step by step.
- **Project Map.** Conversations, tasks, the areas of code they changed and the agents they used, all
  linked.
- **Observed vs. claimed.** Reports keep what Archify measured (exit codes, test results, file
  changes) apart from what the agents say they did, and export to Markdown.
- **Activity, notifications and token usage**, live, filterable and grouped by day, provider, model
  and project.
- **Built-in terminal** with the orchestrator log, executor output and a problems list.

**Stay safe**
- **Whole process trees stop.** On Windows each agent runs in a Job Object, so cancel, timeout and app
  exit end every child process.
- **Bounded everything.** Output is capped while still drained, executors time out after 30 minutes,
  verification after 5.
- **Crash-safe history.** Atomic writes with backup and restore; interrupted tasks are cancelled on
  restart and never re-run on their own.
- **Keys stay secret.** API keys live in Windows Credential Manager, are never sent to the UI and are
  redacted from saved history.
- **One coding task per project at a time**; different projects run in parallel.

**Feels good to use**
- Dark Red and Light themes, three text sizes, Compact/Comfortable/Focus density, reduced motion.
- Command palette (`Ctrl+K`) and keyboard shortcuts for everything (`F1` lists them).
- Resizable, collapsible sidebar, agent panel and terminal.

## Install

Archify is Windows-first. Build the installer from source (below), then run
`Archify_0.1.1_x64-setup.exe`.

- Works on 64-bit Windows 10 and 11, including Windows 11 on ARM through emulation.
- Installs for the current user only, so no administrator rights are needed.
- Includes Microsoft's WebView2 offline installer, so it works without internet. This is why the file
  is about 290 MB.
- Adds a Start menu entry and an uninstaller under **Settings → Apps**.

> The installer is not code-signed yet, so Windows SmartScreen may warn the first time.
> Choose **More info → Run anyway** for an installer you built yourself.

## Build from source

**You need:** Windows 10 or 11, [Node.js](https://nodejs.org/) 20+,
[Rust](https://www.rust-lang.org/tools/install) stable with the MSVC toolchain.

```powershell
git clone https://github.com/SK-R-E-Z-A/Archify.git
cd Archify
npm install
```

Run the app in development:

```powershell
npm run tauri dev
```

Build the release and installer:

```powershell
npm run tauri build
```

The installer lands in `src-tauri/target/release/bundle/nsis/`. The first build downloads the WebView2
offline installer, so it needs internet once.

`npm run dev` opens the UI alone in a browser with sample data, which is handy for design work.

## Set up providers

Open **Settings** (or **Profiles** for per-project setups) and choose:

| Setting | Options |
| --- | --- |
| Planner and reviewer | `test` (offline, simulated) or `cloud_http` (any OpenAI-compatible endpoint) |
| Executor | `test` (offline, simulated) or `process_cli` (a real coding agent) |
| Endpoint and model | e.g. `https://api.openai.com/v1`, or `http://127.0.0.1:11434/v1` for Ollama |
| API key | Stored in Windows Credential Manager; not needed for local endpoints |
| CLI executable and args | e.g. `claude` with `-p, --output-format, stream-json` |
| Verification command | e.g. `npm test`, `cargo test`, `npx tsc --noEmit` |
| Max iterations | 1–10 review rounds |
| Ignored folders | Left out of change detection |

The `test` providers run the whole workflow offline, so you can try Archify without any account.

Keys can also come from `PLANNER_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`,
`ANTHROPIC_AUTH_TOKEN` or `CLAUDE_API_KEY`; these are redacted from history too. Settings and task
history are stored under `%APPDATA%\com.skrez.archify\`.

## Project layout

```
src/                         React 19 + TypeScript UI
  App.tsx, shell.css         App shell: sidebar, dashboard, task panel, agent panel
  styles/                    Design tokens and shared controls (tokens.css, base.css)
  components/graph/          Live Work Graph and Project Map
  components/                Notifications, Activity, reports, timeline, palette
  features/                  Skills, instructions, terminal
  settings/                  Provider, profile, agent, model and usage dialogs
  dev/                       Sample backend for the browser preview
src-tauri/src/               Rust backend
  lib.rs                     Tauri commands
  workspace.rs               Projects, queue, scheduler, persistence, recovery
  orchestrator.rs            Plan → execute → verify → review loop
  verification.rs            Change detection and verification runs
  providers/                 Cloud planner, CLI executor, Job Objects, test adapters
  skills.rs, instructions.rs Skills and managed instructions
  monitoring.rs              Live event hub, activity and notifications
  token_usage.rs             Usage tracking
  report_markdown.rs         Markdown reports
src-tauri/tests/             Integration tests
docs/                        Design system, UI vision, graph notes
```

## Testing

```powershell
cd src-tauri; cargo test --no-fail-fast    # 354 backend tests
```

```powershell
npm test                                   # 86 frontend tests (Vitest)
```

```powershell
npx tsc --noEmit; npm run build            # type check and production build
```

## Troubleshooting

**"Error opening file for writing … archify.exe" during install.** The installer was started from a
folder with a Low integrity label (some sandboxed tools mark their workspace this way, check with
`icacls <folder>`). Copy the installer to a normal folder such as Downloads and run it from there.
Remove any older MSI install of Archify first in **Settings → Apps**.

## Design

Archify's look is black, crimson and champagne gold. The rules live in
[docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) and the full spec in [docs/UI_VISION.md](docs/UI_VISION.md).

## Status

Version 0.1.1. Windows is the supported platform. Every push runs the backend tests on Windows, Linux
and macOS on GitHub, and pushing a version tag builds the Windows installer there and attaches it to
the release.

## License

Licensed under the [Apache License 2.0](LICENSE). Copyright 2026 Saiful Kabir Reza.
If you share this project or something built from it, keep the [NOTICE](NOTICE) file, which credits the author.
