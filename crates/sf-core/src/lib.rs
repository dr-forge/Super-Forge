pub mod audio_overview;
pub mod compare;
pub mod context;
pub mod diff;
pub mod gating;
pub mod git_workflow;
pub mod hooks;
pub mod live_multimodal;
pub mod modeling_3d;
pub mod rag;
pub mod research;
pub mod plan;
pub mod queue;
pub mod review;
pub mod routines;
pub mod rules;
pub mod session;
pub mod skills;
pub mod slots;
pub mod subagents;
pub mod memory;
pub mod transcript;
pub mod usage;
pub mod workspace_context;

pub use compare::{
    build_comparison_report, estimate_token_count, run_simulated_comparison,
    simulate_comparison_candidate, validate_comparison_models, ComparisonError,
    ComparisonSimOptions, ModelComparisonCandidate, ModelComparisonReport, COMPARISON_MAX_MODELS,
    COMPARISON_MIN_MODELS,
};
pub use diff::{
    apply_hunk_decisions, compute_line_diff, ArtifactDiff, DiffHunk, DiffLine, DiffLineKind,
    HunkDecision,
};
pub use gating::{CapabilityGate, FeatureKind, GatingDecision, SlotKind};
pub use plan::{
    format_plan_execution_prompt, parse_plan_markdown, ExecutionPlan, PlanStatus, PlanStep,
    PLAN_MODE_SYSTEM_DIRECTIVE,
};
pub use routines::{
    evaluate_routine_prompt_safety, RoutineArtifact, RoutineCadence, RoutineError,
    RoutineRegistry, RoutineRun, RoutineRunStatus, RoutineSafetyPolicy, ScheduledRoutine,
};
pub use rules::{default_mcp_plugins, McpPlugin, WorkspaceRules};
pub use session::{
    context_messages, session_from_nodes, BranchAction, BranchFork, BranchView, ContextMessage,
    SiblingBranch,
    plan_checkpoint_rewind, ChatSession, Checkpoint, CheckpointKind, MessageNode, RestoreScope,
    RewindReport, Role, SessionError, REWIND_EXTERNAL_SCOPE_NOTE,
};
pub use skills::{
    expand_skill_template, normalize_skill_command, SkillDefinition, SkillError, SkillExpansion,
    SkillRegistry, SkillScope, RESERVED_SLASH_COMMANDS,
};
pub use slots::{
    effective_max_output_tokens, DefaultChatSlot, ModelRef, ModelSlotsConfig,
    PersistentModeConfig, ProviderKind, ReasoningEffort, ReasoningEffortSetting, SpeechModelRef,
    DEFAULT_MAX_OUTPUT_TOKENS, PERSISTENT_MODE_DEFAULT_MAX_CONTINUATIONS,
    PERSISTENT_MODE_SYSTEM_DIRECTIVE, PERSISTENT_MODE_TOKEN_MULTIPLIER,
};
pub use subagents::{
    build_subagent_batch_report, plan_subagent_tasks, SubAgentBatchReport, SubAgentRole,
    SubAgentRunResult, SubAgentStatus, SubAgentTask,
};
pub use context::{
    build_handoff_pack, compact_context, compute_context_budget, CompactionRequest,
    CompactionResult, ContextBudget, ContextBudgetRequest, ContextBudgetStatus, ContextError,
    ContextTurn, HandoffPackRequest, HandoffPackResult, DEFAULT_HANDOFF_MAX_TOKENS,
    DEFAULT_KEEP_RECENT_MESSAGES,
};

pub use queue::{
    PromptQueue, PromptQueueSnapshot, QueueError, QueuedPrompt, MAX_QUEUED_PROMPTS,
};

pub use usage::{
    estimate_cost_usd, pricing_for_model, BudgetStatus, ModelPricing, ModelUsageBreakdown,
    RecordUsageInput, SourceUsageBreakdown, UsageBudgetConfig, UsageError, UsageEvent,
    UsageLedger, UsageSource, UsageSummary, DEFAULT_BUDGET_WARN_PERCENT, DEFAULT_DAILY_BUDGET_USD,
};

pub use transcript::{
    export_transcript, search_transcripts, TranscriptError, TranscriptExport,
    TranscriptExportFormat, TranscriptExportRequest, TranscriptExportScope, TranscriptMessage,
    TranscriptSearchHit, TranscriptSearchRequest, TranscriptSearchResult, TranscriptSession,
};

pub use memory::{
    CreateMemoryInput, MemoryContextBlock, MemoryEntry, MemoryError, MemoryExport, MemoryFilter,
    MemoryKind, MemoryScope, MemoryStore, UpdateMemoryInput, DEFAULT_CONTEXT_MAX_CHARS,
    MAX_MEMORY_CONTENT_CHARS, MAX_MEMORY_ENTRIES, MAX_MEMORY_TITLE_CHARS,
};

pub use review::{
    run_cross_model_review, CrossModelReviewReport, CrossModelReviewRequest, ReviewError,
    ReviewFinding, ReviewMode, ReviewSeverity, ReviewVerdict, MAX_REVIEW_CONTENT_CHARS,
};

pub use rag::{
    chunk_document, estimate_rag_tokens, tokenize_rag_text, AddRagDocumentInput, RagChunk,
    RagCitationHit, RagContextBlock, RagContextRequest, RagDocument, RagError, RagExport,
    RagQueryRequest, RagQueryResult, RagScope, RagStore, DEFAULT_RAG_CONTEXT_MAX_TOKENS,
    DEFAULT_RAG_TOP_K, MAX_RAG_CONTENT_CHARS, MAX_RAG_DOCUMENTS, MAX_RAG_TITLE_CHARS,
};
pub use hooks::{
    audit_hook, glob_match, CreateHookInput, HookAction, HookAuditFinding, HookAuditSeverity,
    HookDefinition, HookError, HookEvalDecision, HookEvaluationRequest, HookEvaluationResult,
    HookEvent, HookExport, HookFailMode, HookMatchKind, HookMatchTrace, HookRegistry,
    UpdateHookInput, MAX_HOOKS, MAX_HOOK_MESSAGE_CHARS, MAX_HOOK_NAME_CHARS,
    MAX_HOOK_PATTERN_CHARS,
};
pub use workspace_context::{
    estimate_context_tokens, normalize_mention_path, ContextAttachMode, ResolveContextRequest,
    ResolvedContextBlock, ResolvedContextItem, ResolvedContextStatus, WorkspaceEntryKind,
    WorkspaceFileEntry, WorkspaceFileSummary, WorkspaceIndex, DEFAULT_WORKSPACE_CONTEXT_BUDGET,
    MAX_WORKSPACE_CONTEXT_BUDGET, MAX_WORKSPACE_SEARCH_RESULTS,
};

pub use git_workflow::{
    build_commit_draft, build_pr_draft, classify_reading_order, detect_debug_marker, detect_secret,
    draft_git_commit, draft_git_pr, git_file_diff, inspect_git_workflow, parse_unified_diff,
    GitBranchInfo, GitChangedFile, GitCommitDraft, GitDiffHunk, GitDiffLine, GitDiffLineKind,
    GitFileDiff, GitPrDraft, GitPreflightFinding, GitPreflightSeverity, GitReadingOrder,
    GitWorkflowSnapshot, LARGE_FILE_WARN_BYTES, MAX_DIFF_LINES_PER_FILE,
};

pub use live_multimodal::{
    LiveChannel, LiveChannelConfig, LiveInputKind, LiveMultimodalError, LiveMultimodalStore,
    LiveSession, LiveSessionState, LiveSessionSummary, LiveTurn,
};

pub use modeling_3d::{
    build_scene_mesh, builtin_presets, export_scene_model, list_preset_summaries,
    load_preset_scene, BoundingBox, BuiltModelResponse, MeshTelemetry, ModelExportFormat,
    ModelExportResult, ModelPart, ModelPartParams, ModelPresetSummary, ModelScene,
    Modeling3dError, PrimitiveKind, TriangleMesh, Vec3, MAX_GEAR_TEETH, MAX_SCENE_PARTS,
    MAX_SEGMENTS, MIN_GEAR_TEETH, MIN_SEGMENTS,
};

pub use audio_overview::{
    ask_audio_hosts, export_audio_overview, generate_audio_overview, AudioExportFormat,
    AudioExportResult, AudioOverview, AudioOverviewError, AudioOverviewFormat,
    AudioOverviewRequest, AudioOverviewStyle, AudioQaExchange, AudioQaRequest, AudioSourceInput,
    AudioSpeaker, AudioTurn, MAX_AUDIO_SOURCES, MAX_QUESTION_CHARS, MAX_SOURCE_CONTENT_CHARS,
};
