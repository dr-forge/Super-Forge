import type { BranchAction, BranchView } from "./branches";
import type { ChatMessageItem } from "../types/domain";

import {
  ArtifactDiff,
  CatalogSlot,
  DiffApplyResult,
  DownloadJob,
  SubAgentBatchReport,
  SubAgentRole,
  SubAgentTask,
  HunkDecision,
  ExecutionPlan,
  HardwareProfile,
  McpPluginItem,
  PreferencePriority,
  ReasoningEffort,
  ReasoningEffortSetting,
  Recommendation,
  RestoreScope,
  RewindReport,
  RoutineCadence,
  RoutineRun,
  RoutineSafetyPolicy,
  ScheduledRoutine,
  SkillDefinition,
  TranscriptExport,
  TranscriptExportFormat,
  TranscriptExportScope,
  TranscriptMessage,
  TranscriptSearchResult,
  TranscriptSession,
  SkillExpansion,
  SkillScope,
  WorkspaceRulesItem,
  ModelComparisonReport,
  CommandAuditEntry,
  CommandExecutionPolicy,
  CommandSafetyAssessment,
  PromptQueueSnapshot,
  QueuedPromptItem,
  UsageSource,
  UsageSummary,
  CompactionResult,
  ContextBudget,
  ContextTurn,
  DictationStyle,
  MemoryKind,
  MemoryScope,
  MemoryEntry,
  CreateMemoryPayload,
  UpdateMemoryPayload,
  MemoryContextBlock,
  MemoryExport,
  CrossModelReviewRequest,
  CrossModelReviewReport,
  HandoffPackResult,
  HooksListResponse,
  HookDefinition,
  CreateHookPayload,
  UpdateHookPayload,
  HookEvent,
  HookEvaluationResult,
  HookExport,
  AddRagDocumentPayload,
  RagContextBlock,
  RagDocument,
  RagExport,
  WorkspaceFileSummary,
  ContextAttachMode,
  ResolvedContextBlock,
  RagQueryResult,
  ResearchPlan,
  ResearchReport,
  ResearchSessionMessage,
  ResearchSourceKind,
  GitWorkflowSnapshot,
  GitFileDiff,
  GitCommitDraft,
  GitPrDraft,
  LiveChannel,
  LiveChannelConfig,
  LiveInputKind,
  LiveSession,
  LiveSessionState,
  LiveSessionSummary,
  BuiltModelResponse,
  ModelExportFormat,
  ModelExportResult,
  ModelPresetSummary,
  ModelScene,
  AudioOverviewRequest,
  AudioOverview,
  AudioQaRequest,
  AudioExportFormat,
  AudioExportResult,
  LiveTurn,
} from "../types/domain";

const MOCK_BASE =
  (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_SF_API_URL ||
  "http://127.0.0.1:4177";

export async function fetchHardware(): Promise<{
  profile: HardwareProfile;
  summary: string;
}> {
  const res = await fetch(`${MOCK_BASE}/api/hardware`);
  if (!res.ok) throw new Error(`Hardware fetch failed: ${res.status}`);
  return res.json();
}

export async function fetchRecommendations(
  slot: CatalogSlot,
  priority: PreferencePriority
): Promise<{
  hardware: HardwareProfile;
  summary: string;
  recommendations: Recommendation[];
}> {
  const res = await fetch(
    `${MOCK_BASE}/api/recommend?slot=${encodeURIComponent(slot)}&priority=${encodeURIComponent(priority)}`
  );
  if (!res.ok) throw new Error(`Recommend fetch failed: ${res.status}`);
  return res.json();
}

export async function fetchMcpPlugins(): Promise<McpPluginItem[]> {
  const res = await fetch(`${MOCK_BASE}/api/mcp/plugins`);
  if (!res.ok) throw new Error(`MCP plugins fetch failed: ${res.status}`);
  const data = await res.json();
  return (data.plugins ?? []) as McpPluginItem[];
}

export async function fetchWorkspaceRules(): Promise<WorkspaceRulesItem> {
  const res = await fetch(`${MOCK_BASE}/api/workspace/rules`);
  if (!res.ok) throw new Error(`Workspace rules fetch failed: ${res.status}`);
  return res.json();
}

export async function fetchRoutines(): Promise<ScheduledRoutine[]> {
  const res = await fetch(`${MOCK_BASE}/api/routines`);
  if (!res.ok) throw new Error(`Routines fetch failed: ${res.status}`);
  const data = await res.json();
  return (data.routines ?? []) as ScheduledRoutine[];
}

export async function createRoutine(input: {
  name: string;
  prompt: string;
  project_path: string;
  cadence: RoutineCadence;
  model_slot: string;
  safety_policy: RoutineSafetyPolicy;
}): Promise<ScheduledRoutine> {
  const res = await fetch(`${MOCK_BASE}/api/routines`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || `Create routine failed: ${res.status}`);
  }
  const data = await res.json();
  return data.routine as ScheduledRoutine;
}

export async function toggleRoutine(id: string): Promise<{ id: string; enabled: boolean }> {
  const res = await fetch(`${MOCK_BASE}/api/routines/${encodeURIComponent(id)}/toggle`, {
    method: "POST",
  });
  if (!res.ok) throw new Error(`Toggle routine failed: ${res.status}`);
  return res.json();
}

export async function runRoutineNow(id: string): Promise<RoutineRun> {
  const res = await fetch(`${MOCK_BASE}/api/routines/${encodeURIComponent(id)}/run`, {
    method: "POST",
  });
  if (!res.ok) throw new Error(`Run routine failed: ${res.status}`);
  const data = await res.json();
  return data.run as RoutineRun;
}

export async function deleteRoutine(id: string): Promise<void> {
  const res = await fetch(`${MOCK_BASE}/api/routines/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok && res.status !== 204) throw new Error(`Delete routine failed: ${res.status}`);
}

export async function routeTaskViaDecisionModel(
  decisionModelId: string,
  prompt: string,
  availableModels: string[],
  reasoningEffort: ReasoningEffortSetting = "auto",
  persistentMode = false,
  signal?: AbortSignal,
  planMode = false
): Promise<{
  target_model: string;
  slot: string;
  reasoning_effort?: ReasoningEffort;
  persistent_mode?: boolean;
  max_tokens?: number;
  rationale: string;
}> {
  const res = await fetch(`${MOCK_BASE}/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      model: decisionModelId,
      reasoning_effort: reasoningEffort,
      persistent_mode: persistentMode,
      plan_mode: planMode,
      messages: [
        {
          role: "system",
          content:
            'ROUTE_TASK: Return strict JSON {"target_model": string, "slot": string, "reasoning_effort": "low"|"medium"|"high"|"extra_high", "rationale": string}',
        },
        {
          role: "user",
          content: `Available models: ${availableModels.join(", ")}\nUser task: ${prompt}`,
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Routing failed: ${res.status}`);
  const data = await res.json();
  const raw = data?.choices?.[0]?.message?.content ?? "{}";
  return JSON.parse(raw);
}

function processSseLine(
  rawLine: string,
  state: {
    assembled: string;
    model: string;
    totalTokens: number;
    reasoningEffort?: ReasoningEffort;
    persistentMode?: boolean;
    planMode?: boolean;
    maxTokens?: number;
  },
  onToken: (delta: string) => void
) {
  const line = rawLine.trim();
  if (!line.startsWith("data:")) return;
  const payload = line.slice(5).trim();
  if (!payload || payload === "[DONE]") return;
  try {
    const parsed = JSON.parse(payload);
    if (parsed.model) state.model = parsed.model;
    if (parsed.reasoning_effort) {
      state.reasoningEffort = parsed.reasoning_effort as ReasoningEffort;
    }
    if (typeof parsed.persistent_mode === "boolean") {
      state.persistentMode = parsed.persistent_mode;
    }
    if (typeof parsed.plan_mode === "boolean") {
      state.planMode = parsed.plan_mode;
    }
    if (typeof parsed.max_tokens === "number") {
      state.maxTokens = parsed.max_tokens;
    }
    const delta = parsed?.choices?.[0]?.delta?.content;
    if (typeof delta === "string" && delta.length > 0) {
      state.assembled += delta;
      onToken(delta);
    }
    if (typeof parsed?.usage?.total_tokens === "number") {
      state.totalTokens = parsed.usage.total_tokens;
    }
  } catch {
    // Ignore non-JSON keepalive lines
  }
}

export async function streamChatCompletion(
  modelId: string,
  prompt: string,
  onToken: (delta: string) => void,
  reasoningEffort: ReasoningEffortSetting = "auto",
  persistentMode = false,
  maxTokens?: number,
  signal?: AbortSignal,
  planMode = false,
  priorContext: { role: string; content: string }[] = []
): Promise<{
  content: string;
  model: string;
  totalTokens: number;
  reasoningEffort?: ReasoningEffort;
  persistentMode?: boolean;
  planMode?: boolean;
  maxTokens?: number;
}> {
  const messages: { role: string; content: string }[] = [];
  if (planMode) {
    messages.push({
      role: "system",
      content:
        "You are in Read-Only Plan Mode. Do NOT execute shell commands or mutate workspace files. Produce a structured Markdown implementation plan with a clear title, numbered steps, and a Risks & Scope section for user approval before execution.",
    });
  }
  if (persistentMode) {
    messages.push({
      role: "system",
      content:
        "You are in Persistent Mode for this session. Keep working across stages without stopping at a first partial pass: verify your results, close open loops, and continue until the user's stop condition is satisfied.",
    });
  }
  messages.push(...priorContext, { role: "user", content: prompt });

  const res = await fetch(`${MOCK_BASE}/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      model: modelId,
      stream: true,
      reasoning_effort: reasoningEffort,
      persistent_mode: persistentMode,
      plan_mode: planMode,
      ...(typeof maxTokens === "number" ? { max_tokens: maxTokens } : {}),
      messages,
    }),
  });
  if (!res.ok) throw new Error(`Chat completion failed: ${res.status}`);

  if (!res.body) {
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content ?? "";
    onToken(content);
    return {
      content,
      model: data?.model ?? modelId,
      totalTokens: data?.usage?.total_tokens ?? 32,
      reasoningEffort: data?.reasoning_effort as ReasoningEffort | undefined,
      persistentMode:
        typeof data?.persistent_mode === "boolean"
          ? data.persistent_mode
          : persistentMode,
      planMode:
        typeof data?.plan_mode === "boolean" ? data.plan_mode : planMode,
      maxTokens:
        typeof data?.max_tokens === "number" ? data.max_tokens : maxTokens,
    };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const state: {
    assembled: string;
    model: string;
    totalTokens: number;
    reasoningEffort?: ReasoningEffort;
    persistentMode?: boolean;
    planMode?: boolean;
    maxTokens?: number;
  } = {
    assembled: "",
    model: modelId,
    totalTokens: 0,
    persistentMode,
    planMode,
    maxTokens,
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";

      for (const rawLine of lines) {
        processSseLine(rawLine, state, onToken);
      }
    }
    // Flush any trailing line not terminated by a newline on EOF
    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const rawLine of buffer.split(/\r?\n/)) {
        processSseLine(rawLine, state, onToken);
      }
    }
  } finally {
    reader.releaseLock();
  }

  return {
    content: state.assembled,
    model: state.model,
    totalTokens:
      state.totalTokens || Math.max(24, state.assembled.split(/\s+/).length + 24),
    reasoningEffort: state.reasoningEffort,
    persistentMode: state.persistentMode,
    planMode: state.planMode,
    maxTokens: state.maxTokens,
  };
}

export async function cleanupDictationPassA(
  raw: string,
  style: DictationStyle = "Polished"
): Promise<string> {
  const snakeStyle = style.toLowerCase();
  const custom_dictionary = { superforge: "Super Forge" };
  const invoke = tauriInvoke();
  if (invoke) {
    return invoke<string>("clean_dictation_with_style", {
      raw,
      customDictionary: custom_dictionary,
      style: snakeStyle,
    });
  }
  const res = await fetch(`${MOCK_BASE}/api/dictation/cleanup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      raw,
      custom_dictionary,
      style: snakeStyle,
    }),
  });
  if (!res.ok) throw new Error(`Dictation cleanup failed: ${res.status}`);
  const data = await res.json();
  return data.cleaned as string;
}

export async function planCheckpointRewind(input: {
  current_message_count: number;
  target_message_count: number;
  checkpoint_label: string;
  scope: RestoreScope;
  checkpoints_after_target: number;
}): Promise<RewindReport> {
  try {
    const res = await fetch(`${MOCK_BASE}/api/sessions/rewind-preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (res.ok) {
      return (await res.json()) as RewindReport;
    }
  } catch {
    // Fallback to deterministic local computation when offline
  }
  const clampedTarget = Math.min(input.target_message_count, input.current_message_count);
  return {
    checkpoint_label: input.checkpoint_label,
    scope: input.scope,
    restored_message_count: clampedTarget,
    removed_message_count: Math.max(0, input.current_message_count - clampedTarget),
    pruned_checkpoint_count: input.checkpoints_after_target,
    restores_artifact: input.scope === "conversation_and_artifacts",
    external_scope_note:
      "Restores conversation state (and active artifact snapshot when selected). External shell commands and filesystem edits are not reverted.",
  };
}

export async function parseExecutionPlan(
  markdown: string,
  title?: string
): Promise<ExecutionPlan> {
  try {
    const res = await fetch(`${MOCK_BASE}/api/plan/parse`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markdown, title }),
    });
    if (res.ok) {
      return (await res.json()) as ExecutionPlan;
    }
  } catch {
    // Fall back to deterministic client-side parsing if offline
  }

  const lines = markdown.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const heading = lines.find((l) => l.startsWith("## ") || l.startsWith("# "));
  const steps = lines
    .map((l) => l.match(/^\d+[.)]\s+(.+)$/))
    .filter((m): m is RegExpMatchArray => m !== null)
    .map((m, idx) => ({
      id: `step-${idx + 1}`,
      title: m[1].trim(),
      completed: false,
    }));

  return {
    title: heading ? heading.replace(/^#+\s+/, "") : title || "Implementation Plan",
    summary: "Read-only implementation plan ready for review.",
    steps:
      steps.length > 0
        ? steps
        : [
            { id: "step-1", title: "Audit affected modules and define types", completed: false },
            { id: "step-2", title: "Implement change and verify with tests", completed: false },
          ],
    risks: [
      "Read-only planning pass: no files were modified and no shell commands were executed.",
    ],
    read_only: true,
    status: "draft",
  };
}

export async function computeArtifactDiff(
  original: string,
  proposed: string
): Promise<ArtifactDiff> {
  const res = await fetch(`${MOCK_BASE}/api/diff/compute`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ original, proposed }),
  });
  if (!res.ok) throw new Error(`Diff compute failed: ${res.status}`);
  return (await res.json()) as ArtifactDiff;
}

export async function applyArtifactDiffHunks(
  original: string,
  proposed: string,
  decisions: HunkDecision[]
): Promise<DiffApplyResult> {
  const res = await fetch(`${MOCK_BASE}/api/diff/apply`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ original, proposed, decisions }),
  });
  if (!res.ok) throw new Error(`Diff apply failed: ${res.status}`);
  return (await res.json()) as DiffApplyResult;
}

export async function planSubAgents(input: {
  goal: string;
  project_name?: string;
  roles?: SubAgentRole[];
}): Promise<SubAgentTask[]> {
  const res = await fetch(`${MOCK_BASE}/api/subagents/plan`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(`Sub-agent plan failed: ${res.status}`);
  const data = (await res.json()) as { tasks: SubAgentTask[] };
  return data.tasks;
}

export async function runSubAgents(input: {
  goal: string;
  project_name?: string;
  roles?: SubAgentRole[];
  tasks?: SubAgentTask[];
}): Promise<SubAgentBatchReport> {
  const res = await fetch(`${MOCK_BASE}/api/subagents/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(`Sub-agent run failed: ${res.status}`);
  return (await res.json()) as SubAgentBatchReport;
}

export async function fetchSkills(): Promise<SkillDefinition[]> {
  const res = await fetch(`${MOCK_BASE}/api/skills`);
  if (!res.ok) throw new Error(`Skills fetch failed: ${res.status}`);
  const data = await res.json();
  return (data.skills ?? []) as SkillDefinition[];
}

export async function createSkill(input: {
  command: string;
  name: string;
  description: string;
  scope: SkillScope;
  template: string;
  tags: string[];
}): Promise<SkillDefinition> {
  const res = await fetch(`${MOCK_BASE}/api/skills`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || `Create skill failed: ${res.status}`);
  }
  const data = await res.json();
  return data.skill as SkillDefinition;
}

export async function deleteSkill(id: string): Promise<void> {
  const res = await fetch(`${MOCK_BASE}/api/skills/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`Delete skill failed: ${res.status}`);
}

export async function expandSkillInput(input: string): Promise<SkillExpansion | null> {
  try {
    const res = await fetch(`${MOCK_BASE}/api/skills/expand`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.matched ? (data.expansion as SkillExpansion) : null;
  } catch {
    return null;
  }
}

/** Resolves branch inspection / fork / sibling switch through sf-core::session on the mock server. */
export async function resolveConversationBranch(
  messages: ChatMessageItem[],
  activeHead: string | null,
  action: BranchAction = "inspect",
  nodeId?: string
): Promise<BranchView> {
  const res = await fetch(MOCK_BASE + "/api/sessions/branches/resolve", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action,
      node_id: nodeId ?? null,
      active_head: activeHead,
      nodes: messages.map((m, i) => ({
        id: m.id,
        parent_id: m.parentId ?? null,
        role: m.role,
        content: m.content,
        model_used: m.modelUsed ?? null,
        created_at_ms: m.createdAtMs ?? i,
      })),
    }),
  });
  if (!res.ok) throw new Error("Branch resolve failed: " + res.status);
  return res.json();
}

/** Runs a side-by-side comparison of the same prompt across 2-4 models. */
export async function compareModels(input: {
  prompt: string;
  model_ids: string[];
  reasoning_effort?: ReasoningEffort;
  persistent_mode?: boolean;
  plan_mode?: boolean;
}): Promise<ModelComparisonReport> {
  const res = await fetch(MOCK_BASE + "/api/compare", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    let message = "Compare failed: " + res.status;
    try {
      const body = await res.json();
      if (body && typeof body.error === "string") message = body.error;
    } catch {
      // keep status message
    }
    throw new Error(message);
  }
  return res.json();
}

type TauriInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;

/** Returns the Tauri IPC invoke function when running inside the desktop shell, else null. */
function tauriInvoke(): TauriInvoke | null {
  const internals = (globalThis as unknown as {
    __TAURI_INTERNALS__?: { invoke?: TauriInvoke };
  }).__TAURI_INTERNALS__;
  return typeof internals?.invoke === "function" ? internals.invoke : null;
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(MOCK_BASE + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let message = path + " failed: " + res.status;
    try {
      const parsed = await res.json();
      if (parsed && typeof parsed.error === "string") message = parsed.error;
    } catch {
      // keep status message
    }
    throw new Error(message);
  }
  return res.json();
}

/** In-app model downloads (Tauri IPC in desktop, mock server HTTP in web/Playwright). */
export async function listModelDownloads(): Promise<DownloadJob[]> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<DownloadJob[]>("list_model_downloads");
  const res = await fetch(`${MOCK_BASE}/api/downloads`);
  if (!res.ok) throw new Error(`Downloads fetch failed: ${res.status}`);
  const body: { jobs: DownloadJob[] } = await res.json();
  return body.jobs;
}

/** Starts a catalog model download, or resumes it when paused or failed. */
export async function startModelDownload(modelId: string): Promise<DownloadJob> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<DownloadJob>("start_model_download", { modelId });
  return postJson<DownloadJob>("/api/downloads", { model_id: modelId });
}

export async function pauseModelDownload(modelId: string): Promise<DownloadJob> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<DownloadJob>("pause_model_download", { modelId });
  return postJson<DownloadJob>(`/api/downloads/${encodeURIComponent(modelId)}/pause`, {});
}

/** Live context window budget (Tauri IPC in desktop, mock server HTTP in web/Playwright). */
export async function fetchContextBudget(input: {
  rules_text: string;
  messages: ContextTurn[];
  window_tokens: number;
  auto_compact_threshold_percent: number;
}): Promise<ContextBudget> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<ContextBudget>("compute_context_budget", { request: input });
  return postJson<ContextBudget>("/api/context/budget", input);
}

/** Deterministic on-demand compaction preview/apply computation. */
export async function compactConversationContext(input: {
  messages: ContextTurn[];
  keep_recent: number;
  focus?: string;
}): Promise<CompactionResult> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<CompactionResult>("compact_conversation_context", { request: input });
  return postJson<CompactionResult>("/api/context/compact", input);
}

/** Decision-Model command safety review (Tauri IPC in desktop, mock server HTTP in web/Playwright). */
export async function reviewCommand(input: {
  command: string;
  working_dir?: string;
  policy_mode?: CommandExecutionPolicy;
}): Promise<CommandSafetyAssessment> {
  const invoke = tauriInvoke();
  if (invoke) {
    return invoke<CommandSafetyAssessment>("review_command", {
      command: input.command,
      workingDir: input.working_dir,
      policyMode: input.policy_mode,
    });
  }
  return postJson<CommandSafetyAssessment>("/api/commands/review", input);
}

/** Strictly sandboxed command runner enforcing Confirm-All / Auto-Review and hard blocks. */
export async function runSandboxedCommand(input: {
  command: string;
  working_dir?: string;
  policy_mode?: CommandExecutionPolicy;
  user_approved?: boolean;
  denied_by_user?: boolean;
}): Promise<CommandAuditEntry> {
  const invoke = tauriInvoke();
  if (invoke) {
    return invoke<CommandAuditEntry>("run_sandboxed_command", {
      command: input.command,
      workingDir: input.working_dir,
      policyMode: input.policy_mode,
      userApproved: input.user_approved,
      deniedByUser: input.denied_by_user,
    });
  }
  return postJson<CommandAuditEntry>("/api/commands/run", input);
}

/** Lists queued follow-up prompts for a session. */
export async function fetchPromptQueue(sessionId: string): Promise<PromptQueueSnapshot> {
  const invoke = tauriInvoke();
  if (invoke) {
    return invoke<PromptQueueSnapshot>("list_prompt_queue", { sessionId });
  }
  try {
    const res = await fetch(`${MOCK_BASE}/api/sessions/${encodeURIComponent(sessionId)}/queue`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as PromptQueueSnapshot;
  } catch {
    return { session_id: sessionId, items: [], count: 0, paused: false };
  }
}

/** Enqueues a follow-up prompt into the session's FIFO queue. */
export async function enqueuePrompt(input: {
  sessionId: string;
  content: string;
  attachedFiles?: string[];
  planMode?: boolean;
}): Promise<PromptQueueSnapshot> {
  const invoke = tauriInvoke();
  if (invoke) {
    return invoke<PromptQueueSnapshot>("enqueue_prompt", {
      sessionId: input.sessionId,
      content: input.content,
      attachedFiles: input.attachedFiles ?? [],
      planMode: input.planMode ?? false,
    });
  }
  return postJson<PromptQueueSnapshot>(
    `/api/sessions/${encodeURIComponent(input.sessionId)}/queue`,
    {
      content: input.content,
      attached_files: input.attachedFiles ?? [],
      plan_mode: input.planMode ?? false,
    }
  );
}

/** Updates a queued prompt's text and/or moves it by delta (-1 up, +1 down). */
export async function updateQueuedPrompt(input: {
  sessionId: string;
  itemId: string;
  content?: string;
  delta?: number;
}): Promise<PromptQueueSnapshot> {
  const invoke = tauriInvoke();
  if (invoke) {
    return invoke<PromptQueueSnapshot>("update_queued_prompt", {
      sessionId: input.sessionId,
      itemId: input.itemId,
      content: input.content,
      delta: input.delta,
    });
  }
  const res = await fetch(
    `${MOCK_BASE}/api/sessions/${encodeURIComponent(input.sessionId)}/queue/${encodeURIComponent(input.itemId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: input.content, delta: input.delta }),
    }
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as PromptQueueSnapshot;
}

/** Removes a single queued prompt from the session queue. */
export async function removeQueuedPrompt(
  sessionId: string,
  itemId: string
): Promise<PromptQueueSnapshot> {
  const invoke = tauriInvoke();
  if (invoke) {
    return invoke<PromptQueueSnapshot>("remove_queued_prompt", { sessionId, itemId });
  }
  const res = await fetch(
    `${MOCK_BASE}/api/sessions/${encodeURIComponent(sessionId)}/queue/${encodeURIComponent(itemId)}`,
    { method: "DELETE" }
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as PromptQueueSnapshot;
}

/** Dequeues the next FIFO prompt (returns null item if paused or empty). */
export async function popNextQueuedPrompt(
  sessionId: string
): Promise<{ item: QueuedPromptItem | null; snapshot: PromptQueueSnapshot }> {
  const invoke = tauriInvoke();
  if (invoke) {
    const [item, snapshot] = await invoke<[QueuedPromptItem | null, PromptQueueSnapshot]>(
      "dequeue_next_prompt",
      { sessionId }
    );
    return { item, snapshot };
  }
  return postJson<{ item: QueuedPromptItem | null; snapshot: PromptQueueSnapshot }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/queue/pop-next`,
    {}
  );
}

/** Recalls (pops) the most recently queued prompt back into the composer. */
export async function popLatestQueuedPrompt(
  sessionId: string
): Promise<{ item: QueuedPromptItem | null; snapshot: PromptQueueSnapshot }> {
  const invoke = tauriInvoke();
  if (invoke) {
    const [item, snapshot] = await invoke<[QueuedPromptItem | null, PromptQueueSnapshot]>(
      "pop_latest_queued_prompt",
      { sessionId }
    );
    return { item, snapshot };
  }
  return postJson<{ item: QueuedPromptItem | null; snapshot: PromptQueueSnapshot }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/queue/pop-latest`,
    {}
  );
}

/** Removes and returns a specific queued prompt immediately (for Send Now). */
export async function takeQueuedPrompt(
  sessionId: string,
  itemId: string
): Promise<{ item: QueuedPromptItem; snapshot: PromptQueueSnapshot }> {
  const invoke = tauriInvoke();
  if (invoke) {
    const [item, snapshot] = await invoke<[QueuedPromptItem, PromptQueueSnapshot]>(
      "take_queued_prompt",
      { sessionId, itemId }
    );
    return { item, snapshot };
  }
  return postJson<{ item: QueuedPromptItem; snapshot: PromptQueueSnapshot }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/queue/take/${encodeURIComponent(itemId)}`,
    {}
  );
}

/** Pauses or resumes automatic draining of a session's prompt queue. */
export async function setPromptQueuePaused(
  sessionId: string,
  paused: boolean
): Promise<PromptQueueSnapshot> {
  const invoke = tauriInvoke();
  if (invoke) {
    return invoke<PromptQueueSnapshot>("set_prompt_queue_paused", { sessionId, paused });
  }
  return postJson<PromptQueueSnapshot>(
    `/api/sessions/${encodeURIComponent(sessionId)}/queue/pause`,
    { paused }
  );
}

/** Clears all queued prompts for a session. */
export async function clearPromptQueue(sessionId: string): Promise<PromptQueueSnapshot> {
  const invoke = tauriInvoke();
  if (invoke) {
    return invoke<PromptQueueSnapshot>("clear_prompt_queue", { sessionId });
  }
  const res = await fetch(
    `${MOCK_BASE}/api/sessions/${encodeURIComponent(sessionId)}/queue`,
    { method: "DELETE" }
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as PromptQueueSnapshot;
}

/** Fetches the usage, token, cost, and local-savings ledger summary. */
export async function fetchUsageSummary(sessionId?: string): Promise<UsageSummary> {
  const invoke = tauriInvoke();
  if (invoke) {
    return invoke<UsageSummary>("get_usage_summary", {
      sessionId: sessionId ?? null,
    });
  }
  const qs = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : "";
  const res = await fetch(`${MOCK_BASE}/api/usage${qs}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as UsageSummary;
}

/** Records a model usage event (chat, compare, sub_agent, or routine). */
export async function recordUsageEvent(input: {
  sessionId: string;
  modelId: string;
  source?: UsageSource;
  promptTokens: number;
  completionTokens: number;
  latencyMs?: number;
}): Promise<UsageSummary> {
  const invoke = tauriInvoke();
  if (invoke) {
    return invoke<UsageSummary>("record_usage_event", {
      sessionId: input.sessionId,
      modelId: input.modelId,
      source: input.source ?? "chat",
      promptTokens: input.promptTokens,
      completionTokens: input.completionTokens,
      latencyMs: input.latencyMs ?? 0,
    });
  }
  return postJson<UsageSummary>("/api/usage/record", {
    session_id: input.sessionId,
    model_id: input.modelId,
    source: input.source ?? "chat",
    prompt_tokens: input.promptTokens,
    completion_tokens: input.completionTokens,
    latency_ms: input.latencyMs ?? 0,
  });
}

/** Updates the daily usage budget and warning percentage threshold. */
export async function updateUsageBudget(
  dailyBudgetUsd: number,
  warnAtPercent: number
): Promise<UsageSummary> {
  const invoke = tauriInvoke();
  if (invoke) {
    return invoke<UsageSummary>("update_usage_budget", {
      dailyBudgetUsd,
      warnAtPercent,
    });
  }
  return postJson<UsageSummary>("/api/usage/budget", {
    daily_budget_usd: dailyBudgetUsd,
    warn_at_percent: warnAtPercent,
  });
}

/** Sets or clears an optional per-workflow daily spend cap (USD). */
export async function updateUsageWorkflowCap(
  source: UsageSource,
  capUsd: number | null
): Promise<UsageSummary> {
  const invoke = tauriInvoke();
  if (invoke) {
    return invoke<UsageSummary>("update_usage_workflow_cap", {
      source,
      capUsd,
    });
  }
  return postJson<UsageSummary>("/api/usage/workflow-cap", {
    source,
    cap_usd: capUsd,
  });
}

/** Clears usage ledger events for a session or the whole workspace. */
export async function clearUsageLedger(sessionId?: string): Promise<UsageSummary> {
  const invoke = tauriInvoke();
  if (invoke) {
    return invoke<UsageSummary>("clear_usage_ledger", {
      sessionId: sessionId ?? null,
    });
  }
  const qs = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : "";
  const res = await fetch(`${MOCK_BASE}/api/usage${qs}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as UsageSummary;
}

/** Exports usage ledger events as CSV text. */
export async function exportUsageCsv(sessionId?: string): Promise<string> {
  const invoke = tauriInvoke();
  if (invoke) {
    return invoke<string>("export_usage_csv", {
      sessionId: sessionId ?? null,
    });
  }
  const qs = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : "";
  const res = await fetch(`${MOCK_BASE}/api/usage/export.csv${qs}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.text();
}

/** Cross-chat transcript search (Tauri IPC in desktop, mock server HTTP in web/Playwright). */
export async function searchTranscripts(input: {
  query: string;
  case_sensitive?: boolean;
  include_inactive_branches?: boolean;
  limit?: number;
  sessions: TranscriptSession[];
}): Promise<TranscriptSearchResult> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<TranscriptSearchResult>("search_chat_transcripts", { request: input });
  return postJson<TranscriptSearchResult>("/api/transcripts/search", input);
}

/** Portable Markdown / JSON transcript export of the active branch or all branches. */
export async function exportTranscript(input: {
  title: string;
  format: TranscriptExportFormat;
  scope: TranscriptExportScope;
  messages: TranscriptMessage[];
  active_head_id: string | null;
  exported_at?: string;
}): Promise<TranscriptExport> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<TranscriptExport>("export_chat_transcript", { request: input });
  return postJson<TranscriptExport>("/api/transcripts/export", input);
}

/** Agent Memory Manager (/memory) API helpers */
export async function listMemories(filter?: {
  q?: string;
  scope?: MemoryScope;
  kind?: MemoryKind;
  project_id?: string;
}): Promise<MemoryEntry[]> {
  const params = new URLSearchParams();
  if (filter?.q && filter.q.trim()) params.set("q", filter.q.trim());
  if (filter?.scope) params.set("scope", filter.scope);
  if (filter?.kind) params.set("kind", filter.kind);
  if (filter?.project_id) params.set("project_id", filter.project_id);
  const qs = params.toString();
  const res = await fetch(`${MOCK_BASE}/api/memory${qs ? `?${qs}` : ""}`);
  if (!res.ok) throw new Error(`Failed to load memories: ${res.status}`);
  return (await res.json()) as MemoryEntry[];
}

export async function createMemory(input: CreateMemoryPayload): Promise<MemoryEntry> {
  const res = await fetch(`${MOCK_BASE}/api/memory`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = await res.json();
  if (!res.ok) throw new Error((data as { error?: string }).error || `Create memory failed: ${res.status}`);
  return data as MemoryEntry;
}

export async function updateMemory(id: string, input: UpdateMemoryPayload): Promise<MemoryEntry> {
  const res = await fetch(`${MOCK_BASE}/api/memory/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = await res.json();
  if (!res.ok) throw new Error((data as { error?: string }).error || `Update memory failed: ${res.status}`);
  return data as MemoryEntry;
}

export async function deleteMemory(id: string): Promise<MemoryEntry> {
  const res = await fetch(`${MOCK_BASE}/api/memory/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  const data = await res.json();
  if (!res.ok) throw new Error((data as { error?: string }).error || `Delete memory failed: ${res.status}`);
  return data as MemoryEntry;
}

export async function fetchMemoryContext(
  projectId?: string,
  maxChars?: number
): Promise<MemoryContextBlock> {
  const params = new URLSearchParams();
  if (projectId) params.set("project_id", projectId);
  if (maxChars !== undefined) params.set("max_chars", String(maxChars));
  const qs = params.toString();
  const res = await fetch(`${MOCK_BASE}/api/memory/context${qs ? `?${qs}` : ""}`);
  if (!res.ok) throw new Error(`Failed to build memory context: ${res.status}`);
  return (await res.json()) as MemoryContextBlock;
}

export async function exportMemoriesMarkdown(projectId?: string): Promise<MemoryExport> {
  const params = new URLSearchParams();
  if (projectId) params.set("project_id", projectId);
  const qs = params.toString();
  const res = await fetch(`${MOCK_BASE}/api/memory/export${qs ? `?${qs}` : ""}`);
  if (!res.ok) throw new Error(`Failed to export memories: ${res.status}`);
  return (await res.json()) as MemoryExport;
}

export async function runCrossModelReview(
  request: CrossModelReviewRequest
): Promise<CrossModelReviewReport> {
  const res = await fetch(`${MOCK_BASE}/api/review/cross-model`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(
      (data as { error?: string }).error || `Cross-model review failed: ${res.status}`
    );
  }
  return data as CrossModelReviewReport;
}

/** Builds a 600-token structured Markdown handoff pack for starting a clean fresh session. */
export async function buildContextHandoff(input: {
  title?: string;
  messages: ContextTurn[];
  focus?: string;
  max_tokens?: number;
}): Promise<HandoffPackResult> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<HandoffPackResult>("build_context_handoff", { request: input });
  return postJson<HandoffPackResult>("/api/context/handoff", input);
}

/** Lists deterministic lifecycle hooks and live security audit findings. */
export async function listHooks(): Promise<HooksListResponse> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<HooksListResponse>("list_hooks");
  const res = await fetch(`${MOCK_BASE}/api/hooks`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as HooksListResponse;
}

/** Creates a new lifecycle hook. */
export async function createHook(input: CreateHookPayload): Promise<HookDefinition> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<HookDefinition>("create_hook", { input });
  return postJson<HookDefinition>("/api/hooks", input);
}

/** Updates an existing lifecycle hook (enable/disable, fail_mode, pattern, action). */
export async function updateHook(id: string, patch: UpdateHookPayload): Promise<HookDefinition> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<HookDefinition>("update_hook", { id, patch });
  const res = await fetch(`${MOCK_BASE}/api/hooks/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as HookDefinition;
}

/** Deletes a lifecycle hook by id. */
export async function deleteHook(id: string): Promise<void> {
  const invoke = tauriInvoke();
  if (invoke) {
    await invoke<void>("delete_hook", { id });
    return;
  }
  const res = await fetch(`${MOCK_BASE}/api/hooks/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

/** Dry-runs enabled hooks for a lifecycle event against a sample payload. */
export async function evaluateHooks(input: {
  event: HookEvent;
  payload: string;
}): Promise<HookEvaluationResult> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<HookEvaluationResult>("evaluate_hooks", { request: input });
  return postJson<HookEvaluationResult>("/api/hooks/evaluate", input);
}

/** Exports all lifecycle hooks as portable hooks.json with exact UTF-8 byte count. */
export async function exportHooksJson(): Promise<HookExport> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<HookExport>("export_hooks_json");
  const res = await fetch(`${MOCK_BASE}/api/hooks/export`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as HookExport;
}

/** Toggles an MCP plugin's enabled state and syncs with the local backend. */
export async function toggleMcpPlugin(
  id: string,
  enabled?: boolean
): Promise<{ plugin: McpPluginItem; plugins?: McpPluginItem[] }> {
  const invoke = tauriInvoke();
  if (invoke) {
    const plugin = await invoke<McpPluginItem>("toggle_mcp_plugin", { id, enabled: enabled ?? null });
    return { plugin };
  }
  const res = await fetch(`${MOCK_BASE}/api/mcp/plugins/${encodeURIComponent(id)}/toggle`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(enabled === undefined ? {} : { enabled }),
  });
  if (!res.ok) throw new Error(`Toggle MCP plugin failed: ${res.status}`);
  return (await res.json()) as { plugin: McpPluginItem; plugins?: McpPluginItem[] };
}

/** Local Knowledge Base & Cited RAG Studio (/rag) API helpers */
export async function listRagDocuments(projectId?: string): Promise<RagDocument[]> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<RagDocument[]>("list_rag_documents", { projectId: projectId ?? null });
  const qs = projectId ? `?project_id=${encodeURIComponent(projectId)}` : "";
  const res = await fetch(`${MOCK_BASE}/api/rag/documents${qs}`);
  if (!res.ok) throw new Error(`Failed to list RAG documents: ${res.status}`);
  return (await res.json()) as RagDocument[];
}

export async function addRagDocument(input: AddRagDocumentPayload): Promise<RagDocument> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<RagDocument>("add_rag_document", { input });
  const res = await fetch(`${MOCK_BASE}/api/rag/documents`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(err.error ?? `HTTP ${res.status}`);
  }
  return (await res.json()) as RagDocument;
}

export async function deleteRagDocument(id: string): Promise<RagDocument> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<RagDocument>("delete_rag_document", { id });
  const res = await fetch(`${MOCK_BASE}/api/rag/documents/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`Delete RAG document failed: ${res.status}`);
  return (await res.json()) as RagDocument;
}

export async function toggleRagDocument(id: string, enabled?: boolean): Promise<RagDocument> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<RagDocument>("toggle_rag_document", { id, enabled: enabled ?? null });
  const res = await fetch(`${MOCK_BASE}/api/rag/documents/${encodeURIComponent(id)}/toggle`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(enabled === undefined ? {} : { enabled }),
  });
  if (!res.ok) throw new Error(`Toggle RAG document failed: ${res.status}`);
  return (await res.json()) as RagDocument;
}

export async function queryRagDocuments(input: {
  query: string;
  project_id?: string;
  top_k?: number;
  only_enabled?: boolean;
}): Promise<RagQueryResult> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<RagQueryResult>("query_rag_documents", { request: input });
  return postJson<RagQueryResult>("/api/rag/query", input);
}

export async function fetchRagContext(input: {
  query: string;
  project_id?: string;
  max_tokens?: number;
  top_k?: number;
  temporary_chat?: boolean;
}): Promise<RagContextBlock> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<RagContextBlock>("build_rag_context", { request: input });
  return postJson<RagContextBlock>("/api/rag/context", input);
}

export async function exportRagDocuments(format: "json" | "markdown"): Promise<RagExport> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<RagExport>("export_rag_documents", { format });
  const res = await fetch(`${MOCK_BASE}/api/rag/export?format=${encodeURIComponent(format)}`);
  if (!res.ok) throw new Error(`Export RAG documents failed: ${res.status}`);
  return (await res.json()) as RagExport;
}

/** Searches the local workspace index for @-mention candidates (files and folders). */
export async function searchWorkspaceFiles(
  query: string,
  limit = 12
): Promise<WorkspaceFileSummary[]> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<WorkspaceFileSummary[]>("search_workspace_files", { query, limit });
  const params = new URLSearchParams({ q: query, limit: String(limit) });
  const res = await fetch(`${MOCK_BASE}/api/workspace/files?${params.toString()}`);
  if (!res.ok) throw new Error(`Workspace file search failed: ${res.status}`);
  return (await res.json()) as WorkspaceFileSummary[];
}

/** Resolves attached @-mentions into a token-budgeted context block. */
export async function resolveWorkspaceContext(input: {
  paths: string[];
  mode: ContextAttachMode;
  token_budget?: number;
}): Promise<ResolvedContextBlock> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<ResolvedContextBlock>("resolve_workspace_context", { request: input });
  return postJson<ResolvedContextBlock>("/api/workspace/context/resolve", input);
}

// ---------------------------------------------------------------------------
// Local-first Deep Research Studio (/research)
// ---------------------------------------------------------------------------

export async function planDeepResearch(input: {
  topic: string;
  sources: ResearchSourceKind[];
  temporaryChat?: boolean;
}): Promise<ResearchPlan> {
  const request = {
    topic: input.topic,
    sources: input.sources,
    temporary_chat: input.temporaryChat ?? false,
  };
  const invoke = tauriInvoke();
  if (invoke) return invoke<ResearchPlan>("plan_deep_research", { request });
  return postJson<ResearchPlan>("/api/research/plan", request);
}

export async function runDeepResearch(input: {
  plan: ResearchPlan;
  sessionMessages?: ResearchSessionMessage[];
  temporaryChat?: boolean;
  memoryEntries?: MemoryEntry[];
}): Promise<ResearchReport> {
  const request = {
    plan: input.plan,
    session_messages: input.sessionMessages ?? [],
    temporary_chat: input.temporaryChat ?? false,
    memory_entries: input.memoryEntries ?? null,
  };
  const invoke = tauriInvoke();
  if (invoke) return invoke<ResearchReport>("run_deep_research", { request });
  return postJson<ResearchReport>("/api/research/run", request);
}

// ---------------------------------------------------------------------------
// Local-first Git & PR Workflow Workbench (/git)
// ---------------------------------------------------------------------------

export async function fetchGitWorkflowSnapshot(path?: string): Promise<GitWorkflowSnapshot> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<GitWorkflowSnapshot>("git_workflow_snapshot", { path: path ?? null });
  const qs = path ? `?path=${encodeURIComponent(path)}` : "";
  const res = await fetch(`${MOCK_BASE}/api/git/status${qs}`);
  if (!res.ok) throw new Error(`/api/git/status failed: ${res.status}`);
  return res.json();
}

export async function fetchGitFileDiff(file: string, path?: string): Promise<GitFileDiff> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<GitFileDiff>("git_file_diff", { path: path ?? null, file });
  const params = new URLSearchParams({ file });
  if (path) params.set("path", path);
  const res = await fetch(`${MOCK_BASE}/api/git/diff?${params.toString()}`);
  if (!res.ok) throw new Error(`/api/git/diff failed: ${res.status}`);
  return res.json();
}

export async function draftGitCommitMessage(path?: string): Promise<GitCommitDraft> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<GitCommitDraft>("git_draft_commit", { path: path ?? null });
  return postJson<GitCommitDraft>("/api/git/draft-commit", { path: path ?? null });
}

export async function draftGitPrDescription(path?: string): Promise<GitPrDraft> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<GitPrDraft>("git_draft_pr", { path: path ?? null });
  return postJson<GitPrDraft>("/api/git/draft-pr", { path: path ?? null });
}

// ---------------------------------------------------------------------------
// Live Multimodal Mode (/live)
// ---------------------------------------------------------------------------

export async function listLiveSessions(): Promise<LiveSession[]> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<LiveSession[]>("live_list_sessions");
  const res = await fetch(`${MOCK_BASE}/api/live/sessions`);
  if (!res.ok) throw new Error(`/api/live/sessions failed: ${res.status}`);
  return res.json();
}

export async function createLiveSession(
  modelId: string,
  channels?: LiveChannelConfig
): Promise<LiveSession> {
  const invoke = tauriInvoke();
  if (invoke) {
    return invoke<LiveSession>("live_create_session", {
      modelId,
      channels: channels ?? null,
    });
  }
  return postJson<LiveSession>("/api/live/sessions", {
    model_id: modelId,
    channels: channels ?? null,
  });
}

export async function updateLiveSessionState(
  id: string,
  opts: {
    state?: LiveSessionState;
    toggleChannel?: LiveChannel;
    channelEnabled?: boolean;
    muteAll?: boolean;
  }
): Promise<LiveSession> {
  const invoke = tauriInvoke();
  if (invoke) {
    return invoke<LiveSession>("live_update_state", {
      id,
      state: opts.state ?? null,
      toggleChannel: opts.toggleChannel ?? null,
      channelEnabled: opts.channelEnabled ?? null,
      muteAll: opts.muteAll ?? null,
    });
  }
  return postJson<LiveSession>(`/api/live/sessions/${encodeURIComponent(id)}/state`, {
    state: opts.state ?? null,
    toggle_channel: opts.toggleChannel ?? null,
    channel_enabled: opts.channelEnabled ?? null,
    mute_all: opts.muteAll ?? null,
  });
}

export async function submitLiveInput(
  id: string,
  input: { kind: LiveInputKind; label?: string; prompt: string }
): Promise<{ session: LiveSession; turn: LiveTurn }> {
  const invoke = tauriInvoke();
  if (invoke) {
    return invoke<{ session: LiveSession; turn: LiveTurn }>("live_submit_input", {
      id,
      kind: input.kind,
      label: input.label ?? null,
      prompt: input.prompt,
    });
  }
  return postJson<{ session: LiveSession; turn: LiveTurn }>(
    `/api/live/sessions/${encodeURIComponent(id)}/input`,
    {
      kind: input.kind,
      label: input.label ?? null,
      prompt: input.prompt,
    }
  );
}

export async function fetchLiveSessionSummary(id: string): Promise<LiveSessionSummary> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<LiveSessionSummary>("live_session_summary", { id });
  const res = await fetch(`${MOCK_BASE}/api/live/sessions/${encodeURIComponent(id)}/summary`);
  if (!res.ok) throw new Error(`/api/live/sessions/${id}/summary failed: ${res.status}`);
  return res.json();
}

// ---------------------------------------------------------------------------
// Local-First 3D Modeling Workbench (/3d)
// ---------------------------------------------------------------------------

export async function listModeling3dPresets(): Promise<ModelPresetSummary[]> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<ModelPresetSummary[]>("modeling3d_list_presets");
  const res = await fetch(`${MOCK_BASE}/api/modeling3d/presets`);
  if (!res.ok) throw new Error(`/api/modeling3d/presets failed: ${res.status}`);
  return res.json();
}

export async function loadModeling3dPreset(presetId: string): Promise<BuiltModelResponse> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<BuiltModelResponse>("modeling3d_load_preset", { presetId });
  const res = await fetch(`${MOCK_BASE}/api/modeling3d/presets/${encodeURIComponent(presetId)}`);
  if (!res.ok) throw new Error(`/api/modeling3d/presets/${presetId} failed: ${res.status}`);
  return res.json();
}

export async function buildModeling3dScene(scene: ModelScene): Promise<BuiltModelResponse> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<BuiltModelResponse>("modeling3d_build_scene", { scene });
  return postJson<BuiltModelResponse>("/api/modeling3d/build", scene);
}

export async function exportModeling3dScene(
  scene: ModelScene,
  format: ModelExportFormat
): Promise<ModelExportResult> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<ModelExportResult>("modeling3d_export_scene", { scene, format });
  return postJson<ModelExportResult>("/api/modeling3d/export", { scene, format });
}


// ---------------------------------------------------------------------------
// Local-First Audio Overview Studio (/audio)
// ---------------------------------------------------------------------------

export async function generateAudioOverview(
  request: AudioOverviewRequest
): Promise<AudioOverview> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<AudioOverview>("audio_overview_generate", { request });
  return postJson<AudioOverview>("/api/audio-overview/generate", request);
}

export async function askAudioHosts(request: AudioQaRequest): Promise<AudioOverview> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<AudioOverview>("audio_overview_ask", { request });
  return postJson<AudioOverview>("/api/audio-overview/ask", request);
}

export async function exportAudioOverview(
  overview: AudioOverview,
  format: AudioExportFormat
): Promise<AudioExportResult> {
  const invoke = tauriInvoke();
  if (invoke) return invoke<AudioExportResult>("audio_overview_export", { overview, format });
  return postJson<AudioExportResult>("/api/audio-overview/export", { overview, format });
}
