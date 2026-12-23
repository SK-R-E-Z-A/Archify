import { useState, useCallback, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { TaskRecord } from "../../types";
import { TASK_STATE_LABELS, describeError, isTerminalTask, taskStateClass, graphProgress, formatTimestamp } from "../../lib/task";
import { HistoryDetail } from "./TaskCards";
import { Icon } from "../Icon";

export function TaskHistoryModal({
  isOpen,
  onClose,
  onRetry,
  onApprove,
  onReject,
  onCancel,
}: {
  isOpen: boolean;
  onClose: () => void;
  onRetry: (taskId: string) => Promise<void>;
  onApprove: (taskId: string) => Promise<void>;
  onReject: (taskId: string, reason?: string | null) => Promise<void>;
  onCancel: (taskId: string) => Promise<void>;
}) {
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const history = await invoke<TaskRecord[]>("list_task_history");
      setTasks(history);
      setSelectedId((current) => {
        if (current && history.some((task) => task.id === current)) {
          return current;
        }
        return history[0]?.id ?? null;
      });
    } catch (e) {
      setError(describeError(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      void load();
    }
  }, [isOpen, load]);

  if (!isOpen) return null;

  const selected =
    tasks.find((task) => task.id === selectedId) ?? tasks[0] ?? null;

  return (
    <div className="config-modal-backdrop" onClick={onClose}>
      <div
        className="config-modal history-modal"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="config-modal-header">
          <h2>Task History</h2>
          <div className="history-header-actions">
            <button
              className="secondary-button"
              onClick={load}
              disabled={loading}
            >
              {loading ? "Loading..." : "Refresh"}
            </button>
            <button type="button" className="icon-button small" onClick={onClose} title="Close (Esc)" aria-label="Close"><Icon name="x" size={14} /></button>
          </div>
        </div>

        <div className="history-layout">
          <div className="history-list">
            {error && <div className="inline-error">{error}</div>}
            {!error && loading && tasks.length === 0 && (
              <p className="muted-note">Loading task history...</p>
            )}
            {!error && !loading && tasks.length === 0 && (
              <div className="history-empty">
                <strong>No tasks yet</strong>
                <span>Completed and failed tasks will appear here.</span>
              </div>
            )}
            {tasks.map((task) => (
              <button
                type="button"
                key={task.id}
                className={`history-item ${
                  selected?.id === task.id ? "selected" : ""
                }`}
                onClick={() => setSelectedId(task.id)}
              >
                <span className="history-item-top">
                  <span className={`task-state ${taskStateClass(task.state)}`}>
                    {TASK_STATE_LABELS[task.state]}
                  </span>
                  <span className="history-task-time">
                    {formatTimestamp(task.created_at)}
                  </span>
                </span>
                <span className="history-task-text">{task.user_task}</span>
                <span className="history-task-meta">
                  {task.task_graph
                    ? `${graphProgress(task.task_graph).done}/${
                        graphProgress(task.task_graph).total
                      } steps`
                    : `iteration ${task.iteration}/${task.max_iterations}`}
                  {task.iterations.length > 0
                    ? ` · ${task.iterations.length} attempts`
                    : ""}
                </span>
              </button>
            ))}
          </div>

          <div className="history-detail-pane">
            {selected ? (
              <>
                <HistoryDetail task={selected} />
                <div className="history-retry-row">
                  {selected.state === "awaiting_approval" && (
                    <>
                      <button
                        type="button"
                        className="primary-button"
                        disabled={retrying}
                        onClick={async () => {
                          setRetrying(true);
                          setError(null);
                          try {
                            await onApprove(selected.id);
                            await load();
                          } catch (actionError) {
                            setError(describeError(actionError));
                          } finally {
                            setRetrying(false);
                          }
                        }}
                      >
                        Approve plan
                      </button>
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={retrying}
                        onClick={async () => {
                          setRetrying(true);
                          setError(null);
                          try {
                            await onReject(selected.id, null);
                            await load();
                          } catch (actionError) {
                            setError(describeError(actionError));
                          } finally {
                            setRetrying(false);
                          }
                        }}
                      >
                        Reject plan
                      </button>
                    </>
                  )}
                  {!isTerminalTask(selected) && (
                    <button
                      type="button"
                      className="danger-button"
                      disabled={retrying}
                      onClick={async () => {
                        setRetrying(true);
                        setError(null);
                        try {
                          await onCancel(selected.id);
                          await load();
                        } catch (actionError) {
                          setError(describeError(actionError));
                        } finally {
                          setRetrying(false);
                        }
                      }}
                    >
                      Cancel task
                    </button>
                  )}
                  {isTerminalTask(selected) && (
                    <button
                      type="button"
                      className="primary-button"
                      disabled={retrying}
                      onClick={async () => {
                        setRetrying(true);
                        setError(null);
                        try {
                          await onRetry(selected.id);
                          await load();
                        } catch (retryError) {
                          setError(describeError(retryError));
                        } finally {
                          setRetrying(false);
                        }
                      }}
                    >
                      {retrying
                        ? "Working..."
                        : selected.plan
                          ? "Retry with saved plan"
                          : "Retry task"}
                    </button>
                  )}
                  <span className="muted-note">
                    {isTerminalTask(selected)
                      ? "Retries create a new task and reuse the saved plan when one exists."
                      : "Each task owns an independent runtime, so several can be active at once."}
                  </span>
                </div>
              </>
            ) : (
              <p className="muted-note">
                Select a task to inspect its plan, attempts, and result.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
