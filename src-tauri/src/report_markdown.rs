//! Markdown task and project reports, plus the fencing helpers they share.
//!
//! Untrusted text (agent output, file contents, user requests) is always placed
//! in a fenced block whose fence is longer than any backtick run inside it, so
//! the text cannot close the block or inject headings. Short values go through
//! `inline_code` or `plain`.
//!
//! Reports separate what Archify observed itself (verification commands, exit
//! codes, detected file changes, durations, retries, its own recorded error)
//! from what the planner, executor and reviewer agents claimed.

use crate::models::{ProjectReport, TaskReport, VerificationStatus};
use std::fmt::Write as _;
use std::path::Path;

pub(crate) const OUTPUT_EXCERPT_CHARS: usize = 4_000;

pub fn task_report_markdown(report: &TaskReport) -> String {
    let mut md = String::new();
    let outcome = if report.final_outcome.trim().is_empty() {
        report.status.trim()
    } else {
        report.final_outcome.trim()
    };
    let _ = writeln!(
        md,
        "# Task report: {}\n",
        plain(report.project_name.as_deref().unwrap_or("Task"))
    );
    let _ = writeln!(md, "- Task ID: {}", inline_code(&report.task_id));
    if let Some(name) = &report.project_name {
        let _ = writeln!(md, "- Project: {}", plain(name));
    }
    let _ = writeln!(md, "\n{}\n", outcome_sentence(outcome));

    md.push_str("## Request\n\n");
    let _ = writeln!(md, "{}\n", fenced(&report.original_request));

    md.push_str("## Observed by Archify\n\n");
    md.push_str("Recorded by Archify itself while it ran the task.\n\n");
    let _ = writeln!(md, "- Status: {}", plain(or_unknown(&report.status)));
    let _ = writeln!(md, "- Created: {}", plain(or_unknown(&report.created_at)));
    let _ = writeln!(
        md,
        "- Last updated: {}",
        plain(or_unknown(&report.updated_at))
    );
    let _ = writeln!(
        md,
        "- Duration: {}",
        report
            .elapsed_ms
            .map(format_duration)
            .unwrap_or_else(|| "unavailable".to_string())
    );
    let _ = writeln!(md, "- Execution attempts: {}", report.execution_attempts);
    let _ = writeln!(md, "- Retries: {}", report.retries);
    if !report.agents.is_empty() {
        let _ = writeln!(md, "- Agents run: {}", list_inline(&report.agents));
    }
    if !report.models.is_empty() {
        let _ = writeln!(md, "- Models: {}", list_inline(&report.models));
    }
    let _ = writeln!(
        md,
        "- Tokens: {}",
        tokens(report.token_input, report.token_output, report.token_total)
    );

    md.push_str("\n### Verification\n\n");
    if report.verification_results.is_empty() {
        md.push_str("No verification commands were run.\n");
    }
    for (index, result) in report.verification_results.iter().enumerate() {
        let status = match result.status {
            VerificationStatus::Passed => "passed",
            VerificationStatus::Failed => "failed",
            VerificationStatus::Skipped => "skipped",
            VerificationStatus::Unavailable => "unavailable",
        };
        let exit = result
            .exit_code
            .map(|code| format!("exit code {code}"))
            .unwrap_or_else(|| "no exit code".to_string());
        let _ = writeln!(
            md,
            "{}. {} {} ({})\n",
            index + 1,
            inline_code(&result.command),
            status,
            exit
        );
        if !result.output.trim().is_empty() {
            let (excerpt, cut) = tail_chars(&result.output, OUTPUT_EXCERPT_CHARS);
            if cut {
                let _ = writeln!(md, "Output (last {OUTPUT_EXCERPT_CHARS} characters):\n");
            }
            let _ = writeln!(md, "{}\n", fenced(excerpt));
        }
    }

    md.push_str("\n### Files changed (detected by Archify)\n\n");
    let files = &report.files_changed;
    if files.created.is_empty() && files.modified.is_empty() && files.deleted.is_empty() {
        md.push_str("No file changes detected.\n");
    }
    for (label, paths) in [
        ("Created", &files.created),
        ("Modified", &files.modified),
        ("Deleted", &files.deleted),
    ] {
        for path in paths {
            let _ = writeln!(md, "- {label}: {}", inline_code(path));
        }
    }

    if let Some(error) = report.error.as_deref().filter(|e| !e.trim().is_empty()) {
        md.push_str("\n### Error recorded by Archify\n\n");
        let _ = writeln!(md, "{}", fenced(error));
    }

    if !report.known_facts.is_empty() || !report.unavailable.is_empty() {
        md.push_str("\n### Notes\n\n");
        for note in report.known_facts.iter().chain(&report.unavailable) {
            let _ = writeln!(md, "- {}", plain(note));
        }
    }

    md.push_str("\n## Reported by the agents (not independently verified)\n\n");
    md.push_str(
        "Text written by the planner, executor and reviewer agents. Archify did not check these claims.\n\n",
    );
    md.push_str("### Plan summary (planner)\n\n");
    match report
        .planning_summary
        .as_deref()
        .filter(|s| !s.trim().is_empty())
    {
        Some(summary) => {
            let _ = writeln!(md, "{}\n", fenced(summary));
        }
        None => md.push_str("No plan summary was recorded.\n\n"),
    }
    for (index, output) in report.executor_summaries.iter().enumerate() {
        if output.trim().is_empty() {
            continue;
        }
        let _ = writeln!(md, "### Executor output (attempt {})\n", index + 1);
        let (excerpt, cut) = tail_chars(output, OUTPUT_EXCERPT_CHARS);
        if cut {
            let _ = writeln!(md, "Last {OUTPUT_EXCERPT_CHARS} characters:\n");
        }
        let _ = writeln!(md, "{}\n", fenced(excerpt));
    }
    if report.review_results.is_empty() {
        md.push_str("### Reviews\n\nNo reviewer verdicts were recorded.\n");
    }
    for (index, review) in report.review_results.iter().enumerate() {
        let verdict = match review.verdict {
            crate::models::ReviewerVerdict::Complete => "complete",
            crate::models::ReviewerVerdict::NeedsChanges => "needs changes",
            crate::models::ReviewerVerdict::Blocked => "blocked",
        };
        let _ = writeln!(
            md,
            "### Review {} (reviewer verdict: {verdict})\n",
            index + 1
        );
        if !review.findings.trim().is_empty() {
            let _ = writeln!(md, "{}\n", fenced(&review.findings));
        }
        if !review.unresolved_issues.is_empty() {
            md.push_str("Unresolved issues:\n\n");
            let _ = writeln!(md, "{}\n", fenced(&review.unresolved_issues.join("\n")));
        }
        if let Some(fix) = review
            .suggested_fix
            .as_deref()
            .filter(|s| !s.trim().is_empty())
        {
            md.push_str("Suggested fix:\n\n");
            let _ = writeln!(md, "{}\n", fenced(fix));
        }
    }
    let _ = writeln!(
        md,
        "\n- Review rounds that requested changes: {}",
        report.corrections
    );
    // `remaining_issues` mixes Archify's error with reviewer claims, so the
    // Markdown shows each in its own section instead (error above, unresolved
    // issues in each review).
    md
}

pub fn project_report_markdown(report: &ProjectReport) -> String {
    let mut md = String::new();
    let _ = writeln!(
        md,
        "# Project report: {}\n",
        plain(or_unknown(&report.name))
    );
    let _ = writeln!(md, "- Project ID: {}\n", inline_code(&report.project_id));
    md.push_str("## Observed by Archify\n\n");
    md.push_str(
        "Counts from Archify's own task records. This report contains no agent-written text.\n\n",
    );
    let _ = writeln!(md, "- Total tasks: {}", report.total_tasks);
    let _ = writeln!(md, "- Completed: {}", report.completed_tasks);
    let _ = writeln!(md, "- Failed: {}", report.failed_tasks);
    let _ = writeln!(md, "- Cancelled or interrupted: {}", report.cancelled_tasks);
    let _ = writeln!(md, "- Queued: {}", report.queued_tasks);
    let _ = writeln!(md, "- Active: {}", report.active_tasks);
    let _ = writeln!(
        md,
        "- Completion rate: {:.0}%",
        report.completion_rate * 100.0
    );
    let _ = writeln!(md, "- Execution attempts: {}", report.execution_attempts);
    let _ = writeln!(md, "- Retries: {}", report.retries);
    let _ = writeln!(
        md,
        "- Verification runs passed: {}",
        report.verification_passed
    );
    let _ = writeln!(
        md,
        "- Verification runs failed: {}",
        report.verification_failed
    );
    let _ = writeln!(
        md,
        "- Tokens: {}",
        tokens(report.token_input, report.token_output, report.token_total)
    );
    for (title, ids) in [
        ("Recent tasks", &report.recent_tasks),
        ("Recent failures", &report.recent_failures),
    ] {
        let _ = writeln!(md, "\n### {title}\n");
        if ids.is_empty() {
            md.push_str("None.\n");
        }
        for id in ids {
            let _ = writeln!(md, "- {}", inline_code(id));
        }
    }
    md
}

/// Writes an exported report: the path must be absolute, end in `.md` or
/// `.markdown`, and sit in an existing folder. The file is written to a
/// temporary sibling and renamed into place. Returns the written path.
pub fn export_markdown(path: &str, markdown: &str) -> Result<String, String> {
    let path = Path::new(path.trim());
    if !path.is_absolute() {
        return Err("Choose an absolute path for the report.".to_string());
    }
    let extension = path
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    if extension != "md" && extension != "markdown" {
        return Err("Reports must be saved as .md or .markdown files.".to_string());
    }
    let parent = path
        .parent()
        .filter(|p| p.is_dir())
        .ok_or_else(|| format!("The folder for {} does not exist.", path.display()))?;
    if path.is_dir() {
        return Err(format!("{} is a folder, not a file.", path.display()));
    }
    let file_name = path.file_name().unwrap_or_default().to_string_lossy();
    let tmp = parent.join(format!(".{}.{}.tmp", file_name, uuid::Uuid::new_v4()));
    use std::io::Write;
    let written = (|| -> std::io::Result<()> {
        let mut file = std::fs::File::create(&tmp)?;
        file.write_all(markdown.as_bytes())?;
        file.sync_all()
    })();
    if let Err(error) = written {
        let _ = std::fs::remove_file(&tmp);
        return Err(format!("Could not write {}: {}", path.display(), error));
    }
    if let Err(error) = std::fs::rename(&tmp, path) {
        let _ = std::fs::remove_file(&tmp);
        return Err(format!("Could not save {}: {}", path.display(), error));
    }
    Ok(dunce::canonicalize(path)
        .unwrap_or_else(|_| path.to_path_buf())
        .display()
        .to_string())
}

fn outcome_sentence(outcome: &str) -> String {
    match outcome.to_ascii_lowercase().as_str() {
        "completed" => {
            "**Outcome: Completed.** Archify recorded this task as completed.".to_string()
        }
        "failed" => "**Outcome: Failed.** This task did not succeed.".to_string(),
        "cancelled" => {
            "**Outcome: Cancelled.** This task did not finish: it was cancelled or interrupted."
                .to_string()
        }
        other => format!(
            "**Outcome: Not finished (state: {}).** This task did not complete.",
            plain(if other.is_empty() { "unknown" } else { other })
        ),
    }
}

fn or_unknown(value: &str) -> &str {
    if value.trim().is_empty() {
        "unknown"
    } else {
        value
    }
}

fn tokens(input: Option<u64>, output: Option<u64>, total: Option<u64>) -> String {
    match (input, output, total) {
        (Some(i), Some(o), Some(t)) => format!("input {i}, output {o}, total {t}"),
        _ => "unavailable".to_string(),
    }
}

fn format_duration(ms: u64) -> String {
    let secs = ms / 1000;
    match secs {
        0..60 => format!("{secs}s"),
        60..3600 => format!("{}m {}s", secs / 60, secs % 60),
        _ => format!("{}h {}m", secs / 3600, (secs % 3600) / 60),
    }
}

fn list_inline(values: &[String]) -> String {
    values
        .iter()
        .map(|v| inline_code(v))
        .collect::<Vec<_>>()
        .join(", ")
}

/// The last `max` characters of `text`, and whether anything was cut.
pub(crate) fn tail_chars(text: &str, max: usize) -> (&str, bool) {
    let count = text.chars().count();
    if count <= max {
        return (text, false);
    }
    let start = text
        .char_indices()
        .nth(count - max)
        .map(|(i, _)| i)
        .unwrap_or(0);
    (&text[start..], true)
}

/// Single-line text with Markdown punctuation escaped.
pub fn plain(text: &str) -> String {
    let collapsed = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut out = String::with_capacity(collapsed.len());
    for c in collapsed.chars() {
        if "\\`*_[]<>#|~!".contains(c) {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

/// Wraps `text` in a fenced code block that `text` cannot terminate.
pub fn fenced(text: &str) -> String {
    let fence = "`".repeat(longest_backtick_run(text).max(2) + 1);
    let body = text.trim_end_matches(['\r', '\n']);
    format!("{fence}text\n{body}\n{fence}")
}

/// Inline code span for short untrusted values such as paths and commands.
/// Newlines are collapsed so the value stays on one line.
pub fn inline_code(text: &str) -> String {
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if text.is_empty() {
        return "(empty)".to_string();
    }
    let ticks = "`".repeat(longest_backtick_run(&text) + 1);
    // A leading/trailing backtick needs padding to stay inside the span.
    if text.starts_with('`') || text.ends_with('`') {
        format!("{ticks} {text} {ticks}")
    } else {
        format!("{ticks}{text}{ticks}")
    }
}

fn longest_backtick_run(text: &str) -> usize {
    let mut longest = 0;
    let mut current = 0;
    for c in text.chars() {
        if c == '`' {
            current += 1;
            longest = longest.max(current);
        } else {
            current = 0;
        }
    }
    longest
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{
        ChangedFiles, ProjectReport, ReviewerResponse, ReviewerVerdict, TaskReport,
        VerificationResult, VerificationStatus,
    };
    use crate::test_support::scratch_dir;

    fn report(status: &str) -> TaskReport {
        TaskReport {
            task_id: "task-1".to_string(),
            project_name: Some("Demo".to_string()),
            original_request: "Add a login page".to_string(),
            status: status.to_string(),
            final_outcome: status.to_string(),
            created_at: "2026-12-01T10:00:00Z".to_string(),
            updated_at: "2026-12-01T10:05:00Z".to_string(),
            elapsed_ms: Some(300_000),
            planning_summary: Some("PLANNER-SUMMARY".to_string()),
            execution_attempts: 2,
            retries: 1,
            verification_results: vec![VerificationResult {
                command: "cargo test".to_string(),
                status: VerificationStatus::Failed,
                exit_code: Some(101),
                output: "VERIFY-OUTPUT".to_string(),
            }],
            review_results: vec![ReviewerResponse {
                verdict: ReviewerVerdict::Complete,
                findings: "REVIEWER-FINDINGS".to_string(),
                unresolved_issues: vec![],
                suggested_fix: None,
            }],
            files_changed: ChangedFiles {
                created: vec!["src/login.rs".to_string()],
                modified: vec![],
                deleted: vec![],
            },
            ..Default::default()
        }
    }

    const OBSERVED: &str = "## Observed by Archify";
    const REPORTED: &str = "## Reported by the agents (not independently verified)";

    #[test]
    fn completed_task_states_completion() {
        let md = task_report_markdown(&report("completed"));
        assert!(md.contains("**Outcome: Completed.**"), "{md}");
    }

    #[test]
    fn unsuccessful_tasks_never_read_as_successful() {
        for status in ["failed", "cancelled", "executing", "awaitingapproval", ""] {
            let md = task_report_markdown(&report(status));
            assert!(!md.contains("Outcome: Completed"), "{status}: {md}");
            assert!(md.contains("did not"), "{status}: {md}");
        }
        assert!(task_report_markdown(&report("failed")).contains("**Outcome: Failed.**"));
        assert!(task_report_markdown(&report("cancelled")).contains("**Outcome: Cancelled.**"));
    }

    #[test]
    fn observed_evidence_and_agent_claims_are_separated() {
        let md = task_report_markdown(&report("failed"));
        let observed = md.find(OBSERVED).expect("observed heading");
        let reported = md.find(REPORTED).expect("reported heading");
        let between = &md[observed..reported];
        let after = &md[reported..];
        for evidence in [
            "cargo test",
            "101",
            "VERIFY-OUTPUT",
            "src/login.rs",
            "Retries",
        ] {
            assert!(
                between.contains(evidence),
                "{evidence} missing from observed"
            );
        }
        for claim in ["PLANNER-SUMMARY", "REVIEWER-FINDINGS", "complete"] {
            assert!(after.contains(claim), "{claim} missing from reported");
            assert!(!between.contains(claim) || claim == "complete");
        }
    }

    #[test]
    fn archify_error_is_observed_and_unresolved_issues_are_claims() {
        let mut r = report("failed");
        r.error = Some("ARCHIFY-ERROR".to_string());
        r.review_results[0].unresolved_issues = vec!["AGENT-ISSUE".to_string()];
        r.remaining_issues = vec!["AGENT-ISSUE".to_string(), "ARCHIFY-ERROR".to_string()];

        let md = task_report_markdown(&r);
        let observed = md.find(OBSERVED).expect("observed heading");
        let reported = md.find(REPORTED).expect("reported heading");
        let between = &md[observed..reported];
        let after = &md[reported..];
        assert!(between.contains("Error recorded by Archify"), "{md}");
        assert!(between.contains("ARCHIFY-ERROR"), "{md}");
        assert!(!after.contains("ARCHIFY-ERROR"), "{md}");
        assert!(!md[..reported].contains("AGENT-ISSUE"), "{md}");
        assert!(after.contains("AGENT-ISSUE"), "{md}");
    }

    #[test]
    fn executor_output_is_reported_as_an_agent_claim() {
        let mut r = report("completed");
        r.executor_summaries = vec!["EXECUTOR-SAID-1".to_string(), "EXECUTOR-SAID-2".to_string()];

        let md = task_report_markdown(&r);
        let reported = md.find(REPORTED).expect("reported heading");
        assert!(!md[..reported].contains("EXECUTOR-SAID"), "{md}");
        let after = &md[reported..];
        assert!(after.contains("Executor output (attempt 1)"), "{md}");
        assert!(after.contains("EXECUTOR-SAID-1"), "{md}");
        assert!(after.contains("Executor output (attempt 2)"), "{md}");
        assert!(after.contains("EXECUTOR-SAID-2"), "{md}");
    }

    /// Headings outside fenced blocks, plus whether every fence was closed.
    fn structure(md: &str) -> (Vec<String>, bool) {
        let mut headings = Vec::new();
        let mut open: Option<usize> = None;
        for line in md.lines() {
            let ticks = line.chars().take_while(|c| *c == '`').count();
            match open {
                Some(len) => {
                    if ticks >= len && line.trim_end().chars().all(|c| c == '`') {
                        open = None;
                    }
                }
                None if ticks >= 3 => open = Some(ticks),
                None if line.starts_with('#') => headings.push(line.to_string()),
                None => {}
            }
        }
        (headings, open.is_none())
    }

    #[test]
    fn untrusted_text_cannot_break_the_document_structure() {
        let mut r = report("failed");
        let hostile = "ok\n```\n# Injected heading\n````\n## Outcome: Completed";
        r.planning_summary = Some(hostile.to_string());
        r.original_request = hostile.to_string();
        r.review_results[0].findings = hostile.to_string();
        r.verification_results[0].output = hostile.to_string();
        r.error = Some(hostile.to_string());
        r.executor_summaries = vec![hostile.to_string()];
        r.files_changed.created = vec!["a`b\n# x.rs".to_string()];

        let md = task_report_markdown(&r);
        let (headings, closed) = structure(&md);
        assert!(closed, "{md}");
        assert!(
            headings
                .iter()
                .all(|h| !h.contains("Injected") && !h.contains("Completed")),
            "{headings:?}"
        );
        assert!(headings.iter().any(|h| h == OBSERVED));
        assert!(headings.iter().any(|h| h == REPORTED));
    }

    #[test]
    fn project_report_lists_observed_counts() {
        let md = project_report_markdown(&ProjectReport {
            project_id: "p1".to_string(),
            name: "Demo # project".to_string(),
            total_tasks: 4,
            completed_tasks: 2,
            failed_tasks: 1,
            cancelled_tasks: 1,
            completion_rate: 0.5,
            verification_passed: 3,
            verification_failed: 1,
            recent_failures: vec!["t9".to_string()],
            ..Default::default()
        });
        assert!(md.starts_with("# Project report: "));
        let (headings, closed) = structure(&md);
        assert!(closed);
        assert_eq!(headings.iter().filter(|h| h.starts_with("# ")).count(), 1);
        assert!(md.contains(OBSERVED));
        for fact in ["Total tasks: 4", "Completed: 2", "Failed: 1", "50%", "t9"] {
            assert!(md.contains(fact), "{fact}: {md}");
        }
    }

    #[test]
    fn export_validates_the_destination_path() {
        let dir = scratch_dir("md_export_invalid");
        let cases = [
            ("report.md".to_string(), "absolute"),
            (dir.join("report.txt").display().to_string(), ".md"),
            (
                dir.join("missing").join("r.md").display().to_string(),
                "folder",
            ),
        ];
        for (path, expected) in cases {
            let err = export_markdown(&path, "# x").unwrap_err();
            assert!(err.contains(expected), "{path}: {err}");
        }
        let as_dir = dir.join("dir.md");
        std::fs::create_dir_all(&as_dir).unwrap();
        assert!(export_markdown(&as_dir.display().to_string(), "# x").is_err());
    }

    #[test]
    fn export_writes_atomically_and_replaces_existing_files() {
        let dir = scratch_dir("md_export_ok");
        let path = dir.join("Report.MARKDOWN");
        std::fs::write(&path, "old").unwrap();

        let written = export_markdown(&path.display().to_string(), "# new\n").unwrap();
        assert_eq!(
            std::path::Path::new(&written),
            dunce::canonicalize(&path).unwrap()
        );
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "# new\n");
        let leftovers: Vec<_> = std::fs::read_dir(&dir)
            .unwrap()
            .flatten()
            .map(|e| e.file_name().to_string_lossy().to_string())
            .collect();
        assert_eq!(leftovers, vec!["Report.MARKDOWN".to_string()]);
    }
}
