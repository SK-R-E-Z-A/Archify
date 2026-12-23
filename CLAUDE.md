# CLAUDE.md

## Project Overview

Archify is a Tauri desktop application (Rust backend + React/TypeScript frontend) that provides an AI coding assistant with autonomous task orchestration.

- **Backend**: Rust (Tauri v2) at `src-tauri/`
- **Frontend**: React 19 / TypeScript / Vite at `src/`
- **Design**: Archify identity: black / crimson / champagne-gold, Dark Red default plus a Light theme. Tokens in `src/styles/tokens.css`, rules in `docs/DESIGN_SYSTEM.md`, spec in `docs/UI_VISION.md`.
- **Test Suite**: 354 Rust tests passing (4 ignored) and 86 frontend tests (`npm test`).

---

### 2026-11-07 — Archify: Skills-to-Execution Integration

**Task**: Integrate the standalone Skills Manager (`src-tauri/src/skills.rs`) into task creation, planning context, and execution prompt pipelines across Tauri backend and React frontend.

**Architecture & Implementation Details**:
- **Selection & Persistence**: Added `selected_skill_ids: Vec<String>` to `TaskRecord`, `StartTaskOptions`, and `TaskCreationOptions`. Persists stable skill IDs across atomic task snapshots, restarts, and retries (`Workspace::retry_task`) without duplicating bulky markdown bodies.
- **Validation**: Enforced strict validation in `Workspace::start_task_with_context`: checks that each selected skill exists in the managed skill store, is enabled, and contains no error-level validation issues. Rejects invalid, missing, or disabled skills with actionable errors.
- **Agent Targeting & Compatibility**: Integrated `crate::skills::resolve_skills_for_agent` honoring `targets_match`:
  - Skills targeting `"planner"` (or `"all"`) are injected into the task's `planning_context`.
  - Skills targeting `"executor"` (or `"all"`) are injected into the CLI executor prompt for both `run_graph_orchestration_loop` and `run_flat_orchestration_loop`.
- **Instruction Precedence**: Managed instructions strictly precede user-selected skills in both planning context and executor prompt composition.
- **Budgeting & Safety**: Respects the `MAX_APPLIED_SKILL_CHARS` (16 KiB) prompt budget with clean truncation and log warnings. Memory-only credentials and secret redaction remain strictly preserved.
- **Deterministic Integration Tests**: Added 5 new integration tests in `src-tauri/src/tests.rs`:
  1. `test_skills_integration_task_without_skills`: Tasks without skill selection execute without skill blocks.
  2. `test_skills_integration_validation_rejects_missing_disabled_and_invalid_skills`: Rejects missing, disabled, and invalid skills, while accepting valid ones.
  3. `test_skills_integration_retry_preserves_selected_skills`: Task retries preserve `selected_skill_ids`.
  4. `test_skills_integration_prompt_injection_order_and_agent_targeting`: Verifies managed instruction precedence and agent-targeting filtering across planner and executor prompts.
  5. `test_skills_integration_budget_truncation`: Verifies prompt budget enforcement and truncation reporting.

**Verification**:
- ✅ `cargo test --lib` → **218/218 passed** (0 failures, 0 warnings).
- ✅ `npx tsc --noEmit` → clean (0 errors).
- ✅ `npm run build` → clean production bundle.

**Status**: ✅ **COMPLETE**

---

### 2026-11-05 — Roadmap Item #13 Windows Process-Tree Termination Fallback

**Task**: Investigate, test, and implement a robust Windows process-tree termination fallback when Windows Job Objects are unavailable or assignment fails, ensuring grandchild and descendant processes are not orphaned.

**Audit & Implementation Findings**:
- **Investigation**: When Windows Job Object creation or process assignment failed, `run_process` previously fell back to direct child termination (`child.kill()`), which left grandchild/descendant processes running.
- **Fallback Implementation**: Updated `kill_process_tree` in `src-tauri/src/providers/process_cli.rs` so that when `job` is `None` on Windows, it invokes `taskkill /T /F /PID <pid>` to cleanly and reliably terminate the entire process tree. Also propagated assignment errors so failed attachments correctly activate the fallback path.
- **Test Seam**: Added a lightweight test-only environment check (`FORCE_JOB_OBJECT_FAILURE=1`) to force Job Object unavailability in tests without modifying normal runtime behavior.

**Files changed**:
- `src-tauri/src/providers/process_cli.rs` — Added `taskkill /T /F` fallback tree termination in `kill_process_tree` when `job` is `None`, propagated assignment errors in `attach_to_job`, and added `FORCE_JOB_OBJECT_FAILURE` test seam.
- `src-tauri/src/tests.rs` — Added 2 new Windows integration tests:
  1. `test_job_object_fallback_cancellation_terminates_descendants` — Proves cancellation successfully reaps grandchild processes via the fallback path.
  2. `test_job_object_fallback_timeout_terminates_descendants` — Proves timeout successfully reaps grandchild processes via the fallback path.

**Verification**:
- ✅ `cargo test` → **137/137 passed** (2 new fallback integration tests + 135 prior tests).
- ✅ `npx tsc --noEmit` → clean.
- ✅ `npm run build` → clean.

**Status**: ✅ **COMPLETE**

---

### 2026-11-05 — Roadmap Item #14 Timeout and Cancellation: Investigate, Test & Fix

**Task**: Investigate, verify, and deterministically test timeout and cancellation behavior across Archify without architecture redesign, wrapping hacks, or weakening existing tests.

**Audit Findings**:
- **ProcessCliExecutor & Windows Job Object**: `run_process` creates a `WindowsJob` configured with `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_DIE_ON_UNHANDLED_EXCEPTION`. On cancellation or timeout, it terminates the job object, reaps the direct child within 5 seconds, and drains stdout/stderr up to bounded limits. Dropping the execution future triggers OS-level termination via `kill_on_drop(true)` and handle closure.
- **State Representation**: Tasks use `TaskState::Cancelled` with descriptive error for cancellation, and `TaskState::Failed` with iteration-level `timed_out: true` when timeouts exhaust iterations.
- **Racing & Slot Accounting**: Cancellation channel safely aborts in-flight execution. `occupies_execution_slot()` returns `false` as soon as the task enters a terminal state, releasing the execution slot exactly once and allowing subsequent queued tasks to be dispatched.

**Files changed**:
- `src-tauri/src/tests.rs` — Added 5 new deterministic tests:
  1. `test_timed_out_process_terminates_its_descendants` — Real Windows OS process-tree termination test verifying grandchild PID destruction on process timeout.
  2. `test_task_timeout_enforcement_and_iteration_limit` — Verifies iteration-level `timed_out: true` recording and safe transition to `Failed` upon exhausting iteration limits.
  3. `test_timeout_and_cancellation_racing` — Verifies that cancellation cleanly wins races against in-flight timeouts without state corruption.
  4. `test_timeout_slot_release_and_queue_dispatch` — Verifies exactly-once slot release and subsequent queued task dispatch following a timeout failure.
  5. `test_concurrent_timeout_isolation` — Verifies that a timed-out task in a concurrent execution does not corrupt or terminate sibling running tasks.

**Verification**:
- ✅ `cargo test` → **135/135 passed** (5 new deterministic timeout/cancellation tests, 130 prior tests preserved).
- ✅ `npx tsc --noEmit` → clean (0 errors).
- ✅ `npm run build` → clean (production bundle built).

**Status**: ✅ **COMPLETE**

---

### 2026-11-05 — Roadmap Item #7 Actual Concurrency Proof

**Task**: Investigate, test, and deterministically prove actual concurrent task execution in Archify across 7 core scenarios (A: Two simultaneous tasks, B: Limits 1/2/3, C: Priority queueing and slot release, D: Task isolation, E: Failure isolation, F: Cancellation isolation, G: Cross-project isolation).

**Files changed**:
- `src-tauri/src/providers/test_adapter.rs` — Added `TestExecutorScenario::ControlledHold`, atomic execution instrumentation (`ACTIVE_EXECUTORS`, `PEAK_EXECUTORS`), file barrier synchronization (`.executor_holding` / `.executor_release`), and pass-through semantics for multi-step task graph components.
- `src-tauri/src/orchestrator.rs` — Mapped `Some("controlled_hold")` in `create_executor()`.
- `src-tauri/src/tests.rs` — Added 7 deterministic concurrency and isolation tests with `CONCURRENCY_TEST_MUTEX` synchronization guard; added barrier helpers (`wait_for_hold_file`, `release_hold`, `reset_executor_counters`).

**Verification**:
- ✅ `cargo test` → **130/130 passed** (7 new deterministic concurrency proof tests).
- ✅ `npx tsc --noEmit` → clean.
- ✅ `npm run build` → clean.

**Status**: ✅ **COMPLETE**

---

### 2026-11-02 — Phase 3 Verification Improvements

**Task**: Implement Phase 3 verification improvements (7 items: snapshots, file change detection, large-project scanning, ignored dirs, verification status enum, evidence preservation, real change validation).

**Files changed**:
- `src-tauri/src/verification.rs` — Rewrote with snapshot-based change detection: `run_verification_command` now returns `VerificationStatus` (Passed/Failed/Skipped/Unavailable) instead of `bool`; added `snapshot_project` and `diff_snapshots` for before/after comparison; `collect_changed_files` accepts `ignored_dirs` parameter and returns `ChangedFiles` (created/modified/deleted); git porcelain detects created/modified/deleted with status codes; non-git fallback uses snapshot + mtime filtering (5-minute window); added `default_ignored_dirs()` and `is_excluded_dir()` helpers.
- `src-tauri/src/models.rs` — Removed duplicate `FileEntry` definition; changed `IterationRecord.changed_files` from `Vec<String>` to `ChangedFiles` to preserve created/modified/deleted evidence in task history.
- `src-tauri/src/orchestrator.rs` — Updated `.success` → `.status != VerificationStatus::Passed` in both graph and flat loops; passes `config.ignored_dirs` to `collect_changed_files`; passes `changed_files.all_paths()` to `review()`; stores `ChangedFiles` directly in `IterationRecord`.
- `src-tauri/src/tests.rs` — Updated `.success` → `.status` references; updated `collect_changed_files` calls to pass `&default_ignored_dirs()`; updated assertions for `ChangedFiles` type (`all_paths()`, `is_empty()`); added `ignored_dirs: vec![]` to `ProviderConfig` constructions.
- `src-tauri/src/providers/cloud_http.rs` — Changed `v.success` → `v.status` in review input format string.

**Verification**:
- ✅ `cargo test --lib --manifest-path src-tauri/Cargo.toml` → **73/73 passed**.
- ✅ `npx tsc --noEmit` → clean.

**Status**: ✅ **COMPLETE**

---

### 2026-11-02 — Phase 4 Persistence and Recovery

**Task**: Complete Phase 4: atomic task persistence, restart restoration, interrupted-task detection/recovery, duplicate-execution prevention after restart, history integrity validation, credential-safe history, and deterministic tests. Also fix the path-validation/duplicate-check ordering reported by the previous agent.

**Files changed**:
- `src-tauri/src/orchestrator.rs`:
  - `save_task_to_disk` is now atomic (temp file + `sync_all` + rename, Windows lock retry/remove fallback) and reports failures instead of silently dropping them.
  - Added `redact_secrets` so configured/environment API keys are scrubbed from persisted task history.
  - Added `Orchestrator::new_with_paths` so restore/recovery can be exercised against explicit storage.
  - `recover_interrupted_tasks` now recovers **every** mid-flight record (`Planning`, `Executing`, `Verifying`, `Reviewing`, `Retrying`), not just `current_task`, persists the cancellation, and records the original state in the error. A task in `AwaitingApproval` is restored intact because no CLI work has run and approval remains an explicit user action.
  - `start_task` validates the project root **before** the duplicate-task check, so invalid paths are never masked by stale active history.
  - Headless `Orchestrator::new(None)` uses a unique scratch directory, eliminating shared-state test pollution.
- `src-tauri/src/models.rs` — added `TaskState::is_interrupted_by_restart()`.
- `src-tauri/src/orchestrator.rs` (config persistence follow-up) — `ignored_dirs` is now applied by `configure_providers` and restored by `load_provider_config`.
- `src-tauri/src/tests.rs` — isolated orchestrator helper updated; restart/recovery tests rewritten deterministically; added coverage for path-validation ordering, recovery across multiple restart, atomic overwrite/no temp files, and API-key redaction in history.

**Behavior / safety decisions**:
- Mid-flight tasks are **never** re-executed on startup. They become `Cancelled` with an explicit "not resumed automatically; recovery required" error.
- `AwaitingApproval` tasks are restored with their plan/graph and still require explicit approval before execution.
- Because all mid-flight records are terminalized, stale history can no longer block a new task after restart.

**Verification**:
- ✅ `cargo test --manifest-path src-tauri/Cargo.toml` → **83/83 passed** (repeated twice).
- ✅ `npx tsc --noEmit` → clean.
- ✅ `npm run build` → clean.

**Status**: ✅ **COMPLETE**

---

### 2026-11-02 — Phase 5 Frontend and User Experience

**Task**: Connect the React UI to the full backend task contract and improve submission, approval, live progress, verification/reviewer evidence, correction history, cancellation, failure/completion reporting, task history, and state synchronization.

**Files changed**:
- `src/App.tsx`:
  - Types now match the backend: `VerificationResult.status`, structured `ChangedFiles`, and `ProviderStatus` execution settings.
  - Added `applyTask` ordering guard plus 1.5s polling while active and focus/visibility resync so late events or invoke responses cannot regress the displayed task.
  - Submission guards for empty prompts, missing project folders, active tasks, and pending actions; failures restore the prompt and surface inline errors.
  - Plan approval now supports an optional rejection reason, pending labels, and inline action errors.
  - Cancellation uses an inline confirmation step and a cancelling state.
  - Added graph step rendering with state badges, dependencies, acceptance criteria, errors, and progress.
  - Added a per-attempt timeline with executor stdout/stderr/exit/duration, grouped changed files, verification status/output, reviewer findings/unresolved issues/suggested fixes, and correction notes.
  - Added final completion/failure report cards with outcome stats, effective reviewer verdict (verification overrides), aggregate changed files, and a suggested next step.
  - Terminal tabs now show live orchestrator logs, latest executor output, and a dynamic problems list.
  - Added a read-only task-history modal using `list_task_history` with loading/error/empty states and plan/step/attempt details.
  - Provider modal now parses `cli_args` as an array, prefills verification command/ignored dirs, and clears the entered API key after saving.
- `src/App.css` — added styles for all task, plan, graph, iteration, result, terminal, and history components; widened the AI panel and terminal panel.
- `src-tauri/src/models.rs` — `ProviderStatus` now exposes non-secret `cli_args`, `verification_command`, and `ignored_dirs` so the modal can prefill them.
- `src-tauri/src/orchestrator.rs` — provider status populates the new fields; `update_and_persist_task` refreshes `updated_at` on every snapshot; both loops log executor exit status, changed-file counts, and verification outcomes.
- `src-tauri/src/tests.rs` — added coverage that `ProviderStatus` exposes non-secret execution settings.

**Verification**:
- ✅ `cargo test --all-targets` → **84/84 passed**.
- ✅ `npx tsc --noEmit` → clean.
- ✅ `npm run build` → clean.

**Status**: ✅ **COMPLETE**

---

### 2026-11-02 — Phase 6 Provider Configuration

**Task**: Validate planner/provider configuration end to end: provider types, endpoint/model settings, authentication, CLI executable and arguments, environment propagation, non-secret persistence, memory-only credentials, local model endpoints, and provider switching.

**Files changed**:
- `src-tauri/src/orchestrator.rs`:
  - `configure_providers` now validates the entire input before mutating anything: planner type must be `test`/`cloud_http`, executor type must be `test`/`process_cli`, `max_iterations` must be 1–10, and optional text is trimmed with control characters rejected. A rejected batch leaves memory and disk untouched.
  - Empty strings now clear optional settings (`cloud_endpoint`, `cloud_model`, `cli_executable`, `verification_command`, `cli_args`, `ignored_dirs`); blank `api_key` keeps the existing memory-only key.
  - API keys are rejected if they contain whitespace or control characters (prevents HTTP header injection) and are never persisted.
  - `process_cli` now requires an executable that resolves on `PATH` or as a file path; re-enabling `process_cli` reuses the previously saved executable instead of failing.
  - `normalize_cloud_endpoint` rejects embedded credentials, query/fragment components, malformed ports, and whitespace while still accepting bracketed IPv6.
  - `load_provider_config` applies the same sanitization non-fatally: unknown provider types fall back to `test`, endpoints are re-validated, and malformed args/models/commands are dropped with a log entry.
  - `get_provider_status` ignores empty credential environment variables and reports local loopback endpoints as configured without a key.
  - Added `validate_provider_ready`, called by `start_task` after the project-root and duplicate-task checks, so a task is never created when the selected cloud planner has no endpoint/key or the `process_cli` executor has no resolvable executable.
- `src-tauri/src/providers/mod.rs` — added `endpoint_host`, `is_local_endpoint_url` (localhost, 127.0.0.1, `[::1]`), and `resolve_executable` (PATH + `PATHEXT` on Windows).
- `src-tauri/src/providers/cloud_http.rs` — local-endpoint detection now uses the shared helper, covering IPv6 loopback.
- `src-tauri/src/providers/process_cli.rs` — removed the redundant `env_clear().envs(std::env::vars())` round-trip; the child inherits the parent environment and the documented Anthropic/Claude variables are forwarded explicitly.
- `src/App.tsx` — provider modal sends empty strings to clear optional settings, validates cloud endpoint/CLI executable before saving, warns when a remote endpoint has no API key, and documents that keys are memory-only and that local servers need no key.
- `src/App.css` — added `.config-hint` and `.config-warning` styles.
- `src-tauri/src/tests.rs` — added 18 tests for provider-type validation, max-iteration bounds, model trimming, clearing optional settings, CLI executable/argument validation, executable reuse, endpoint security, local endpoint detection/status, API key shape, provider switching (planner, executor, and persistence), load-time sanitization, CLI argument/environment propagation, and start-task preflight rejection.

**Verification**:
- ✅ `cargo test --all-targets` → **102/102 passed**.
- ✅ `npx tsc --noEmit` → clean.
- ✅ `npm run build` → clean.

**Status**: ✅ **COMPLETE**

---

### 2026-11-02 — Phase 7 Final Reliability and Release Preparation

**Task**: Harden process cleanup, error handling, credential handling, and task-history integrity; verify the whole product end to end; prepare the first usable Windows release.

**Files changed**:
- `src-tauri/src/providers/process_cli.rs`:
  - New shared `run_process(...)` supervisor used by both the executor and verification.
  - Windows children are assigned to a Job Object immediately after spawn; cancellation, timeout, wait errors, and drop paths terminate the full process tree.
  - stdout/stderr are read through `read_bounded`, which keeps at most `limit + 1` bytes in memory while continuing to drain the pipe. Source processes can no longer deadlock on a full pipe or exhaust memory.
  - Pipe drain and kill waits are bounded (5 s each) so cleanup itself cannot hang.
  - Default executor timeout raised from 120 s to **30 minutes** (`DEFAULT_TIMEOUT_SECS`) for realistic coding sessions.
  - Cancellation error strings preserved for existing tests/UI.
- `src-tauri/src/providers/windows_job.rs` — `WindowsJob` is documented as uniquely owning a kernel handle and implements `Send`/`Sync`, allowing the async supervisor to hold it across awaits.
- `src-tauri/src/providers/cloud_http.rs` — the curl transport now runs through `run_process`, so cloud responses are bounded (8 MiB), the request has a hard timeout, and cancellation/drop kills the transport process.
- `src-tauri/src/verification.rs` — verification commands now run through `run_process` with a **5-minute** timeout (`VERIFICATION_TIMEOUT_SECS`), bounded output, and process-tree termination. Runtime and timeout failures are reported explicitly.
- `src-tauri/src/orchestrator.rs`:
  - Planning runs in an inner spawned task; a planner panic becomes a clean planning failure and cancellation aborts the planner.
  - A plan/graph is attached only if the `AwaitingApproval` transition succeeds, so a task cancelled during planning cannot retain a plan.
  - `approve_plan` runs the execution loop behind a supervisor; a panic fails the task with an internal-error message instead of leaving it active forever.
  - Every transition in `approve_plan`, `reject_plan`, `cancel_task`, `update_and_persist_task`, and the flat/graph retry paths now updates in-memory `task_history` as well as the event stream and disk.
  - `save_task_to_disk` moves an existing record to `.bak` before a Windows replace fallback and restores it if replacement fails; temp/backup files are cleaned up.
  - Unreadable history records are logged instead of silently skipped.
  - Secret redaction now also covers `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_API_KEY`, and `CLAUDE_API_KEY`.
- `src-tauri/src/tests.rs` — added:
  - `test_process_output_is_bounded_but_fully_drained`
  - `test_cancelled_process_terminates_its_descendants` (Windows)
  - `test_long_session_multiple_tasks_keep_history_consistent`
- `src-tauri/tauri.conf.json` — release metadata: product name, `1440x900` window with minimum size, centered, developer-tool category, bundle descriptions, per-user NSIS install, and a restrictive production CSP (with a dev CSP for Vite/HMR).
- `src-tauri/Cargo.toml` — real package description and author.
- `index.html` — real page title and description (no longer the Tauri scaffold).
- `README.md` — replaced the scaffold with release documentation: features, requirements, run/build commands, provider configuration, data locations, project layout, testing, safety model, and status.

**Verification**:
- ✅ `cargo test --all-targets` → **105/105 passed** (including the three new reliability tests), zero compiler warnings.
- ✅ `npx tsc --noEmit` → clean.
- ✅ `npm run build` → clean.
- ✅ `npm run tauri build` → release executable plus MSI (`2.46 MiB`) and NSIS (`1.64 MiB`) installers.
- ✅ Desktop smoke test: final executable launched, window title `Archify`, WebView UI rendered (115 accessibility elements: Explorer, Welcome, AI panel, terminal), process responsive, main-window close exited cleanly.

**Release**: Version **0.1.0**, Windows-first. Remaining known debt is non-blocking: pre-existing clippy style lints and `cargo fmt` drift outside the Phase 7 changes.

**Status**: ✅ **COMPLETE**

---

### 2026-11-05 — Task #9 Baseline Change Attribution Regression Tests

**Task**: Write deterministic regression tests verifying `task_level_changes` at completion, blocked, and failure paths.

**Files changed**:
- `src-tauri/src/tests.rs` — Added 9 deterministic baseline attribution tests:
  1. `test_baseline_excludes_pre_existing_modifications` — Pre-existing modifications before baseline are not attributed.
  2. `test_baseline_attributes_agent_modifications` — Executor-created files are attributed as created.
  3. `test_baseline_attributes_created_files` — Created files in empty project are attributed.
  4. `test_baseline_attributes_deleted_files` — Files absent at baseline are not attributed as deleted.
  5. `test_baseline_multi_iteration_attribution` — Each iteration reports only its own changes.
  6. `test_baseline_not_overwritten_by_later_iteration` — Baseline files never overwritten by later iteration attribution.
  7. `test_graph_baseline_attribution` — Baseline attribution works for graph/planner-based tasks.
  8. `test_cancellation_no_misleading_attribution` — Cancelled tasks have no misleading attribution.
  9. `test_recovery_without_baseline_no_fabricated_attribution` — No baseline = no fabricated attribution after restart.
- Restored `write_history_record` helper function used by workspace recovery tests.

**Verification**:
- ✅ `cargo test --lib` → **167/167 passed** (0 warnings).
- ✅ `npx tsc --noEmit` → clean.
- ✅ `npm run build` → clean.

**Status**: ✅ **COMPLETE**

---

### 2026-11-05 — Task #10 Full Verification

**Task**: Run full verification suite (`cargo test --lib`, `npx tsc --noEmit`, `npm run build`) after all Task #9 changes.

**Verification**:
- ✅ `cargo test --lib` → **167/167 passed**, zero warnings.
- ✅ `npx tsc --noEmit` → clean (0 errors).
- ✅ `npm run build` → clean production bundle.

**Status**: ✅ **COMPLETE**

---

### 2026-11-13 — Verification Edge-Case and Regression Audit

**Task**: Resolve Archify's task-completion gating ambiguity where unconfigured verification commands could be conflated with missing/unexecuted ones, preventing false-positive completions and ensuring strict requirement adherence.

**Audit & Implementation Details**:
- **Distinction**: Implemented an explicit `verification_configured` flag, passed through `ExecutionReport`, to distinguish "not configured" (no-op) from "configured but not executed" (blocking failure).
- **Enforcement**: Updated `assess_completion` in `src-tauri/src/verification.rs` and `recovery_policy::evaluate` to:
  - Permit completion if no command is configured.
  - Require successful verification if one is configured.
  - Fail with `MissingEvidence` if a command is configured but failed to produce results.
- **Regression Tests**: Added deterministic regression tests in `src-tauri/src/recovery_policy.rs` covering all four edge cases: unconfigured, missing results, passed, and failed.

**Verification**:
- ✅ `cargo test --lib` → **165/165 passed** (existing tests + new regression coverage).
- ✅ Full gate integration suite → **Passed**.
- ✅ `npx tsc --noEmit` → clean.
- ✅ `npm run build` → clean.

**Status**: ✅ **COMPLETE**

## Persistent Project Change Log

### 2026-12-23 — Graph navigation, Settings screen, export and attachments, lint

**Task**: Polish pass: make the Live Work Graph easy to use with a touchpad or fingers and finish it (framing, minimap, replay), add the missing Markdown-export and conversation-attachment buttons, replace the settings pop-ups with one Settings screen, fix the 16 clippy warnings and the stale GitHub release tag.

**Changes**:
- **Graph** (`src/components/graph/`): `layout.ts` gains `wheelIntent` (touchpad scroll pans, pinch or notched mouse wheel zooms; `ponytail:` comment names the heuristic) and `clampPan` (the tree can never be dragged out of view). `ExecutionGraph.tsx`: native non-passive wheel listener so the page behind no longer scrolls; one-finger/mouse drag can start on a node (a tap still selects it, a drag's click is swallowed); two-finger pinch zoom; minimap (bottom-left, click or drag to move); Replay button that rebuilds the graph node by node. History shows the graph for past tasks (`HistoryDetail`). Tests: `graph.test.ts` (2 new).
- **Export**: `src/components/ExportMarkdownButton.tsx` (+ test, 3 cases) asks where to save and calls `export_task_report_markdown` / `export_project_report_markdown`; added to both report dialogs.
- **Attachments**: `SessionsModal.tsx` has a paperclip button (native file picker), removable chips, sends `attachments` with the message and restores them on failure; sent messages list their attached files. `SessionMessage.attachments` added to `src/types.ts`.
- **Settings screen** (`src/App.tsx`, `src/shell.css`): the eight settings pop-ups (General, Provider profiles, Coding agents, Models, Instructions, Skills, Token usage, Appearance) are sections of one page with a section list; the sidebar, palette and shortcuts open the right section. Each section reuses its dialog component; CSS in `.ax-settings-host` removes the overlay and the close controls. The agent panel hides on the Settings screen.
- **Lint**: `cargo clippy --all-targets` 16 → 0 warnings. `matches!` in `ComponentState::can_transition_to`; `#[allow(clippy::too_many_arguments)]` with reasons on the `record_token_usage` command and workspace method and the `review` trait method; test module renamed `task_state_tests`; `stall_watchdog` tests allow `await_holding_lock` (the lock only orders tests); HTTP usage tests read the tracker after awaiting the mock server.
- **GitHub**: the v0.1.0 release installer was replaced with the current build and the `v0.1.0` tag moved to `14aba65`, the commit it was built from.
- **Release 0.1.1**: version bumped in `package.json`, `Cargo.toml`, `tauri.conf.json`; installer publisher set to "Reza" (`bundle.publisher`, `copyright`, Cargo `authors`). The app `identifier` stays `com.skrez.archify`, because changing it moves the user's data folder. CI (`.github/workflows/ci.yml`) now runs the Rust job on macOS too, with `fail-fast: false`. New `.github/workflows/release.yml`: a `v*` tag builds the NSIS installer on `windows-latest` with `tauri-apps/tauri-action@v1` and attaches it to the release. Code signing was skipped on purpose (no paid certificate; SignPath declined by the user because the certificate would carry their name, not the user's), so SmartScreen still warns.

**Verification**: `cargo test --no-fail-fast` 354 passed / 0 failed / 4 ignored; `cargo clippy --all-targets` 0 warnings; `cargo fmt --check` clean; `npx tsc --noEmit` clean; `npm test` 86/86 (12 files); `npm run build` clean. Graph gestures, minimap, replay and the Settings sections checked in the browser preview; attachments and export need the desktop app (native file dialogs) and were not exercised end to end. Installer not rebuilt for these changes.

### 2026-12-23 — Notifications, Activity, one button system

**Task**: Notifications and Activity panels didn't work properly; old button styles were still visible. Make every button one fluent system that matches the app.

**Root cause (buttons)**: `App.css` loads after `base.css` and still defined `.primary-button`, `.secondary-button`, `.icon-button`, `.danger-button`, `.send-button` with the old blue/grey values, so the legacy rules won. They are deleted; `base.css` is now the only place buttons are styled.

**Changes**:
- **Buttons** (`src/styles/base.css`): variants set `--btn-*` properties, shared rules apply them. Primary (crimson, 1px champagne top edge, the only gold on a button), secondary, ghost, danger, icon, `.small`. Hover one step lighter, press one step darker + 0.5px down, `aria-pressed` = selected, `aria-busy` + `.spinner` = loading, focus ring kept, per-property transitions on motion tokens. New `.tabs`/`.tab`/`.tab-count`. Documented in `docs/DESIGN_SYSTEM.md`.
- **Notifications** (`NotificationPanel.tsx` + `.css` + test): fixed an endless reload loop, "Load more" replacing instead of appending, list vanishing on refresh, wrong unread counts, filter menus built from one page, stale project filter, no live updates, no keyboard/Esc, `window.confirm` for Clear all. App.tsx seeds the bell badge from `get_notification_unread_count` and passes `onUnreadCountChange`.
- **Activity** (`ActivityFeed.tsx` + `.css` + test): fixed the same reload loop, "Load more", search losing focus, timezone-shifted date filters (now All time/24 hours/7 days), shrinking filter options, stale project scope, no live `activity_created` updates, wrong labels, raw task IDs; failures always show a failure icon; grouped by day.
- **Restyled onto tokens, no inline styles or raw colours**: `TaskTimeline` (`TaskTimeline.css`), `TaskReportModal` + `ProjectReportModal` (`ReportModal.css`, observed vs agent-claimed sections; fixed "Files changed" never showing), `SkillManager` + `InstructionManager` (`src/features/features.css`), all settings dialogs (`src/settings/settings.css`), terminal workspace (xterm colours read from CSS tokens, follow the theme).
- **`App.css`**: 2,229 → ~1,100 lines; dead rules for removed UI deleted, rules duplicating base primitives deleted, every remaining raw colour tokenized.
- **Small fixes**: Esc closes every settings dialog and Appearance (one handler in App.tsx); "Check availability" success no longer shows in red; Disable is no longer a danger button; text "×" close buttons replaced by the x icon.

**Verification**: `npx tsc --noEmit` clean, `npm test` 81/81 (11 files), `npm run build` clean; every dialog and both panels checked in the browser preview in Dark Red and Light.

### 2026-12-23 — Installed-app test with computer use

**Task**: Drive the installed Archify (`%LOCALAPPDATA%\Archify`) by hand: open it, add a project, toggle panels, check animations.

**Checked and working**: launch, adding `C:\Claude projects\Archify` through the native folder picker, hiding and showing the agent panel and terminal (both animate, no black area left behind), sidebar collapse, Task History modal, command palette fade-in, Appearance dialog, Dark Red ↔ Light theme switch.

**Fixed**:
- `src/shell.css`: the `.palette-search` rules were written for an input but sit on the wrapper div, so the real input kept default sizing and cut off its placeholder. The wrapper is now a flex row and the input fills it.
- `src/components/graph/ProjectMap.tsx`: a new project has only agent/settings nodes, which sit in the fourth column off-screen, so the map looked blank. It now shows "Nothing to map yet" until there is a conversation or a task.
- `src/App.tsx` + `src/shell.css`: dashboard project cards showed only the initial and the path, never the project name. The name is now on the card. `ModelTokenFeatures.test.tsx` waits with `findAllByText("Alpha")` because the name now appears twice.

**Verification**: `npx tsc --noEmit` clean, `npm test` 73/73, palette checked in the browser preview, installer rebuilt.

### 2026-12-22 — Windows installer and cleanup

**Task**: One Windows installer that works on any supported PC, and removal of unused files.

**Changes**:
- `tauri.conf.json`: bundle target is NSIS only (the MSI was dropped). `webviewInstallMode` is `offlineInstaller`, so the installer carries Microsoft's WebView2 offline installer and works without internet. The install is per user (`currentUser`), so no admin rights are needed. The VC++ runtime is linked statically (Tauri default), so no redistributable is needed. Output: `src-tauri/target/release/bundle/nsis/Archify_0.1.0_x64-setup.exe`, **287.6 MiB**: the app is 7.6 MB and the WebView2 offline installer is about 280 MB. Switching to `embedBootstrapper` brings it to about 10 MB but needs internet on PCs without WebView2.
- Supported: 64-bit Windows 10 and 11 (Windows 11 on ARM through x64 emulation). Windows 7 and 8 cannot run it, because WebView2 no longer supports them.
- README "Build a release" section updated.
- Removed unused frontend files nothing imported: `src/views/` (7 placeholder views), `src/lib/appContext.tsx`, `src/lib/route.ts`, `src/components/PageHeader.{tsx,css}`, `src/components/conversations/ConversationsPanel.tsx`, `src/test/appApi.tsx`. Removed 6 empty `docs/` folders. Ran `cargo clean` (18 GB of old build output; a few locked files remained).

**Verification**:
- ✅ `cargo test --no-fail-fast` from a clean build: 354 passed, 0 failed, 4 ignored.
- ✅ `npx tsc --noEmit` clean; `npm test` 73/73; `npm run tauri build` succeeded.
- **Install failure root cause (found and resolved)**: the project folder `C:\Claude projects\Archify` carries an explicit **Low mandatory integrity label** (`icacls` shows `Mandatory Label\Low Mandatory Level:(OI)(CI)(NW)`), most likely set by the Claude desktop app's sandbox. Every file inside inherits it, and Windows starts a program from a Low-labelled file at Low integrity. A Low-integrity process may not create files in `%LOCALAPPDATA%`. So the installer, run from `bundle\nsis\`, logged "Output folder" but could not create it, then failed with "Error opening file for writing ...\Archify\archify.exe". For the same reason `target\release\archify.exe` launched from the build folder crashed with WebView2 `0x800700AA` ("resource in use"). The old MSI "worked" only because Windows Installer copies files from its own service. Proved by reading the installer process token (Low, RID 0x1000) against a normal shell (Medium). Fix: run the installer from a normal folder such as Downloads; a copied file gets no Low label. The label was left in place on purpose. A leftover MSI install (`ARCHIFY`, `C:\Program Files\ARCHIFY`) also interfered, because the NSIS installer tries to uninstall it first; it was removed through Settings → Apps.
- ✅ Installed silently from `%USERPROFILE%\Downloads\Archify_0.1.0_x64-setup.exe`: exit 0, files in `%LOCALAPPDATA%\Archify` (`archify.exe`, `uninstall.exe`), registered under HKCU Uninstall as "Archify 0.1.0", Start menu shortcut `Archify.lnk`. The installed app runs at Medium integrity, opens the "Archify" window (responding, 6 WebView2 helpers), renders the full UI (checked in a window screenshot) and closes cleanly. Left installed.
- ⚠️ The installer is not code-signed, so other PCs show the SmartScreen "Windows protected your PC" warning (More info → Run anyway) until it is signed (`bundle.windows.signCommand` or `certificateThumbprint`).
- `target/release/bundle/msi/` still holds the old MSI, marked High integrity by Windows Installer; only an administrator can delete it. It is under the git-ignored `target/`.
- `cargo fmt` applied to `recycle_bin.rs`; final run: `cargo test` 354 passed / 0 failed / 4 ignored, `npm test` 73/73, `tsc` clean, `cargo check --all-targets` clean.

**Status**: ✅ **COMPLETE**. Committed and pushed on `release/public-v0.1.0`.


### 2026-12-22 — Archify UI shell redesign (spec `docs/UI_VISION.md`)

**Task**: Replace the recoloured "PersonalAICodingApp" IDE workbench with the Archify shell and brand.

**Changes**:
- **Brand**: crimson "A" on a black rounded square (`src/components/Logo.tsx`, `src-tauri/icons/app-icon.svg`, all Tauri icons regenerated, `public/archify.svg` favicon). Window opens in the dark theme (`tauri.conf.json`).
- **Design system**: `src/styles/tokens.css` (Dark Red + Light, S/M/L text, Compact/Comfortable/Focus density, motion tokens, reduced motion), `src/styles/base.css` (shared controls and states), `docs/DESIGN_SYSTEM.md`.
- **Shell** (`src/App.tsx`, `src/shell.css`): sidebar (logo, search, nav, pinned-first projects with a stable colour per project, configure section, settings and appearance), header, dashboard (stats from the real workspace and project cards with tags and pins), project empty state, task panel with `TaskStateChip`, `AgentRoles` (Prompt vs Coding Agent) and `AgentLoop` (Execute → Report → Review → Correct), a resizable and collapsible terminal and agent panel (sizes persisted), a status bar with real counts, a command palette (Ctrl+K), keyboard shortcuts (`src/lib/shortcuts.ts`) and an Appearance dialog (F1).
- **Removed**: the file explorer, fake "New File / Clone / Search" actions, the sample project, the "Welcome" editor tab and the fake UTF-8/TypeScript status items (spec items 176-178, 184).
- **Legacy CSS sweep**: blue literals in `App.css`, component CSS and inline styles mapped to accent tokens; dark neutral literals mapped to surface/border/text tokens so the Light theme works; tiny pixel font sizes mapped to the type scale.
- `App.tsx` split into `src/types.ts`, `src/lib/task.ts`, `src/settings/*`, `src/components/task/*`, `src/components/conversations/*`; dev-only browser preview backend in `src/dev/` (only in `vite dev` outside Tauri).
- Graph view requirement recovered and recorded in `docs/GRAPH_HISTORY.md`.

- **Live Work Graph** (`src/components/graph/`): `model.ts` builds a tree only from the task record (task, plan, steps hung under their last real dependency with extra dependencies dashed, attempts and corrections, verification, changed files, reviews, and an outcome node only for finished tasks; flat-plan steps show as planned, never done). `layout.ts` is a deterministic tidy tree, top-down or left-to-right. `ExecutionGraph.tsx` adds pan, zoom, fit (never below a readable scale), centre on the live node, collapse, type filters, search, keyboard navigation, an inspector that separates observed facts from agent claims, focus mode (portal, Esc exits), live pulse and edge flow, and reduced motion. It is embedded in the task panel. Tests: `graph.test.ts`. A minimap and replay of past tasks are not built.
- **Project Map** (`src/components/graph/mapModel.ts`, `ProjectMap.tsx`): a "Current task / Project Map" switch in each project (persisted). Four columns built only from real records: the project's conversations, its tasks (state, attempts, files), the top-level areas those tasks changed (grouped by first folder, never a file tree), and the provider profile, coding agent and instructions they used. Selecting an item highlights what it connects to and opens details with links to neighbours, "Open task report" and "Open conversations". Column filters, keyboard select (Enter/Space, Esc), empty, loading and error states; reloads when the live task changes. Tests: `mapModel.test.ts`.

**Not done** (follow-ups): a dedicated Settings screen replacing the modals, conversation categories/attachments UI and Markdown report export UI (backend for both exists), and a restyle of the inner task cards beyond the token sweep.

**Verification**: ✅ `npx tsc --noEmit` clean; ✅ `npm test` 73/73; ✅ `npm run build`; ✅ checked in the browser preview in Dark and Light (graph embedded, focus mode and inspector); Project Map checked in the preview in Dark only. Desktop (Tauri) window not launched. Backend `cargo test` not re-run in this pass (last run: 344 passed, see the backend entry below).

**Status**: ✅ shell complete; follow-ups listed above. Nothing committed.

---

### 2026-12-22 — Backend for UI vision items 70, 73, 75, 91–93, 124–131

**Task**: Backend support for the UI redesign (`docs/UI_VISION.md`). Backend only (`src-tauri/`); the frontend is being redesigned separately. Every command change adds `Option<...>` parameters only, so existing frontend calls keep working.

**Changes**:
- **Project tags (70)**: `Workspace::update_project` runs `sanitize_project_tags` before touching state: trim, collapse inner whitespace, drop empties, dedupe case-insensitively (first spelling kept). A tag over 32 characters ("Tags must be 32 characters or fewer.") or more than 12 tags is an error, not a silent truncation.
- **Project removal with files (73)**: `remove_project(project_id, delete_files: Option<bool>)`. With `true`, after the existing checks (project exists, no active task), the root folder goes to the Recycle Bin via `SHFileOperationW` (`FO_DELETE`, `FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_NOERRORUI | FOF_SILENT`, plus `FOF_WANTNUKEWARNING` so a volume without a Recycle Bin asks instead of deleting permanently). The return code and `fAnyOperationsAborted` are both checked. If the move fails, the registration stays. `check_safe_to_trash` refuses missing paths, files, filesystem roots, the home folder or any ancestor of it, and Archify's data folder or any ancestor of it. Non-Windows targets return "Moving project files to the trash is supported on Windows only." (`ponytail:` comment). Cargo feature `Win32_UI_Shell` added to `windows`.
- **Conversation categories (91)**: `SessionRecord.category: Option<String>` (`#[serde(default)]`). `update_session(..., category: Option<String>)`: whitespace clears it, otherwise trimmed, max 40 characters.
- **Conversation attachments (92–93)**: `send_session_message(..., attachments: Option<Vec<String>>)`. `load_session_attachments` validates before anything is stored or marked busy: at most 10 files, each absolute, existing, a regular file, at most 512 KiB, UTF-8 without NUL bytes, at most 2 MiB in total. Errors name the file. `SessionMessage.attachments: Vec<SessionAttachment { name, path, bytes, content }>` (`#[serde(default)]`); `content` keeps the user's text unchanged. `session_message_agent_text` appends one fenced block per attachment, and is used for this turn and for history replay in both prompt (`prompt_turn_messages`) and CLI (`cli_turn_prompt`) turns. The planner handoff context (`build_session_planning_context`) still uses message text only.
- **Markdown reports (124–131)**: new `src-tauri/src/report_markdown.rs` with `task_report_markdown`, `project_report_markdown` and `export_markdown`. The outcome line comes from `final_outcome`; anything but `completed` says it did not succeed or finish. "Observed by Archify" holds status, times, duration, attempts, retries, verification commands with status, exit code and output excerpt, and detected file changes. "Reported by the agents (not independently verified)" holds the plan summary and reviewer verdicts, findings, unresolved issues and suggested fixes. Untrusted text is fenced with a fence longer than any backtick run inside it; short values use escaped inline code. New commands: `get_task_report_markdown`, `get_project_report_markdown`, `export_task_report_markdown(task_id, path)`, `export_project_report_markdown(project_id, path)`. Export requires an absolute `.md`/`.markdown` path in an existing folder and writes a unique temp file in that folder, then renames it.
- **One coding task per project (75)**: the new test failed first: a second task in the same project could be approved and executed while the first was running. Fix: `WorkspaceCore.execution_gate` serializes every path into execution. `approve_task` rejects approval while another task of the project is executing ("Another task is already running in this project..."). `retry_task` with a saved plan stays `Queued` when the project is busy, and the scheduler resumes it later. `scheduler_tick` re-checks saved-plan candidates under the gate and treats a locked runtime's project as busy. Planning in a busy project is still allowed, because it never touches files. Tasks of different projects still run concurrently.
- `stall_watchdog::TEST_MUTEX` is now `pub(crate)`. The scheduler test holds it because `scheduler_tick` runs the global stall watchdog, which raced the watchdog tests.
- **Audit only**: global instructions are managed records (`InstructionScope::Global` in the instruction store). Project-scoped instructions are managed `Project` records plus the discovered project-root `ARCHIFY.md` (and `CLAUDE.md`, `AGENTS.md`, and others). There is no global `ARCHIFY.md` file. The backend has no telemetry or crash reporting: the only network calls go to user-configured provider endpoints.

**Tests** (29 new, written first): `src-tauri/src/workspace_spec_tests.rs` (tags, trash guard, unsafe removal keeps registration, keep-files removal, categories, old-record loading, attachment validation and limits, delivered and replayed attachment text, end-to-end CLI echo turn, invalid attachment sends nothing, per-project execution serialization). `report_markdown::tests` cover outcomes, observed/claimed separation, fence safety, path validation and atomic replace. One `#[ignore]` test (`remove_project_moves_files_to_recycle_bin`) touches the real Recycle Bin; it passed when run once by hand.

**Verification**:
- ✅ `cargo test --no-fail-fast` → 344 passed, 0 failed, 4 ignored (228 lib + 116 integration).
- ✅ `cargo fmt --check` clean; `cargo clippy --lib --tests` → the same 16 warnings as before.
- Frontend not touched; `npx tsc` / `npm test` not run for this change.

**Status**: ✅ **COMPLETE** (nothing committed)

---

### 2026-12-22 — Audit Remediation: Retry Loop, Cloud Usage, Dead Code, Test Isolation

**Task**: Fix the problems from the repo audit (over-engineering, dead code, incomplete work, test and lint debt) and bring this file up to date.

**Fixes**:
- **Task-level retry loop (P0)**: `run_graph_orchestration_loop` passed `iteration: 1` on every task-level review, so `RetryBudgetExhausted` never fired and a rejected plan looped forever. The round counter now increments per review, and rejected rounds call `TaskGraph::reset_for_rerun` (new), which re-runs every component. Regression test: `orchestrator::tests::task_level_rejection_stops_when_retry_budget_is_spent`. The orchestrator had no tests before this.
- **Cloud planner usage was never recorded**: `create_planner` built `CloudHttpPlannerReviewer` without the shared tracker or task context, so planning, review and streamed usage was dropped in production. The tracker and `UsageContext` are now attached, and `set_usage_context` is restored (it had been removed as dead code, which was wrong). Regression test: `orchestrator::tests::cloud_planning_usage_is_recorded_against_the_task`. This also makes the streamed-usage capture (below) effective.
- **Skills vs instructions order**: both executor loops now put managed instructions before user-selected skills, as the precedence contract requires.
- **Streamed usage**: `chat_stream` requests `stream_options.include_usage` and records the final usage chunk. Test: `stream_usage_chunk_is_captured_and_plain_deltas_are_not`.
- **Manual retry** starts a fresh crash-recovery budget (`recovery_attempts: 0`). The old test had enshrined the bug, and it was corrected.
- **Monitoring**: history is read once per event batch (was per event). The per-event `sync_all` under the hub lock is removed, leaving `flush()`; a `ponytail:` comment names the ceiling.
- **Agent version output** truncates by characters (it was a byte slice that could panic on UTF-8 boundaries).
- **Unix process groups**: children spawn with `process_group(0)`, and `kill_process_tree` uses `killpg`. **Unverified here**: the Unix code is not compiled on this machine.
- **Profile normalization** no longer writes a scratch file to `%TEMP%`.
- **Dead code removed**: the orphan `incremental_verification.rs`, about 40 zero-reference functions (workspace project wrappers, monitoring `TaskMonitor`/`emit_task_event`/`clear_history`/`set_sink`, model_selection, models, token_usage `remove_record` and the `TokenUsageReporter` trait, agent_registry `Unsupported`/`DetectionError`, agent_lifecycle, recovery_policy helpers, presets, stall_watchdog, orchestrator `interrupted_tasks`, `workspace.unarchive_project` (use `archive_project(id, false)`)). Tests that only exercised removed APIs were deleted; mixed tests were trimmed.
- **Token usage**: the five per-grouping stats structs collapsed into one `UsageBucket` (fields unchanged; `task_id` is no longer serialized in by-task buckets, which the frontend already treats as optional). `has_dedup_key` is an O(1) `HashSet` index kept in sync on add, load and clear.
- **Frontend**: removed the unwired `src/screens/` (46 files), `Sidebar`, `Projects`, `AppearanceSettings`, `Button`, `context/DisplayContext`, `styles/tokens.css` and `styles/luxury.css`. These are working-tree deletions, uncommitted, and recoverable from git HEAD.
- **Hygiene**: four deck files moved to `C:\Claude projects\Archify-deck` (outside the repo). `pptxgenjs` removed via `npm uninstall`.
- **Test isolation**: all tests use `target/scratch`. Lib tests use `test_support::scratch_dir`; integration tests use `tests/common/mod.rs`, which also provides a `tempdir()` stand-in. The `tempfile` dev-dependency is removed.
- **Stale comments**: the `skills.rs` module doc and integration comment now match the code (the old doc pointed to a file that does not exist); a truncated doc line is fixed.
- **Lint and format**: `cargo clippy --fix` applied (224 → 16 warnings, listed under Pending). `cargo fmt --check` is clean.
- **Explorer file click**: skipped. It only highlights the file; a viewer is a new feature.

**Verification**:
- ✅ `cargo test --no-fail-fast` → 315 passed, 0 failed, 3 ignored (199 lib + 116 integration; the ignored tests need a live agent CLI).
- ✅ `cargo fmt --check` clean.
- ✅ `npx tsc --noEmit` clean; `npm test` → 54/54; `npm run build` clean.
- ⚠️ Unix code (process groups) not compiled or tested here.
- ⚠️ Older entries below name tests that may since have been renamed or removed. They are kept as history.

**Status**: ✅ **COMPLETE** (nothing committed)

---

### 2026-11-07 — Archify Stage 3 Verification and Recovery Reliability

**Task**: Integrate verification, persisted task baselines, crash recovery, workspace persistence, and truthful graph progress across the combined Agent 1/2 implementation.

**Files changed**:
- `src-tauri/src/verification.rs` — Parse NUL-delimited Git status, attribute rename source/destination paths, apply ignored-directory filtering, include staged changes, and cover verification failure, timeout, and missing project roots.
- `src-tauri/src/workspace.rs` — Preserve valid JSON on replacement failure, recover from `.bak`, report malformed task history, bound restart retries to eligible saved plans, restore persisted baselines after queue reattachment, and start explicit retries with a fresh baseline.
- `src/App.tsx` — Count only completed graph steps toward completion progress.
- `src/App.test.tsx` — Verify skipped and failed graph steps do not inflate progress.

**Verification**:
- PASS `cargo test --manifest-path src-tauri/Cargo.toml --lib verification::tests` — 4/4 passed.
- PASS `cargo test --manifest-path src-tauri/Cargo.toml --lib workspace::persistence_tests` — 7/7 passed.
- PASS `cargo test --manifest-path src-tauri/Cargo.toml --lib` — 257/257 passed, including `terminal::tests::pty_roundtrip_carries_output_and_exits`.
- PASS Isolated PTY test — 5/5 repeated runs passed.
- PASS `npx tsc --noEmit`.
- PASS `npm run test` — 32/32 passed.
- PASS `npm run build`.
- PASS `git diff --check` (Git emitted only existing line-ending normalization warnings).

**Recovery limitation**: Restored task records are not treated as completed work. Missing baselines do not fabricate file attribution; crash retries are bounded and require a saved plan. Intelligent autonomous recovery remains unimplemented.

**Status**: COMPLETE

---
### 2026-11-01 — Real CLI Workflow Readiness Fixes

**Task**: Make the actual application ready to execute a real coding task through Claude Code CLI and OmniRoute.

**Files changed**:
- `src-tauri/src/orchestrator.rs` — Changed default `cli_executable` from `"git"` to `"claude"` in `create_executor()`; added validation in `configure_providers()` so `executor_type == "process_cli"` requires `cli_executable` to be set and non-empty (otherwise returns error).

**Verification**:
- ✅ `cargo test --manifest-path src-tauri/Cargo.toml --lib` → **68/68 passed**.
- ✅ `npx tsc --noEmit` → clean.
- ✅ `npm run build` → clean.

**Status**: ✅ **COMPLETE**

---

### 2026-11-01 — End-to-End Workflow Smoke Tests

**Task**: Add Section 8 smoke tests covering correction-cycle success and verification-failure recording.

**Files changed**:
- `src-tauri/src/tests.rs` — Added `test_full_successful_workflow_with_correction_cycle` (`needs_changes_once` planner scenario; asserts ≥2 iterations, changed files on disk, history persistence) and `test_verification_failure_and_rejection_workflow` (configures failing `cargo test` verification; asserts failed verification results are recorded).

**Verification**:
- ✅ `cargo test --manifest-path src-tauri/Cargo.toml --lib` → **68/68 passed** (66 prior + 2 smoke).

**Status**: ✅ **COMPLETE**

---

### 2026-11-01 — Recursive Changed-File Detection for Non-Git Projects

**Task**: Implement recursive changed-file detection for projects that are not Git repositories.

**Files changed**:
- `src-tauri/src/verification.rs` — Replaced top-level-only non-Git fallback with recursive scan; skip `node_modules`/`.git`/`target`/`dist`/`build`/common build dirs; keep 5-minute mtime window; normalize relative paths.
- `src-tauri/src/tests.rs` — Added focused tests for nested files, exclusions, empty/error paths, old vs new files, and Git behavior preservation.

**Verification**:
- ✅ `cargo test --manifest-path src-tauri/Cargo.toml --lib` → **66/66 passed** (61 prior + 5 new).
- ✅ Git path unchanged; non-Git path no longer returns only top-level files.

**Status**: ✅ **COMPLETE**

---

### 2026-10-25 — Task 16 Windows Job Object Placeholder Cleanup

**Task**: Task 16 — Remove unused Windows Job Object placeholder from `process_cli.rs`.

**Files changed**:
- `src-tauri/src/providers/process_cli.rs` — Removed unused WindowsJob import and placeholder code.

**Verification**:
- ✅ Test suite: 59/59 tests passing (57 core + 2 Windows Job Object tests in `windows_job.rs`).
- ✅ Compilation: Clean, no warnings in `process_cli.rs`.
- ✅ Diff inspected: Only placeholder code and unused imports removed.

**Status**: ✅ **COMPLETE**

---

### 2026-10-25 — Task 15 Windows Launcher Feasibility Spike (Investigation Only)

**Task**: Task 15 — Investigate feasibility of integrating Windows Job Object into `ProcessCliExecutor` (Task 13 follow-up).

**Files changed**:
- `src-tauri/src/providers/process_cli.rs` — Temporarily explored Job Object creation.

**Audit findings**:
- **Blocked**: `tokio::process::Command` does not expose the raw process `HANDLE` required for `AssignProcessToJobObject` without rewriting child process spawning.
- **Architectural Risk**: Integrating Windows Job Objects directly into `ProcessCliExecutor` would require replacing `tokio::process::Command` with raw Windows `CreateProcessW` spawning and custom asynchronous pipe management, violating the "no redesign" constraint.
- ✅ Existing test suite (59/59) passing.

**Status**: ⚠️ **BLOCKED / PAUSED (Integration architecture incompatibility; see Pending Decisions)**

---

### 2026-10-24 — Task 12 Windows Job Object Runtime Validation

**Task**: Task 12 — Prove Windows Job Object termination at runtime.

**Files changed**:
- `src-tauri/src/providers/windows_job.rs` — Added integration tests (`test_job_object_termination`, `test_managed_process_termination_on_drop`).

**Audit findings**:
- ✅ Integration Test Ran: `test_managed_process_termination_on_drop` proved that dropping `ManagedProcess` (closing the Job Object handle) successfully terminates the child process (`cmd.exe /c timeout /t 60`) via `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`.
- ✅ Test suite expanded: 59/59 tests passing (57 core + 2 Job Object tests).

**Status**: ✅ **COMPLETE (RUNTIME VALIDATED)**

---

### 2026-10-24 — Task 11 Windows Job Object Fix

**Task**: Task 11 — Fix compilation of Windows Job Object abstraction.

**Files changed**:
- `src-tauri/src/providers/windows_job.rs` — Fixed Windows API signatures for `windows` crate v0.60 (`PWSTR`/`PCWSTR` handling, `std::fmt::Display` for `JobError`, exported `ManagedProcess`).

**Audit findings**:
- ✅ Compilation fixed: `windows_job.rs` compiles cleanly without errors.
- ✅ All existing tests (57/57) passing.

**Status**: ✅ **COMPLETE (ABSTRACTION COMPILES)**

---

### 2026-10-24 — Task 10 Audit & Windows Job Object Status

**Task**: Task 10 — Audit and repair Windows Job Object abstraction independently.

**Historical context**:
- Task 8 output draining and cancellation was confirmed working (57/57 tests passing).
- Initial `windows_job.rs` had crate API mismatches with `windows` v0.60 (`PWSTR`/`PCWSTR` and missing `Display` implementations).
- *(Note: All compilation and interface issues identified here were subsequently resolved in Task 11 and validated in Task 12).*

**Status**: 📜 **SUPERSEDED BY TASKS 11 & 12**

---

### 2026-10-24 — Task 9 Windows Process-Tree Termination (WIP)

**Task**: Task 9 — Implement Windows Process-Tree Termination (Job Objects).

**Files changed**:
- `src-tauri/Cargo.toml` — Added `windows` crate v0.60 with features `Win32_Foundation`, `Win32_System_JobObjects`, `Win32_System_Threading`, `Win32_System_SystemServices`, `Win32_Security`.
- `src-tauri/src/providers/windows_job.rs` — Created initial Job Object abstraction (`WindowsJob`, `ManagedProcess`).
- `src-tauri/src/providers/mod.rs` — Added `pub mod windows_job`.

**Status**: 📜 **SUPERSEDED BY TASKS 10–12**

---

### 2026-10-24 — Task 8 Output Draining Implementation

**Task**: Task 8 — Make Real Process Cancellation Reliable (output draining).

**Files changed**:
- `src-tauri/src/providers/process_cli.rs` — Implemented `drain_pipe` helper for asynchronous stdout/stderr reading.

**Audit findings**:
- Ensured stdout and stderr are fully drained on normal completion, timeout, and cancellation.
- Output truncation at 1MB limit working correctly.
- All 57 tests passing (including `test_cancellation_during_active_graph_execution`).

**Status**: ✅ **COMPLETE**

---

### 2026-10-24 — Task 7 Design-Only Cancellation Contract Revision

**Task**: Task 7 — Finalize Cancellation Guarantees and Agent Ownership (design-only revision).

**Files changed**:
- `CLAUDE.md` — Created root documentation and persistent change log.

**Status**: ✅ **COMPLETE (DESIGN ONLY)**

---

# Project Instructions

## Development Workflow

- Design tasks require design-only audits; no implementation without user approval.
- Implementation tasks require TDD (test-first) unless user grants exception.
- Before starting a task, read the relevant source files fully.
- Maintain the Persistent Project Change Log in `CLAUDE.md` on every completed task.
- The project is a git working tree on branch `release/public-v0.1.0`. Commit only when asked. Verification is the automated test suites plus local inspection.
- Tests: orchestrator regression tests live in `src-tauri/src/orchestrator.rs` (`mod tests`); integration tests in `src-tauri/tests/*.rs`, sharing `tests/common/mod.rs`. Unit tests in lib modules use `crate::test_support::scratch_dir`. Scratch data goes under `target/scratch`, never the OS temp directory (writes there fail with "Access is denied" on the dev machine).

## Architecture Notes

- **Orchestrator** (`src-tauri/src/orchestrator.rs`):
  - Manages task execution lifecycle: `start_task`, `approve_plan`, `reject_plan`, `cancel_task`.
  - Execution loops: `run_orchestration_loop`, `run_graph_orchestration_loop`, `run_flat_orchestration_loop`.
- **Models** (`src-tauri/src/models.rs`):
  - State machine: `TaskState`, `ComponentState`, `TaskRecord`, `TaskGraph`, `Plan`.
  - Execution outcomes: `ExecutorResult`, `VerificationResult`, `IterationRecord`, `ReviewerResponse`.
- **Providers** (`src-tauri/src/providers/`):
  - `process_cli.rs`: `ProcessCliExecutor` plus the shared `run_process` supervisor — Job Object tree termination on Windows, bounded output drain, 30-minute executor timeout, and `tokio::select!` cancellation.
  - `windows_job.rs`: `WindowsJob`, `ManagedProcess` — Windows Job Object abstraction with process-tree termination (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`). `WindowsJob` is now integrated into `run_process`.
  - `test_adapter.rs`: `TestExecutor`, `TestPlannerReviewer`.
  - `cloud_http.rs`: `CloudHttpPlannerReviewer` (uses curl / HTTP client for model endpoints).
- **Verification** (`src-tauri/src/verification.rs`):
  - `run_verification_command` (5-minute supervised timeout), `collect_changed_files` (Git porcelain first; non-Git recursive mtime scan with excluded build dirs).
- **Other lib modules** (`src-tauri/src/lib.rs` declares them): `agent_lifecycle`, `agent_registry`, `connection_test`, `constants`, `credentials`, `instructions` (managed instructions, prepended with precedence over skills), `model_selection`, `monitoring` (event hub with bounded history), `recovery_policy` (`evaluate` decides Complete/Continue/Repair/Verify/AskUser/Stop), `skills` (`resolve_skills_for_agent`), `stall_watchdog`, `terminal`, `token_usage` (`UsageBucket` aggregates; dedup keys indexed), `workspace` (projects, persistence, recovery).
- **Usage attribution**: the orchestrator attaches the shared `TokenUsageTracker` and a task `UsageContext` to both the CLI executor and `CloudHttpPlannerReviewer` (`create_planner`). Cloud streaming records the final `include_usage` chunk.

## Cancellation Design (Current State)

- **Mechanism**: Cancellation uses `tokio::sync::watch` channel (`cancel_tx` / `cancel_rx`).
- **Trigger**: `cancel_task()` sends `true` through the channel and transitions task state to `Cancelled`.
- **Execution Hook**: `run_process` checks `cancel_rx` before spawning and selects between `child.wait()` and `cancel_rx.changed()`.
- **Process Tree**: On Windows the child is assigned to a Job Object immediately after spawn; cancellation and timeouts call `TerminateJobObject` and then reap the direct child. A regression test spawns a grandchild and verifies it does not survive cancellation.
- **Unix**: children spawn in their own process group (`process_group(0)`) and `kill_process_tree` sends SIGTERM then SIGKILL via `killpg`. This is **not compiled or tested on this Windows machine** (only the MSVC target is installed); verify on Linux/macOS before relying on it.
- **Remaining Limitation**: Verification commands are deliberately not user-cancellable mid-run; they are bounded by the 5-minute timeout.

## Testing & Verification

- **Backend (Rust)**, from `src-tauri/`:
  - All targets: `cargo test --no-fail-fast`. Lib only: `cargo test --lib`.
  - Lint and format: `cargo clippy --lib --tests` (16 warnings remain, see Pending), `cargo fmt --check` (clean).
  - Status: ✅ 315 passed, 0 failed, 3 ignored.
- **Frontend (TypeScript / React)**, from the repo root:
  - Type checking: `npx tsc --noEmit` (clean). Tests: `npm test` (Vitest, 54/54). Production build: `npm run build`.

## Current State Summary

- ✅ Tasks 8–12 and 16 complete; Task 15 investigated and documented.
- ✅ Output draining and direct process cancellation fully functional in `ProcessCliExecutor`.
- ✅ Windows Job Object abstraction (`windows_job.rs`) implemented, compiled, and verified via runtime integration tests.
- ✅ Unused Job Object placeholder code removed from `process_cli.rs` (Task 16).
- ✅ Non-Git `collect_changed_files` now recursively detects recent creates/modifies with excluded dirs.
- ✅ Phase 3 verification improvements complete: snapshots, created/modified/deleted detection, ignored dirs, VerificationStatus enum, evidence preservation in history.
- ✅ Phase 4 persistence/recovery complete: atomic task writes, restart restoration, mid-flight interruption cancellation without re-execution, duplicate-execution prevention, history integrity checks, and API-key redaction in history.
- ✅ Phase 5 frontend/UX complete: backend-contract types, ordered live sync, approval/rejection flow, graph and iteration progress, verification/reviewer evidence, cancellation confirmation, completion/failure reports, terminal output/problems tabs, and task-history modal.
- ✅ Phase 6 provider configuration complete: atomic validation of provider types, endpoint/model/max-iteration bounds, header-safe memory-only API keys, resolvable CLI executables, sanitized args/ignored dirs, local loopback endpoints without keys, persistence of non-secret settings (including clearing), and provider switching.
- ✅ Phase 7 reliability/release complete: Windows process-tree termination via Job Objects, bounded output, 30-minute executor and 5-minute verification timeouts, panic-safe planning/execution supervision, per-transition history persistence, atomic save with backup/restore, expanded secret redaction, restrictive CSP, release metadata, README, and a successful desktop smoke test.
- ✅ Task #9 baseline attribution regression tests complete (9 deterministic tests).
- ✅ Audit remediation (2026-12-22): task-level retry loop terminates, cloud planner usage is recorded and attributed, dead code and the unwired frontend removed, test temp-dir isolation, Vitest configured. See the change log.
- ✅ Backend 315/315 non-ignored tests passing; frontend tsc, Vitest and production build passing.

## Pending Decisions & Next Steps

1. ~~**Process-Tree Termination in `ProcessCliExecutor`**~~ — **Resolved in Phase 7.** `run_process` assigns each child to a `WindowsJob` and terminates the job on cancellation/timeout; a regression test verifies descendants do not survive.
2. **Unix process groups**: implemented (see Cancellation Design) but unverified. Needs a Linux or macOS build and `cargo test` run, which this Windows machine cannot do.
3. ~~**Frontend test suite**~~ — **Resolved.** Vitest is configured (`npm test`).
4. **Remaining clippy warnings** (16 from `cargo clippy --lib --tests`), all deliberately left:
   - 3 `too_many_arguments` (`lib.rs` Tauri command, `workspace.rs`, `providers/mod.rs`): refactoring signatures is a separate change.
   - 11 `MutexGuard held across await`: the std-mutex test-serialization guards in `stall_watchdog.rs` tests and the mock-server locks in `http_token_usage_integration.rs`. Test code only.
   - 1 `matches!` style on the `ComponentState` transition table, and 1 module-name lint in `tests.rs`.
5. **Explorer file click** (`handleSelectFile` in `App.tsx`) only highlights the file and shows a toast. Opening a file viewer is a new feature, not built.
6. **Not split by design**: `App.tsx` (~5,900 lines), `orchestrator.rs`, and `workspace.rs` are large but work; splitting them is a separate refactor.
