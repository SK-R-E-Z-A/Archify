//! Tests for project hygiene, project removal, conversation metadata,
//! attachments and per-project execution serialization.

use super::*;
use crate::test_support::scratch_dir;

fn make_workspace(label: &str) -> (Workspace, PathBuf) {
    let dir = scratch_dir(label);
    (Workspace::new_with_paths(None, dir.join("data")), dir)
}

async fn add_project_at(workspace: &Workspace, root: &Path) -> ProjectRecord {
    std::fs::create_dir_all(root).unwrap();
    workspace
        .add_project(root.to_string_lossy().to_string(), None)
        .await
        .unwrap()
}

// ---------------------------------------------------------------------------
// 1. Project tags
// ---------------------------------------------------------------------------

#[test]
fn tags_are_trimmed_collapsed_and_deduped_case_insensitively() {
    let tags = sanitize_project_tags(vec![
        "  rust  ".to_string(),
        "Web   App".to_string(),
        "".to_string(),
        "   ".to_string(),
        "RUST".to_string(),
        "web app".to_string(),
        "cli".to_string(),
    ])
    .unwrap();
    assert_eq!(tags, vec!["rust", "Web App", "cli"]);
}

#[test]
fn tags_longer_than_32_chars_are_rejected_counting_chars() {
    // 32 multi-byte chars are fine; 33 are not.
    assert!(sanitize_project_tags(vec!["é".repeat(32)]).is_ok());
    let err = sanitize_project_tags(vec!["é".repeat(33)]).unwrap_err();
    assert_eq!(err, "Tags must be 32 characters or fewer.");
}

#[test]
fn more_than_12_tags_are_rejected_after_dedupe() {
    let twelve: Vec<String> = (0..12).map(|i| format!("t{i}")).collect();
    let mut with_dupes = twelve.clone();
    with_dupes.push("T0".to_string());
    assert_eq!(sanitize_project_tags(with_dupes).unwrap().len(), 12);

    let mut thirteen = twelve;
    thirteen.push("t12".to_string());
    assert!(sanitize_project_tags(thirteen).unwrap_err().contains("12"));
}

#[tokio::test]
async fn update_project_sanitizes_tags_and_rejects_bad_ones_without_mutating() {
    let (workspace, dir) = make_workspace("tags_update");
    let project = add_project_at(&workspace, &dir.join("proj")).await;

    let updated = workspace
        .update_project(
            project.id.clone(),
            None,
            None,
            None,
            None,
            Some(vec![" a  b ".to_string(), "A B".to_string()]),
        )
        .await
        .unwrap();
    assert_eq!(updated.tags, vec!["a b"]);

    let err = workspace
        .update_project(
            project.id.clone(),
            Some("Renamed".to_string()),
            None,
            None,
            None,
            Some(vec!["x".repeat(33)]),
        )
        .await
        .unwrap_err();
    assert_eq!(err, "Tags must be 32 characters or fewer.");
    let stored = workspace.get_project(project.id).await.unwrap().unwrap();
    assert_eq!(stored.tags, vec!["a b"]);
    assert_ne!(stored.name, "Renamed");
}

// ---------------------------------------------------------------------------
// 2. Project removal with a file choice
// ---------------------------------------------------------------------------

#[test]
fn trash_guard_accepts_an_ordinary_project_folder() {
    let dir = scratch_dir("guard_ok");
    let project = dir.join("project");
    std::fs::create_dir_all(&project).unwrap();
    let home = dir.join("home");
    std::fs::create_dir_all(&home).unwrap();
    let data = dir.join("data");
    std::fs::create_dir_all(&data).unwrap();

    let checked = check_safe_to_trash(&project, Some(&home), &data).unwrap();
    assert_eq!(checked, dunce::canonicalize(&project).unwrap());
}

#[test]
fn trash_guard_rejects_missing_paths_and_files() {
    let dir = scratch_dir("guard_missing");
    let data = dir.join("data");
    assert!(check_safe_to_trash(&dir.join("nope"), None, &data).is_err());

    let file = dir.join("file.txt");
    std::fs::write(&file, "x").unwrap();
    assert!(
        check_safe_to_trash(&file, None, &data)
            .unwrap_err()
            .contains("not a folder")
    );
}

#[test]
fn trash_guard_rejects_filesystem_roots() {
    let dir = scratch_dir("guard_root");
    let root = dunce::canonicalize(&dir)
        .unwrap()
        .ancestors()
        .last()
        .unwrap()
        .to_path_buf();
    let err = check_safe_to_trash(&root, None, &dir.join("data")).unwrap_err();
    assert!(err.contains("root"), "{err}");
}

#[test]
fn trash_guard_rejects_home_and_its_ancestors() {
    let dir = scratch_dir("guard_home");
    let home = dir.join("users").join("me");
    std::fs::create_dir_all(&home).unwrap();
    let data = dir.join("data");

    assert!(
        check_safe_to_trash(&home, Some(&home), &data)
            .unwrap_err()
            .contains("home")
    );
    assert!(
        check_safe_to_trash(&dir.join("users"), Some(&home), &data)
            .unwrap_err()
            .contains("home")
    );
    // A folder inside home is fine.
    let inside = home.join("code");
    std::fs::create_dir_all(&inside).unwrap();
    assert!(check_safe_to_trash(&inside, Some(&home), &data).is_ok());
}

#[test]
fn trash_guard_rejects_archify_data_dir_and_its_ancestors() {
    let dir = scratch_dir("guard_data");
    let data = dir.join("app").join("data");
    std::fs::create_dir_all(&data).unwrap();

    for path in [&data, &dir.join("app"), &dir] {
        let err = check_safe_to_trash(path, None, &data).unwrap_err();
        assert!(err.contains("Archify"), "{err}");
    }
    // A sibling of the data dir is fine.
    let sibling = dir.join("app").join("other");
    std::fs::create_dir_all(&sibling).unwrap();
    assert!(check_safe_to_trash(&sibling, None, &data).is_ok());
}

/// Links `link` to `target`: a junction on Windows (no privilege needed), a
/// symlink elsewhere.
fn link_dir(target: &Path, link: &Path) {
    #[cfg(windows)]
    {
        let status = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(link)
            .arg(target)
            .output()
            .unwrap();
        assert!(status.status.success(), "{status:?}");
    }
    #[cfg(not(windows))]
    std::os::unix::fs::symlink(target, link).unwrap();
}

#[test]
fn trash_guard_refuses_a_root_that_is_a_junction_or_symlink() {
    let dir = scratch_dir("guard_link");
    let target = dir.join("real");
    std::fs::create_dir_all(&target).unwrap();
    let link = dir.join("link");
    link_dir(&target, &link);

    let err = check_safe_to_trash(&link, None, &dir.join("data")).unwrap_err();
    assert!(err.contains("link"), "{err}");
    assert!(target.exists());
    // The real folder itself is still accepted.
    assert!(check_safe_to_trash(&target, None, &dir.join("data")).is_ok());
}

#[test]
fn trash_guard_compares_long_paths_safely() {
    // On Windows a path past 260 characters keeps its `\\?\` prefix after
    // dunce canonicalizes it, while a short one loses it. A long data folder
    // inside a short project folder must still count as contained.
    let dir = scratch_dir("guard_long");
    let project = dir.join("project");
    let mut data = project.clone();
    while data.as_os_str().len() < 300 {
        data = data.join("a_fairly_long_folder_name_segment");
    }
    std::fs::create_dir_all(&data).unwrap();

    let err = check_safe_to_trash(&project, None, &data).unwrap_err();
    assert!(err.contains("Archify"), "{err}");
}

#[cfg(windows)]
#[test]
fn recycle_bin_volume_check_refuses_network_paths_and_accepts_local_folders() {
    let err = crate::recycle_bin::ensure_recycle_bin_volume(Path::new(r"\\server\share\project"))
        .unwrap_err();
    assert!(err.contains("without a Recycle Bin"), "{err}");
    let dir = scratch_dir("volume_ok");
    assert!(
        crate::recycle_bin::ensure_recycle_bin_volume(&dunce::canonicalize(&dir).unwrap()).is_ok()
    );
}

#[tokio::test]
async fn a_project_being_removed_accepts_no_new_tasks_or_second_removal() {
    let (workspace, dir) = make_workspace("removing_marker");
    let project = add_project_at(&workspace, &dir.join("proj")).await;
    workspace
        .core
        .lock()
        .await
        .removing_projects
        .insert(project.id.clone());

    let err = workspace
        .start_task(
            "work".to_string(),
            project.root.clone(),
            StartTaskOptions::default(),
        )
        .await
        .unwrap_err();
    assert!(err.contains("being removed"), "{err}");
    let err = workspace
        .remove_project(project.id.clone(), Some(false))
        .await
        .unwrap_err();
    assert!(err.contains("being removed"), "{err}");
    assert!(workspace.get_project(project.id).await.unwrap().is_some());
}

#[tokio::test]
async fn remove_project_with_delete_files_on_unsafe_path_keeps_registration() {
    // The workspace data directory lives inside the project folder, so the
    // guard must refuse to move the folder.
    let base = scratch_dir("remove_unsafe");
    let workspace = Workspace::new_with_paths(None, base.join("data"));
    let project = add_project_at(&workspace, &base).await;

    let err = workspace
        .remove_project(project.id.clone(), Some(true))
        .await
        .unwrap_err();
    assert!(err.contains("Archify"), "{err}");
    assert!(workspace.get_project(project.id).await.unwrap().is_some());
    assert!(base.exists());
}

#[tokio::test]
async fn remove_project_without_delete_files_keeps_the_folder() {
    let (workspace, dir) = make_workspace("remove_keep");
    let root = dir.join("proj");
    let project = add_project_at(&workspace, &root).await;
    std::fs::write(root.join("keep.txt"), "keep").unwrap();

    workspace
        .remove_project(project.id.clone(), Some(false))
        .await
        .unwrap();
    assert!(workspace.get_project(project.id).await.unwrap().is_none());
    assert!(root.join("keep.txt").exists());
}

/// Touches the real Recycle Bin, so it only runs on request:
/// `cargo test --lib -- --ignored remove_project_moves_files_to_recycle_bin`.
#[cfg(windows)]
#[tokio::test]
#[ignore]
async fn remove_project_moves_files_to_recycle_bin() {
    let (workspace, dir) = make_workspace("remove_trash");
    let root = dir.join("proj");
    let project = add_project_at(&workspace, &root).await;
    std::fs::write(root.join("file.txt"), "recyclable").unwrap();

    workspace
        .remove_project(project.id.clone(), Some(true))
        .await
        .unwrap();
    assert!(!root.exists());
    assert!(workspace.get_project(project.id).await.unwrap().is_none());
}

// ---------------------------------------------------------------------------
// 3. Conversation categories
// ---------------------------------------------------------------------------

async fn cli_session(workspace: &Workspace) -> SessionRecord {
    workspace
        .create_session(CreateSessionOptions {
            kind: Some(SessionKind::Cli),
            title: Some("Chat".to_string()),
            cli_executable: Some("cmd.exe".to_string()),
            ..Default::default()
        })
        .await
        .unwrap()
}

#[tokio::test]
async fn session_category_can_be_set_and_cleared_and_persists() {
    let (workspace, dir) = make_workspace("category");
    let session = cli_session(&workspace).await;
    assert_eq!(session.category, None);

    let updated = workspace
        .update_session(
            session.id.clone(),
            None,
            None,
            Some("  Research  ".to_string()),
        )
        .await
        .unwrap();
    assert_eq!(updated.category.as_deref(), Some("Research"));

    let reloaded = Workspace::new_with_paths(None, dir.join("data"));
    let fetched = reloaded.get_session(session.id.clone()).await.unwrap();
    assert_eq!(fetched.category.as_deref(), Some("Research"));

    // Omitting the category leaves it alone; whitespace clears it.
    let kept = workspace
        .update_session(session.id.clone(), Some("New".to_string()), None, None)
        .await
        .unwrap();
    assert_eq!(kept.category.as_deref(), Some("Research"));
    let cleared = workspace
        .update_session(session.id.clone(), None, None, Some("   ".to_string()))
        .await
        .unwrap();
    assert_eq!(cleared.category, None);
}

#[tokio::test]
async fn session_category_longer_than_40_chars_is_rejected() {
    let (workspace, _dir) = make_workspace("category_long");
    let session = cli_session(&workspace).await;
    assert!(
        workspace
            .update_session(session.id.clone(), None, None, Some("c".repeat(40)))
            .await
            .is_ok()
    );
    let err = workspace
        .update_session(session.id.clone(), None, None, Some("c".repeat(41)))
        .await
        .unwrap_err();
    assert!(err.contains("40"), "{err}");
}

#[test]
fn old_session_records_without_category_or_attachments_still_load() {
    let json = r#"{
        "id": "s1",
        "title": "Old",
        "kind": "prompt",
        "messages": [
            {"id": "m1", "role": "user", "content": "hi", "created_at": ""}
        ]
    }"#;
    let session: SessionRecord = serde_json::from_str(json).unwrap();
    assert_eq!(session.category, None);
    assert!(session.messages[0].attachments.is_empty());
}

// ---------------------------------------------------------------------------
// 4. Conversation attachments
// ---------------------------------------------------------------------------

fn path_string(path: &Path) -> String {
    path.to_string_lossy().to_string()
}

#[test]
fn attachments_are_loaded_with_metadata() {
    let dir = scratch_dir("attach_ok");
    let file = dir.join("notes.md");
    std::fs::write(&file, "# Notes\nhello").unwrap();

    let loaded = load_session_attachments(&[path_string(&file)]).unwrap();
    assert_eq!(loaded.len(), 1);
    assert_eq!(loaded[0].name, "notes.md");
    assert_eq!(loaded[0].path, path_string(&file));
    assert_eq!(loaded[0].bytes, 13);
    assert_eq!(loaded[0].content, "# Notes\nhello");
}

#[test]
fn attachments_reject_missing_directory_relative_binary_and_non_utf8_files() {
    let dir = scratch_dir("attach_bad");
    let missing = dir.join("missing.txt");
    let binary = dir.join("image.bin");
    std::fs::write(&binary, b"abc\0def").unwrap();
    let latin1 = dir.join("latin1.txt");
    std::fs::write(&latin1, [0x63, 0x61, 0x66, 0xe9]).unwrap();

    let cases = [
        (path_string(&missing), "missing.txt"),
        (path_string(&dir), "not a regular file"),
        ("relative.txt".to_string(), "absolute"),
        (path_string(&binary), "image.bin"),
        (path_string(&latin1), "latin1.txt"),
    ];
    for (path, expected) in cases {
        let err = load_session_attachments(std::slice::from_ref(&path)).unwrap_err();
        assert!(err.contains(expected), "{path}: {err}");
    }
}

#[test]
fn attachments_enforce_size_and_count_limits() {
    let dir = scratch_dir("attach_limits");
    let big = dir.join("big.txt");
    std::fs::write(&big, "a".repeat(512 * 1024 + 1)).unwrap();
    let err = load_session_attachments(&[path_string(&big)]).unwrap_err();
    assert!(err.contains("big.txt") && err.contains("512 KiB"), "{err}");

    let exact = dir.join("exact.txt");
    std::fs::write(&exact, "a".repeat(512 * 1024)).unwrap();
    assert!(load_session_attachments(&[path_string(&exact)]).is_ok());

    // Five files of 500 KiB each exceed the 2 MiB total.
    let paths: Vec<String> = (0..5)
        .map(|i| {
            let p = dir.join(format!("part{i}.txt"));
            std::fs::write(&p, "b".repeat(500 * 1024)).unwrap();
            path_string(&p)
        })
        .collect();
    let err = load_session_attachments(&paths).unwrap_err();
    assert!(err.contains("2 MiB"), "{err}");

    let small = dir.join("small.txt");
    std::fs::write(&small, "x").unwrap();
    let eleven = vec![path_string(&small); 11];
    let err = load_session_attachments(&eleven).unwrap_err();
    assert!(err.contains("10"), "{err}");
}

fn message_with_attachment(text: &str, attachment_content: &str) -> SessionMessage {
    SessionMessage {
        id: "m1".to_string(),
        role: "user".to_string(),
        content: text.to_string(),
        created_at: String::new(),
        duration_ms: None,
        exit_code: None,
        error: None,
        attachments: vec![crate::models::SessionAttachment {
            name: "spec.md".to_string(),
            path: "C:\\work\\spec.md".to_string(),
            bytes: attachment_content.len() as u64,
            content: attachment_content.to_string(),
        }],
    }
}

#[test]
fn delivered_text_appends_a_delimited_block_per_attachment() {
    let message = message_with_attachment("Please review", "fn main() {}\n```\ninner fence");
    let text = session_message_agent_text(&message);
    assert!(text.starts_with("Please review"));
    assert!(text.contains("spec.md"));
    assert!(text.contains("C:\\work\\spec.md"));
    assert!(text.contains("fn main() {}"));
    // The attachment's own ``` cannot close the block early.
    assert!(text.contains("````"), "{text}");
}

#[test]
fn replayed_history_includes_attachment_content() {
    let mut session = SessionRecord {
        id: "s".to_string(),
        title: "t".to_string(),
        kind: SessionKind::Prompt,
        project_id: None,
        project_root: None,
        provider_profile_id: None,
        cli_preset_id: None,
        cli_executable: None,
        cli_args: Vec::new(),
        prompt_delivery: PromptDelivery::default(),
        messages: vec![message_with_attachment("Earlier question", "ATTACHED-BODY")],
        created_at: String::new(),
        updated_at: String::new(),
        busy: false,
        error: None,
        archived: false,
        category: None,
    };

    let messages = prompt_turn_messages(&session, "Follow-up");
    let history = &messages[1];
    assert_eq!(history.0, "user");
    assert!(history.1.contains("Earlier question"));
    assert!(history.1.contains("ATTACHED-BODY"));
    assert_eq!(messages.last().unwrap().1, "Follow-up");

    session.kind = SessionKind::Cli;
    let prompt = cli_turn_prompt(&session, "Follow-up");
    assert!(prompt.contains("ATTACHED-BODY"));
    assert!(prompt.ends_with("Follow-up"));
}

fn user_message(id: usize, attachment_content: &str) -> SessionMessage {
    let mut message = message_with_attachment(&format!("question {id}"), attachment_content);
    message.id = format!("m{id}");
    message
}

#[test]
fn replay_keeps_full_attachments_only_for_the_newest_user_messages() {
    let mut session = SessionRecord {
        id: "s".to_string(),
        title: "t".to_string(),
        kind: SessionKind::Prompt,
        project_id: None,
        project_root: None,
        provider_profile_id: None,
        cli_preset_id: None,
        cli_executable: None,
        cli_args: Vec::new(),
        prompt_delivery: PromptDelivery::default(),
        messages: Vec::new(),
        created_at: String::new(),
        updated_at: String::new(),
        busy: false,
        error: None,
        archived: false,
        category: None,
    };
    for i in 0..=REPLAYED_ATTACHMENT_USER_MESSAGES {
        session.messages.push(user_message(i, &format!("BODY-{i}")));
    }

    let messages = prompt_turn_messages(&session, "next");
    let replayed: String = messages.iter().map(|(_, text)| text.as_str()).collect();
    let prompt = cli_turn_prompt(&session, "next");
    for text in [&replayed, &prompt] {
        // The oldest message keeps its text and a note, not the file body.
        assert!(!text.contains("BODY-0"), "{text}");
        assert!(text.contains("question 0"), "{text}");
        assert!(text.contains("content omitted"), "{text}");
        for i in 1..=REPLAYED_ATTACHMENT_USER_MESSAGES {
            assert!(text.contains(&format!("BODY-{i}")), "{text}");
        }
    }
}

#[tokio::test]
async fn argument_delivery_rejects_prompts_over_the_command_line_limit() {
    let (workspace, dir) = make_workspace("attach_argument");
    let session = cli_session(&workspace).await;
    {
        let mut core = workspace.core.lock().await;
        let stored = core
            .sessions
            .iter_mut()
            .find(|s| s.id == session.id)
            .unwrap();
        stored.prompt_delivery = PromptDelivery::Argument;
    }
    let file = dir.join("big.txt");
    std::fs::write(&file, "a".repeat(40_000)).unwrap();

    let err = workspace
        .send_session_message(
            session.id.clone(),
            "hello".to_string(),
            Some(vec![path_string(&file)]),
        )
        .await
        .unwrap_err();
    assert!(err.contains("command line"), "{err}");
    let stored = workspace.get_session(session.id).await.unwrap();
    assert!(stored.messages.is_empty());
    assert!(!stored.busy);
}

/// A CLI session whose "agent" echoes stdin back (`findstr "^"`), so the
/// reply shows exactly what was delivered.
#[cfg(windows)]
async fn echo_cli_session(workspace: &Workspace, root: &Path) -> SessionRecord {
    let project = add_project_at(workspace, root).await;
    let session = workspace
        .create_session(CreateSessionOptions {
            kind: Some(SessionKind::Cli),
            project_id: Some(project.id),
            cli_executable: Some("findstr".to_string()),
            cli_args: Some(vec!["^".to_string()]),
            ..Default::default()
        })
        .await
        .unwrap();
    let mut core = workspace.core.lock().await;
    let stored = core
        .sessions
        .iter_mut()
        .find(|s| s.id == session.id)
        .unwrap();
    stored.prompt_delivery = PromptDelivery::Stdin;
    stored.clone()
}

#[cfg(windows)]
#[tokio::test]
async fn send_with_attachment_stores_text_and_metadata_and_delivers_content() {
    let (workspace, dir) = make_workspace("attach_send");
    let session = echo_cli_session(&workspace, &dir.join("proj")).await;
    let file = dir.join("context.txt");
    std::fs::write(&file, "ATTACHMENT-MARKER-42").unwrap();

    let updated = workspace
        .send_session_message(
            session.id.clone(),
            "Read the attached file".to_string(),
            Some(vec![path_string(&file)]),
        )
        .await
        .unwrap();

    let user = &updated.messages[0];
    assert_eq!(user.role, "user");
    assert_eq!(user.content, "Read the attached file");
    assert_eq!(user.attachments.len(), 1);
    assert_eq!(user.attachments[0].name, "context.txt");
    assert_eq!(user.attachments[0].bytes, 20);

    let reply = &updated.messages[1];
    assert_eq!(reply.role, "assistant", "{reply:?}");
    assert!(
        reply.content.contains("ATTACHMENT-MARKER-42"),
        "{}",
        reply.content
    );
}

#[tokio::test]
async fn send_with_invalid_attachment_sends_nothing() {
    let (workspace, dir) = make_workspace("attach_reject");
    let session = cli_session(&workspace).await;

    let err = workspace
        .send_session_message(
            session.id.clone(),
            "hello".to_string(),
            Some(vec![path_string(&dir.join("missing.txt"))]),
        )
        .await
        .unwrap_err();
    assert!(err.contains("missing.txt"), "{err}");
    let stored = workspace.get_session(session.id).await.unwrap();
    assert!(stored.messages.is_empty());
    assert!(!stored.busy);
}

// ---------------------------------------------------------------------------
// 6. One coding task per project
// ---------------------------------------------------------------------------

async fn use_holding_test_providers(workspace: &Workspace) {
    workspace
        .create_provider_profile(
            "Holding test".to_string(),
            None,
            true,
            ProviderConfigInput {
                planner_type: Some("test".to_string()),
                executor_type: Some("test".to_string()),
                test_executor_scenario: Some("controlled_hold".to_string()),
                ..Default::default()
            },
        )
        .await
        .unwrap();
}

async fn start_in(workspace: &Workspace, project: &ProjectRecord, label: &str) -> String {
    workspace
        .start_task(
            label.to_string(),
            project.root.clone(),
            StartTaskOptions {
                project_id: Some(project.id.clone()),
                ..Default::default()
            },
        )
        .await
        .unwrap()
        .id
}

async fn state_of(workspace: &Workspace, task_id: &str) -> TaskState {
    workspace.task_status(task_id).await.unwrap().unwrap().state
}

/// Polls (ticking the scheduler) until `done` holds; panics after 20 s.
async fn wait_until<F, Fut>(workspace: &Workspace, what: &str, mut done: F)
where
    F: FnMut() -> Fut,
    Fut: std::future::Future<Output = bool>,
{
    let start = std::time::Instant::now();
    while !done().await {
        assert!(
            start.elapsed() < std::time::Duration::from_secs(20),
            "timed out waiting for {what}"
        );
        workspace.scheduler_tick().await;
        tokio::time::sleep(std::time::Duration::from_millis(20)).await;
    }
}

async fn wait_for_state(workspace: &Workspace, task_id: &str, wanted: TaskState) {
    wait_until(
        workspace,
        &format!("{task_id} to reach {wanted:?}"),
        || async { state_of(workspace, task_id).await == wanted },
    )
    .await;
}

async fn wait_for_hold(workspace: &Workspace, root: &Path) {
    let hold = root.join(".executor_holding");
    wait_until(workspace, "the executor to hold", || async {
        hold.exists()
    })
    .await;
}

// The scheduler tick runs the global stall watchdog, which would race the
// stall-watchdog tests; hold their lock for the whole test.
#[allow(clippy::await_holding_lock)]
#[tokio::test]
async fn tasks_in_one_project_never_execute_concurrently_but_other_projects_can() {
    let _stall_registry = crate::stall_watchdog::TEST_MUTEX
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let (workspace, dir) = make_workspace("one_task_per_project");
    use_holding_test_providers(&workspace).await;
    // Only this lib test uses the holding executor, so the counters are ours.
    crate::providers::test_adapter::PEAK_EXECUTORS.store(0, std::sync::atomic::Ordering::SeqCst);
    let a = add_project_at(&workspace, &dir.join("a")).await;
    let b = add_project_at(&workspace, &dir.join("b")).await;
    let root_a = PathBuf::from(&a.root);
    let root_b = PathBuf::from(&b.root);

    let first = start_in(&workspace, &a, "first in A").await;
    let second = start_in(&workspace, &a, "second in A").await;
    wait_for_state(&workspace, &first, TaskState::AwaitingApproval).await;
    workspace.approve_task(first.clone()).await.unwrap();
    wait_for_hold(&workspace, &root_a).await;

    // A different project still executes alongside.
    let other = start_in(&workspace, &b, "only in B").await;
    wait_for_state(&workspace, &other, TaskState::AwaitingApproval).await;
    workspace.approve_task(other.clone()).await.unwrap();
    wait_for_hold(&workspace, &root_b).await;
    assert_eq!(state_of(&workspace, &first).await, TaskState::Executing);
    assert_eq!(state_of(&workspace, &other).await, TaskState::Executing);

    // The second task in A may plan, but cannot start executing.
    wait_for_state(&workspace, &second, TaskState::AwaitingApproval).await;
    let err = workspace.approve_task(second.clone()).await.unwrap_err();
    assert!(err.contains("already running"), "{err}");
    for _ in 0..10 {
        workspace.scheduler_tick().await;
        assert_eq!(
            state_of(&workspace, &second).await,
            TaskState::AwaitingApproval
        );
    }

    // The two held executors (one per project) really overlapped.
    assert_eq!(
        crate::providers::test_adapter::PEAK_EXECUTORS.load(std::sync::atomic::Ordering::SeqCst),
        2
    );

    // Once the first finishes, approving the second is accepted again.
    std::fs::write(root_a.join(".executor_release"), "go").unwrap();
    wait_for_state(&workspace, &first, TaskState::Completed).await;
    // Make the second task hold too, so a retry has something to wait for.
    std::fs::remove_file(root_a.join(".executor_release")).unwrap();
    workspace.approve_task(second.clone()).await.unwrap();
    wait_for_hold(&workspace, &root_a).await;

    // Retrying a finished task with a saved plan queues instead of running.
    let retried = workspace.retry_task(first.clone()).await.unwrap();
    assert_eq!(retried.state, TaskState::Queued);
    for _ in 0..10 {
        workspace.scheduler_tick().await;
        assert_eq!(state_of(&workspace, &retried.id).await, TaskState::Queued);
    }

    std::fs::write(root_a.join(".executor_release"), "go").unwrap();
    std::fs::write(root_b.join(".executor_release"), "go").unwrap();
    wait_for_state(&workspace, &second, TaskState::Completed).await;
    wait_for_state(&workspace, &retried.id, TaskState::Completed).await;
    wait_for_state(&workspace, &other, TaskState::Completed).await;
}

#[tokio::test]
async fn a_task_started_by_folder_alone_belongs_to_the_registered_project() {
    // Serialization keys on the project id, so a task started with only the
    // folder path must still be attributed to the project registered there.
    let (workspace, dir) = make_workspace("task_by_root");
    use_holding_test_providers(&workspace).await;
    let raw_root = dir.join("proj");
    let project = add_project_at(&workspace, &raw_root).await;

    let task = workspace
        .start_task(
            "by folder".to_string(),
            raw_root.join(".").to_string_lossy().to_string(),
            StartTaskOptions::default(),
        )
        .await
        .unwrap();
    assert_eq!(task.project_id.as_deref(), Some(project.id.as_str()));
    let core = workspace.core.lock().await;
    assert_eq!(
        core.runtimes.get(&task.id).unwrap().project_id.as_deref(),
        Some(project.id.as_str())
    );
}

// ---------------------------------------------------------------------------
// 5. Task report fields used by the Markdown export
// ---------------------------------------------------------------------------

#[tokio::test]
async fn task_report_keeps_archify_error_and_executor_output_apart() {
    let (workspace, _dir) = make_workspace("report_fields");
    let history_dir = workspace.core.lock().await.history_dir.clone();
    std::fs::create_dir_all(&history_dir).unwrap();
    let iteration = |stdout: &str| {
        serde_json::json!({
            "iteration": 1,
            "coding_prompt": "",
            "executor_result": {
                "exit_code": 0, "stdout": stdout, "stderr": "",
                "timed_out": false, "duration_ms": 5
            },
            "changed_files": {"created": [], "modified": [], "deleted": []},
            "diff_summary": null,
            "verification_results": [],
            "reviewer_response": null,
            "started_at": "",
            "completed_at": null
        })
    };
    let record = serde_json::json!({
        "id": "t-report",
        "user_task": "do it",
        "project_root": "C:\\p",
        "state": "failed",
        "plan": null,
        "iteration": 2,
        "max_iterations": 3,
        "iterations": [iteration("FIRST-RUN"), iteration("SECOND-RUN")],
        "created_at": "2026-12-01T10:00:00Z",
        "updated_at": "2026-12-01T10:01:00Z",
        "error": "ARCHIFY-ERROR"
    });
    std::fs::write(history_dir.join("t-report.json"), record.to_string()).unwrap();

    let report = workspace.task_report("t-report".to_string()).await.unwrap();
    assert_eq!(report.error.as_deref(), Some("ARCHIFY-ERROR"));
    assert_eq!(report.executor_summaries, vec!["FIRST-RUN", "SECOND-RUN"]);
}
