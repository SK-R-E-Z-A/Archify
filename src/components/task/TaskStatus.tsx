import { Icon, type IconName } from "../Icon";
import type { TaskRecord, TaskState } from "../../types";
import "./TaskStatus.css";

// One mapping from a task's real state to how it is shown everywhere (docs/DESIGN_SYSTEM.md, "Task states").
export type StatusTone = "neutral" | "accent" | "highlight" | "success" | "warning" | "danger";
export type AgentRole = "prompt" | "coding" | "archify" | "you";

export type TaskStatusInfo = {
  key: TaskState | "interrupted";
  label: string;
  icon: IconName;
  tone: StatusTone;
  /** True while work is actually happening (drives pulses; never true for waiting or finished states). */
  live: boolean;
  /** Who is acting right now, if anyone. */
  role: AgentRole | null;
  finished: boolean;
};

type StatusSource = Pick<TaskRecord, "state"> & { error?: string | null };

const INTERRUPTED = /interrupted by (an )?application restart/i;

export function isInterrupted(task: StatusSource): boolean {
  return task.state === "cancelled" && INTERRUPTED.test(task.error ?? "");
}

const STATUS: Record<TaskState, Omit<TaskStatusInfo, "key">> = {
  idle: { label: "Idle", icon: "clock", tone: "neutral", live: false, role: null, finished: false },
  queued: { label: "Queued", icon: "clock", tone: "neutral", live: false, role: null, finished: false },
  planning: { label: "Planning", icon: "sparkle", tone: "accent", live: true, role: "prompt", finished: false },
  awaiting_approval: { label: "Needs your approval", icon: "alert-circle", tone: "highlight", live: false, role: "you", finished: false },
  executing: { label: "Executing", icon: "code", tone: "accent", live: true, role: "coding", finished: false },
  verifying: { label: "Verifying", icon: "check-circle", tone: "neutral", live: true, role: "archify", finished: false },
  reviewing: { label: "Reviewing", icon: "eye", tone: "accent", live: true, role: "prompt", finished: false },
  retrying: { label: "Correcting", icon: "refresh", tone: "warning", live: true, role: "prompt", finished: false },
  completed: { label: "Completed", icon: "check-circle", tone: "success", live: false, role: null, finished: true },
  failed: { label: "Failed", icon: "x-circle", tone: "danger", live: false, role: null, finished: true },
  cancelled: { label: "Cancelled", icon: "stop", tone: "neutral", live: false, role: null, finished: true },
};

export function taskStatus(task: StatusSource): TaskStatusInfo {
  if (isInterrupted(task)) {
    return { key: "interrupted", label: "Interrupted", icon: "alert", tone: "warning", live: false, role: null, finished: true };
  }
  return { key: task.state, ...(STATUS[task.state] ?? STATUS.idle) };
}

export function TaskStateChip({ task, className = "" }: { task: StatusSource; className?: string }) {
  const status = taskStatus(task);
  return (
    <span className={`chip ts-chip ts-tone-${status.tone} ${className}`} data-state={status.key}>
      {status.live ? <span className="live-dot pulsing" aria-hidden="true" /> : <Icon name={status.icon} size={12} />}
      {status.label}
    </span>
  );
}

const ROLE_INFO = {
  prompt: { label: "Prompt Agent", icon: "sparkle", duty: "Plans, reviews and corrects" },
  coding: { label: "Coding Agent", icon: "code", duty: "Writes the code" },
} as const;

const ROLE_ACTIVITY: Partial<Record<TaskStatusInfo["key"], { prompt: string; coding: string }>> = {
  queued: { prompt: "Waiting in the queue", coding: "Waiting" },
  planning: { prompt: "Planning the task", coding: "Waiting for the plan" },
  awaiting_approval: { prompt: "Plan ready for your approval", coding: "Waiting for approval" },
  executing: { prompt: "Waiting for the report", coding: "Executing the plan" },
  verifying: { prompt: "Waiting for verification", coding: "Finished this attempt" },
  reviewing: { prompt: "Reviewing the result", coding: "Waiting for review" },
  retrying: { prompt: "Preparing corrections", coding: "Waiting for corrections" },
  completed: { prompt: "Finished", coding: "Finished" },
  failed: { prompt: "Stopped", coding: "Stopped" },
  cancelled: { prompt: "Stopped", coding: "Stopped" },
  interrupted: { prompt: "Stopped by a restart", coding: "Stopped by a restart" },
};

/** The two agent roles, with the one currently working highlighted and what each is doing in words. */
export function AgentRoles({ task, compact = false }: { task: StatusSource | null; compact?: boolean }) {
  const status = task ? taskStatus(task) : null;
  const activity = status ? ROLE_ACTIVITY[status.key] : undefined;
  return (
    <div className={`ts-roles ${compact ? "compact" : ""}`} role="group" aria-label="Agents">
      {(["prompt", "coding"] as const).map((role) => {
        const info = ROLE_INFO[role];
        const active = status?.role === role;
        return (
          <div key={role} className={`ts-role ${active ? "active" : ""}`} data-role={role} aria-current={active ? "step" : undefined}>
            <span className="ts-role-icon">
              <Icon name={info.icon} size={14} />
            </span>
            <span className="ts-role-text">
              <span className="ts-role-name">
                {info.label}
                {active && <span className="live-dot pulsing" aria-hidden="true" />}
              </span>
              {!compact && <span className="ts-role-activity">{activity ? activity[role] : info.duty}</span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export const LOOP_STAGES = [
  { id: "execute", label: "Execute", states: ["executing"] },
  { id: "report", label: "Report", states: ["verifying"] },
  { id: "review", label: "Review", states: ["reviewing"] },
  { id: "correct", label: "Correct", states: ["retrying"] },
] as const;

export function loopStage(task: StatusSource | null): (typeof LOOP_STAGES)[number]["id"] | null {
  if (!task) return null;
  const stage = LOOP_STAGES.find((item) => (item.states as readonly string[]).includes(task.state));
  return stage ? stage.id : null;
}

/** Execute → Report → Review → Correct → Execute, with the current stage highlighted. */
export function AgentLoop({ task }: { task: StatusSource | null }) {
  const current = loopStage(task);
  return (
    <ol className="ts-loop" aria-label="Execution loop">
      {LOOP_STAGES.map((stage, index) => (
        <li key={stage.id} className={`ts-loop-stage ${current === stage.id ? "current" : ""}`} aria-current={current === stage.id ? "step" : undefined}>
          <span className="ts-loop-label">{stage.label}</span>
          <Icon name={index === LOOP_STAGES.length - 1 ? "loop" : "chevron-right"} size={12} className="ts-loop-arrow" />
        </li>
      ))}
    </ol>
  );
}
