// Prevents additional console window on Windows in release.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use sf_core::{
    default_mcp_plugins, McpPlugin, AddRagDocumentInput, RagContextBlock, RagContextRequest,
    RagDocument, RagExport, RagQueryRequest, RagQueryResult, RagStore,
    ResolveContextRequest, ResolvedContextBlock, WorkspaceFileSummary, WorkspaceIndex,
    build_handoff_pack as core_build_handoff_pack, HandoffPackRequest, HandoffPackResult,
    CreateHookInput, HookAuditFinding, HookDefinition, HookEvaluationRequest, HookEvaluationResult,
    HookExport, HookRegistry, UpdateHookInput,
    PromptQueue, PromptQueueSnapshot, QueuedPrompt,
    apply_hunk_decisions, compute_line_diff, effective_max_output_tokens, evaluate_routine_prompt_safety,
    parse_plan_markdown as core_parse_plan_markdown,
    plan_checkpoint_rewind as core_plan_checkpoint_rewind, ArtifactDiff, CapabilityGate, ExecutionPlan, HunkDecision,
    FeatureKind, GatingDecision, ModelSlotsConfig, ReasoningEffort, ReasoningEffortSetting,
    plan_subagent_tasks, session_from_nodes, BranchAction, BranchView, MessageNode, RestoreScope, RewindReport, RoutineRegistry, RoutineSafetyPolicy,
    ScheduledRoutine, SkillDefinition, run_simulated_comparison, ComparisonSimOptions,
    ModelComparisonReport, SkillExpansion, SkillRegistry, SubAgentRole, SubAgentTask,
    compact_context, compute_context_budget as core_compute_context_budget, CompactionRequest, CompactionResult, ContextBudget,
    ContextBudgetRequest, RecordUsageInput, UsageLedger, UsageSource, UsageSummary,
    export_transcript, search_transcripts, TranscriptExport, TranscriptExportRequest,
    TranscriptSearchRequest, TranscriptSearchResult,
    MemoryContextBlock, MemoryEntry, MemoryExport, MemoryStore, DEFAULT_CONTEXT_MAX_CHARS,
    run_cross_model_review as core_run_cross_model_review, CrossModelReviewReport, CrossModelReviewRequest,
    LiveChannel, LiveChannelConfig, LiveInputKind, LiveMultimodalStore, LiveSession,
    LiveSessionState, LiveSessionSummary, LiveTurn,
};
use sf_decision::{
    assess_command_safety, resolve_reasoning_effort as decide_reasoning_effort,
    run_sandboxed_command_simulated, CommandAuditEntry, CommandExecutionPolicy,
    CommandSafetyAssessment,
};
use sf_dictation::{pass_a_deterministic, pass_a_with_style, CleanupStyle};
use sf_models::{
    curated_catalog, detect_hardware, recommend_for_slot, CatalogEntry, CatalogSlot,
    DownloadJob, DownloadManager, DownloadRequest, HardwareProfile, PreferencePriority,
    Recommendation, UserPreferences,
};
use tauri::Manager;

#[tauri::command]
fn get_hardware_profile() -> HardwareProfile {
    detect_hardware()
}

#[tauri::command]
fn get_model_catalog() -> Vec<CatalogEntry> {
    curated_catalog()
}

#[tauri::command]
fn recommend_models(slot: CatalogSlot, priority: PreferencePriority) -> Vec<Recommendation> {
    let hw = detect_hardware();
    recommend_for_slot(
        &hw,
        &curated_catalog(),
        slot,
        &UserPreferences {
            priority,
            max_disk_mb: None,
        },
    )
}

#[tauri::command]
fn list_model_downloads(downloads: tauri::State<'_, DownloadManager>) -> Vec<DownloadJob> {
    downloads.list()
}

/// Starts or resumes downloading a catalog model from Hugging Face into the
/// app's data folder, verified against the catalog's SHA-256.
#[tauri::command]
async fn start_model_download(
    model_id: String,
    downloads: tauri::State<'_, DownloadManager>,
) -> Result<DownloadJob, String> {
    let entry = curated_catalog()
        .into_iter()
        .find(|e| e.id == model_id)
        .ok_or_else(|| format!("unknown model {model_id}"))?;
    downloads
        .start(DownloadRequest {
            model_id: entry.id,
            url: entry.download_url,
            file_name: entry.filename,
            expected_sha256: entry.sha256,
        })
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn pause_model_download(
    model_id: String,
    downloads: tauri::State<'_, DownloadManager>,
) -> Result<DownloadJob, String> {
    downloads.pause(&model_id).await.map_err(|e| e.to_string())
}

#[tauri::command]
fn check_capability(config: ModelSlotsConfig, feature: FeatureKind) -> GatingDecision {
    CapabilityGate::check(&config, feature)
}

#[tauri::command]
fn clean_dictation_pass_a(raw: String, custom_dictionary: HashMap<String, String>) -> String {
    pass_a_deterministic(&raw, &custom_dictionary)
}

#[tauri::command]
fn clean_dictation_with_style(
    raw: String,
    custom_dictionary: HashMap<String, String>,
    style: Option<CleanupStyle>,
) -> String {
    pass_a_with_style(&raw, &custom_dictionary, style.unwrap_or_default())
}

#[tauri::command]
fn build_memory_context(
    entries: Vec<MemoryEntry>,
    project_id: Option<String>,
    max_chars: Option<usize>,
) -> MemoryContextBlock {
    let store = MemoryStore::from_entries(entries);
    store.build_context_block(project_id.as_deref(), max_chars.unwrap_or(DEFAULT_CONTEXT_MAX_CHARS))
}

#[tauri::command]
fn export_memories_markdown(
    entries: Vec<MemoryEntry>,
    project_id: Option<String>,
) -> MemoryExport {
    let store = MemoryStore::from_entries(entries);
    store.export_markdown(project_id.as_deref())
}

#[tauri::command]
fn get_default_routines() -> Vec<ScheduledRoutine> {
    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    RoutineRegistry::default_seeded(now_ms).list().to_vec()
}

#[tauri::command]
fn check_routine_safety(prompt: String, policy: RoutineSafetyPolicy) -> (bool, String) {
    evaluate_routine_prompt_safety(&prompt, policy)
}

#[tauri::command]
fn resolve_reasoning_effort(prompt: String, setting: ReasoningEffortSetting) -> ReasoningEffort {
    decide_reasoning_effort(&prompt, setting)
}

#[tauri::command]
fn resolve_token_budget(
    effort: ReasoningEffort,
    persistent_mode: bool,
    base_max_tokens: Option<u32>,
) -> u32 {
    let base = base_max_tokens.unwrap_or_else(|| effort.default_max_output_tokens());
    effective_max_output_tokens(base, persistent_mode)
}

#[tauri::command]
fn plan_checkpoint_rewind(
    current_message_count: usize,
    target_message_count: usize,
    checkpoint_label: String,
    scope: RestoreScope,
    checkpoints_after_target: usize,
) -> RewindReport {
    core_plan_checkpoint_rewind(
        current_message_count,
        target_message_count,
        checkpoint_label,
        scope,
        checkpoints_after_target,
    )
}

#[tauri::command]
fn parse_execution_plan(markdown: String, fallback_title: Option<String>) -> ExecutionPlan {
    core_parse_plan_markdown(&markdown, fallback_title.as_deref().unwrap_or("Implementation Plan"))
}

#[tauri::command]
fn compute_artifact_diff(original: String, proposed: String) -> ArtifactDiff {
    compute_line_diff(&original, &proposed)
}

#[tauri::command]
fn apply_artifact_diff_hunks(
    original: String,
    proposed: String,
    decisions: Vec<HunkDecision>,
) -> String {
    apply_hunk_decisions(&original, &proposed, &decisions)
}

#[tauri::command]
fn plan_subagent_batch(
    goal: String,
    project_name: Option<String>,
    roles: Vec<SubAgentRole>,
) -> Vec<SubAgentTask> {
    plan_subagent_tasks(&goal, project_name.as_deref().unwrap_or("super-forge"), &roles)
}

#[tauri::command]
fn list_default_skills() -> Vec<SkillDefinition> {
    SkillRegistry::default_seeded().list().to_vec()
}

#[tauri::command]
fn expand_skill_command(input: String) -> Option<SkillExpansion> {
    SkillRegistry::default_seeded().expand_input(&input)
}

/// Resolves conversation branch inspection, forking, and sibling switching via `sf_core::session`.
#[tauri::command]
fn resolve_conversation_branch(
    nodes: Vec<MessageNode>,
    active_head: Option<String>,
    action: Option<BranchAction>,
    node_id: Option<String>,
) -> Result<BranchView, String> {
    let parse = |raw: Option<String>| -> Result<Option<uuid::Uuid>, String> {
        raw.map(|v| v.parse::<uuid::Uuid>().map_err(|e| e.to_string()))
            .transpose()
    };
    let mut session =
        session_from_nodes(nodes, parse(active_head)?).map_err(|e| e.to_string())?;
    session
        .apply_branch_action(action.unwrap_or_default(), parse(node_id)?)
        .map_err(|e| e.to_string())?;
    Ok(session.branch_view())
}

/// Side-by-side multi-model comparison (2-4 unique models) with latency/token telemetry.
#[tauri::command]
fn compare_models(
    prompt: String,
    model_ids: Vec<String>,
    reasoning_effort: Option<ReasoningEffort>,
) -> Result<ModelComparisonReport, String> {
    run_simulated_comparison(
        &prompt,
        &model_ids,
        reasoning_effort.unwrap_or(ReasoningEffort::Medium),
        ComparisonSimOptions::default(),
    )
    .map_err(|e| e.to_string())
}

/// Live context window budget (startup rules & memory vs user/assistant turns).
#[tauri::command]
fn compute_context_budget(request: ContextBudgetRequest) -> Result<ContextBudget, String> {
    core_compute_context_budget(&request).map_err(|e| e.to_string())
}

/// Deterministic on-demand context compaction (/compact) keeping recent messages verbatim.
#[tauri::command]
fn compact_conversation_context(request: CompactionRequest) -> Result<CompactionResult, String> {
    compact_context(&request).map_err(|e| e.to_string())
}

/// Cross-chat transcript search returning per-message hits with snippets.
#[tauri::command]
fn search_chat_transcripts(
    request: TranscriptSearchRequest,
) -> Result<TranscriptSearchResult, String> {
    search_transcripts(&request).map_err(|e| e.to_string())
}

/// Portable Markdown / JSON transcript export of the active branch or all branches.
#[tauri::command]
fn export_chat_transcript(request: TranscriptExportRequest) -> Result<TranscriptExport, String> {
    export_transcript(&request).map_err(|e| e.to_string())
}

/// Decision-Model command safety review returning structured risk level, categories, and policy action.
#[tauri::command]
fn review_command(
    command: String,
    working_dir: Option<String>,
    policy_mode: Option<CommandExecutionPolicy>,
) -> Result<CommandSafetyAssessment, String> {
    if command.trim().is_empty() {
        return Err("command cannot be empty".into());
    }
    let cwd = working_dir
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| {
            std::env::current_dir()
                .map(|p| p.display().to_string())
                .unwrap_or_else(|_| ".".into())
        });
    Ok(assess_command_safety(
        &command,
        &cwd,
        policy_mode.unwrap_or_default(),
    ))
}

/// Strictly sandboxed command runner enforcing Confirm-All / Auto-Review and hard blocks.
#[tauri::command]
fn run_sandboxed_command(
    command: String,
    working_dir: Option<String>,
    policy_mode: Option<CommandExecutionPolicy>,
    user_approved: Option<bool>,
    denied_by_user: Option<bool>,
) -> Result<CommandAuditEntry, String> {
    if command.trim().is_empty() {
        return Err("command cannot be empty".into());
    }
    let cwd = working_dir
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| {
            std::env::current_dir()
                .map(|p| p.display().to_string())
                .unwrap_or_else(|_| ".".into())
        });
    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    Ok(run_sandboxed_command_simulated(
        &command,
        &cwd,
        policy_mode.unwrap_or_default(),
        user_approved.unwrap_or(false),
        denied_by_user.unwrap_or(false),
        now_ms,
    ))
}


#[tauri::command]
fn list_prompt_queue(
    state: tauri::State<'_, Mutex<PromptQueue>>,
    session_id: String,
) -> PromptQueueSnapshot {
    state.lock().unwrap().list(&session_id)
}

#[tauri::command]
fn enqueue_prompt(
    state: tauri::State<'_, Mutex<PromptQueue>>,
    session_id: String,
    content: String,
    attached_files: Option<Vec<String>>,
    plan_mode: Option<bool>,
) -> Result<PromptQueueSnapshot, String> {
    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let mut guard = state.lock().unwrap();
    guard
        .enqueue(
            &session_id,
            &content,
            attached_files.unwrap_or_default(),
            plan_mode.unwrap_or(false),
            now_ms,
        )
        .map_err(|e| e.to_string())?;
    Ok(guard.list(&session_id))
}

#[tauri::command]
fn update_queued_prompt(
    state: tauri::State<'_, Mutex<PromptQueue>>,
    session_id: String,
    item_id: String,
    content: Option<String>,
    delta: Option<isize>,
) -> Result<PromptQueueSnapshot, String> {
    let mut guard = state.lock().unwrap();
    if let Some(c) = content {
        guard
            .update(&session_id, &item_id, &c)
            .map_err(|e| e.to_string())?;
    }
    if let Some(d) = delta {
        guard
            .move_item(&session_id, &item_id, d)
            .map_err(|e| e.to_string())?;
    }
    Ok(guard.list(&session_id))
}

#[tauri::command]
fn remove_queued_prompt(
    state: tauri::State<'_, Mutex<PromptQueue>>,
    session_id: String,
    item_id: String,
) -> Result<PromptQueueSnapshot, String> {
    let mut guard = state.lock().unwrap();
    guard
        .remove(&session_id, &item_id)
        .map_err(|e| e.to_string())?;
    Ok(guard.list(&session_id))
}

#[tauri::command]
fn dequeue_next_prompt(
    state: tauri::State<'_, Mutex<PromptQueue>>,
    session_id: String,
) -> (Option<QueuedPrompt>, PromptQueueSnapshot) {
    let mut guard = state.lock().unwrap();
    let item = guard.dequeue_next(&session_id);
    let snap = guard.list(&session_id);
    (item, snap)
}

#[tauri::command]
fn take_queued_prompt(
    state: tauri::State<'_, Mutex<PromptQueue>>,
    session_id: String,
    item_id: String,
) -> Result<(QueuedPrompt, PromptQueueSnapshot), String> {
    let mut guard = state.lock().unwrap();
    let item = guard
        .take_item(&session_id, &item_id)
        .map_err(|e| e.to_string())?;
    let snap = guard.list(&session_id);
    Ok((item, snap))
}

#[tauri::command]
fn pop_latest_queued_prompt(
    state: tauri::State<'_, Mutex<PromptQueue>>,
    session_id: String,
) -> (Option<QueuedPrompt>, PromptQueueSnapshot) {
    let mut guard = state.lock().unwrap();
    let item = guard.pop_latest(&session_id);
    let snap = guard.list(&session_id);
    (item, snap)
}

#[tauri::command]
fn set_prompt_queue_paused(
    state: tauri::State<'_, Mutex<PromptQueue>>,
    session_id: String,
    paused: bool,
) -> PromptQueueSnapshot {
    state.lock().unwrap().set_paused(&session_id, paused)
}

#[tauri::command]
fn clear_prompt_queue(
    state: tauri::State<'_, Mutex<PromptQueue>>,
    session_id: String,
) -> PromptQueueSnapshot {
    let mut guard = state.lock().unwrap();
    guard.clear(&session_id);
    guard.list(&session_id)
}


#[tauri::command]
fn get_usage_summary(
    state: tauri::State<'_, Mutex<UsageLedger>>,
    session_id: Option<String>,
) -> UsageSummary {
    state.lock().unwrap().summarize(session_id.as_deref())
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn record_usage_event(
    state: tauri::State<'_, Mutex<UsageLedger>>,
    session_id: String,
    model_id: String,
    source: Option<UsageSource>,
    prompt_tokens: usize,
    completion_tokens: usize,
    latency_ms: Option<u64>,
) -> Result<UsageSummary, String> {
    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let mut guard = state.lock().unwrap();
    guard
        .record(RecordUsageInput {
            session_id: session_id.clone(),
            model_id,
            source: source.unwrap_or(UsageSource::Chat),
            prompt_tokens,
            completion_tokens,
            latency_ms: latency_ms.unwrap_or(0),
            timestamp_ms: now_ms,
        })
        .map_err(|e| e.to_string())?;
    Ok(guard.summarize(Some(&session_id)))
}

#[tauri::command]
fn update_usage_budget(
    state: tauri::State<'_, Mutex<UsageLedger>>,
    daily_budget_usd: f64,
    warn_at_percent: u8,
) -> Result<UsageSummary, String> {
    let mut guard = state.lock().unwrap();
    guard
        .set_budget(daily_budget_usd, warn_at_percent)
        .map_err(|e| e.to_string())?;
    Ok(guard.summarize(None))
}

#[tauri::command]
fn update_usage_workflow_cap(
    state: tauri::State<'_, Mutex<UsageLedger>>,
    source: UsageSource,
    cap_usd: Option<f64>,
) -> Result<UsageSummary, String> {
    let mut guard = state.lock().unwrap();
    guard
        .set_workflow_cap(source, cap_usd)
        .map_err(|e| e.to_string())?;
    Ok(guard.summarize(None))
}

#[tauri::command]
fn clear_usage_ledger(
    state: tauri::State<'_, Mutex<UsageLedger>>,
    session_id: Option<String>,
) -> UsageSummary {
    let mut guard = state.lock().unwrap();
    guard.clear(session_id.as_deref());
    guard.summarize(session_id.as_deref())
}

#[tauri::command]
fn export_usage_csv(
    state: tauri::State<'_, Mutex<UsageLedger>>,
    session_id: Option<String>,
) -> String {
    state.lock().unwrap().export_csv(session_id.as_deref())
}

#[tauri::command]
fn run_cross_model_review(
    request: CrossModelReviewRequest,
) -> Result<CrossModelReviewReport, String> {
    core_run_cross_model_review(&request).map_err(|e| e.to_string())
}

#[tauri::command]
fn build_context_handoff(request: HandoffPackRequest) -> Result<HandoffPackResult, String> {
    core_build_handoff_pack(&request).map_err(|e| e.to_string())
}

#[derive(serde::Serialize)]
struct TauriHooksList {
    hooks: Vec<HookDefinition>,
    audit_findings: Vec<HookAuditFinding>,
}

#[tauri::command]
fn list_hooks(state: tauri::State<'_, Mutex<HookRegistry>>) -> TauriHooksList {
    let guard = state.lock().unwrap();
    TauriHooksList {
        hooks: guard.list(),
        audit_findings: guard.audit_all(),
    }
}

#[tauri::command]
fn create_hook(
    state: tauri::State<'_, Mutex<HookRegistry>>,
    input: CreateHookInput,
) -> Result<HookDefinition, String> {
    state.lock().unwrap().create(input).map_err(|e| e.to_string())
}

#[tauri::command]
fn update_hook(
    state: tauri::State<'_, Mutex<HookRegistry>>,
    id: String,
    patch: UpdateHookInput,
) -> Result<HookDefinition, String> {
    state.lock().unwrap().update(&id, patch).map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_hook(
    state: tauri::State<'_, Mutex<HookRegistry>>,
    id: String,
) -> Result<(), String> {
    state.lock().unwrap().delete(&id).map_err(|e| e.to_string())
}

#[tauri::command]
fn evaluate_hooks(
    state: tauri::State<'_, Mutex<HookRegistry>>,
    request: HookEvaluationRequest,
) -> HookEvaluationResult {
    state.lock().unwrap().evaluate(&request)
}

#[tauri::command]
fn export_hooks_json(state: tauri::State<'_, Mutex<HookRegistry>>) -> HookExport {
    state.lock().unwrap().export_json()
}

#[tauri::command]
fn list_mcp_plugins(state: tauri::State<'_, Mutex<Vec<McpPlugin>>>) -> Vec<McpPlugin> {
    state.lock().unwrap().clone()
}

#[tauri::command]
fn toggle_mcp_plugin(
    state: tauri::State<'_, Mutex<Vec<McpPlugin>>>,
    id: String,
    enabled: Option<bool>,
) -> Result<McpPlugin, String> {
    let mut guard = state.lock().unwrap();
    let Some(plugin) = guard.iter_mut().find(|p| p.id == id) else {
        return Err(format!("MCP plugin not found: {id}"));
    };
    plugin.enabled = enabled.unwrap_or(!plugin.enabled);
    Ok(plugin.clone())
}

#[tauri::command]
fn list_rag_documents(
    state: tauri::State<'_, Mutex<RagStore>>,
    project_id: Option<String>,
) -> Vec<RagDocument> {
    state.lock().unwrap().list_documents(project_id.as_deref())
}

#[tauri::command]
fn add_rag_document(
    state: tauri::State<'_, Mutex<RagStore>>,
    input: AddRagDocumentInput,
) -> Result<RagDocument, String> {
    state.lock().unwrap().add_document(input).map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_rag_document(
    state: tauri::State<'_, Mutex<RagStore>>,
    id: String,
) -> Result<RagDocument, String> {
    state.lock().unwrap().delete_document(&id).map_err(|e| e.to_string())
}

#[tauri::command]
fn toggle_rag_document(
    state: tauri::State<'_, Mutex<RagStore>>,
    id: String,
    enabled: Option<bool>,
) -> Result<RagDocument, String> {
    state.lock().unwrap().toggle_document(&id, enabled).map_err(|e| e.to_string())
}

#[tauri::command]
fn query_rag_documents(
    state: tauri::State<'_, Mutex<RagStore>>,
    request: RagQueryRequest,
) -> RagQueryResult {
    state.lock().unwrap().query(&request)
}

#[tauri::command]
fn build_rag_context(
    state: tauri::State<'_, Mutex<RagStore>>,
    request: RagContextRequest,
) -> RagContextBlock {
    state.lock().unwrap().build_context(&request)
}

#[tauri::command]
fn export_rag_documents(
    state: tauri::State<'_, Mutex<RagStore>>,
    format: Option<String>,
) -> RagExport {
    let guard = state.lock().unwrap();
    if format.as_deref() == Some("markdown") {
        guard.export_markdown()
    } else {
        guard.export_json()
    }
}
#[tauri::command]
fn search_workspace_files(
    state: tauri::State<'_, WorkspaceIndex>,
    query: Option<String>,
    limit: Option<usize>,
) -> Vec<WorkspaceFileSummary> {
    state.search(query.as_deref().unwrap_or(""), limit.unwrap_or(0))
}

#[tauri::command]
fn resolve_workspace_context(
    state: tauri::State<'_, WorkspaceIndex>,
    request: ResolveContextRequest,
) -> ResolvedContextBlock {
    state.resolve(&request)
}


fn effective_research_sources(
    sources: &[sf_core::research::ResearchSourceKind],
    temporary_chat: bool,
) -> Vec<sf_core::research::ResearchSourceKind> {
    use sf_core::research::ResearchSourceKind;
    let base: Vec<ResearchSourceKind> = if sources.is_empty() {
        ResearchSourceKind::ALL.to_vec()
    } else {
        sources.to_vec()
    };
    let mut out: Vec<ResearchSourceKind> = Vec::new();
    for s in base {
        if temporary_chat && s.is_persistent() {
            continue;
        }
        if !out.contains(&s) {
            out.push(s);
        }
    }
    out
}

#[tauri::command]
fn plan_deep_research(
    request: sf_core::research::ResearchPlanRequest,
) -> Result<sf_core::research::ResearchPlan, String> {
    let sources = effective_research_sources(&request.sources, request.temporary_chat);
    if sources.is_empty() {
        return Err(
            "Temporary chats suppress Knowledge Base and Agent Memory; select Workspace Files or Active Session".into(),
        );
    }
    let mut plan = sf_core::research::plan_research(&request.topic, &sources)?;
    plan.sources = sources;
    Ok(plan)
}

#[tauri::command]
fn run_deep_research(
    rag: tauri::State<'_, Mutex<RagStore>>,
    workspace: tauri::State<'_, WorkspaceIndex>,
    ledger: tauri::State<'_, Mutex<UsageLedger>>,
    request: sf_core::research::ResearchRunRequest,
) -> Result<sf_core::research::ResearchReport, String> {
    use sf_core::research::{ResearchCorpus, ResearchSourceKind};
    let mut plan = request.plan.ok_or_else(|| "Missing research plan".to_string())?;
    plan.sources = effective_research_sources(&plan.sources, request.temporary_chat);
    if plan.sources.is_empty() {
        return Err(
            "Temporary chats suppress Knowledge Base and Agent Memory; select Workspace Files or Active Session".into(),
        );
    }

    let mut corpus = ResearchCorpus::default();
    if plan.sources.contains(&ResearchSourceKind::WorkspaceFiles) {
        for f in workspace.files() {
            let chunks = sf_core::chunk_document(&f.path, &f.path, &f.content);
            let single = chunks.len() == 1;
            for chunk in chunks {
                let label = if single {
                    f.path.clone()
                } else {
                    format!("{}#c{}", f.path, chunk.chunk_index)
                };
                corpus.push(ResearchSourceKind::WorkspaceFiles, label, chunk.text);
            }
        }
    }
    if plan.sources.contains(&ResearchSourceKind::KnowledgeBase) {
        let store = rag.lock().unwrap();
        for doc in store.list_documents(None) {
            if !doc.enabled {
                continue;
            }
            for chunk in store.get_chunks(&doc.id) {
                corpus.push(
                    ResearchSourceKind::KnowledgeBase,
                    format!("{} {}", doc.title, chunk.citation_id),
                    chunk.text,
                );
            }
        }
    }
    if plan.sources.contains(&ResearchSourceKind::AgentMemory) {
        let memories = request
            .memory_entries
            .unwrap_or_else(|| MemoryStore::with_defaults().entries().to_vec());
        for m in memories.into_iter().filter(|m| m.enabled) {
            corpus.push(
                ResearchSourceKind::AgentMemory,
                format!("Memory: {}", m.title),
                m.content,
            );
        }
    }
    if plan.sources.contains(&ResearchSourceKind::ActiveSession) {
        for (i, msg) in request.session_messages.iter().enumerate() {
            let role = if msg.role.trim().is_empty() {
                "message".to_string()
            } else {
                msg.role.trim().to_string()
            };
            corpus.push(
                ResearchSourceKind::ActiveSession,
                format!("Active session · {role} #{}", i + 1),
                msg.content.clone(),
            );
        }
    }

    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let report = sf_core::research::execute_research(&plan, &corpus, now_ms)?;
    let completion_tokens = report
        .sections
        .iter()
        .map(|s| sf_core::research::estimate_research_tokens(&s.findings))
        .sum::<usize>();
    if let Ok(mut guard) = ledger.lock() {
        let _ = guard.record(RecordUsageInput {
            session_id: "deep-research".into(),
            model_id: "sf-local-research".into(),
            source: UsageSource::DeepResearch,
            prompt_tokens: plan.estimated_tokens,
            completion_tokens,
            latency_ms: 0,
            timestamp_ms: now_ms,
        });
    }
    Ok(report)
}

fn main() {
    tauri::Builder::default()
        .manage(Mutex::new(PromptQueue::new()))
        .manage(Mutex::new(UsageLedger::new()))
        .manage(Mutex::new(HookRegistry::with_defaults()))
        .manage(Mutex::new(default_mcp_plugins()))
        .manage(Mutex::new(RagStore::with_defaults()))
        .manage(WorkspaceIndex::with_defaults())
        .manage(Mutex::new(LiveMultimodalStore::new()))
        .setup(|app| {
            let models_dir = app.path().app_data_dir()?.join("models");
            app.manage(DownloadManager::new(models_dir));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_hardware_profile,
            get_model_catalog,
            recommend_models,
            list_model_downloads,
            start_model_download,
            pause_model_download,
            check_capability,
            clean_dictation_pass_a,
            clean_dictation_with_style,
            get_default_routines,
            check_routine_safety,
            resolve_reasoning_effort,
            resolve_token_budget,
            plan_checkpoint_rewind,
            parse_execution_plan,
            compute_artifact_diff,
            apply_artifact_diff_hunks,
            plan_subagent_batch,
            list_default_skills,
            expand_skill_command,
            resolve_conversation_branch,
            compare_models,
            compute_context_budget,
            run_cross_model_review,
            compact_conversation_context,
            review_command,
            run_sandboxed_command,
            list_prompt_queue,
            enqueue_prompt,
            update_queued_prompt,
            remove_queued_prompt,
            dequeue_next_prompt,
            take_queued_prompt,
            pop_latest_queued_prompt,
            set_prompt_queue_paused,
            clear_prompt_queue,
            get_usage_summary,
            record_usage_event,
            update_usage_budget,
            update_usage_workflow_cap,
            clear_usage_ledger,
            export_usage_csv,
            search_chat_transcripts,
            export_chat_transcript,
            build_memory_context,
            export_memories_markdown,
            build_context_handoff,
            list_hooks,
            create_hook,
            update_hook,
            delete_hook,
            evaluate_hooks,
            export_hooks_json,
            list_mcp_plugins,
            toggle_mcp_plugin,
            list_rag_documents,
            add_rag_document,
            delete_rag_document,
            toggle_rag_document,
            query_rag_documents,
            build_rag_context,
            export_rag_documents,
            search_workspace_files,
            resolve_workspace_context,
            plan_deep_research,
            run_deep_research,
            git_workflow_snapshot,
            git_file_diff,
            git_draft_commit,
            git_draft_pr,
            live_list_sessions,
            live_create_session,
            live_update_state,
            live_submit_input,
            live_session_summary,
            modeling3d_list_presets,
            modeling3d_load_preset,
            modeling3d_build_scene,
            modeling3d_export_scene,
            audio_overview_generate,
            audio_overview_ask,
            audio_overview_export
        ])
        .run(tauri::generate_context!())
        .expect("error while running Super Forge Tauri application");
}

// Local-first Git & PR Workflow Workbench (/git)
#[tauri::command]
fn git_workflow_snapshot(path: Option<String>) -> sf_core::git_workflow::GitWorkflowSnapshot {
    sf_core::git_workflow::inspect_git_workflow(path.as_deref())
}

#[tauri::command]
fn git_file_diff(path: Option<String>, file: String) -> sf_core::git_workflow::GitFileDiff {
    sf_core::git_workflow::git_file_diff(path.as_deref(), &file)
}

#[tauri::command]
fn git_draft_commit(path: Option<String>) -> sf_core::git_workflow::GitCommitDraft {
    sf_core::git_workflow::draft_git_commit(path.as_deref())
}

#[tauri::command]
fn git_draft_pr(path: Option<String>) -> sf_core::git_workflow::GitPrDraft {
    sf_core::git_workflow::draft_git_pr(path.as_deref())
}

// Live Multimodal Mode (/live)
#[derive(serde::Serialize)]
struct LiveTurnResponse {
    session: LiveSession,
    turn: LiveTurn,
}

fn live_now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[tauri::command]
fn live_list_sessions(
    store: tauri::State<'_, Mutex<LiveMultimodalStore>>,
) -> Result<Vec<LiveSession>, String> {
    let guard = store.lock().map_err(|_| "live store lock poisoned".to_string())?;
    Ok(guard.list_sessions())
}

#[tauri::command]
fn live_create_session(
    model_id: String,
    channels: Option<LiveChannelConfig>,
    store: tauri::State<'_, Mutex<LiveMultimodalStore>>,
) -> Result<LiveSession, String> {
    let mut guard = store.lock().map_err(|_| "live store lock poisoned".to_string())?;
    guard
        .create_session(&model_id, channels, live_now_ms())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn live_update_state(
    id: String,
    state: Option<LiveSessionState>,
    toggle_channel: Option<LiveChannel>,
    channel_enabled: Option<bool>,
    mute_all: Option<bool>,
    store: tauri::State<'_, Mutex<LiveMultimodalStore>>,
) -> Result<LiveSession, String> {
    let mut guard = store.lock().map_err(|_| "live store lock poisoned".to_string())?;
    let now = live_now_ms();
    if mute_all.unwrap_or(false) {
        return guard.mute_all_kill_switch(&id, now).map_err(|e| e.to_string());
    }
    let mut latest: Option<LiveSession> = None;
    if let Some(ch) = toggle_channel {
        latest = Some(
            guard
                .toggle_channel(&id, ch, channel_enabled.unwrap_or(true), now)
                .map_err(|e| e.to_string())?,
        );
    }
    if let Some(next) = state {
        latest = Some(guard.set_state(&id, next, now).map_err(|e| e.to_string())?);
    }
    match latest {
        Some(s) => Ok(s),
        None => guard.get_session(&id).map_err(|e| e.to_string()),
    }
}

#[tauri::command]
fn live_submit_input(
    id: String,
    kind: LiveInputKind,
    label: Option<String>,
    prompt: String,
    store: tauri::State<'_, Mutex<LiveMultimodalStore>>,
) -> Result<LiveTurnResponse, String> {
    let mut guard = store.lock().map_err(|_| "live store lock poisoned".to_string())?;
    let (session, turn) = guard
        .submit_input(&id, kind, label.as_deref(), &prompt, live_now_ms())
        .map_err(|e| e.to_string())?;
    Ok(LiveTurnResponse { session, turn })
}

#[tauri::command]
fn live_session_summary(
    id: String,
    store: tauri::State<'_, Mutex<LiveMultimodalStore>>,
) -> Result<LiveSessionSummary, String> {
    let guard = store.lock().map_err(|_| "live store lock poisoned".to_string())?;
    guard.export_session_summary(&id).map_err(|e| e.to_string())
}

// Local-First 3D Modeling Workbench (/3d)
#[tauri::command]
fn modeling3d_list_presets() -> Vec<sf_core::ModelPresetSummary> {
    sf_core::list_preset_summaries()
}

#[tauri::command]
fn modeling3d_load_preset(preset_id: String) -> Result<sf_core::BuiltModelResponse, String> {
    sf_core::load_preset_scene(&preset_id)
        .and_then(|scene| sf_core::build_scene_mesh(&scene))
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn modeling3d_build_scene(scene: sf_core::ModelScene) -> Result<sf_core::BuiltModelResponse, String> {
    sf_core::build_scene_mesh(&scene).map_err(|e| e.to_string())
}

#[tauri::command]
fn modeling3d_export_scene(
    scene: sf_core::ModelScene,
    format: sf_core::ModelExportFormat,
) -> Result<sf_core::ModelExportResult, String> {
    sf_core::export_scene_model(&scene, format).map_err(|e| e.to_string())
}


// Local-First Audio Overview Studio (/audio)
#[tauri::command]
fn audio_overview_generate(
    state: tauri::State<'_, Mutex<UsageLedger>>,
    request: sf_core::AudioOverviewRequest,
) -> Result<sf_core::AudioOverview, String> {
    let overview = sf_core::generate_audio_overview(&request).map_err(|e| e.to_string())?;
    let prompt_tokens: usize = request
        .sources
        .iter()
        .map(|s| s.content.chars().count().div_ceil(4))
        .sum();
    let completion_tokens: usize = overview
        .turns
        .iter()
        .map(|t| t.text.chars().count().div_ceil(4))
        .sum();
    if let Ok(mut ledger) = state.lock() {
        let _ = ledger.record(RecordUsageInput {
            session_id: "audio-studio".into(),
            model_id: "super-forge-local-audio".into(),
            source: UsageSource::AudioOverview,
            prompt_tokens,
            completion_tokens,
            latency_ms: 42,
            timestamp_ms: 0,
        });
    }
    Ok(overview)
}

#[tauri::command]
fn audio_overview_ask(
    request: sf_core::AudioQaRequest,
) -> Result<sf_core::AudioOverview, String> {
    sf_core::ask_audio_hosts(&request).map_err(|e| e.to_string())
}

#[tauri::command]
fn audio_overview_export(
    overview: sf_core::AudioOverview,
    format: sf_core::AudioExportFormat,
) -> sf_core::AudioExportResult {
    sf_core::export_audio_overview(&overview, format)
}
