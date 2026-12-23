import { lazy, Suspense, useState, useCallback, useEffect, useRef, type CSSProperties } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import "./App.css";
import "./shell.css";
import { LogoMark } from "./components/Logo";
import { Icon, type IconName } from "./components/Icon";
import { CommandPalette, type Command } from "./components/CommandPalette";
import { Segmented } from "./components/Segmented";
import { ExecutionGraph } from "./components/graph/ExecutionGraph";
import { ProjectMap } from "./components/graph/ProjectMap";
import { TaskStateChip, AgentRoles, AgentLoop } from "./components/task/TaskStatus";
import { SHORTCUTS, shortcutLabel, useShortcuts } from "./lib/shortcuts";
import { useAppearance } from "./lib/appearance";
import { ResizeHandle, usePersistentState } from "./lib/layout";
import InstructionManager from "./features/InstructionManager";
import SkillManager from "./features/SkillManager";
import { ExecutionMonitor } from "./components/ExecutionMonitor";
import type { ExecutionEvent } from "./components/EventTimeline";
import { NotificationPanel } from "./components/NotificationPanel";
import { ActivityFeed } from "./components/ActivityFeed";
import { TaskTimeline } from "./components/TaskTimeline";
import { TaskReportModal } from "./components/TaskReportModal";
import { ProjectReportModal } from "./components/ProjectReportModal";
import type { Message, TaskRecord, NotificationRecord, TaskReport, ProjectReport, ProviderStatus, ProjectRecord, WorkspaceSnapshot, CliAgentPreset, PendingAction } from "./types";
import { TASK_STATE_LABELS, describeError, isTerminalTask, taskProgressLabel, shortId, projectName, collectTaskProblems, latestExecutorOutput } from "./lib/task";
import { TokenUsageModal } from "./settings/TokenUsageSettings";
import { ProviderConfigModal } from "./settings/ProviderConfigSettings";
import { CodingAgentsModal } from "./settings/CodingAgentsSettings";
import { ModelPreferencesModal } from "./settings/ModelPreferencesSettings";
import { ProfilesModal } from "./settings/ProfilesSettings";
import { PlanCard, GraphCard, IterationTimeline, TaskResultCard } from "./components/task/TaskCards";
import { TaskHistoryModal } from "./components/task/TaskHistoryModal";
import { SessionsModal } from "./components/conversations/SessionsModal";

type SettingsSection = "general" | "profiles" | "agents" | "models" | "instructions" | "skills" | "usage" | "appearance";
const SETTINGS_SECTIONS: { id: SettingsSection; label: string; icon: IconName }[] = [
  { id: "general", label: "General", icon: "settings" },
  { id: "profiles", label: "Provider profiles", icon: "key" },
  { id: "agents", label: "Coding agents", icon: "bot" },
  { id: "models", label: "Models", icon: "cpu" },
  { id: "instructions", label: "Instructions", icon: "book" },
  { id: "skills", label: "Skills", icon: "sparkle" },
  { id: "usage", label: "Token usage", icon: "gauge" },
  { id: "appearance", label: "Appearance", icon: "sun" },
];


// Kept out of the initial bundle: xterm is only needed once the SHELL tab is
// opened, and the workspace itself mounts lazily.
const TerminalWorkspace = lazy(
  () => import("./features/terminal/TerminalWorkspace"),
);

// A stable hue per project name, so each project keeps its own colour on every screen.
function projectHue(name: string): number {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return hash;
}

function App() {
  const [projectPath, setProjectPath] = useState<string | null>(null);

  const [terminalOpen, setTerminalOpen] = usePersistentState<boolean>("terminal-open", true);
  const [projectView, setProjectView] = usePersistentState<"work" | "map">("project-view", "work");
  const [sidebarOpen, setSidebarOpen] = usePersistentState<boolean>("sidebar-open", true);
  const [agentOpen, setAgentOpen] = usePersistentState<boolean>("agent-open", true);
  const [agentWidth, setAgentWidth] = usePersistentState<number>("agent-width", 340);
  const [terminalHeight, setTerminalHeight] = usePersistentState<number>("terminal-height", 220);
  const [paletteOpen, setPaletteOpen] = useState(false);
  // One Settings screen in place of the old pop-ups; null shows the dashboard or project.
  const [settings, setSettings] = useState<SettingsSection | null>(null);
  const [appearance, updateAppearance] = useAppearance();
  const [activeTerminal, setActiveTerminal] = useState("TERMINAL");
  // Mounted lazily the first time the SHELL tab is opened, then kept mounted
  // (hidden) so background sessions survive tab/panel switches.
  const [shellMounted, setShellMounted] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [notice, setNotice] = useState("");

  const [task, setTask] = useState<TaskRecord | null>(null);
  const [taskLogs, setTaskLogs] = useState<string[]>([]);
  const [executionEvents, setExecutionEvents] = useState<ExecutionEvent[]>([]);
  const [providerStatus, setProviderStatus] = useState<ProviderStatus | null>(
    null,
  );
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  useEffect(() => {
    invoke<number>("get_notification_unread_count", { projectId: null }).then(setUnreadNotifications, () => {});
  }, []);
  const [taskReportOpen, setTaskReportOpen] = useState(false);
  const [taskReport, setTaskReport] = useState<TaskReport | null>(null);
  const [projectReportOpen, setProjectReportOpen] = useState(false);
  const [projectReport, setProjectReport] = useState<ProjectReport | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [workspaceState, setWorkspaceState] = useState<WorkspaceSnapshot | null>(
    null,
  );
  const [cliPresets, setCliPresets] = useState<CliAgentPreset[]>([]);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  // Esc closes History and Conversations; panels with their own Esc handling (palette, notifications, activity, reports) keep it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      for (const close of [setHistoryOpen, setSessionsOpen]) close(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const [taskProfileId, setTaskProfileId] = useState("");
  const [taskAgentPresetId, setTaskAgentPresetId] = useState("");
  const [taskPriority, setTaskPriority] = useState(0);
  const terminalBodyRef = useRef<HTMLDivElement | null>(null);

  const isTestMode = providerStatus?.is_test_mode ?? false;
  const taskActive = task !== null && !isTerminalTask(task);
  const awaitingApproval = task?.state === "awaiting_approval";
  const busy = pendingAction !== null;
  const problems = task ? collectTaskProblems(task) : [];
  const executorOutput = latestExecutorOutput(task);
  const activeProject =
    workspaceState?.projects.find((project) => project.root === projectPath) ??
    null;
  const profiles = workspaceState?.provider_profiles ?? [];
  const showMap = activeProject !== null && projectView === "map";

  const loadTaskReport = useCallback(async (taskId: string) => {
    try {
      const report = await invoke<TaskReport>("get_task_report", { taskId });
      setTaskReport(report);
      setTaskReportOpen(true);
    } catch (error) {
      console.error("Failed to load task report:", error);
    }
  }, []);

  const loadProjectReport = useCallback(async (projectId: string) => {
    try {
      const report = await invoke<ProjectReport>("get_project_report", {
        projectId,
      });
      setProjectReport(report);
      setProjectReportOpen(true);
    } catch (error) {
      console.error("Failed to load project report:", error);
    }
  }, []);

  const refreshWorkspace = useCallback(async () => {
    try {
      const snapshot = await invoke<WorkspaceSnapshot>("get_workspace");
      setWorkspaceState(snapshot);
    } catch (error) {
      console.error("Failed to read the workspace:", error);
    }
  }, []);

  const applyTask = useCallback((incoming: TaskRecord | null) => {
    if (!incoming) return;
    setTask((previous) => {
      if (!previous) return incoming;
      if (previous.id === incoming.id) {
        // Ignore stale or identical snapshots; the backend is the source of
        // truth, but event and invoke responses can arrive out of order.
        if (incoming.updated_at > previous.updated_at) return incoming;
        return previous;
      }
      // Prefer a task that still needs attention over a finished one, so a
      // queued/awaiting task can never be hidden by another task completing.
      const previousActive = !isTerminalTask(previous);
      const incomingActive = !isTerminalTask(incoming);
      if (incomingActive && !previousActive) return incoming;
      if (!incomingActive && previousActive) return previous;
      if (incomingActive && previousActive) {
        return incoming.updated_at > previous.updated_at ? incoming : previous;
      }
      return incoming.created_at > previous.created_at ? incoming : previous;
    });
  }, []);

  const refreshCurrentTask = useCallback(
    async (silent = false) => {
      try {
        const current = await invoke<TaskRecord | null>("get_task_status", {
          taskId: null,
        });
        if (current) applyTask(current);
        setSyncError(null);
      } catch (error) {
        if (!silent) setSyncError(describeError(error));
      }
    },
    [applyTask],
  );

  useEffect(() => {
    let disposed = false;
    const unlisteners: UnlistenFn[] = [];

    const subscribe = async () => {
      const [
        unlistenUpdate,
        unlistenLog,
        unlistenWorkspace,
        unlistenEvents,
        unlistenNotif,
      ] = await Promise.all([
        listen<TaskRecord>("orchestration_update", (event) => {
          applyTask(event.payload);
        }),
        listen<string>("orchestration_log", (event) => {
          setTaskLogs((previous) =>
            [...previous, event.payload].slice(-400),
          );
        }),
        listen<WorkspaceSnapshot>("workspace_update", (event) => {
          setWorkspaceState(event.payload);
        }),
        listen<ExecutionEvent>("orchestration_event", (event) => {
          setExecutionEvents((previous) => {
            const next = [...previous, event.payload];
            return next.slice(-200);
          });
        }),
        listen<NotificationRecord>("notification_created", () => {
          setUnreadNotifications((c) => c + 1);
        }),
      ]);

      if (disposed) {
        unlistenUpdate();
        unlistenLog();
        unlistenWorkspace();
        unlistenEvents();
        unlistenNotif();
        return;
      }

      unlisteners.push(
        unlistenUpdate,
        unlistenLog,
        unlistenWorkspace,
        unlistenEvents,
        unlistenNotif,
      );
    };

    subscribe().catch((error) => {
      console.error("Failed to subscribe to orchestration events:", error);
      setSyncError("Could not subscribe to live orchestration updates.");
    });

    return () => {
      disposed = true;
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, [applyTask]);

  useEffect(() => {
    let disposed = false;

    const load = async () => {
      try {
        const status = await invoke<ProviderStatus>("get_provider_status");
        if (!disposed) setProviderStatus(status);
      } catch (error) {
        console.error("Failed to read provider status:", error);
      }

      try {
        const [snapshot, presets] = await Promise.all([
          invoke<WorkspaceSnapshot>("get_workspace"),
          invoke<CliAgentPreset[]>("list_cli_agent_presets"),
        ]);
        if (!disposed) {
          setWorkspaceState(snapshot);
          setCliPresets(presets);
        }
      } catch (error) {
        console.error("Failed to read the workspace:", error);
      }

      try {
        const current = await invoke<TaskRecord | null>("get_task_status", {
          taskId: null,
        });
        if (!disposed && current) applyTask(current);
      } catch (error) {
        console.error("Failed to read the current task:", error);
        if (!disposed) setSyncError(describeError(error));
      }
    };

    void load();

    return () => {
      disposed = true;
    };
  }, [applyTask]);

  // Keep the UI aligned with the backend while work is in flight. Event
  // delivery is the fast path; polling covers dropped or coalesced events.
  useEffect(() => {
    if (!taskActive) return;
    const interval = window.setInterval(() => {
      void refreshCurrentTask();
    }, 1500);
    return () => window.clearInterval(interval);
  }, [taskActive, refreshCurrentTask]);

  // Re-synchronise whenever the window regains focus or becomes visible.
  useEffect(() => {
    const resync = () => {
      void refreshCurrentTask();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") resync();
    };
    window.addEventListener("focus", resync);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("focus", resync);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [refreshCurrentTask]);

  useEffect(() => {
    setConfirmCancel(false);
    setShowRejectForm(false);
    setRejectReason("");
    setActionError(null);
  }, [task?.id, task?.state]);

  useEffect(() => {
    if (terminalOpen && activeTerminal === "TERMINAL") {
      const body = terminalBodyRef.current;
      if (body) body.scrollTop = body.scrollHeight;
    }
  }, [taskLogs.length, activeTerminal, terminalOpen]);

  function appendMessage(role: Message["role"], content: string) {
    setMessages((previous) => [...previous, { role, content }]);
  }

  async function sendMessage() {
    const text = prompt.trim();
    setComposerError(null);

    if (!text) {
      setComposerError("Describe the task before sending.");
      return;
    }
    if (!projectPath) {
      setComposerError("Open a project folder before starting a task.");
      return;
    }
    if (busy) return;

    const agentPreset = cliPresets.find(
      (preset) => preset.id === taskAgentPresetId,
    );

    setPendingAction("start");
    appendMessage("user", text);
    setPrompt("");

    try {
      const started = await invoke<TaskRecord>("start_task", {
        userTask: text,
        projectRoot: projectPath,
        options: {
          project_id: activeProject?.id ?? null,
          provider_profile_id: taskProfileId || null,
          cli_executable: agentPreset?.default_executable || null,
          cli_args: agentPreset ? agentPreset.default_args : null,
          prompt_delivery: agentPreset?.prompt_delivery ?? null,
          priority: taskPriority,
        },
      });
      applyTask(started);
      setTaskLogs([]);
      appendMessage(
        "assistant",
        started.state === "queued"
          ? `Task ${shortId(started.id)} queued. It starts automatically when a task slot frees up.`
          : `Task ${shortId(started.id)} handed to the orchestrator. The planner is drafting a plan for you to approve.`,
      );
      void refreshWorkspace();
    } catch (error) {
      const message = describeError(error);
      setComposerError(message);
      appendMessage("assistant", `Could not start the task: ${message}`);
      setPrompt(text);
      // The backend may still hold an active task the UI did not know about.
      void refreshCurrentTask(true);
    } finally {
      setPendingAction(null);
    }
  }

  async function handleRetryTask(taskId: string) {
    setActionError(null);
    try {
      const retried = await invoke<TaskRecord>("retry_task", { taskId });
      applyTask(retried);
      await refreshWorkspace();
      showNotice(
        retried.state === "executing"
          ? "Task retried with its saved plan."
          : "Task queued to run again.",
      );
    } catch (error) {
      setActionError(`Could not retry the task: ${describeError(error)}`);
    }
  }

  function handleSessionTaskCreated(created: TaskRecord) {
    applyTask(created);
    setTaskLogs([]);
    setSessionsOpen(false);
    void refreshWorkspace();
    showNotice(
      `Task ${shortId(created.id)} created from the Prompt conversation. Review and approve its plan before execution.`,
    );
  }

  async function handleApproveTask(taskId: string) {
    setActionError(null);
    setPendingAction("approve");
    try {
      const approved = await invoke<TaskRecord>("approve_plan", { taskId });
      applyTask(approved);
      await refreshWorkspace();
      appendMessage("assistant", "Plan approved from history.");
      setShowRejectForm(false);
      setRejectReason("");
    } catch (error) {
      setActionError(`Could not approve from history: ${describeError(error)}`);
    } finally {
      setPendingAction(null);
    }
  }

  async function handleRejectTask(taskId: string, reason?: string | null) {
    setActionError(null);
    setPendingAction("reject");
    try {
      const rejected = await invoke<TaskRecord>("reject_plan", {
        taskId,
        reason: reason?.trim() || null,
      });
      applyTask(rejected);
      await refreshWorkspace();
      appendMessage(
        "assistant",
        reason?.trim()
          ? `Plan rejected from history: ${reason.trim()}`
          : "Plan rejected from history.",
      );
      setShowRejectForm(false);
      setRejectReason("");
    } catch (error) {
      setActionError(`Could not reject the plan from history: ${describeError(error)}`);
    } finally {
      setPendingAction(null);
    }
  }

  async function handleCancelTask(taskId: string) {
    setActionError(null);
    setPendingAction("cancel");
    try {
      const cancelled = await invoke<TaskRecord>("cancel_task", { taskId });
      applyTask(cancelled);
      await refreshWorkspace();
      appendMessage("assistant", "Task cancelled from history.");
      setShowRejectForm(false);
      setRejectReason("");
    } catch (error) {
      setActionError(`Could not cancel from history: ${describeError(error)}`);
    } finally {
      setPendingAction(null);
    }
  }

  function switchProject(project: ProjectRecord) {
    setSettings(null);
    setProjectPath(project.root);
    setTaskProfileId(project.provider_profile_id ?? "");
    showNotice(`Switched to ${project.name}`);
  }

  async function handleApprove() {
    if (!task || busy) return;
    setPendingAction("approve");
    setActionError(null);
    try {
      applyTask(await invoke<TaskRecord>("approve_plan", { taskId: task.id }));
      appendMessage(
        "assistant",
        "Plan approved. The executor is now working through the plan.",
      );
    } catch (error) {
      setActionError(`Could not approve the plan: ${describeError(error)}`);
    } finally {
      setPendingAction(null);
    }
  }

  async function handleReject() {
    if (!task || busy) return;
    setPendingAction("reject");
    setActionError(null);
    try {
      const reason = rejectReason.trim() || null;
      applyTask(
        await invoke<TaskRecord>("reject_plan", {
          taskId: task.id,
          reason,
        }),
      );
      setShowRejectForm(false);
      setRejectReason("");
      appendMessage("assistant", "Plan rejected. The task was cancelled.");
    } catch (error) {
      setActionError(`Could not reject the plan: ${describeError(error)}`);
    } finally {
      setPendingAction(null);
    }
  }

  async function handleCancel() {
    if (!task || busy) return;
    setPendingAction("cancel");
    setActionError(null);
    try {
      applyTask(await invoke<TaskRecord>("cancel_task", { taskId: task.id }));
      appendMessage("assistant", "Task cancelled. No further work will run.");
    } catch (error) {
      setActionError(`Could not cancel the task: ${describeError(error)}`);
    } finally {
      setConfirmCancel(false);
      setPendingAction(null);
    }
  }

  function showNotice(text: string) {
    setNotice(text);
  }

  async function openProjectFolder() {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: "Open Project Folder",
      });

      if (typeof selected === "string") {
        setProjectPath(selected);

        const folderName =
          selected.split(/[\\/]/).filter(Boolean).pop() ?? selected;

        // Register the folder as a workspace project (ignore "already added").
        try {
          await invoke<ProjectRecord>("add_project", {
            root: selected,
            name: folderName,
          });
          await refreshWorkspace();
        } catch (error) {
          const message = describeError(error);
          if (!message.includes("already added")) {
            console.error("Failed to register project:", error);
          }
        }

        showNotice(`Selected folder: ${folderName}`);
      }
    } catch (error) {
      console.error("Failed to open folder:", error);
      showNotice("Could not open the folder picker.");
    }
  }

  const projects = [...(workspaceState?.projects ?? [])].sort(
    (a, b) => Number(b.pinned) - Number(a.pinned) || a.name.localeCompare(b.name),
  );
  const activeTaskCount = workspaceState?.active_task_ids.length ?? 0;
  const queuedTaskCount = workspaceState?.queued_task_ids.length ?? 0;
  const projectTitle = activeProject?.name ?? (projectPath ? projectName(projectPath) : null);

  const focusComposer = () => {
    setAgentOpen(true);
    window.setTimeout(() => document.getElementById("ai-prompt")?.focus(), 0);
  };
  const goDashboard = () => {
    setSettings(null);
    setProjectPath(null);
  };

  useShortcuts({
    palette: () => setPaletteOpen(true),
    "focus-composer": focusComposer,
    "go-dashboard": goDashboard,
    "go-conversations": () => setSessionsOpen(true),
    "go-tasks": () => setHistoryOpen(true),
    "go-reports": () => activeProject && void loadProjectReport(activeProject.id),
    "go-settings": () => setSettings("general"),
    "go-help": () => setSettings("appearance"),
    "toggle-sidebar": () => setSidebarOpen((open) => !open),
    "toggle-terminal": () => setTerminalOpen((open) => !open),
    "toggle-agent": () => setAgentOpen((open) => !open),
  });

  const commands: Command[] = [
    { id: "dashboard", title: "Go to dashboard", group: "Navigate", icon: "grid", hint: shortcutLabel("go-dashboard"), run: goDashboard },
    { id: "conversations", title: "Open conversations", group: "Navigate", icon: "message", hint: shortcutLabel("go-conversations"), run: () => setSessionsOpen(true) },
    { id: "history", title: "Open task history", group: "Navigate", icon: "history", hint: shortcutLabel("go-tasks"), run: () => setHistoryOpen(true) },
    { id: "activity", title: "Open activity", group: "Navigate", icon: "activity", run: () => setActivityOpen(true) },
    { id: "notifications", title: "Open notifications", group: "Navigate", icon: "bell", run: () => setNotificationsOpen(true) },
    ...projects.map((project) => ({
      id: `project-${project.id}`,
      title: `Open ${project.name}`,
      group: "Projects",
      icon: "folder" as const,
      keywords: `${project.root} ${(project.tags ?? []).join(" ")}`,
      run: () => switchProject(project),
    })),
    { id: "add-project", title: "Add project folder", group: "Projects", icon: "plus", run: () => void openProjectFolder() },
    { id: "new-task", title: "Describe a new task", group: "Tasks", icon: "sparkle", hint: shortcutLabel("focus-composer"), run: focusComposer },
    ...(activeProject
      ? [{ id: "project-report", title: "Open project report", group: "Tasks", icon: "report" as const, run: () => void loadProjectReport(activeProject.id) }]
      : []),
    { id: "providers", title: "Provider settings", group: "Settings", icon: "settings", hint: shortcutLabel("go-settings"), run: () => setSettings("general") },
    { id: "profiles", title: "Provider profiles", group: "Settings", icon: "key", run: () => setSettings("profiles") },
    { id: "agents", title: "Coding agents", group: "Settings", icon: "bot", run: () => setSettings("agents") },
    { id: "models", title: "Model preferences", group: "Settings", icon: "cpu", run: () => setSettings("models") },
    { id: "instructions", title: "Instructions (ARCHIFY.md)", group: "Settings", icon: "book", run: () => setSettings("instructions") },
    { id: "skills", title: "Skills", group: "Settings", icon: "sparkle", run: () => setSettings("skills") },
    { id: "usage", title: "Token usage", group: "Settings", icon: "gauge", run: () => setSettings("usage") },
    { id: "appearance", title: "Appearance and shortcuts", group: "Settings", icon: "sun", hint: shortcutLabel("go-help"), run: () => setSettings("appearance") },
    { id: "toggle-theme", title: appearance.theme === "light" ? "Switch to Dark Red theme" : "Switch to Light theme", group: "Settings", icon: appearance.theme === "light" ? "moon" : "sun", run: () => updateAppearance({ theme: appearance.theme === "light" ? "dark" : "light" }) },
    { id: "toggle-sidebar", title: "Toggle sidebar", group: "View", icon: "panel-left", hint: shortcutLabel("toggle-sidebar"), run: () => setSidebarOpen((open) => !open) },
    { id: "toggle-terminal", title: "Toggle terminal", group: "View", icon: "panel-bottom", hint: shortcutLabel("toggle-terminal"), run: () => setTerminalOpen((open) => !open) },
    { id: "toggle-agent", title: "Toggle agent panel", group: "View", icon: "panel-right", hint: shortcutLabel("toggle-agent"), run: () => setAgentOpen((open) => !open) },
  ];

  const navButton = (icon: IconName, label: string, onClick: () => void, options: { active?: boolean; badge?: number; title?: string } = {}) => (
    <button
      type="button"
      className={`ax-nav-item ${options.active ? "active" : ""}`}
      onClick={onClick}
      title={options.title}
      aria-current={options.active ? "page" : undefined}
    >
      <Icon name={icon} size={16} />
      <span className="ax-nav-label">{label}</span>
      {options.badge ? <span className="badge ax-nav-badge">{options.badge}</span> : null}
    </button>
  );

  const settingsPage = (
    <div className="ax-settings">
      <nav className="ax-settings-nav" aria-label="Settings sections">
        <h1 className="ax-title">Settings</h1>
        {SETTINGS_SECTIONS.map((section) => (
          <button
            key={section.id}
            type="button"
            className={`ax-nav-item ${settings === section.id ? "active" : ""}`}
            aria-current={settings === section.id ? "page" : undefined}
            onClick={() => setSettings(section.id)}
          >
            <Icon name={section.icon} size={16} />
            <span className="ax-nav-label">{section.label}</span>
          </button>
        ))}
      </nav>
      <div className="ax-settings-host" key={settings ?? ""}>
          <ProviderConfigModal
            isOpen={settings === "general"}
            onClose={() => setSettings(null)}
            providerStatus={providerStatus}
            onSaved={(status) => setProviderStatus(status)}
          />
          <ProfilesModal
            isOpen={settings === "profiles"}
            onClose={() => setSettings(null)}
            projects={workspaceState?.projects ?? []}
            profiles={profiles}
            onChanged={async () => {
              await refreshWorkspace();
              try {
                setProviderStatus(
                  await invoke<ProviderStatus>("get_provider_status"),
                );
              } catch (error) {
                console.error("Failed to refresh provider status:", error);
              }
            }}
          />
          <CodingAgentsModal
            isOpen={settings === "agents"}
            onClose={() => setSettings(null)}
          />
          <ModelPreferencesModal
            isOpen={settings === "models"}
            onClose={() => setSettings(null)}
          />
          {settings === "instructions" && (
            <div className="config-modal-backdrop" onClick={() => setSettings(null)}>
              <div className="config-modal feature-modal" onClick={(e) => e.stopPropagation()}>
                <InstructionManager
                  projectRoot={projectPath}
                  projectId={activeProject?.id ?? null}
                  onClose={() => setSettings(null)}
                />
              </div>
            </div>
          )}
          {settings === "skills" && (
            <div className="config-modal-backdrop" onClick={() => setSettings(null)}>
              <div className="config-modal feature-modal" onClick={(e) => e.stopPropagation()}>
                <SkillManager
                  projectRoot={projectPath}
                  onClose={() => setSettings(null)}
                />
              </div>
            </div>
          )}
          <TokenUsageModal
            isOpen={settings === "usage"}
            onClose={() => setSettings(null)}
            projects={workspaceState?.projects ?? []}
          />
          {settings === "appearance" && (
            <div className="config-modal-backdrop" onClick={() => setSettings(null)}>
              <div className="config-modal ax-appearance" role="dialog" aria-modal="true" aria-labelledby="ax-appearance-title" onClick={(e) => e.stopPropagation()}>
                <div className="config-modal-header">
                  <h2 id="ax-appearance-title">Appearance</h2>
                  <button type="button" className="icon-button small" aria-label="Close" onClick={() => setSettings(null)}>
                    <Icon name="x" size={12} />
                  </button>
                </div>
                <div className="config-modal-body ax-appearance-body">
                  <div className="form-row">
                    <span className="ax-field-label">Theme</span>
                    <Segmented label="Theme" value={appearance.theme} onChange={(theme) => updateAppearance({ theme })} options={[{ value: "dark", label: "Dark Red" }, { value: "light", label: "Light" }, { value: "system", label: "System" }]} />
                  </div>
                  <div className="form-row">
                    <span className="ax-field-label">Text size</span>
                    <Segmented label="Text size" value={appearance.fontSize} onChange={(fontSize) => updateAppearance({ fontSize })} options={[{ value: "s", label: "Small" }, { value: "m", label: "Medium" }, { value: "l", label: "Large" }]} />
                  </div>
                  <div className="form-row">
                    <span className="ax-field-label">Density</span>
                    <Segmented label="Density" value={appearance.density} onChange={(density) => updateAppearance({ density })} options={[{ value: "compact", label: "Compact" }, { value: "comfortable", label: "Comfortable" }, { value: "focus", label: "Focus" }]} />
                  </div>
                  <div className="form-row">
                    <span className="ax-field-label">Motion</span>
                    <Segmented label="Motion" value={appearance.motion} onChange={(motion) => updateAppearance({ motion })} options={[{ value: "system", label: "Follow Windows" }, { value: "reduced", label: "Reduced" }]} />
                  </div>
                  <h3 className="ax-h3">Keyboard shortcuts</h3>
                  <ul className="ax-shortcuts">
                    {SHORTCUTS.map((shortcut) => (
                      <li key={shortcut.id}>
                        <span>{shortcut.description}</span>
                        <span className="kbd">{shortcutLabel(shortcut.id)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
      </div>
    </div>
  );

  return (
    <div
      className={`ax-shell ${sidebarOpen ? "" : "sidebar-collapsed"} ${agentOpen && !settings ? "" : "agent-collapsed"}`}
      style={{ "--agent-w": `${agentWidth}px`, "--terminal-h": `${terminalHeight}px` } as CSSProperties}
    >
      <a className="ax-skip" href="#ax-main">Skip to content</a>
      <aside className="ax-sidebar" aria-label="Navigation">
        <div className="ax-brand">
          <LogoMark size={26} />
          <span className="ax-wordmark">Archify</span>
          <button type="button" className="icon-button small ax-collapse" title={`Collapse sidebar (${shortcutLabel("toggle-sidebar")})`} aria-label="Collapse sidebar" onClick={() => setSidebarOpen(false)}>
            <Icon name="chevron-left" size={14} />
          </button>
        </div>

        <button type="button" className="ax-search" onClick={() => setPaletteOpen(true)}>
          <Icon name="search" size={14} />
          <span>Search or run a command</span>
          <span className="kbd">{shortcutLabel("palette")}</span>
        </button>

        <nav className="ax-nav" aria-label="Main">
          {navButton("grid", "Dashboard", goDashboard, { active: !projectPath && !settings })}
          {navButton("message", "Conversations", () => setSessionsOpen(true), { title: "Project conversations with the Prompt Agent" })}
          {navButton("history", "History", () => setHistoryOpen(true), { title: "Browse past tasks" })}
          {navButton("activity", "Activity", () => setActivityOpen(true))}
          {navButton("bell", "Notifications", () => setNotificationsOpen(true), { badge: unreadNotifications })}
        </nav>

        <div className="ax-section-label">
          <span>Projects</span>
          <button type="button" className="icon-button small" title="Add project" aria-label="Add project" onClick={() => void openProjectFolder()}>
            <Icon name="plus" size={14} />
          </button>
        </div>
        <div className="ax-projects">
          {projects.map((project) => (
            <button
              key={project.id}
              type="button"
              className={`ax-project ${project.root === projectPath ? "active" : ""}`}
              title={project.root}
              onClick={() => switchProject(project)}
              aria-current={project.root === projectPath ? "page" : undefined}
            >
              <span className="ax-project-initial" style={{ "--hue": projectHue(project.name) } as CSSProperties} aria-hidden="true">
                {project.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="ax-project-name">{project.name}</span>
              {project.pinned && <Icon name="pin" size={12} className="ax-pin" title="Pinned" />}
            </button>
          ))}
          {workspaceState && projects.length === 0 && <p className="muted-note ax-projects-empty">No projects yet.</p>}
        </div>

        <div className="ax-section-label"><span>Configure</span></div>
        <nav className="ax-nav" aria-label="Configure">
          {navButton("key", "Profiles", () => setSettings("profiles"), { active: settings === "profiles", title: "Manage provider profiles" })}
          {navButton("bot", "Agents", () => setSettings("agents"), { active: settings === "agents", title: "Detected and registered coding agents" })}
          {navButton("cpu", "Models", () => setSettings("models"), { active: settings === "models" })}
          {navButton("book", "Instructions", () => setSettings("instructions"), { active: settings === "instructions", title: "Global and project instructions" })}
          {navButton("sparkle", "Skills", () => setSettings("skills"), { active: settings === "skills", title: "Reusable task-specific skills" })}
          {navButton("gauge", "Token usage", () => setSettings("usage"), { active: settings === "usage", title: "Token Usage" })}
        </nav>

        <div className="ax-sidebar-foot">
          {navButton("settings", "Settings", () => setSettings("general"), { active: settings === "general", title: "Provider and execution settings" })}
          {navButton(appearance.theme === "light" ? "sun" : "moon", "Appearance", () => setSettings("appearance"), { active: settings === "appearance" })}
        </div>
      </aside>

      <section className="ax-main" id="ax-main">
        {settings ? settingsPage : (<>
        <header className="ax-header">
          {!sidebarOpen && (
            <button type="button" className="icon-button" title={`Show sidebar (${shortcutLabel("toggle-sidebar")})`} aria-label="Show sidebar" onClick={() => setSidebarOpen(true)}>
              <Icon name="panel-left" size={16} />
            </button>
          )}
          <div className="ax-header-text">
            <div className="eyebrow">{projectPath ? "Project" : "Workspace"}</div>
            <h1 className="ax-title">{projectTitle ?? "Dashboard"}</h1>
            <div className="ax-subtitle">
              <span className={`live-dot ${taskActive ? "pulsing" : ""}`} aria-hidden="true" />
              {projectPath ? <span className="mono truncate">{projectPath}</span> : <span>No folder opened</span>}
            </div>
          </div>
          <div className="ax-header-actions">
            {isTestMode && <span className="chip ts-tone-highlight" title="Simulated providers; no real AI or agent CLI runs">Test mode</span>}
            {activeProject && (
              <button type="button" className="secondary-button" onClick={() => void loadProjectReport(activeProject.id)}>
                <Icon name="report" size={14} /> Report
              </button>
            )}
            <button type="button" className="secondary-button" onClick={() => void openProjectFolder()}>
              <Icon name="folder" size={14} /> Open folder
            </button>
            <button type="button" className="icon-button" title="Toggle terminal" aria-pressed={terminalOpen} onClick={() => setTerminalOpen(!terminalOpen)}>
              <Icon name="panel-bottom" size={16} />
            </button>
            <button type="button" className="icon-button" title={`Toggle agent panel (${shortcutLabel("toggle-agent")})`} aria-pressed={agentOpen} onClick={() => setAgentOpen(!agentOpen)}>
              <Icon name="panel-right" size={16} />
            </button>
          </div>
        </header>

        <div className="ax-content" key={projectPath ?? "dashboard"}>
          {notice && (
            <div className="ax-notice ax-enter" role="status">
              <Icon name="info" size={14} />
              <span>{notice}</span>
              <button type="button" className="icon-button small" onClick={() => setNotice("")} aria-label="Dismiss notification">
                <Icon name="x" size={12} />
              </button>
            </div>
          )}

          {activeProject && (
            <div className="ax-view-switch">
              <Segmented
                label="Project view"
                value={projectView}
                options={[{ value: "work", label: "Current task" }, { value: "map", label: "Project Map" }]}
                onChange={setProjectView}
              />
            </div>
          )}

          {task && !showMap && (
            <div className="task-panel ax-task card ax-enter">
              <div className="ax-task-top">
                <TaskStateChip task={task} />
                <span className="task-progress">{taskProgressLabel(task)}</span>
                <span className="ax-task-meta">
                  Task {shortId(task.id)} · {projectName(task.project_root)}
                  {task.task_graph ? ` · ${task.task_graph.components.length} steps` : ` · max ${task.max_iterations} iterations`}
                </span>
                {taskActive && !confirmCancel && (
                  <button type="button" className="secondary-button compact" onClick={() => setConfirmCancel(true)} disabled={busy}>
                    <Icon name="stop" size={12} /> Cancel
                  </button>
                )}
                {taskActive && confirmCancel && (
                  <span className="task-cancel-confirm">
                    <span>Cancel this task?</span>
                    <button type="button" className="danger-button compact" onClick={handleCancel} disabled={busy}>
                      {pendingAction === "cancel" ? "Cancelling..." : "Yes, cancel"}
                    </button>
                    <button type="button" className="secondary-button compact" onClick={() => setConfirmCancel(false)} disabled={busy}>
                      Keep running
                    </button>
                  </span>
                )}
              </div>

              <div className="ax-task-agents">
                <AgentRoles task={task} />
                <AgentLoop task={task} />
              </div>

              <ExecutionGraph task={task} projectId={task.project_id} />

              <ExecutionMonitor task={task} events={executionEvents.filter((e) => e.task_id === task.id)} />

              {syncError && (
                <div className="inline-error sync-error">
                  <span>State sync failed: {syncError}</span>
                  <button type="button" className="secondary-button compact" onClick={() => void refreshCurrentTask()}>
                    Retry
                  </button>
                </div>
              )}
              {actionError && <div className="inline-error">{actionError}</div>}
              {task.error && !isTerminalTask(task) && <div className="inline-error">{task.error}</div>}

              {task.plan && (
                <PlanCard
                  plan={task.plan}
                  awaitingApproval={awaitingApproval}
                  busy={busy}
                  pendingAction={pendingAction}
                  showRejectForm={showRejectForm}
                  rejectReason={rejectReason}
                  onApprove={handleApprove}
                  onStartReject={() => setShowRejectForm(true)}
                  onCancelReject={() => {
                    setShowRejectForm(false);
                    setRejectReason("");
                  }}
                  onReject={handleReject}
                  onRejectReasonChange={setRejectReason}
                  showSteps={!task.task_graph}
                />
              )}
              {task.task_graph && <GraphCard graph={task.task_graph} />}
              {isTerminalTask(task) && <TaskResultCard task={task} />}
              <IterationTimeline task={task} />
              {isTerminalTask(task) && (
                <div className="ax-task-actions">
                  <button type="button" className="secondary-button compact" onClick={() => void loadTaskReport(task.id)}>
                    <Icon name="report" size={12} /> Open report
                  </button>
                  {task.state !== "completed" && (
                    <button type="button" className="secondary-button compact" onClick={() => void handleRetryTask(task.id)}>
                      <Icon name="refresh" size={12} /> Retry
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {!projectPath ? (
            <div className="ax-dashboard">
              <div className="ax-stats ax-stagger">
                {[
                  { label: "Projects", value: projects.length, icon: "folder" as const },
                  { label: "Running", value: activeTaskCount, icon: "activity" as const },
                  { label: "Queued", value: queuedTaskCount, icon: "clock" as const },
                  { label: "Unread", value: unreadNotifications, icon: "bell" as const },
                ].map((stat, index) => (
                  <div key={stat.label} className="card ax-stat" style={{ "--i": index } as CSSProperties}>
                    <Icon name={stat.icon} size={16} />
                    <span className="ax-stat-value">{stat.value}</span>
                    <span className="ax-stat-label">{stat.label}</span>
                  </div>
                ))}
              </div>

              {projects.length > 0 ? (
                <>
                  <h2 className="ax-h2">Projects</h2>
                  <div className="ax-project-grid ax-stagger">
                    {projects.map((project, index) => {
                      const profile = profiles.find((candidate) => candidate.id === project.provider_profile_id);
                      return (
                        <button
                          key={project.id}
                          type="button"
                          className="card interactive ax-project-card"
                          style={{ "--i": index, "--hue": projectHue(project.name) } as CSSProperties}
                          onClick={() => switchProject(project)}
                          aria-label={`Open project ${project.name}`}
                        >
                          <span className="ax-project-card-head">
                            <span className="ax-project-initial large" aria-hidden="true">{project.name.slice(0, 1).toUpperCase()}</span>
                            {project.pinned && <span className="chip ts-tone-highlight"><Icon name="pin" size={11} /> Pinned</span>}
                          </span>
                          <strong className="ax-project-card-name truncate">{project.name}</strong>
                          <span className="ax-project-card-root mono truncate">{project.root}</span>
                          {project.description && <span className="ax-project-card-desc">{project.description}</span>}
                          <span className="ax-project-card-foot">
                            {(project.tags ?? []).slice(0, 4).map((tag) => (
                              <span key={tag} className="chip"><Icon name="tag" size={10} /> {tag}</span>
                            ))}
                            <span className="ax-project-card-profile">{profile ? profile.name : "Default provider"}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                workspaceState && (
                  <div className="empty-state ax-enter">
                    <LogoMark size={56} decorative />
                    <h3>Add your first project</h3>
                    <p>Pick a folder. Archify plans the work with the Prompt Agent, the Coding Agent carries it out, and every result is verified before it counts as done.</p>
                    <div className="empty-state-actions">
                      <button type="button" className="primary-button" onClick={() => void openProjectFolder()}>
                        <Icon name="folder" size={14} /> Add project folder
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>
          ) : showMap && activeProject ? (
            <ProjectMap
              project={activeProject}
              profiles={profiles}
              version={task ? `${task.id}:${task.updated_at}` : undefined}
              onOpenTask={(taskId) => void loadTaskReport(taskId)}
              onOpenConversations={() => setSessionsOpen(true)}
            />
          ) : (
            !task && (
              <div className="empty-state ax-enter">
                <span className="empty-state-icon"><Icon name="sparkle" /></span>
                <h3>No task in this project yet</h3>
                <p>Describe what you want built or changed. The Prompt Agent drafts a plan for you to approve before any code is touched.</p>
                <div className="empty-state-actions">
                  <button type="button" className="primary-button" onClick={focusComposer}>
                    <Icon name="sparkle" size={14} /> Describe a task
                  </button>
                  <button type="button" className="secondary-button" onClick={() => setSessionsOpen(true)}>
                    <Icon name="message" size={14} /> Open conversations
                  </button>
                </div>
              </div>
            )
          )}
        </div>

        </>)}
        {terminalOpen && (
          <ResizeHandle
            axis="y"
            direction={-1}
            size={terminalHeight}
            min={120}
            max={640}
            onResize={setTerminalHeight}
            onToggle={() => setTerminalOpen(false)}
            label="Resize terminal"
          />
        )}
        <section className={terminalOpen ? "terminal-panel ax-terminal" : "terminal-panel ax-terminal terminal-panel-hidden"} aria-label="Terminal">
          <div className="terminal-header">
            <div className="terminal-tabs" role="tablist">
              {[
                { id: "TERMINAL", label: "TERMINAL" },
                { id: "SHELL", label: "SHELL" },
                { id: "OUTPUT", label: "OUTPUT" },
                { id: "PROBLEMS", label: `PROBLEMS (${problems.length})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={activeTerminal === tab.id}
                  className="tab terminal-tab"
                  onClick={() => {
                    if (tab.id === "SHELL") setShellMounted(true);
                    setActiveTerminal(tab.id);
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <button className="icon-button small" title="Close terminal" aria-label="Close terminal" onClick={() => setTerminalOpen(false)}>
              <Icon name="x" size={12} />
            </button>
          </div>

          {activeTerminal === "TERMINAL" && (
            <div className="terminal-body terminal-body-scroll" ref={terminalBodyRef}>
              {taskLogs.length === 0 ? (
                <div className="terminal-empty">No orchestration output yet. Start a task to see live planning, execution, verification and review events.</div>
              ) : (
                <div className="terminal-log">
                  {taskLogs.map((line, index) => (
                    <div key={index} className="terminal-log-line">{line}</div>
                  ))}
                </div>
              )}
            </div>
          )}
          {activeTerminal === "OUTPUT" && (
            <div className="terminal-body terminal-body-scroll">
              {executorOutput ? (
                <pre className="terminal-pre terminal-pre-output">{executorOutput}</pre>
              ) : (
                <div className="terminal-empty">No executor output yet. Output from the latest attempt appears here after the Coding Agent finishes.</div>
              )}
            </div>
          )}
          {activeTerminal === "PROBLEMS" && (
            <div className="terminal-body terminal-body-scroll">
              {problems.length === 0 ? (
                <div className="terminal-empty">No problems reported. Failed verifications, reviewer issues and task errors appear here.</div>
              ) : (
                <div className="problem-list">
                  {problems.map((problem, index) => (
                    <div key={index} className="problem-item">
                      <div className="problem-title">{problem.title}</div>
                      <pre className="problem-detail">{problem.detail}</pre>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {shellMounted && (
            <div className={activeTerminal === "SHELL" ? "terminal-shell-pane" : "terminal-shell-pane hidden"}>
              <Suspense fallback={<div className="terminal-shell-loading">Loading terminal…</div>}>
                <TerminalWorkspace cwd={projectPath} active={terminalOpen && activeTerminal === "SHELL"} />
              </Suspense>
            </div>
          )}
        </section>

        <footer className="ax-status">
          <span className={`live-dot ${taskActive ? "pulsing" : ""}`} aria-hidden="true" />
          <span>{task ? TASK_STATE_LABELS[task.state] : "Ready"}</span>
          {syncError && <span className="status-sync-error">· out of sync</span>}
          <span className="ax-status-sep">·</span>
          <span>
            {isTestMode
              ? "Test providers"
              : providerStatus
                ? `Planner ${providerStatus.planner_type} · Executor ${providerStatus.executor_type}`
                : "Provider status unavailable"}
          </span>
          {workspaceState && (
            <span className="ax-status-right">
              {activeTaskCount} running · {queuedTaskCount} queued · {workspaceState.settings.max_concurrent_tasks} slot
              {workspaceState.settings.max_concurrent_tasks === 1 ? "" : "s"}
            </span>
          )}
        </footer>
      </section>

      {agentOpen && !settings && (
        <ResizeHandle axis="x" direction={-1} size={agentWidth} min={300} max={640} onResize={setAgentWidth} onToggle={() => setAgentOpen(false)} label="Resize agent panel" />
      )}
      <aside className="ax-agent" aria-label="Prompt Agent">
        <div className="ax-agent-head">
          <span className="ax-agent-mark"><Icon name="sparkle" size={14} /></span>
          <div>
            <strong>Prompt Agent</strong>
            <span className="ax-agent-sub">Plans, reviews and corrects</span>
          </div>
        </div>

        <div className="ax-chat">
          {messages.length === 0 ? (
            <div className="ax-chat-empty">
              <h2>What should we build?</h2>
              <p>Describe a change. You approve the plan before the Coding Agent starts.</p>
              <div className="ax-suggestions">
                {["Explain this codebase", "Plan a new feature", "Find and fix a failing test"].map((suggestion) => (
                  <button key={suggestion} type="button" className="ax-suggestion" onClick={() => setPrompt(suggestion)}>
                    {suggestion}
                    <Icon name="chevron-right" size={12} />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="ax-messages">
              {messages.map((message, index) => (
                <div key={index} className={`ax-message ${message.role} ax-enter`}>
                  <div className="ax-message-label">{message.role === "user" ? "You" : "Archify"}</div>
                  <p>{message.content}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="ax-composer">
          <label htmlFor="ai-prompt" className="sr-only">Task description</label>
          <textarea
            id="ai-prompt"
            value={prompt}
            onChange={(event) => {
              setPrompt(event.target.value);
              if (composerError) setComposerError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void sendMessage();
              }
            }}
            placeholder={projectPath ? "Describe the change you want…" : "Open a project folder to start a task…"}
            rows={4}
          />
          {composerError && <div className="inline-error">{composerError}</div>}
          {!projectPath && (
            <button type="button" className="secondary-button full-width" onClick={() => void openProjectFolder()}>
              <Icon name="folder" size={14} /> Open project folder
            </button>
          )}
          <div className="ax-composer-options">
            <label>
              <span>Provider</span>
              <select value={taskProfileId} onChange={(event) => setTaskProfileId(event.target.value)}>
                <option value="">Project default</option>
                {profiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.name}
                    {profile.project_id ? " (project)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Agent</span>
              <select value={taskAgentPresetId} onChange={(event) => setTaskAgentPresetId(event.target.value)}>
                <option value="">Profile default</option>
                {cliPresets.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name}
                    {preset.available ? "" : " (not found)"}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Priority</span>
              <select value={taskPriority} onChange={(event) => setTaskPriority(Number(event.target.value))}>
                <option value={0}>Normal</option>
                <option value={1}>Low</option>
                <option value={5}>High</option>
                <option value={9}>Urgent</option>
              </select>
            </label>
          </div>
          <div className="ax-composer-foot">
            <span className="muted-note">
              {pendingAction === "start"
                ? "Starting task…"
                : !projectPath
                  ? "No project folder opened."
                  : workspaceState?.settings.scheduler_paused
                    ? "Scheduler paused. New tasks wait in the queue."
                    : "Enter to send · Shift + Enter for a new line"}
            </span>
            <button type="button" className="primary-button ax-send" onClick={() => void sendMessage()} disabled={!prompt.trim() || busy} aria-label="Send message" aria-busy={pendingAction === "start"}>
              {pendingAction === "start" ? <span className="spinner" aria-hidden="true" /> : <Icon name="send" size={14} />}
            </button>
          </div>
        </div>
      </aside>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} commands={commands} />




      <TaskHistoryModal
        isOpen={historyOpen}
        onClose={() => setHistoryOpen(false)}
        onRetry={handleRetryTask}
        onApprove={handleApproveTask}
        onReject={handleRejectTask}
        onCancel={handleCancelTask}
      />



      <NotificationPanel
        isOpen={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        projects={workspaceState?.projects ?? []}
        activeProjectId={activeProject?.id ?? null}
        onUnreadCountChange={setUnreadNotifications}
        onNavigateToTask={(taskId, _projectId) => {
          setNotificationsOpen(false);
          void loadTaskReport(taskId);
        }}
      />

      <ActivityFeed
        isOpen={activityOpen}
        onClose={() => setActivityOpen(false)}
        projects={workspaceState?.projects ?? []}
        activeProjectId={activeProject?.id ?? null}
        onNavigateToTask={(taskId, _projectId) => {
          setActivityOpen(false);
          void loadTaskReport(taskId);
        }}
      />

      <TaskTimeline
        isOpen={!!taskReport && !!taskReport.task_id}
        onClose={() => { setTaskReport(null); setTaskReportOpen(false); }}
        taskId={taskReport?.task_id ?? ""}
        projects={workspaceState?.projects ?? []}
        onNavigateToTask={(taskId, _projectId) => {
          void loadTaskReport(taskId);
        }}
      />

      <TaskReportModal
        isOpen={taskReportOpen}
        onClose={() => { setTaskReportOpen(false); setTaskReport(null); }}
        taskId={taskReport?.task_id ?? ""}
        projects={workspaceState?.projects ?? []}
        onRefresh={() => taskReport && void loadTaskReport(taskReport.task_id)}
      />

      <ProjectReportModal
        isOpen={projectReportOpen}
        onClose={() => { setProjectReportOpen(false); setProjectReport(null); }}
        projectId={projectReport?.project_id ?? ""}
        projects={workspaceState?.projects ?? []}
        onRefresh={() => projectReport && void loadProjectReport(projectReport.project_id)}
      />



      <SessionsModal
        isOpen={sessionsOpen}
        onClose={() => setSessionsOpen(false)}
        projects={workspaceState?.projects ?? []}
        profiles={profiles}
        cliPresets={cliPresets}
        activeProjectId={activeProject?.id ?? null}
        onChanged={refreshWorkspace}
        onConfigureProviders={() => {
          setSessionsOpen(false);
          setSettings("profiles");
        }}
        onTaskCreated={handleSessionTaskCreated}
      />


    </div>
  );
}

export default App;
