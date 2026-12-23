import type { Plan, VerificationResult, ChangedFiles, IterationRecord, TaskRecord, TaskGraph, PendingAction } from "../../types";
import { TASK_STATE_LABELS, COMPONENT_STATE_LABELS, VERIFICATION_STATUS_LABELS, REVIEW_VERDICT_LABELS, taskStateClass, componentStateClass, verificationStatusClass, verdictClass, changedFilesCount, collectTaskChangedFiles, verificationBlocksCompletion, effectiveVerdict, graphProgress, dependencyLabel, formatDuration, formatTimestamp, shortId, projectName, taskResultTitle, taskResultClass, taskNextStep } from "../../lib/task";
import { ExecutionGraph } from "../graph/ExecutionGraph";

export function PlanCard({
  plan,
  awaitingApproval,
  busy,
  pendingAction,
  showRejectForm,
  rejectReason,
  onApprove,
  onStartReject,
  onCancelReject,
  onReject,
  onRejectReasonChange,
  showSteps = true,
}: {
  plan: Plan;
  awaitingApproval: boolean;
  busy: boolean;
  pendingAction: PendingAction | null;
  showRejectForm: boolean;
  rejectReason: string;
  onApprove: () => void;
  onStartReject: () => void;
  onCancelReject: () => void;
  onReject: () => void;
  onRejectReasonChange: (value: string) => void;
  showSteps?: boolean;
}) {
  return (
    <div className={`plan-card ${awaitingApproval ? "plan-card-awaiting" : ""}`}>
      <div className="plan-card-head">
        <span>PLAN</span>
        {awaitingApproval && (
          <span className="plan-awaiting">awaiting your approval</span>
        )}
      </div>
      <p className="plan-summary">{plan.summary}</p>

      {showSteps && plan.steps.length > 0 && (
        <>
          <div className="plan-section-title">Steps</div>
          <ol className="plan-list">
            {plan.steps.map((step, index) => (
              <li key={index}>{step}</li>
            ))}
          </ol>
        </>
      )}

      {plan.acceptance_criteria.length > 0 && (
        <>
          <div className="plan-section-title">Acceptance criteria</div>
          <ul className="plan-list">
            {plan.acceptance_criteria.map((criterion, index) => (
              <li key={index}>{criterion}</li>
            ))}
          </ul>
        </>
      )}

      {awaitingApproval && (
        <div className="plan-actions">
          {!showRejectForm ? (
            <>
              <button
                type="button"
                className="primary-button"
                onClick={onApprove}
                disabled={busy}
              >
                {pendingAction === "approve" ? "Approving..." : "Approve plan"}
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={onStartReject}
                disabled={busy}
              >
                Reject
              </button>
            </>
          ) : (
            <div className="reject-form">
              <label htmlFor="reject-reason">
                Why are you rejecting this plan? (optional)
              </label>
              <textarea
                id="reject-reason"
                className="reject-input"
                rows={2}
                value={rejectReason}
                onChange={(event) => onRejectReasonChange(event.target.value)}
                placeholder="Tell the orchestrator what to change, or leave blank."
              />
              <div className="plan-actions">
                <button
                  type="button"
                  className="danger-button"
                  onClick={onReject}
                  disabled={busy}
                >
                  {pendingAction === "reject" ? "Rejecting..." : "Confirm reject"}
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={onCancelReject}
                  disabled={busy}
                >
                  Back
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}


export function GraphCard({ graph }: { graph: TaskGraph }) {
  const progress = graphProgress(graph);

  return (
    <div className="graph-card">
      <div className="graph-head">
        <span>EXECUTION STEPS</span>
        <span>
          {progress.done}/{progress.total} complete
          {progress.failed > 0 ? ` · ${progress.failed} failed` : ""}
        </span>
      </div>
      <div
        className="graph-progress"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
      >
        <div
          className="graph-progress-bar"
          style={{ width: `${progress.percent}%` }}
        />
      </div>

      <ol className="graph-list">
        {graph.components.map((component, index) => (
          <li
            key={component.id}
            className={`graph-step ${componentStateClass(component.state)}`}
          >
            <div className="graph-step-head">
              <span className="graph-step-index">{index + 1}</span>
              <span className="graph-step-desc">{component.description}</span>
              <span className={`component-badge ${componentStateClass(component.state)}`}>
                {COMPONENT_STATE_LABELS[component.state]}
              </span>
            </div>

            {component.depends_on.length > 0 && (
              <div className="graph-step-meta">
                Depends on{" "}
                {component.depends_on
                  .map((id) => dependencyLabel(graph, id))
                  .join(", ")}
              </div>
            )}

            {component.error && (
              <div className="graph-step-error">{component.error}</div>
            )}

            {(component.state === "running" ||
              component.state === "verifying" ||
              component.state === "retrying") &&
              component.acceptance_criteria.length > 0 && (
                <details className="graph-step-details">
                  <summary>Acceptance criteria</summary>
                  <ul className="plan-list">
                    {component.acceptance_criteria.map((criterion, criteriaIndex) => (
                      <li key={criteriaIndex}>{criterion}</li>
                    ))}
                  </ul>
                </details>
              )}
          </li>
        ))}
      </ol>
    </div>
  );
}


export function FileGroups({
  files,
  emptyLabel,
}: {
  files: ChangedFiles;
  emptyLabel: string;
}) {
  const total = changedFilesCount(files);
  if (total === 0) {
    return <p className="muted-note">{emptyLabel}</p>;
  }

  const groups: Array<{
    key: keyof ChangedFiles;
    label: string;
  }> = [
    { key: "created", label: "Created" },
    { key: "modified", label: "Modified" },
    { key: "deleted", label: "Deleted" },
  ];

  return (
    <div className="file-groups">
      {groups.map((group) => {
        const paths = files[group.key];
        if (paths.length === 0) return null;
        return (
          <div key={group.key} className={`file-group file-group-${group.key}`}>
            <div className="file-group-title">
              {group.label} ({paths.length})
            </div>
            <ul className="file-pill-list">
              {paths.map((path) => (
                <li key={path} className={`file-pill ${group.key}`} title={path}>
                  {path}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}


export function VerificationList({
  verifications,
}: {
  verifications: VerificationResult[];
}) {
  if (verifications.length === 0) {
    return (
      <p className="muted-note">
        No verification command was configured for this task.
      </p>
    );
  }

  return (
    <div className="verification-list">
      {verifications.map((verification, index) => (
        <details key={index} className="verification-row">
          <summary>
            <span
              className={`verification-badge ${verificationStatusClass(
                verification.status,
              )}`}
            >
              {VERIFICATION_STATUS_LABELS[verification.status]}
            </span>
            <span className="verification-command">{verification.command}</span>
            {verification.exit_code !== null && (
              <span className="verification-exit">
                exit {verification.exit_code}
              </span>
            )}
          </summary>
          {verification.output.trim() ? (
            <pre className="terminal-pre">{verification.output}</pre>
          ) : (
            <p className="muted-note">No verification output was captured.</p>
          )}
        </details>
      ))}
    </div>
  );
}


export function IterationCard({
  record,
  sequence,
  isLatest,
}: {
  record: IterationRecord;
  sequence: number;
  isLatest: boolean;
}) {
  const verdict = effectiveVerdict(record);
  const review = record.reviewer_response;
  const executor = record.executor_result;
  const filesChanged = changedFilesCount(record.changed_files);
  const verificationFailed = verificationBlocksCompletion(record);

  return (
    <details className="iteration-card" open={isLatest}>
      <summary className="iteration-summary">
        <span className="iteration-number">Run {sequence}</span>
        <span className="iteration-attempt">attempt {record.iteration}</span>
        <span className={`verdict-badge ${verdictClass(verdict)}`}>
          {verdict ? REVIEW_VERDICT_LABELS[verdict] : "No review"}
        </span>
        <span className="iteration-meta">{filesChanged} files changed</span>
        {executor && (
          <span className="iteration-meta">
            {executor.timed_out
              ? "timed out"
              : `exit ${executor.exit_code ?? "n/a"}`}{" "}
            · {formatDuration(executor.duration_ms)}
          </span>
        )}
        {verificationFailed && (
          <span className="iteration-warning">verification failed</span>
        )}
      </summary>

      <div className="iteration-body">
        <div className="iteration-section">
          <div className="iteration-section-title">Executor</div>
          {executor ? (
            <>
              <div className="executor-meta">
                <span>Exit code: {executor.exit_code ?? "n/a"}</span>
                <span>Duration: {formatDuration(executor.duration_ms)}</span>
                {executor.timed_out && <span className="text-danger">Timed out</span>}
              </div>
              {executor.stdout.trim() && (
                <>
                  <div className="output-label">stdout</div>
                  <pre className="terminal-pre">{executor.stdout}</pre>
                </>
              )}
              {executor.stderr.trim() && (
                <>
                  <div className="output-label">stderr</div>
                  <pre className="terminal-pre terminal-pre-error">
                    {executor.stderr}
                  </pre>
                </>
              )}
              {!executor.stdout.trim() && !executor.stderr.trim() && (
                <p className="muted-note">The executor produced no output.</p>
              )}
            </>
          ) : (
            <p className="muted-note">No executor result was recorded.</p>
          )}
        </div>

        <div className="iteration-section">
          <div className="iteration-section-title">Changed files</div>
          <FileGroups
            files={record.changed_files}
            emptyLabel="No changed files were detected for this iteration."
          />
          {record.diff_summary && (
            <details className="diff-details">
              <summary>Diff summary</summary>
              <pre className="terminal-pre">{record.diff_summary}</pre>
            </details>
          )}
        </div>

        <div className="iteration-section">
          <div className="iteration-section-title">Verification</div>
          <VerificationList verifications={record.verification_results} />
          {verificationFailed && review?.verdict === "complete" && (
            <p className="iteration-warning">
              Verification did not pass, so this iteration was treated as
              needing changes even though the reviewer reported complete.
            </p>
          )}
        </div>

        <div className="iteration-section">
          <div className="iteration-section-title">Reviewer</div>
          {review ? (
            <>
              <div className="reviewer-head">
                <span className={`verdict-badge ${verdictClass(review.verdict)}`}>
                  {REVIEW_VERDICT_LABELS[review.verdict]}
                </span>
              </div>
              <p className="reviewer-findings">{review.findings}</p>
              {review.unresolved_issues.length > 0 && (
                <>
                  <div className="output-label">Unresolved issues</div>
                  <ul className="unresolved-list">
                    {review.unresolved_issues.map((issue, index) => (
                      <li key={index}>{issue}</li>
                    ))}
                  </ul>
                </>
              )}
              {review.suggested_fix && (
                <div className="suggested-fix">
                  <span>Suggested fix</span>
                  <p>{review.suggested_fix}</p>
                </div>
              )}
              {review.verdict === "needs_changes" && (
                <p className="muted-note">
                  Correction requested — the next attempt includes this feedback.
                </p>
              )}
            </>
          ) : (
            <p className="muted-note">The reviewer has not evaluated this attempt yet.</p>
          )}
        </div>

        <details className="diff-details">
          <summary>Coding prompt sent to the executor</summary>
          <pre className="terminal-pre">{record.coding_prompt}</pre>
        </details>
      </div>
    </details>
  );
}


export function IterationTimeline({ task }: { task: TaskRecord }) {
  if (task.iterations.length === 0) return null;

  return (
    <div className="iteration-timeline">
      <div className="plan-section-title">
        Execution history ({task.iterations.length}{" "}
        {task.iterations.length === 1 ? "attempt" : "attempts"})
      </div>
      {[...task.iterations].reverse().map((record, index) => (
        <IterationCard
          key={`${record.iteration}-${record.started_at}`}
          record={record}
          sequence={task.iterations.length - index}
          isLatest={index === 0}
        />
      ))}
    </div>
  );
}


export function TaskResultCard({ task }: { task: TaskRecord }) {
  const changed = collectTaskChangedFiles(task);
  const lastIteration = task.iterations[task.iterations.length - 1] ?? null;
  const review = lastIteration?.reviewer_response ?? null;
  const finalVerdict = lastIteration ? effectiveVerdict(lastIteration) : null;
  const verificationResults = task.iterations.flatMap(
    (iteration) => iteration.verification_results,
  );
  const failedVerifications = verificationResults.filter(
    (verification) => verification.status !== "passed",
  );
  const progress = graphProgress(task.task_graph);

  return (
    <div className={`task-result ${taskResultClass(task)}`}>
      <div className="task-result-head">
        <div className="task-result-title">{taskResultTitle(task)}</div>
        <span className={`task-state ${taskStateClass(task.state)}`}>
          {TASK_STATE_LABELS[task.state]}
        </span>
      </div>

      {task.error && <p className="task-result-detail">{task.error}</p>}

      <div className="result-stats">
        {task.task_graph ? (
          <div className="result-stat">
            <strong>
              {progress.done}/{progress.total}
            </strong>
            <span>steps complete</span>
          </div>
        ) : null}
        <div className="result-stat">
          <strong>{task.iterations.length}</strong>
          <span>attempts recorded</span>
        </div>
        <div className="result-stat">
          <strong>{changedFilesCount(changed)}</strong>
          <span>files changed</span>
        </div>
        <div className="result-stat">
          <strong>{verificationResults.length}</strong>
          <span>verification runs</span>
        </div>
        {failedVerifications.length > 0 && (
          <div className="result-stat result-stat-error">
            <strong>{failedVerifications.length}</strong>
            <span>verification problems</span>
          </div>
        )}
      </div>

      {review && (
        <div className="result-reviewer">
          <div className="output-label">Final review decision</div>
          <div className="reviewer-head">
            <span className={`verdict-badge ${verdictClass(finalVerdict)}`}>
              {finalVerdict
                ? REVIEW_VERDICT_LABELS[finalVerdict]
                : REVIEW_VERDICT_LABELS[review.verdict]}
            </span>
          </div>
          {finalVerdict && finalVerdict !== review.verdict && (
            <p className="muted-note">
              Verification did not pass, so this attempt was treated as needing
              changes even though the reviewer reported{" "}
              {REVIEW_VERDICT_LABELS[review.verdict].toLowerCase()}.
            </p>
          )}
          <p className="reviewer-findings">{review.findings}</p>
          {review.unresolved_issues.length > 0 && (
            <ul className="unresolved-list">
              {review.unresolved_issues.map((issue, index) => (
                <li key={index}>{issue}</li>
              ))}
            </ul>
          )}
          {review.suggested_fix && (
            <div className="suggested-fix">
              <span>Suggested fix</span>
              <p>{review.suggested_fix}</p>
            </div>
          )}
        </div>
      )}

      {verificationResults.length > 0 && (
        <>
          <div className="plan-section-title">Verification summary</div>
          <div className="verification-summary">
            {verificationResults.map((verification, index) => (
              <span
                key={index}
                className={`verification-badge ${verificationStatusClass(
                  verification.status,
                )}`}
                title={verification.command}
              >
                {VERIFICATION_STATUS_LABELS[verification.status]} ·{" "}
                {verification.command}
              </span>
            ))}
          </div>
        </>
      )}

      <div className="plan-section-title">Changed files</div>
      <FileGroups
        files={changed}
        emptyLabel="No changed files were recorded for this task."
      />

      <div className="result-next-step">
        <span>Next step</span>
        <p>{taskNextStep(task)}</p>
      </div>
    </div>
  );
}


export function HistoryDetail({ task }: { task: TaskRecord }) {
  const changed = collectTaskChangedFiles(task);
  const progress = graphProgress(task.task_graph);

  return (
    <div className="history-detail">
      <div className="history-detail-head">
        <span className={`task-state ${taskStateClass(task.state)}`}>
          {TASK_STATE_LABELS[task.state]}
        </span>
        <span className="history-id">{shortId(task.id)}</span>
      </div>
      <h3>{task.user_task}</h3>
      <div className="history-meta">
        <span>{projectName(task.project_root)}</span>
        <span>{formatTimestamp(task.created_at)}</span>
        {task.task_graph ? (
          <span>
            {progress.done}/{progress.total} steps
          </span>
        ) : (
          <span>
            iteration {task.iteration}/{task.max_iterations}
          </span>
        )}
      </div>

      {task.error && <div className="inline-error">{task.error}</div>}

      <ExecutionGraph task={task} />

      <div className="history-section">
        <div className="plan-section-title">Outcome</div>
        <p className="history-outcome">{taskNextStep(task)}</p>
      </div>

      {task.plan && (
        <div className="history-section">
          <div className="plan-section-title">Plan</div>
          <p className="history-outcome">{task.plan.summary}</p>
          {task.plan.steps.length > 0 && !task.task_graph && (
            <ol className="plan-list">
              {task.plan.steps.map((step, index) => (
                <li key={index}>{step}</li>
              ))}
            </ol>
          )}
        </div>
      )}

      {task.task_graph && (
        <div className="history-section">
          <div className="plan-section-title">Steps</div>
          <ol className="history-graph-list">
            {task.task_graph.components.map((component) => (
              <li key={component.id} className="history-graph-step">
                <span className={`component-badge ${componentStateClass(component.state)}`}>
                  {COMPONENT_STATE_LABELS[component.state]}
                </span>
                <span>{component.description}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="history-section">
        <div className="plan-section-title">
          Attempts ({task.iterations.length})
        </div>
        {task.iterations.length === 0 ? (
          <p className="muted-note">No execution attempts were recorded.</p>
        ) : (
          <div className="history-attempts">
            {task.iterations.map((iteration, index) => {
              const verdict = effectiveVerdict(iteration);
              return (
                <div
                  key={`${iteration.iteration}-${iteration.started_at}`}
                  className="history-attempt"
                >
                  <span>Run {index + 1}</span>
                  <span>attempt {iteration.iteration}</span>
                  <span className={`verdict-badge ${verdictClass(verdict)}`}>
                    {verdict ? REVIEW_VERDICT_LABELS[verdict] : "No review"}
                  </span>
                  <span>{changedFilesCount(iteration.changed_files)} files</span>
                  <span>
                    {iteration.verification_results.length === 0
                      ? "no verification"
                      : iteration.verification_results
                          .map((v) => VERIFICATION_STATUS_LABELS[v.status])
                          .join(", ")}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="history-section">
        <div className="plan-section-title">Changed files</div>
        <FileGroups
          files={changed}
          emptyLabel="No changed files were recorded for this task."
        />
      </div>
    </div>
  );
}
