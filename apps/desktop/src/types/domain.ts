export type ThemeMode = "dark" | "light";
export type WorkspaceMode = "chat" | "code";
export type ActiveView = "chat" | "projects" | "artifacts" | "scheduled" | "skills" | "plugins";
export type ReasoningEffort = "low" | "medium" | "high" | "extra_high";
export type ReasoningEffortSetting = "auto" | ReasoningEffort;

export const REASONING_EFFORT_LABELS: Record<ReasoningEffortSetting, string> = {
  auto: "Auto",
  low: "Low",
  medium: "Medium",
  high: "High",
  extra_high: "Extra High",
};

export const BASE_MAX_OUTPUT_TOKENS: Record<ReasoningEffort, number> = {
  low: 2048,
  medium: 4096,
  high: 8192,
  extra_high: 16384,
};

export const DEFAULT_BASE_MAX_OUTPUT_TOKENS = 4096;
export const DEFAULT_CONTEXT_WINDOW_TOKENS = 128000;

export function effectiveMaxOutputTokens(
  effort: ReasoningEffortSetting,
  persistentMode: boolean
): number {
  const base =
    effort === "auto"
      ? DEFAULT_BASE_MAX_OUTPUT_TOKENS
      : BASE_MAX_OUTPUT_TOKENS[effort];
  return persistentMode ? base * 2 : base;
}
export type CatalogSlot = "chat" | "decision" | "stt" | "tts" | "multimodal";
export type PreferencePriority = "balanced" | "speed" | "quality" | "low_memory";
export type DictationStyle = "Polished" | "Casual" | "Formal" | "Verbatim";
export type SettingsTab = "models" | "appearance" | "rules" | "mcp" | "dictation";

export type FeatureKind =
  | "chat"
  | "auto_delegate"
  | "auto_mode_command_review"
  | "voice_dictation"
  | "voice_tts"
  | "live_multimodal";

export interface ModelRef {
  id: string;
  displayName: string;
  provider: "open_ai_compat" | "ollama" | "llama_cpp" | "local_onnx" | "cloud_api";
}

export interface ModelSlotsConfig {
  defaultChatMode: "direct" | "auto_delegate";
  defaultChatModel: ModelRef | null;
  decisionModel: ModelRef | null;
  sttModel: ModelRef | null;
  ttsModel: ModelRef | null;
  multimodalModel: ModelRef | null;
}

export interface HardwareProfile {
  cpu_cores: number;
  total_ram_mb: number;
  available_ram_mb: number;
  gpus: { name: string; vendor: string; vram_mb: number }[];
}

export interface CatalogEntry {
  id: string;
  name: string;
  hf_repo: string;
  filename: string;
  slot: CatalogSlot;
  quantization: string;
  size_mb: number;
  min_ram_mb: number;
  min_vram_mb: number;
  quality_score: number;
  speed_score: number;
  tags: string[];
}

/** One model's in-app download, mirroring `sf_models::DownloadJob`. */
export type DownloadState = "downloading" | "paused" | "completed" | "failed";

export interface DownloadJob {
  model_id: string;
  file_name: string;
  state: DownloadState;
  downloaded_bytes: number;
  total_bytes: number | null;
  /** Bytes already saved when the current run started (0 for a fresh start). */
  resumed_from_bytes: number;
  /** Set only after the finished file matched the catalog's SHA-256. */
  verified_sha256: string | null;
  error: string | null;
}

export interface Recommendation {
  entry: CatalogEntry;
  score: number;
  fits_vram: boolean;
  fits_ram: boolean;
  reason: string;
}

export interface ArtifactItem {
  id: string;
  title: string;
  language: string;
  code: string;
  source: "chat" | "routine" | "workspace";
  updatedAt: string;
  accent: "slate" | "blue" | "emerald";
}

export interface ProjectItem {
  id: string;
  name: string;
  path: string;
  pinned?: boolean;
  description: string;
}

export type PlanStatus = "draft" | "approved" | "executed";

export interface PlanStep {
  id: string;
  title: string;
  completed: boolean;
}

export interface ExecutionPlan {
  title: string;
  summary: string;
  steps: PlanStep[];
  risks: string[];
  read_only: boolean;
  status: PlanStatus;
}

export interface ChatMessageItem {
  id: string;
  /** Parent message node in the conversation tree (null for roots). */
  parentId?: string | null;
  createdAtMs?: number;
  role: "user" | "assistant";
  content: string;
  modelUsed?: string;
  routedVia?: string;
  reasoningEffort?: ReasoningEffort;
  reasoningEffortAuto?: boolean;
  persistentMode?: boolean;
  planMode?: boolean;
  plan?: ExecutionPlan;
  skillUsed?: { command: string; name: string; scope: SkillScope };
  maxTokensBudget?: number;
  artifactCode?: string;
  artifactTitle?: string;
  streaming?: boolean;
  /** Wall-clock latency of the response in milliseconds. */
  latencyMs?: number;
  /** Estimated completion tokens (~chars / 4). */
  completionTokens?: number;
  timestamp: string;
}

export type CheckpointKind = "manual" | "auto_before_prompt";
export type RestoreScope = "conversation_only" | "conversation_and_artifacts";

export interface RewindReport {
  checkpoint_label: string;
  scope: RestoreScope;
  restored_message_count: number;
  removed_message_count: number;
  pruned_checkpoint_count: number;
  restores_artifact: boolean;
  external_scope_note: string;
}

export interface ChatCheckpoint {
  id: string;
  label: string;
  kind?: CheckpointKind;
  preview?: string;
  messageCount: number;
  artifactSnapshot?: { title: string; code: string } | null;
  timestamp: string;
}

export interface ChatSessionItem {
  id: string;
  title: string;
  branchName: string;
  parentBranchName?: string;
  pinned?: boolean;
  projectId?: string;
  mode?: WorkspaceMode;
  updatedAt: string;
  /** All message nodes across every branch of this conversation tree. */
  messages: ChatMessageItem[];
  /** Latest node of the currently active branch. */
  activeHeadId?: string | null;
  /** Temporary (No-Memory) chat: workspace rules & memory are not sent to the model. */
  temporary?: boolean;
  checkpoints: ChatCheckpoint[];
  /** Pre-compaction state kept for one-click restore. */
  compactionSnapshot?: CompactionSnapshot | null;
}

export interface McpPluginItem {
  id: string;
  name: string;
  description: string;
  transport: string;
  enabled: boolean;
}

export interface WorkspaceRulesItem {
  filename: string;
  content: string;
}

export type DictationState =
  | "idle"
  | "recording"
  | "transcribing"
  | "cleaning"
  | "injecting";

export type RoutineCadence = "manual" | "hourly" | "daily" | "weekly" | "on_repo_change";
export type RoutineSafetyPolicy =
  | "read_only_only"
  | "decision_model_reviewed"
  | "require_manual_approval";
export type RoutineRunStatus = "succeeded" | "blocked_by_safety" | "failed";

export interface RoutineArtifact {
  title: string;
  language: string;
  content: string;
}

export interface RoutineRun {
  id: string;
  routine_id: string;
  status: RoutineRunStatus;
  started_at_ms: number;
  duration_ms: number;
  model_used: string;
  workspace_scope?: string;
  safety_verdict: string;
  summary: string;
  artifact: RoutineArtifact | null;
}

export interface ScheduledRoutine {
  id: string;
  name: string;
  prompt: string;
  project_path: string;
  cadence: RoutineCadence;
  model_slot: string;
  safety_policy: RoutineSafetyPolicy;
  enabled: boolean;
  created_at_ms: number;
  last_run_at_ms: number | null;
  run_history: RoutineRun[];
}

export type DiffLineKind = "context" | "removed" | "added";

export interface DiffLine {
  kind: DiffLineKind;
  old_line: number | null;
  new_line: number | null;
  text: string;
}

export interface DiffHunk {
  id: number;
  old_start: number;
  old_count: number;
  new_start: number;
  new_count: number;
  lines: DiffLine[];
}

export interface ArtifactDiff {
  hunks: DiffHunk[];
  added_lines: number;
  removed_lines: number;
  has_changes: boolean;
}

export interface HunkDecision {
  hunk_id: number;
  accept: boolean;
}

export interface DiffApplyResult {
  content: string;
  accepted_hunks: number;
  rejected_hunks: number;
}

export type SubAgentRole = "explorer" | "reviewer" | "implementer" | "tester";
export type SubAgentStatus = "queued" | "running" | "completed" | "blocked" | "failed";

export interface SubAgentTask {
  id: string;
  role: SubAgentRole;
  title: string;
  prompt: string;
  read_only: boolean;
  safety_policy: RoutineSafetyPolicy;
  workspace_scope?: string;
}

export interface SubAgentRunResult {
  task_id: string;
  role: SubAgentRole;
  title: string;
  status: SubAgentStatus;
  model_used: string;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  duration_ms: number;
  workspace_scope?: string;
  safety_verdict: string;
  summary: string;
  output_markdown: string;
}

export interface SubAgentBatchReport {
  goal: string;
  project_name: string;
  results: SubAgentRunResult[];
  completed_count: number;
  blocked_count: number;
  failed_count: number;
  total_prompt_tokens: number;
  total_completion_tokens: number;
  total_tokens: number;
  synthesis_markdown: string;
}

export interface ProjectActivitySummary {
  runningThreads: number;
  pendingPlans: number;
  totalThreads: number;
}

export type SkillScope = "personal" | "project";

export interface SkillDefinition {
  id: string;
  command: string;
  name: string;
  description: string;
  scope: SkillScope;
  template: string;
  tags: string[];
  built_in: boolean;
}

export interface SkillExpansion {
  skill_id: string;
  command: string;
  skill_name: string;
  scope: SkillScope;
  expanded_prompt: string;
  arguments_used: string;
}

/** Per-turn response telemetry recorded when an assistant stream finishes. */
export interface ResponseTelemetry {
  latencyMs?: number;
  completionTokens?: number;
}

/** One model's response within a side-by-side multi-model comparison. */
export interface ModelComparisonCandidate {
  model_id: string;
  content: string;
  latency_ms: number;
  prompt_tokens: number;
  completion_tokens: number;
  tokens_per_sec: number;
  error: string | null;
}

/** Aggregated side-by-side comparison report returned by POST /api/compare. */
export interface ModelComparisonReport {
  prompt: string;
  reasoning_effort: ReasoningEffort;
  candidates: ModelComparisonCandidate[];
  fastest_model_id: string | null;
  most_detailed_model_id: string | null;
}

export const COMPARISON_MIN_MODELS = 2;
export const COMPARISON_MAX_MODELS = 4;

export interface ContextTurn {
  role: string;
  content: string;
}

export type ContextBudgetStatus = "healthy" | "warning" | "critical";

export interface ContextBudget {
  rules_tokens: number;
  user_tokens: number;
  assistant_tokens: number;
  total_tokens: number;
  window_tokens: number;
  auto_compact_threshold_percent: number;
  auto_compact_threshold_tokens: number;
  usage_percent: number;
  remaining_tokens: number;
  status: ContextBudgetStatus;
  should_recommend_compact: boolean;
}

export interface CompactionResult {
  tokens_before: number;
  tokens_after: number;
  tokens_saved: number;
  compacted_count: number;
  kept_count: number;
  summary_markdown: string;
  kept_messages: ContextTurn[];
}

/** Auto-compact warning threshold choices (percent of window; 0 = Off). */
export type AutoCompactThreshold = 50 | 75 | 90 | 0;

/** Conversation state captured right before a compaction, for one-click restore. */
export interface CompactionSnapshot {
  messages: ChatMessageItem[];
  activeHeadId: string | null;
  checkpoints: ChatCheckpoint[];
}

export type CommandRiskLevel = "safe" | "needs_confirmation" | "blocked";

export type CommandRiskCategory =
  | "destructive_filesystem"
  | "network_exfiltration"
  | "privilege_escalation"
  | "pipe_to_shell"
  | "secret_access"
  | "workspace_mutation";

export type CommandExecutionPolicy = "confirm_all" | "auto_review";

export type CommandPolicyAction = "auto_run" | "require_confirmation" | "blocked";

export interface CommandSafetyAssessment {
  command: string;
  working_dir: string;
  verdict: "allow" | "ask_user" | "deny";
  risk_level: CommandRiskLevel;
  risk_categories: CommandRiskCategory[];
  explanation: string;
  reviewed_by: string;
  policy_mode: CommandExecutionPolicy;
  policy_action: CommandPolicyAction;
}

export type CommandAuditStatus =
  | "executed"
  | "awaiting_confirmation"
  | "denied_by_user"
  | "blocked_by_policy";

export interface CommandAuditEntry {
  id: string;
  timestamp_ms: number;
  command: string;
  working_dir: string;
  risk_level: CommandRiskLevel;
  risk_categories: CommandRiskCategory[];
  policy_mode: CommandExecutionPolicy;
  status: CommandAuditStatus;
  explanation: string;
  reviewed_by: string;
  exit_code: number | null;
  output_preview: string;
  duration_ms: number;
}

export interface QueuedPromptItem {
  id: string;
  session_id: string;
  content: string;
  attached_files: string[];
  plan_mode: boolean;
  created_at_ms: number;
}

export interface PromptQueueSnapshot {
  session_id: string;
  items: QueuedPromptItem[];
  count: number;
  paused: boolean;
}

export type UsageSource = "chat" | "compare" | "sub_agent" | "routine" | "deep_research" | "audio_overview";
export type BudgetStatus = "healthy" | "warning" | "exceeded";

export interface UsageEvent {
  id: string;
  session_id: string;
  model_id: string;
  source: UsageSource;
  prompt_tokens: number;
  completion_tokens: number;
  latency_ms: number;
  estimated_cost_usd: number;
  cloud_savings_usd: number;
  is_local: boolean;
  timestamp_ms: number;
}

export interface ModelUsageBreakdown {
  model_id: string;
  is_local: boolean;
  requests: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  cost_usd: number;
  savings_usd: number;
}

export interface SourceUsageBreakdown {
  source: UsageSource;
  requests: number;
  total_tokens: number;
  cost_usd: number;
  local_requests?: number;
  cloud_requests?: number;
  savings_usd?: number;
  budget_share_percent?: number;
  cap_usd?: number | null;
  cap_used_percent?: number | null;
  cap_status?: BudgetStatus;
}

export interface UsageSummary {
  scope_session_id: string | null;
  total_events: number;
  total_prompt_tokens: number;
  total_completion_tokens: number;
  total_tokens: number;
  total_cost_usd: number;
  local_events: number;
  cloud_events: number;
  estimated_cloud_savings_usd: number;
  daily_budget_usd: number;
  warn_at_percent: number;
  budget_used_percent: number;
  budget_status: BudgetStatus;
  workflow_caps_usd?: Partial<Record<UsageSource, number>>;
  by_model: ModelUsageBreakdown[];
  by_source: SourceUsageBreakdown[];
  recent_events: UsageEvent[];
}

// Transcript search & export (/find, /export)
export interface TranscriptMessage {
  id: string;
  parent_id: string | null;
  role: string;
  content: string;
  model_used?: string | null;
  timestamp?: string | null;
  created_at_ms?: number | null;
}

export interface TranscriptSession {
  id: string;
  title: string;
  messages: TranscriptMessage[];
  active_head_id: string | null;
}

export interface TranscriptSearchHit {
  session_id: string;
  session_title: string;
  message_id: string;
  message_index: number;
  role: string;
  on_active_branch: boolean;
  occurrences: number;
  snippet: string;
}

export interface TranscriptSearchResult {
  query: string;
  total_hits: number;
  total_occurrences: number;
  sessions_matched: number;
  truncated: boolean;
  hits: TranscriptSearchHit[];
}

export type TranscriptExportFormat = "markdown" | "json";
export type TranscriptExportScope = "active_branch" | "all_branches";

export interface TranscriptExport {
  filename: string;
  mime_type: string;
  format: TranscriptExportFormat;
  scope: TranscriptExportScope;
  content: string;
  byte_size: number;
  message_count: number;
  user_message_count: number;
  assistant_message_count: number;
  estimated_tokens: number;
}

export type MemoryKind =
  | "preference"
  | "project_fact"
  | "architecture"
  | "convention"
  | "decision";

export type MemoryScope = "global" | "project";

export interface MemoryEntry {
  id: string;
  title: string;
  content: string;
  kind: MemoryKind;
  scope: MemoryScope;
  project_id: string | null;
  tags: string[];
  pinned: boolean;
  enabled: boolean;
  created_at_ms: number;
  updated_at_ms: number;
}

export interface CreateMemoryPayload {
  title: string;
  content: string;
  kind: MemoryKind;
  scope: MemoryScope;
  project_id?: string | null;
  tags?: string[];
  pinned?: boolean;
  enabled?: boolean;
}

export interface UpdateMemoryPayload {
  title?: string;
  content?: string;
  kind?: MemoryKind;
  scope?: MemoryScope;
  project_id?: string | null;
  tags?: string[];
  pinned?: boolean;
  enabled?: boolean;
}

export interface MemoryContextBlock {
  markdown: string;
  included_count: number;
  excluded_count: number;
  byte_len: number;
  estimated_tokens: number;
}

export interface MemoryExport {
  filename: string;
  markdown: string;
  entry_count: number;
  byte_len: number;
}

export type ReviewMode = "standard" | "adversarial";
export type ReviewSeverity = "critical" | "high" | "medium" | "low";
export type ReviewVerdict = "approve" | "approve_with_notes" | "request_changes";

export interface ReviewFinding {
  id: string;
  severity: ReviewSeverity;
  category: string;
  title: string;
  detail: string;
  suggestion: string;
}

export interface CrossModelReviewRequest {
  title: string;
  content: string;
  author_model_id: string;
  reviewer_model_id: string;
  mode: ReviewMode;
  focus?: string;
}

export interface CrossModelReviewReport {
  review_id: string;
  title: string;
  author_model_id: string;
  reviewer_model_id: string;
  mode: ReviewMode;
  verdict: ReviewVerdict;
  summary: string;
  findings: ReviewFinding[];
  prompt_tokens: number;
  completion_tokens: number;
  duration_ms: number;
  same_model_warning: string | null;
  markdown_report: string;
}

// 600-token structured session handoff pack (Context & Compaction tweak)
export interface HandoffPackResult {
  markdown: string;
  estimated_tokens: number;
  source_tokens: number;
  tokens_saved: number;
  reduction_percent: number;
  within_budget: boolean;
  turn_count: number;
}

// Deterministic Lifecycle Hooks & Fail-Closed Guardrail Studio (/hooks)
export type HookEvent =
  | "pre_command"
  | "post_command"
  | "pre_send"
  | "on_artifact"
  | "on_stop";

export type HookAction = "deny" | "require_approval" | "warn" | "log";
export type HookFailMode = "fail_closed" | "fail_open";
export type HookMatchKind = "contains" | "prefix" | "glob";
export type HookAuditSeverity = "high" | "medium";
export type HookEvalDecision = "allow" | "warn" | "require_approval" | "deny";

export interface HookDefinition {
  id: string;
  name: string;
  event: HookEvent;
  match_kind: HookMatchKind;
  pattern: string;
  action: HookAction;
  fail_mode: HookFailMode;
  enabled: boolean;
  description: string;
  message: string;
  built_in: boolean;
}

export interface CreateHookPayload {
  name: string;
  event: HookEvent;
  match_kind?: HookMatchKind;
  pattern: string;
  action: HookAction;
  fail_mode?: HookFailMode;
  enabled?: boolean;
  description?: string;
  message?: string;
}

export interface UpdateHookPayload {
  name?: string;
  event?: HookEvent;
  match_kind?: HookMatchKind;
  pattern?: string;
  action?: HookAction;
  fail_mode?: HookFailMode;
  enabled?: boolean;
  description?: string;
  message?: string;
}

export interface HookAuditFinding {
  hook_id: string;
  hook_name: string;
  severity: HookAuditSeverity;
  code: string;
  detail: string;
}

export interface HooksListResponse {
  hooks: HookDefinition[];
  audit_findings: HookAuditFinding[];
}

export interface HookMatchTrace {
  hook_id: string;
  hook_name: string;
  action: HookAction;
  fail_mode: HookFailMode;
  message: string;
}

export interface HookEvaluationResult {
  event: HookEvent;
  payload: string;
  decision: HookEvalDecision;
  matched_hooks: HookMatchTrace[];
  warnings: string[];
  evaluated_count: number;
}

export interface HookExport {
  filename: string;
  format: string;
  hook_count: number;
  enabled_count: number;
  byte_size: number;
  content: string;
}

export type RagScope = "global" | "project";

export interface RagDocument {
  id: string;
  title: string;
  source_path: string | null;
  content: string;
  scope: RagScope;
  project_id: string | null;
  enabled: boolean;
  tags: string[];
  chunk_count: number;
  token_estimate: number;
  created_at_ms: number;
  updated_at_ms: number;
}

export interface AddRagDocumentPayload {
  id?: string;
  title: string;
  source_path?: string | null;
  content: string;
  scope: RagScope;
  project_id?: string | null;
  enabled?: boolean;
  tags?: string[];
}

export interface RagCitationHit {
  citation_id: string;
  doc_id: string;
  doc_title: string;
  source_path: string | null;
  chunk_index: number;
  score: number;
  snippet: string;
  matched_terms: string[];
  token_estimate: number;
}

export interface RagQueryResult {
  query: string;
  hits: RagCitationHit[];
  searched_docs: number;
  searched_chunks: number;
}

export interface RagContextBlock {
  markdown: string;
  citations: RagCitationHit[];
  token_estimate: number;
  suppressed: boolean;
  suppression_reason: string | null;
}

export interface RagExport {
  format: string;
  content: string;
  doc_count: number;
  chunk_count: number;
}

export type WorkspaceEntryKind = "file" | "directory";

export interface WorkspaceFileSummary {
  path: string;
  kind: WorkspaceEntryKind;
  language: string;
  line_count: number;
  token_estimate: number;
}

export type ContextAttachMode = "inline" | "path_only";

export type ResolvedContextStatus =
  | "included"
  | "truncated"
  | "path_only"
  | "omitted_budget"
  | "not_found";

export interface ResolvedContextItem {
  path: string;
  kind: WorkspaceEntryKind;
  status: ResolvedContextStatus;
  full_tokens: number;
  included_tokens: number;
}

export interface ResolvedContextBlock {
  markdown: string;
  items: ResolvedContextItem[];
  mode: ContextAttachMode;
  token_budget: number;
  total_tokens: number;
  truncated: boolean;
}

// Local-first Deep Research Studio (/research)
export type ResearchSourceKind = "workspace_files" | "knowledge_base" | "agent_memory" | "active_session";

export interface ResearchStep {
  id: string;
  title: string;
  query: string;
  enabled: boolean;
}

export interface ResearchPlan {
  topic: string;
  sources: ResearchSourceKind[];
  steps: ResearchStep[];
  estimated_tokens: number;
}

export interface ResearchCitation {
  id: string;
  source_kind: ResearchSourceKind;
  source_label: string;
  excerpt: string;
  score: number;
}

export interface ResearchSection {
  step_id: string;
  heading: string;
  findings: string;
  citation_ids: string[];
}

export interface ResearchReport {
  id: string;
  topic: string;
  created_at: number;
  sources_scanned: number;
  citations: ResearchCitation[];
  sections: ResearchSection[];
  markdown: string;
  token_estimate: number;
}

export interface ResearchSessionMessage {
  role: string;
  content: string;
}

// ---------------------------------------------------------------------------
// Local-first Git & PR Workflow Workbench (/git)
// ---------------------------------------------------------------------------

export type GitReadingOrder = "core_logic" | "ui_surface" | "tests" | "docs_config";
export type GitDiffLineKind = "context" | "added" | "removed" | "meta";
export type GitPreflightSeverity = "block" | "warn" | "info";

export interface GitBranchInfo {
  name: string;
  upstream: string | null;
  ahead: number;
  behind: number;
  detached: boolean;
  head_short: string | null;
}

export interface GitChangedFile {
  path: string;
  status_code: string;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
  additions: number;
  deletions: number;
  size_bytes: number | null;
  binary: boolean;
  reading_order: GitReadingOrder;
  reading_order_label: string;
  reading_position: number;
}

export interface GitDiffLine {
  kind: GitDiffLineKind;
  old_line: number | null;
  new_line: number | null;
  text: string;
}

export interface GitDiffHunk {
  header: string;
  old_start: number;
  old_count: number;
  new_start: number;
  new_count: number;
  source: string;
  lines: GitDiffLine[];
}

export interface GitFileDiff {
  path: string;
  is_git_repo: boolean;
  error: string | null;
  hunks: GitDiffHunk[];
  added_lines: number;
  removed_lines: number;
  truncated: boolean;
  binary: boolean;
}

export interface GitPreflightFinding {
  severity: GitPreflightSeverity;
  rule: string;
  file: string;
  line: number | null;
  message: string;
  excerpt: string;
}

export interface GitCommitDraft {
  commit_type: string;
  scope: string | null;
  subject: string;
  message: string;
  files_considered: number;
}

export interface GitPrDraft {
  title: string;
  description: string;
  manual_test_checklist: string[];
  files_considered: number;
}

export interface GitWorkflowSnapshot {
  requested_path: string;
  repo_root: string | null;
  is_git_repo: boolean;
  error: string | null;
  branch: GitBranchInfo;
  files: GitChangedFile[];
  staged_count: number;
  unstaged_count: number;
  untracked_count: number;
  total_additions: number;
  total_deletions: number;
  clean: boolean;
  recent_commits: string[];
  preflight: GitPreflightFinding[];
  blocking_findings: number;
  commit_draft: GitCommitDraft;
  pr_draft: GitPrDraft;
}

// ---------------------------------------------------------------------------
// Live Multimodal Mode (/live)
// ---------------------------------------------------------------------------

export type LiveSessionState = "idle" | "active" | "paused" | "ended";

export type LiveChannel = "audio_mic" | "video_camera" | "screen_share" | "image_frame";

export interface LiveChannelConfig {
  audio_mic: boolean;
  video_camera: boolean;
  screen_share: boolean;
  local_only: boolean;
}

export type LiveInputKind =
  | "audio_utterance"
  | "screen_snapshot"
  | "camera_frame"
  | "image_upload";

export interface LiveTurn {
  id: string;
  timestamp_ms: number;
  kind: LiveInputKind;
  label: string;
  summary: string;
  assistant_reply: string;
  latency_ms: number;
  privacy_note: string;
}

export interface LiveSession {
  id: string;
  model_id: string;
  state: LiveSessionState;
  channels: LiveChannelConfig;
  turns: LiveTurn[];
  started_at_ms: number;
  updated_at_ms: number;
}

export interface LiveSessionSummary {
  session_id: string;
  model_id: string;
  state: LiveSessionState;
  turn_count: number;
  avg_latency_ms: number;
  local_only: boolean;
  title: string;
  markdown: string;
}

// ---------------------------------------------------------------------------
// Local-First 3D Modeling Workbench (/3d)
// ---------------------------------------------------------------------------

export type PrimitiveKind = "cube" | "cylinder" | "sphere" | "torus" | "gear" | "bracket";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface ModelPartParams {
  width: number;
  height: number;
  depth: number;
  radius: number;
  tube_radius: number;
  segments: number;
  teeth: number;
  thickness: number;
}

export interface ModelPart {
  id: string;
  name: string;
  primitive: PrimitiveKind;
  position: Vec3;
  rotation_deg: Vec3;
  color: string;
  params: ModelPartParams;
}

export interface ModelScene {
  id: string;
  name: string;
  description: string;
  units: string;
  parts: ModelPart[];
}

export interface ModelPresetSummary {
  id: string;
  name: string;
  description: string;
  part_count: number;
}

export interface TriangleMesh {
  vertices: [number, number, number][];
  triangles: [number, number, number][];
  palette: string[];
  triangle_colors: number[];
}

export interface BoundingBox {
  min: Vec3;
  max: Vec3;
  size: Vec3;
}

export interface MeshTelemetry {
  part_count: number;
  vertex_count: number;
  triangle_count: number;
  bounding_box: BoundingBox;
  surface_area: number;
  volume_estimate: number;
  degenerate_triangles: number;
  open_boundary_edges: number;
  is_watertight: boolean;
  warnings: string[];
}

export interface BuiltModelResponse {
  scene: ModelScene;
  mesh: TriangleMesh;
  telemetry: MeshTelemetry;
}

export type ModelExportFormat = "stl_ascii" | "obj";

export interface ModelExportResult {
  filename: string;
  mime_type: string;
  format: ModelExportFormat;
  byte_size: number;
  triangle_count: number;
  content: string;
}


// ---------------------------------------------------------------------------
// Local-First Audio Overview Studio (/audio)
// ---------------------------------------------------------------------------

export type AudioOverviewFormat = "brief" | "deep_dive" | "panel";
export type AudioOverviewStyle = "conversational" | "documentary" | "debate" | "study_guide";
export type AudioExportFormat = "markdown" | "web_vtt";

export interface AudioSourceInput {
  id: string;
  title: string;
  content: string;
}

export interface AudioSpeaker {
  id: string;
  name: string;
  role: string;
  voice_hint: string;
}

export interface AudioTurn {
  id: string;
  speaker_id: string;
  speaker_name: string;
  role: string;
  text: string;
  start_sec: number;
  duration_secs: number;
  citations: string[];
}

export interface AudioQaExchange {
  id: string;
  question: string;
  grounded: boolean;
  answer_turns: AudioTurn[];
}

export interface AudioOverviewRequest {
  title?: string;
  format: AudioOverviewFormat;
  style: AudioOverviewStyle;
  sources: AudioSourceInput[];
  focus_prompt?: string;
}

export interface AudioOverview {
  id: string;
  title: string;
  format: AudioOverviewFormat;
  style: AudioOverviewStyle;
  speakers: AudioSpeaker[];
  turns: AudioTurn[];
  total_duration_secs: number;
  source_titles: string[];
  qa_exchanges: AudioQaExchange[];
}

export interface AudioQaRequest {
  overview: AudioOverview;
  sources: AudioSourceInput[];
  question: string;
}

export interface AudioExportResult {
  filename: string;
  mime_type: string;
  format: AudioExportFormat;
  content: string;
  byte_size: number;
}
