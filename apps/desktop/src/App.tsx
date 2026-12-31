import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArtifactCanvas } from "./components/ArtifactCanvas";
import { ChatSidebar } from "./components/ChatSidebar";
import { CommandPalette, PaletteAction } from "./components/CommandPalette";
import { Composer, SLASH_COMMANDS } from "./components/Composer";
import { DictationHud } from "./components/DictationHud";
import { ModelCompareDrawer } from "./components/ModelCompareDrawer";
import { ContextCompactDrawer } from "./components/ContextCompactDrawer";
import { CommandTerminalDrawer } from "./components/CommandTerminalDrawer";
import { RewindDrawer } from "./components/RewindDrawer";
import { UsageLedgerDrawer } from "./components/UsageLedgerDrawer";
import { TranscriptDrawer, TranscriptDrawerTab } from "./components/TranscriptDrawer";
import { MemoryDrawer } from "./components/MemoryDrawer";
import { CrossModelReviewDrawer } from "./components/CrossModelReviewDrawer";
import { HooksDrawer } from "./components/HooksDrawer";
import { RagDrawer } from "./components/RagDrawer";
import { ResearchDrawer } from "./components/ResearchDrawer";
import { GitWorkflowDrawer } from "./components/GitWorkflowDrawer";
import { LiveMultimodalDrawer } from "./components/LiveMultimodalDrawer";
import { Modeling3dDrawer } from "./components/Modeling3dDrawer";
import { AudioOverviewDrawer } from "./components/AudioOverviewDrawer";
import { SubAgentsDrawer } from "./components/SubAgentsDrawer";
import { ScheduledRoutinesView } from "./components/ScheduledRoutinesView";
import { SkillsView } from "./components/SkillsView";
import { SettingsModal } from "./components/SettingsModal";
import {
  ArtifactsGalleryView,
  PluginsView,
  ProjectsView,
} from "./components/WorkspaceViews";
import {
  cleanupDictationPassA,
  fetchMemoryContext,
  fetchRagContext,
  resolveWorkspaceContext,
  toggleMcpPlugin,
  createRoutine,
  deleteRoutine,
  fetchHardware,
  fetchMcpPlugins,
  fetchRecommendations,
  createSkill,
  deleteSkill,
  expandSkillInput,
  fetchRoutines,
  fetchUsageSummary,
  recordUsageEvent,
  fetchSkills,
  fetchWorkspaceRules,
  parseExecutionPlan,
  planCheckpointRewind,
  resolveConversationBranch,
  clearPromptQueue,
  enqueuePrompt,
  fetchContextBudget,
  fetchPromptQueue,
  popLatestQueuedPrompt,
  popNextQueuedPrompt,
  removeQueuedPrompt,
  setPromptQueuePaused,
  takeQueuedPrompt,
  updateQueuedPrompt,
  routeTaskViaDecisionModel,
  runRoutineNow,
  streamChatCompletion,
  toggleRoutine,
} from "./lib/api";
import {
  activeBranchMessages,
  newNodeId,
  normalizeMessageTree,
  resolveBranchesLocally,
  sanitizeMessagesForStorage,
  type BranchAction,
  type BranchView,
} from "./lib/branches";
import {
  ActiveView,
  ArtifactItem,
  MemoryContextBlock,
  RagCitationHit,
  CrossModelReviewReport,
  CatalogSlot,
  ChatMessageItem,
  ChatSessionItem,
  CommandAuditEntry,
  CommandExecutionPolicy,
  DictationState,
  DictationStyle,
  ExecutionPlan,
  HardwareProfile,
  McpPluginItem,
  ModelRef,
  ModelSlotsConfig,
  PreferencePriority,
  ProjectActivitySummary,
  ProjectItem,
  SubAgentBatchReport,
  ModelComparisonCandidate,
  PromptQueueSnapshot,
  UsageSummary,
  TranscriptMessage,
  TranscriptSearchHit,
  ChatCheckpoint,
  DEFAULT_CONTEXT_WINDOW_TOKENS,
  AutoCompactThreshold,
  ContextAttachMode,
  ResolvedContextBlock,
  CompactionResult,
  ContextBudget,
  effectiveMaxOutputTokens,
  REASONING_EFFORT_LABELS,
  ReasoningEffort,
  ReasoningEffortSetting,
  Recommendation,
  RestoreScope,
  RoutineArtifact,
  RoutineCadence,
  RoutineSafetyPolicy,
  ScheduledRoutine,
  SkillDefinition,
  SkillScope,
  SettingsTab,
  ThemeMode,
  WorkspaceMode,
  WorkspaceRulesItem,
} from "./types/domain";

const STORAGE_KEY = "super-forge.workspace.v1";
const DRAFT_STORAGE_KEY = "super-forge.composer-draft.v1";

function loadDraft(): string {
  try {
    return window.localStorage.getItem(DRAFT_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

const INITIAL_CHAT_MODELS: ModelRef[] = [
  { id: "qwen2.5-coder-7b-q4", displayName: "Qwen2.5-Coder 7B", provider: "llama_cpp" },
  { id: "deepseek-r1-distill-8b", displayName: "DeepSeek-R1-Distill 8B", provider: "llama_cpp" },
  { id: "llama-3.3-70b-q4", displayName: "Llama 3.3 70B", provider: "open_ai_compat" },
];

const INITIAL_SLOTS: ModelSlotsConfig = {
  defaultChatMode: "auto_delegate",
  defaultChatModel: INITIAL_CHAT_MODELS[0],
  decisionModel: {
    id: "qwen2.5-1.5b-decision",
    displayName: "Qwen2.5 1.5B Decision",
    provider: "llama_cpp",
  },
  sttModel: null,
  ttsModel: null,
  multimodalModel: null,
};

const INITIAL_PROJECTS: ProjectItem[] = [
  {
    id: "proj-sf",
    name: "super-forge",
    path: ".",
    pinned: true,
    description: "Main Rust + Tauri v2 Super Forge monorepo.",
  },
  {
    id: "proj-core",
    name: "sf-core",
    path: "crates/sf-core",
    pinned: false,
    description: "Core domain crates: sessions, slots, gating, and routines.",
  },
  {
    id: "proj-desktop",
    name: "apps/desktop",
    path: "apps/desktop",
    pinned: false,
    description: "Tauri v2 desktop frontend and Playwright E2E suite.",
  },
];

const INITIAL_ARTIFACTS: ArtifactItem[] = [
  {
    id: "art-seed-1",
    title: "routines.rs",
    language: "rust",
    source: "workspace",
    updatedAt: "Dec 18",
    accent: "blue",
    code: `pub struct ScheduledRoutine {
    pub id: Uuid,
    pub name: String,
    pub cadence: RoutineCadence,
    pub safety_policy: RoutineSafetyPolicy,
    pub enabled: bool,
}`,
  },
  {
    id: "art-seed-2",
    title: "decision-policy.json",
    language: "json",
    source: "routine",
    updatedAt: "Dec 18",
    accent: "emerald",
    code: `{
  "fast_path_allow": ["cargo test", "git status", "git diff"],
  "fast_path_deny": ["rm -rf /", "| sh", "| bash"],
  "decision_model": "qwen2.5-1.5b-decision"
}`,
  },
  {
    id: "art-seed-3",
    title: "workspace-arch.md",
    language: "markdown",
    source: "workspace",
    updatedAt: "Dec 17",
    accent: "slate",
    code: `# Super Forge Architecture
- Rust Cargo workspace (sf-core, sf-models, sf-decision, sf-dictation)
- Local-first runtimes: llama.cpp, Ollama, ONNX speech
- Tauri v2 desktop shell with offline Silkscreen pixel headers`,
  },
];

let idCounter = 1;
function nextUid(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  idCounter += 1;
  return `${prefix}-${Date.now()}-${idCounter}`;
}

/** Deterministic completion-token estimate (~chars / 4), 0 for blank text. */
function estimateCompletionTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return Math.ceil(Array.from(trimmed).length / 4);
}

function nowLabel(): string {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function shortDateLabel(): string {
  return new Date().toLocaleDateString([], { month: "short", day: "numeric" });
}

function makeSession(title = "New chat", branchName = "main", projectId = "proj-sf", mode: WorkspaceMode = "chat"): ChatSessionItem {
  return {
    id: nextUid("chat"),
    title,
    branchName,
    projectId,
    mode,
    pinned: false,
    updatedAt: nowLabel(),
    messages: [],
    checkpoints: [],
  };
}

function extractFirstCodeBlock(text: string): { code: string; title: string; language: string } | null {
  const match = text.match(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/);
  if (!match) return null;
  const language = match[1]?.trim() || "snippet";
  const code = match[2].trim();
  if (!code) return null;
  return { code, title: `artifact.${language}`, language };
}

interface PersistedState {
  theme?: ThemeMode;
  sessions?: ChatSessionItem[];
  activeSessionId?: string;
  projects?: ProjectItem[];
  activeProjectId?: string;
  artifacts?: ArtifactItem[];
  slots?: ModelSlotsConfig;
  reasoningEffort?: ReasoningEffortSetting | string;
  persistentMode?: boolean;
  rules?: WorkspaceRulesItem;
  planMode?: boolean;
  autoCompactThreshold?: AutoCompactThreshold;
  dictationStyle?: DictationStyle;
  mcpPluginOverrides?: Record<string, boolean>;
}

function loadPersisted(): PersistedState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as PersistedState) : {};
  } catch {
    return {};
  }
}

export function App() {
  const persisted = useMemo(() => loadPersisted(), []);

  const [theme, setTheme] = useState<ThemeMode>(persisted.theme ?? "dark");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>("chat");
  const [activeView, setActiveView] = useState<ActiveView>("chat");

  const [projects, setProjects] = useState<ProjectItem[]>(
    persisted.projects && persisted.projects.length > 0 ? persisted.projects : INITIAL_PROJECTS
  );
  const [activeProjectId, setActiveProjectId] = useState<string>(
    persisted.activeProjectId ?? INITIAL_PROJECTS[0].id
  );

  const [sessions, setSessions] = useState<ChatSessionItem[]>(() => {
    if (persisted.sessions && persisted.sessions.length > 0) {
      return persisted.sessions.map((s) => {
        const sanitized = sanitizeMessagesForStorage(s.messages, s.activeHeadId);
        const messages = normalizeMessageTree(sanitized.messages);
        const headKnown =
          sanitized.activeHeadId === null ||
          messages.some((m) => m.id === sanitized.activeHeadId);
        return {
          ...s,
          messages,
          activeHeadId: headKnown
            ? sanitized.activeHeadId
            : messages.length > 0
              ? messages[messages.length - 1].id
              : null,
        };
      });
    }
    return [makeSession()];
  });

  const [activeSessionId, setActiveSessionId] = useState<string>(
    () => persisted.activeSessionId || ""
  );

  useEffect(() => {
    if (!activeSessionId || !sessions.some((s) => s.id === activeSessionId)) {
      if (sessions.length > 0) setActiveSessionId(sessions[0].id);
    }
  }, [activeSessionId, sessions]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0],
    [sessions, activeSessionId]
  );

  // Strict ancestor-only path of the active branch (never includes inactive sibling branches).
  const activeMessages = useMemo(
    () =>
      activeSession
        ? activeBranchMessages(activeSession.messages, activeSession.activeHeadId)
        : [],
    [activeSession]
  );

  // Branch view (fork points + sibling switchers) resolved by sf-core via the mock server.
  const [branchView, setBranchView] = useState<BranchView | null>(null);
  useEffect(() => {
    if (!activeSession) {
      setBranchView(null);
      return;
    }
    const head = activeSession.activeHeadId ?? null;
    setBranchView(resolveBranchesLocally(activeSession.messages, head));
    let cancelled = false;
    resolveConversationBranch(activeSession.messages, head)
      .then((view) => {
        if (!cancelled) setBranchView(view);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeSession]);

  const [artifacts, setArtifacts] = useState<ArtifactItem[]>(
    persisted.artifacts && persisted.artifacts.length > 0 ? persisted.artifacts : INITIAL_ARTIFACTS
  );

  const [input, setInput] = useState(loadDraft);
  const draftIsPrivate = activeSession?.temporary ?? false;

  // Autosave the unsent composer draft so a reload, crash, or quit never loses it.
  // Temporary (private) chats never write their drafts to disk.
  useEffect(() => {
    try {
      if (input && !draftIsPrivate) window.localStorage.setItem(DRAFT_STORAGE_KEY, input);
      else window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // Ignore storage quota errors
    }
  }, [input, draftIsPrivate]);

  const [attachedFiles, setAttachedFiles] = useState<string[]>([]);
  const [contextMode, setContextMode] = useState<ContextAttachMode>("inline");
  const [attachBudget, setAttachBudget] = useState<number>(1200);
  const [lastContextBlock, setLastContextBlock] = useState<ResolvedContextBlock | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingSessionId, setStreamingSessionId] = useState<string | null>(null);
  const [promptQueue, setPromptQueue] = useState<PromptQueueSnapshot>({
    session_id: "",
    items: [],
    count: 0,
    paused: false,
  });
  const wasStreamingRef = useRef(false);
  const queueDrainLockRef = useRef(false);
  const [subAgentsOpen, setSubAgentsOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareInitialPrompt, setCompareInitialPrompt] = useState("");
  const [subAgentsRunningProjectId, setSubAgentsRunningProjectId] = useState<string | null>(null);
  const [contextDrawerOpen, setContextDrawerOpen] = useState(false);
  const [commandTerminalOpen, setCommandTerminalOpen] = useState(false);
  const [commandTerminalInitial, setCommandTerminalInitial] = useState<string | undefined>(undefined);
  const [commandPolicyMode, setCommandPolicyMode] = useState<CommandExecutionPolicy>("confirm_all");
  const [commandAuditLog, setCommandAuditLog] = useState<CommandAuditEntry[]>([]);
  const [contextFocus, setContextFocus] = useState("");
  const [autoCompactThreshold, setAutoCompactThreshold] = useState<AutoCompactThreshold>(() => {
    const v = persisted.autoCompactThreshold;
    return v === 50 || v === 75 || v === 90 || v === 0 ? v : 75;
  });
  const [contextBudget, setContextBudget] = useState<ContextBudget | null>(null);
  const [syncedBudgetKey, setSyncedBudgetKey] = useState<string | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);

  const [slots, setSlots] = useState<ModelSlotsConfig>(persisted.slots ?? INITIAL_SLOTS);
  const [availableChatModels, setAvailableChatModels] = useState<ModelRef[]>(INITIAL_CHAT_MODELS);
  const [selectedModelValue, setSelectedModelValue] = useState<string>(
    persisted.slots?.defaultChatMode === "direct" && persisted.slots?.defaultChatModel
      ? persisted.slots.defaultChatModel.id
      : "auto_delegate"
  );
  const [reasoningEffort, setReasoningEffort] = useState<ReasoningEffortSetting>(() => {
    const saved = persisted.reasoningEffort;
    if (
      saved === "auto" ||
      saved === "low" ||
      saved === "medium" ||
      saved === "high" ||
      saved === "extra_high"
    ) {
      return saved;
    }
    return "auto";
  });
  const [persistentMode, setPersistentMode] = useState<boolean>(
    () => persisted.persistentMode === true
  );
  const [planMode, setPlanMode] = useState<boolean>(
    () => persisted.planMode === true
  );

  // Unified Settings modal
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("models");

  // Hardware & recommender
  const [hardwareSummary, setHardwareSummary] = useState("Detecting local hardware...");
  const [hardwareProfile, setHardwareProfile] = useState<HardwareProfile | null>(null);
  const [recSlot, setRecSlot] = useState<CatalogSlot>("chat");
  const [recPriority, setRecPriority] = useState<PreferencePriority>("balanced");
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [loadingRecs, setLoadingRecs] = useState(false);

  // Rules & MCP Plugins
  const [rules, setRules] = useState<WorkspaceRulesItem>(
    persisted.rules ?? {
      filename: "SUPERFORGE.md",
      content: "# Super Forge Project Rules\n- Prefer small, testable Rust and TypeScript modules.\n",
    }
  );
  const [rulesLoaded, setRulesLoaded] = useState<boolean>(Boolean(persisted.rules));
  const [rulesSavedNotice, setRulesSavedNotice] = useState(false);
  const [mcpPlugins, setMcpPlugins] = useState<McpPluginItem[]>([]);

  // Scheduled Routines (flagship feature)
  const [routines, setRoutines] = useState<ScheduledRoutine[]>([]);
  const [runningRoutineId, setRunningRoutineId] = useState<string | null>(null);
  const [routineError, setRoutineError] = useState<string | null>(null);
  const [skills, setSkills] = useState<SkillDefinition[]>([]);
  const [skillError, setSkillError] = useState<string | null>(null);

  // Dictation & Live mode
  const [dictationState, setDictationState] = useState<DictationState>("idle");
  const [dictationStyle, setDictationStyle] = useState<DictationStyle>(persisted.dictationStyle ?? "Polished");
  const [dictationCommandInstruction, setDictationCommandInstruction] = useState("");
  const [liveSessionActive, setLiveSessionActive] = useState(false);
  const [liveDrawerOpen, setLiveDrawerOpen] = useState(false);
  const [modeling3dOpen, setModeling3dOpen] = useState(false);
  const [audioOverviewOpen, setAudioOverviewOpen] = useState(false);
  const dictationTimersRef = useRef<number[]>([]);
  // Monotonic run id: bumped on every new dictation run and on cancel, so an
  // in-flight async cleanup pass can detect cancellation and bail out.
  const dictationRunIdRef = useRef(0);

  // Polite gating notice
  const [gatingNotice, setGatingNotice] = useState<{
    feature: string;
    message: string;
    targetSlot: CatalogSlot;
  } | null>(null);

  // Artifact Canvas
  const [activeArtifact, setActiveArtifact] = useState<{ title: string; code: string } | null>(null);

  // Usage & Cost Ledger drawer + live summary
  const [usageDrawerOpen, setUsageDrawerOpen] = useState(false);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [transcriptTab, setTranscriptTab] = useState<TranscriptDrawerTab>("find");
  const [transcriptQuery, setTranscriptQuery] = useState("");
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const [usageSummary, setUsageSummary] = useState<UsageSummary | null>(null);
  const [memoryDrawerOpen, setMemoryDrawerOpen] = useState(false);
  const [reviewDrawerOpen, setReviewDrawerOpen] = useState(false);
  const [hooksDrawerOpen, setHooksDrawerOpen] = useState(false);
  const [ragDrawerOpen, setRagDrawerOpen] = useState(false);
  const [researchDrawerOpen, setResearchDrawerOpen] = useState(false);
  const [gitDrawerOpen, setGitDrawerOpen] = useState(false);
  const [researchInitialTopic, setResearchInitialTopic] = useState("");
  const [ragInitialQuery, setRagInitialQuery] = useState("");
  const [mcpPluginOverrides, setMcpPluginOverrides] = useState<Record<string, boolean>>(
    () => persisted.mcpPluginOverrides ?? {}
  );

  function handleToggleMcpPlugin(id: string) {
    const current = mcpPlugins.find((p) => p.id === id);
    const nextEnabled = current ? !current.enabled : true;
    setMcpPlugins((prev) =>
      prev.map((p) => (p.id === id ? { ...p, enabled: nextEnabled } : p))
    );
    setMcpPluginOverrides((prev) => ({ ...prev, [id]: nextEnabled }));
    toggleMcpPlugin(id, nextEnabled).catch(() => {});
  }
  const [reviewInitialTitle, setReviewInitialTitle] = useState("");
  const [reviewInitialContent, setReviewInitialContent] = useState("");
  const [reviewInitialFocus, setReviewInitialFocus] = useState("");
  const [memoryContextBlock, setMemoryContextBlock] = useState<MemoryContextBlock | null>(null);

  // Quick Search / Command Palette (Ctrl+K / Ctrl+P / Sidebar Search)
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Interactive Rewind Timeline Drawer + transparent status notice
  const [rewindOpen, setRewindOpen] = useState(false);
  const [rewindNotice, setRewindNotice] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  // Persist workspace state cleanly to localStorage
  useEffect(() => {
    try {
      const persistedSessions = sessions
        .filter((s) => !s.temporary)
        .map((s) => {
          // Strip empty streaming placeholders, walk activeHeadId back along the SAME branch,
          // and clear stale streaming flags so message actions are never locked out on reload.
          const sanitized = sanitizeMessagesForStorage(s.messages, s.activeHeadId);
          return {
            ...s,
            messages: sanitized.messages,
            activeHeadId: sanitized.activeHeadId,
          };
        });
      const payload: PersistedState = {
        theme,
        sessions: persistedSessions,
        activeSessionId: persistedSessions.some((s) => s.id === activeSessionId)
          ? activeSessionId
          : persistedSessions[0]?.id ?? "",
        projects,
        activeProjectId,
        artifacts,
        slots,
        reasoningEffort,
        persistentMode,
        rules,
        autoCompactThreshold,
        planMode,
        dictationStyle,
        mcpPluginOverrides,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    theme,
    sessions,
    activeSessionId,
    projects,
    activeProjectId,
    artifacts,
    slots,
    reasoningEffort,
    persistentMode,
    rules,
    autoCompactThreshold,
    planMode,
    dictationStyle,
    mcpPluginOverrides,
  ]);

  useEffect(() => {
    let cancelled = false;
    fetchMemoryContext(activeProjectId)
      .then((block) => {
        if (!cancelled) setMemoryContextBlock(block);
      })
      .catch(() => {
        // Mock server may be offline
      });
    return () => {
      cancelled = true;
    };
  }, [activeProjectId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeSession?.messages.length, isStreaming]);

  // Initial backend hydration
  useEffect(() => {
    fetchHardware()
      .then((res) => {
        setHardwareProfile(res.profile);
        setHardwareSummary(res.summary);
      })
      .catch(() => {
        setHardwareSummary("Local host · hardware telemetry offline");
      });

    fetchMcpPlugins()
      .then((plugins) => {
        const overrides = persisted.mcpPluginOverrides ?? {};
        const merged = plugins.map((p) =>
          Object.prototype.hasOwnProperty.call(overrides, p.id)
            ? { ...p, enabled: overrides[p.id] }
            : p
        );
        setMcpPlugins(merged);
        for (const p of merged) {
          if (Object.prototype.hasOwnProperty.call(overrides, p.id)) {
            toggleMcpPlugin(p.id, overrides[p.id]).catch(() => {});
          }
        }
      })
      .catch(() => {});

    fetchSkills()
      .then((items) => setSkills(items))
      .catch(() => {});

    fetchWorkspaceRules()
      .then((r) => {
        if (!persisted.rules) setRules(r);
      })
      .catch(() => {})
      .finally(() => {
        setRulesLoaded(true);
      });

    fetchRoutines()
      .then((list) => setRoutines(list))
      .catch(() => {});

    fetchUsageSummary()
      .then((summary) => setUsageSummary(summary))
      .catch(() => {});
  }, [persisted.rules]);

  // Load recommendations when Settings -> Models is open or slot/priority changes
  useEffect(() => {
    if (!settingsOpen || settingsTab !== "models") return;
    let cancelled = false;
    setLoadingRecs(true);
    fetchRecommendations(recSlot, recPriority)
      .then((res) => {
        if (cancelled) return;
        setHardwareProfile(res.hardware);
        setHardwareSummary(res.summary);
        setRecommendations(res.recommendations);
      })
      .catch(() => {
        if (!cancelled) setRecommendations([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingRecs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [settingsOpen, settingsTab, recSlot, recPriority]);

  useEffect(() => {
    if (!activeSessionId) return;
    let cancelled = false;
    fetchPromptQueue(activeSessionId)
      .then((snap) => {
        if (!cancelled) setPromptQueue(snap);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeSessionId]);

  const stopActiveStream = useCallback(() => {
    if (streamAbortRef.current) {
      streamAbortRef.current.abort();
      streamAbortRef.current = null;
    }
    setIsStreaming(false);
    setStreamingSessionId(null);
  }, []);

  const openSettings = useCallback((tab: SettingsTab = "models") => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  }, []);

  const updateActiveSession = useCallback(
    (updater: (session: ChatSessionItem) => ChatSessionItem) => {
      setSessions((prev) =>
        prev.map((s) => (s.id === activeSession.id ? updater(s) : s))
      );
    },
    [activeSession?.id]
  );

  const handleNewChat = useCallback(
    (projectIdOverride?: string) => {
      stopActiveStream();
      const targetProjectId = projectIdOverride ?? activeProjectId;
      const next = makeSession("New chat", "main", targetProjectId, workspaceMode);
      setSessions((prev) => [next, ...prev]);
      setActiveSessionId(next.id);
      setActiveView("chat");
      setActiveArtifact(null);
      setGatingNotice(null);
    },
    [activeProjectId, stopActiveStream, workspaceMode]
  );

  const handleDeleteSession = useCallback(
    (id: string) => {
      // Abort the active SSE stream whenever the deleted chat is either active OR streaming in the background.
      if (id === activeSessionId || id === streamingSessionId) {
        stopActiveStream();
      }
      const remaining = sessions.filter((s) => s.id !== id);
      if (remaining.length === 0) {
        const fresh = makeSession("New chat", "main", activeProjectId);
        setSessions([fresh]);
        setActiveSessionId(fresh.id);
        return;
      }
      setSessions(remaining);
      if (id === activeSessionId) {
        setActiveSessionId(remaining[0].id);
      }
    },
    [activeProjectId, activeSessionId, sessions, stopActiveStream, streamingSessionId]
  );

  const handleTogglePinSession = useCallback((id: string) => {
    setSessions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, pinned: !s.pinned } : s))
    );
  }, []);

  const handleCreateCheckpoint = useCallback(
    (customLabel?: string) => {
      if (!activeSession) return;
      const count = activeMessages.length;
      const lastMsg = activeMessages[count - 1];
      const cp: ChatCheckpoint = {
        id: nextUid("cp"),
        label:
          customLabel ??
          `Checkpoint #${activeSession.checkpoints.length + 1} (${count} msgs)`,
        kind: "manual",
        preview: lastMsg
          ? lastMsg.content.slice(0, 72) + (lastMsg.content.length > 72 ? "…" : "")
          : "Start of conversation",
        messageCount: count,
        artifactSnapshot: activeArtifact ? { ...activeArtifact } : null,
        timestamp: nowLabel(),
      };
      updateActiveSession((s) => ({
        ...s,
        checkpoints: [...s.checkpoints, cp],
      }));
      return cp.label;
    },
    [activeSession, activeMessages, activeArtifact, updateActiveSession]
  );

  const handleRewindToCheckpoint = useCallback(
    async (checkpointId: string, scope: RestoreScope) => {
      if (!activeSession) return false;
      const idx = activeSession.checkpoints.findIndex((c) => c.id === checkpointId);
      if (idx === -1) return false;
      const target = activeSession.checkpoints[idx];
      const checkpointsAfterTarget = Math.max(0, activeSession.checkpoints.length - (idx + 1));

      stopActiveStream();
      const report = await planCheckpointRewind({
        current_message_count: activeMessages.length,
        target_message_count: target.messageCount,
        checkpoint_label: target.label,
        scope,
        checkpoints_after_target: checkpointsAfterTarget,
      });

      updateActiveSession((s) => {
        const path = activeBranchMessages(s.messages, s.activeHeadId);
        const keep = path.slice(0, report.restored_message_count);
        // Drop the active-branch messages after the checkpoint (linear chats behave as before).
        const removed = new Set(path.slice(report.restored_message_count).map((m) => m.id));
        let messages = s.messages.filter((m) => !removed.has(m.id));
        // Branches hanging off removed nodes go with them.
        let changed = true;
        while (changed) {
          const alive = new Set(messages.map((m) => m.id));
          const next = messages.filter((m) => !m.parentId || alive.has(m.parentId));
          changed = next.length !== messages.length;
          messages = next;
        }
        return {
          ...s,
          messages,
          activeHeadId: keep.length > 0 ? keep[keep.length - 1].id : null,
          checkpoints: s.checkpoints.slice(0, idx + 1),
          updatedAt: nowLabel(),
        };
      });

      if (report.restores_artifact) {
        setActiveArtifact(target.artifactSnapshot ?? null);
      }

      setRewindOpen(false);
      setRewindNotice(
        `Rewound to "${report.checkpoint_label}" (${report.removed_message_count} msg${report.removed_message_count === 1 ? "" : "s"} removed${report.restores_artifact ? ", artifact restored" : ", artifact kept"}). ${report.external_scope_note}`
      );
      return true;
    },
    [activeSession, activeMessages, stopActiveStream, updateActiveSession]
  );

  const openCommandTerminal = useCallback((initialCmd?: string) => {
    setCommandTerminalInitial(initialCmd?.trim() || undefined);
    setCommandTerminalOpen(true);
  }, []);

  const openReviewDrawer = useCallback(
    (opts?: { title?: string; content?: string; focus?: string }) => {
      const lastAssistant = [...activeMessages]
        .reverse()
        .find((m) => m.role === "assistant" && m.content.trim().length > 0);
      const defaultTitle =
        opts?.title ??
        activeArtifact?.title ??
        (lastAssistant ? `${activeSession?.title ?? "Chat"} — Last Reply` : "Workspace Snippet");
      const defaultContent =
        opts?.content ??
        activeArtifact?.code ??
        lastAssistant?.content ??
        "";
      setReviewInitialTitle(defaultTitle);
      setReviewInitialContent(defaultContent);
      setReviewInitialFocus(opts?.focus ?? "");
      setReviewDrawerOpen(true);
    },
    [activeArtifact, activeMessages, activeSession?.title]
  );

  const openContextDrawer = useCallback((focus = "") => {
    setContextFocus(focus);
    setContextDrawerOpen(true);
  }, []);

  const closeContextDrawer = useCallback(() => setContextDrawerOpen(false), []);

  const openTranscriptDrawer = useCallback((tab: TranscriptDrawerTab, query = "") => {
    setTranscriptTab(tab);
    setTranscriptQuery(query);
    setTranscriptOpen(true);
  }, []);
  const closeTranscriptDrawer = useCallback(() => setTranscriptOpen(false), []);

  const transcriptSessions = useMemo(
    () =>
      sessions.map((s) => ({
        id: s.id,
        title: s.title,
        temporary: s.temporary,
        active_head_id: s.activeHeadId ?? null,
        messages: s.messages.map(
          (m): TranscriptMessage => ({
            id: m.id,
            parent_id: m.parentId ?? null,
            role: m.role,
            content: m.content,
            model_used: m.modelUsed ?? null,
            timestamp: m.timestamp ?? null,
            created_at_ms: m.createdAtMs ?? null,
          })
        ),
      })),
    [sessions]
  );

  // Jump to a search hit: open its chat, switch to the hit's branch when it lives on an
  // inactive sibling, then scroll to and highlight the exact message.
  const handleTranscriptJump = useCallback(
    (hit: TranscriptSearchHit) => {
      const target = sessions.find((s) => s.id === hit.session_id);
      if (!target) return;
      setActiveSessionId(target.id);
      if (target.projectId) setActiveProjectId(target.projectId);
      setActiveView("chat");
      if (!hit.on_active_branch) {
        // Restore that sibling branch's latest leaf so the hit and its follow-ups are visible.
        let leaf = hit.message_id;
        const seen = new Set<string>([leaf]);
        for (;;) {
          const children = target.messages.filter((m) => m.parentId === leaf && !seen.has(m.id));
          if (children.length === 0) break;
          const next = children.reduce((best, m) =>
            (m.createdAtMs ?? 0) >= (best.createdAtMs ?? 0) ? m : best
          );
          leaf = next.id;
          seen.add(leaf);
        }
        setSessions((prev) =>
          prev.map((s) => (s.id === target.id ? { ...s, activeHeadId: leaf } : s))
        );
      }
      setHighlightedMessageId(hit.message_id);
      setTranscriptOpen(false);
    },
    [sessions]
  );

  useEffect(() => {
    if (!highlightedMessageId) return;
    const timer = window.setTimeout(() => {
      document
        .querySelector(`[data-node-id="${CSS.escape(highlightedMessageId)}"]`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 60);
    const clear = window.setTimeout(() => setHighlightedMessageId(null), 4000);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(clear);
    };
  }, [highlightedMessageId, activeSessionId]);

  // Replaces the active branch with the compacted summary + kept recent messages, saving the
  // pre-compaction tree so it can be restored in one click. Inactive sibling branches are kept.
  const handleApplyCompaction = useCallback(
    (result: CompactionResult, keepRecent: number) => {
      if (!activeSession) return;
      stopActiveStream();
      updateActiveSession((s) => {
        const path = activeBranchMessages(s.messages, s.activeHeadId);
        if (path.length <= keepRecent) return s;
        const olderIds = new Set(path.slice(0, path.length - keepRecent).map((m) => m.id));
        const kept = path.slice(path.length - keepRecent);
        const summaryId = newNodeId();
        const summaryParent = path[0].parentId ?? null;
        const now = Date.now();
        const relinked = new Map<string, string | null>();
        kept.forEach((m, i) => relinked.set(m.id, i === 0 ? summaryId : kept[i - 1].id));
        const messages: ChatMessageItem[] = s.messages
          .filter((m) => !olderIds.has(m.id))
          .map((m) => {
            const parentId = relinked.get(m.id);
            if (parentId !== undefined) return { ...m, parentId };
            // Siblings of a removed older message re-attach where the summary now sits.
            if (m.parentId && olderIds.has(m.parentId)) return { ...m, parentId: summaryParent };
            return m;
          });
        messages.push({
          id: summaryId,
          parentId: summaryParent,
          createdAtMs: (kept[0]?.createdAtMs ?? now) - 1,
          role: "assistant",
          content: result.summary_markdown,
          modelUsed: "super-forge",
          timestamp: nowLabel(),
        });
        return {
          ...s,
          messages,
          activeHeadId: kept.length > 0 ? kept[kept.length - 1].id : summaryId,
          compactionSnapshot: {
            messages: s.messages,
            activeHeadId: s.activeHeadId ?? null,
            checkpoints: s.checkpoints,
          },
          updatedAt: nowLabel(),
        };
      });
      setContextDrawerOpen(false);
      setRewindNotice(
        `Compacted ${result.compacted_count} earlier message${result.compacted_count === 1 ? "" : "s"} into a summary, kept ${result.kept_count} recent (saved ~${result.tokens_saved.toLocaleString()} tokens). Use Restore Pre-Compaction Snapshot to undo.`
      );
    },
    [activeSession, stopActiveStream, updateActiveSession]
  );

  const handleRestoreCompaction = useCallback(() => {
    if (!activeSession?.compactionSnapshot) return;
    stopActiveStream();
    updateActiveSession((s) => {
      const snap = s.compactionSnapshot;
      if (!snap) return s;
      return {
        ...s,
        messages: snap.messages,
        activeHeadId: snap.activeHeadId,
        checkpoints: snap.checkpoints,
        compactionSnapshot: null,
        updatedAt: nowLabel(),
      };
    });
    setRewindNotice("Restored the conversation to its pre-compaction state.");
  }, [activeSession, stopActiveStream, updateActiveSession]);

  const handleBranchSession = useCallback(
    (systemNote?: string) => {
      if (!activeSession) return null;
      const branchIndex = sessions.length + 1;
      const branchName = `branch-${branchIndex}`;
      const forkedMessages: ChatMessageItem[] = [
        ...activeBranchMessages(activeSession.messages, activeSession.activeHeadId),
      ];
      if (systemNote) {
        forkedMessages.push({
          id: newNodeId(),
          parentId: forkedMessages.length > 0 ? forkedMessages[forkedMessages.length - 1].id : null,
          createdAtMs: Date.now(),
          role: "assistant",
          content: systemNote.replace("{branch}", branchName),
          modelUsed: "super-forge",
          timestamp: nowLabel(),
        });
      }
      const forked: ChatSessionItem = {
        id: nextUid("chat"),
        title:
          activeSession.title === "New chat"
            ? `Branch ${branchIndex}`
            : `${activeSession.title} (${branchName})`,
        branchName,
        parentBranchName: activeSession.branchName,
        projectId: activeSession.projectId,
        mode: activeSession.mode ?? workspaceMode,
        pinned: false,
        updatedAt: nowLabel(),
        messages: forkedMessages,
        activeHeadId: forkedMessages.length > 0 ? forkedMessages[forkedMessages.length - 1].id : null,
        checkpoints: [...activeSession.checkpoints],
      };
      setSessions((prev) => [forked, ...prev]);
      setActiveSessionId(forked.id);
      setActiveView("chat");
      return branchName;
    },
    [activeSession, sessions.length]
  );

  const handleChangeProject = useCallback(
    (projectId: string) => {
      setActiveProjectId(projectId);
      if (activeSession) {
        updateActiveSession((s) => ({ ...s, projectId }));
      }
    },
    [activeSession, updateActiveSession]
  );

  const appendSystemNote = useCallback(
    (content: string) => {
      const noteId = newNodeId();
      updateActiveSession((s) => {
        const path = activeBranchMessages(s.messages, s.activeHeadId);
        return {
          ...s,
          updatedAt: nowLabel(),
          activeHeadId: noteId,
          messages: [
            ...s.messages,
            {
              id: noteId,
              parentId: path.length > 0 ? path[path.length - 1].id : null,
              createdAtMs: Date.now(),
              role: "assistant",
              content,
              modelUsed: "super-forge",
              timestamp: nowLabel(),
            },
          ],
        };
      });
    },
    [updateActiveSession]
  );

  const handleActivateModel = (slot: CatalogSlot, modelRef: ModelRef) => {
    setSlots((prev) => {
      if (slot === "chat") return { ...prev, defaultChatModel: modelRef };
      if (slot === "decision") return { ...prev, decisionModel: modelRef };
      if (slot === "stt") return { ...prev, sttModel: modelRef };
      if (slot === "tts") return { ...prev, ttsModel: modelRef };
      return { ...prev, multimodalModel: modelRef };
    });

    if (slot === "chat") {
      setAvailableChatModels((prev) =>
        prev.some((m) => m.id === modelRef.id) ? prev : [modelRef, ...prev]
      );
    }
    if (slot === "stt" || slot === "multimodal" || slot === "decision") {
      setGatingNotice(null);
    }
  };

  const handleClearSlot = (slot: CatalogSlot) => {
    setSlots((prev) => {
      if (slot === "chat") return { ...prev, defaultChatModel: null };
      if (slot === "decision") return { ...prev, decisionModel: null };
      if (slot === "stt") return { ...prev, sttModel: null, ttsModel: null };
      if (slot === "tts") return { ...prev, ttsModel: null };
      if (slot === "multimodal") {
        setLiveSessionActive(false);
        return { ...prev, multimodalModel: null };
      }
      return prev;
    });
  };

  const cancelDictation = useCallback(() => {
    dictationRunIdRef.current += 1;
    for (const id of dictationTimersRef.current) {
      window.clearTimeout(id);
    }
    dictationTimersRef.current = [];
    setDictationState("idle");
  }, []);

  const handleTriggerDictation = useCallback(() => {
    if (!slots.sttModel) {
      setGatingNotice({
        feature: "Voice Dictation",
        message:
          "Voice dictation requires an active STT model. Download and activate one in Settings → Models.",
        targetSlot: "stt",
      });
      return;
    }

    if (dictationState !== "idle") {
      cancelDictation();
      return;
    }

    setGatingNotice(null);
    setDictationState("recording");
    dictationRunIdRef.current += 1;
    const runId = dictationRunIdRef.current;

    const t1 = window.setTimeout(() => setDictationState("transcribing"), 400);
    const t2 = window.setTimeout(() => setDictationState("cleaning"), 800);
    const t3 = window.setTimeout(async () => {
      if (dictationRunIdRef.current !== runId) return;
      setDictationState("injecting");
      const rawSample = "um inspect the the superforge workspace build period";
      let cleaned =
        dictationStyle === "Verbatim"
          ? rawSample
          : "Inspect the Super Forge workspace build.";
      try {
        cleaned = await cleanupDictationPassA(rawSample, dictationStyle);
      } catch {
        // Fallback when mock server is offline
      }
      if (dictationRunIdRef.current !== runId) return;
      setInput((prev) => (prev ? `${prev} ${cleaned}` : cleaned));
      const t4 = window.setTimeout(() => {
        if (dictationRunIdRef.current === runId) setDictationState("idle");
      }, 350);
      dictationTimersRef.current.push(t4);
    }, 1200);

    dictationTimersRef.current = [t1, t2, t3];
  }, [slots.sttModel, dictationState, dictationStyle, cancelDictation]);

  const handleTriggerLiveMode = useCallback(() => {
    setGatingNotice(null);
    setLiveDrawerOpen(true);
  }, []);

  // Scheduled Routines handlers
  const handleCreateRoutine = async (input: {
    name: string;
    prompt: string;
    project_path: string;
    cadence: RoutineCadence;
    model_slot: string;
    safety_policy: RoutineSafetyPolicy;
  }) => {
    setRoutineError(null);
    try {
      const created = await createRoutine(input);
      setRoutines((prev) => [created, ...prev]);
    } catch (err) {
      setRoutineError(err instanceof Error ? err.message : "Failed to create routine");
    }
  };

  const handleToggleRoutine = async (id: string) => {
    setRoutineError(null);
    try {
      const res = await toggleRoutine(id);
      setRoutines((prev) =>
        prev.map((r) => (r.id === id ? { ...r, enabled: res.enabled } : r))
      );
    } catch (err) {
      setRoutineError(err instanceof Error ? err.message : "Failed to toggle routine");
    }
  };

  const handleRunRoutine = async (id: string) => {
    setRoutineError(null);
    setRunningRoutineId(id);
    try {
      const run = await runRoutineNow(id);
      setRoutines((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                last_run_at_ms: run.started_at_ms,
                run_history: [run, ...r.run_history].slice(0, 25),
              }
            : r
        )
      );
      if (run.artifact) {
        const newArt: ArtifactItem = {
          id: nextUid("art"),
          title: run.artifact.title,
          language: run.artifact.language,
          code: run.artifact.content,
          source: "routine",
          updatedAt: shortDateLabel(),
          accent: "emerald",
        };
        setArtifacts((prev) => [newArt, ...prev.filter((a) => a.title !== newArt.title)].slice(0, 12));
      }
    } catch (err) {
      setRoutineError(err instanceof Error ? err.message : "Failed to run routine");
    } finally {
      setRunningRoutineId(null);
    }
  };

  const handleDeleteRoutine = async (id: string) => {
    setRoutineError(null);
    try {
      await deleteRoutine(id);
      setRoutines((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setRoutineError(err instanceof Error ? err.message : "Failed to delete routine");
    }
  };

  const handleCreateSkill = async (input: {
    command: string;
    name: string;
    description: string;
    scope: SkillScope;
    template: string;
    tags: string[];
  }): Promise<boolean> => {
    setSkillError(null);
    try {
      const created = await createSkill(input);
      setSkills((prev) => [...prev, created]);
      return true;
    } catch (err) {
      setSkillError(err instanceof Error ? err.message : "Failed to save skill");
      return false;
    }
  };

  const handleDeleteSkill = async (id: string) => {
    setSkillError(null);
    try {
      await deleteSkill(id);
      setSkills((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setSkillError(err instanceof Error ? err.message : "Failed to delete skill");
    }
  };

  const handleUseSkill = (command: string) => {
    setInput(`${command} `);
    setActiveView("chat");
  };

  const handleSwitchWorkspaceMode = useCallback(
    (nextMode: WorkspaceMode) => {
      setWorkspaceMode(nextMode);
      if (activeSession) {
        updateActiveSession((s) => ({ ...s, mode: nextMode }));
      }
    },
    [activeSession, updateActiveSession]
  );

  const handleOpenRoutineArtifact = (art: RoutineArtifact) => {
    setActiveArtifact({ title: art.title, code: art.content });
  };

  const openCompare = (promptOverride?: string) => {
    const lastUser = [...activeMessages].reverse().find((m) => m.role === "user");
    setCompareInitialPrompt(promptOverride ?? (input.trim() || lastUser?.content || ""));
    setCompareOpen(true);
  };

  /** Adopts one comparison candidate into the active branch, preserving the tree links. */
  const handleAdoptComparison = (prompt: string, candidate: ModelComparisonCandidate) => {
    if (!activeSession || isStreaming) return;
    const path = activeBranchMessages(activeSession.messages, activeSession.activeHeadId);
    const tail = path.length > 0 ? path[path.length - 1] : null;
    const cleanPrompt = prompt.trim();
    const latestUserIsPrompt =
      tail !== null && tail.role === "user" && tail.content.trim() === cleanPrompt;
    const now = Date.now();
    const appended: ChatMessageItem[] = [];
    let parentId: string | null = tail ? tail.id : null;
    if (!latestUserIsPrompt) {
      const userNode: ChatMessageItem = {
        id: newNodeId(),
        parentId,
        createdAtMs: now,
        role: "user",
        content: cleanPrompt,
        timestamp: nowLabel(),
      };
      appended.push(userNode);
      parentId = userNode.id;
    }
    const modelName =
      availableChatModels.find((m) => m.id === candidate.model_id)?.displayName ?? candidate.model_id;
    const assistantNode: ChatMessageItem = {
      id: newNodeId(),
      parentId,
      createdAtMs: now + 1,
      role: "assistant",
      content: candidate.content,
      modelUsed: modelName,
      routedVia: `Side-by-side compare · ${modelName}`,
      latencyMs: candidate.latency_ms,
      completionTokens: candidate.completion_tokens,
      timestamp: nowLabel(),
    };
    appended.push(assistantNode);
    const sessionId = activeSession.id;
    setSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? {
              ...s,
              title:
                path.length === 0
                  ? cleanPrompt.slice(0, 36) + (cleanPrompt.length > 36 ? "…" : "")
                  : s.title,
              messages: [...s.messages, ...appended],
              activeHeadId: assistantNode.id,
              updatedAt: nowLabel(),
            }
          : s
      )
    );
    setActiveView("chat");
    setCompareOpen(false);
  };

  const handleSubmit = async (overridePrompt?: string, overridePlanMode?: boolean, overrideAttachedFiles?: string[]) => {
    const rawPrompt = (overridePrompt ?? input).trim();
    if (!rawPrompt || streamAbortRef.current !== null || !activeSession) return;
    const effectivePlanMode = overridePlanMode ?? planMode;
    if (overridePrompt === undefined) setInput("");
    setGatingNotice(null);

    // Handle slash commands locally
    if (rawPrompt.startsWith("/")) {
      const cmd = rawPrompt.split(/\s+/)[0].toLowerCase();
      if (cmd === "/help") {
        appendSystemNote(
          SLASH_COMMANDS.map((c) => `${c.command} — ${c.description}`).join("\n")
        );
        return;
      }
      if (cmd === "/clear") {
        stopActiveStream();
        updateActiveSession((s) => ({ ...s, messages: [], activeHeadId: null, checkpoints: [], compactionSnapshot: null, updatedAt: nowLabel() }));
        setActiveArtifact(null);
        setRewindNotice(null);
        return;
      }
      if (cmd === "/compact") {
        openContextDrawer(rawPrompt.replace(/^\S+/, "").trim());
        return;
      }
      if (cmd === "/usage") {
        setUsageDrawerOpen(true);
        return;
      }
      if (cmd === "/focus") {
        toggleFocusMode();
        return;
      }
      if (cmd === "/settings") {
        openSettings("models");
        return;
      }
      if (cmd === "/plan") {
        const next = !planMode;
        setPlanMode(next);
        appendSystemNote(
          next
            ? "Read-Only Plan Mode enabled — Super Forge will draft a structured implementation plan for your approval before making edits or running commands."
            : "Read-Only Plan Mode disabled — returned to standard execution mode."
        );
        return;
      }
      if (cmd === "/persistent") {
        const next = !persistentMode;
        setPersistentMode(next);
        appendSystemNote(
          next
            ? "Persistent Mode enabled — maximum output tokens doubled (2x) with multi-stage verification."
            : "Persistent Mode disabled — restored standard 1x maximum output tokens."
        );
        return;
      }
      if (cmd === "/scheduled") {
        setActiveView("scheduled");
        return;
      }
      if (cmd === "/skills") {
        setActiveView("skills");
        return;
      }
      if (cmd === "/checkpoint") {
        const label = handleCreateCheckpoint();
        appendSystemNote(`Saved ${label}.`);
        return;
      }
      if (cmd === "/rewind") {
        setRewindOpen(true);
        return;
      }
      if (cmd === "/branch") {
        handleBranchSession("Branched conversation onto {branch}.");
        return;
      }
      if (cmd === "/compare") {
        const rest = rawPrompt.slice(cmd.length).trim();
        openCompare(rest || undefined);
        return;
      }
      if (cmd === "/run") {
        const rest = rawPrompt.slice(cmd.length).trim();
        openCommandTerminal(rest || undefined);
        return;
      }
      if (cmd === "/queue") {
        const rest = rawPrompt.slice(cmd.length).trim();
        const lowerRest = rest.toLowerCase();
        if (!rest) {
          appendSystemNote(
            `Prompt queue: ${promptQueue.count} item(s), ${promptQueue.paused ? "paused" : "active"}. Use /queue <prompt>, /queue pause, /queue resume, or /queue clear.`
          );
          return;
        }
        if (lowerRest === "pause") {
          const snap = await setPromptQueuePaused(activeSession.id, true);
          setPromptQueue(snap);
          appendSystemNote("Prompt queue paused.");
          return;
        }
        if (lowerRest === "resume") {
          const snap = await setPromptQueuePaused(activeSession.id, false);
          setPromptQueue(snap);
          appendSystemNote("Prompt queue resumed.");
          return;
        }
        if (lowerRest === "clear") {
          const snap = await clearPromptQueue(activeSession.id);
          setPromptQueue(snap);
          appendSystemNote("Cleared queued follow-up prompts.");
          return;
        }
        const snap = await enqueuePrompt({
          sessionId: activeSession.id,
          content: rest,
          attachedFiles: [...attachedFiles],
          planMode: effectivePlanMode,
        });
        setPromptQueue(snap);
        setAttachedFiles([]);
        return;
      }
      if (cmd === "/find") {
        openTranscriptDrawer("find", rawPrompt.slice(cmd.length).trim());
        return;
      }
      if (cmd === "/export") {
        openTranscriptDrawer("export");
        return;
      }
      if (cmd === "/memory") {
        setMemoryDrawerOpen(true);
        return;
      }
      if (cmd === "/critique") {
        openReviewDrawer({ focus: rawPrompt.slice(cmd.length).trim() });
        return;
      }
      if (cmd === "/hooks") {
        setHooksDrawerOpen(true);
        return;
      }
      if (cmd === "/rag") {
        setRagInitialQuery(rawPrompt.slice(cmd.length).trim());
        setRagDrawerOpen(true);
        return;
      }
      if (cmd === "/git") {
        setGitDrawerOpen(true);
        return;
      }
      if (cmd === "/live") {
        setLiveDrawerOpen(true);
        return;
      }
      if (cmd === "/3d") {
        setModeling3dOpen(true);
        return;
      }
      if (cmd === "/audio") {
        setAudioOverviewOpen(true);
        return;
      }
      if (cmd === "/research") {
        setResearchInitialTopic(rawPrompt.slice(cmd.length).trim());
        setResearchDrawerOpen(true);
        return;
      }
    }

    // Polite capability gate if Auto-Delegate is selected without a Decision Model
    if (selectedModelValue === "auto_delegate" && !slots.decisionModel) {
      setGatingNotice({
        feature: "Auto-Delegate Routing",
        message:
          "Auto-Delegate requires an active Decision Model. Activate one in Settings → Models or pick a direct chat model.",
        targetSlot: "decision",
      });
      setInput(rawPrompt);
      return;
    }

    // Expand custom reusable skills (e.g. /review <args>) via backend
    let effectiveRawPrompt = rawPrompt;
    let skillUsed: { command: string; name: string; scope: SkillScope } | undefined;
    if (rawPrompt.startsWith("/")) {
      const expanded = await expandSkillInput(rawPrompt);
      if (expanded) {
        effectiveRawPrompt = expanded.expanded_prompt;
        skillUsed = {
          command: expanded.command,
          name: expanded.skill_name,
          scope: expanded.scope,
        };
      }
    }

    const filesForTurn = overrideAttachedFiles ?? attachedFiles;
    // Merge chip attachments with inline "@path" mentions typed in the prompt, then resolve the
    // actual file/folder contents under the chosen token budget (path-only mode attaches paths).
    const inlineMentions = Array.from(
      effectiveRawPrompt.matchAll(/(^|\s)@([A-Za-z0-9_][A-Za-z0-9_./-]*)/g)
    ).map((m) => m[2].replace(/[./]+$/, ""));
    const contextPaths = [...filesForTurn];
    for (const m of inlineMentions) {
      if (m && !contextPaths.includes(m)) contextPaths.push(m);
    }
    let resolvedContext: ResolvedContextBlock | null = null;
    if (contextPaths.length > 0) {
      resolvedContext = await resolveWorkspaceContext({
        paths: contextPaths,
        mode: contextMode,
        token_budget: attachBudget,
      }).catch(() => null);
    }
    setLastContextBlock(resolvedContext && resolvedContext.items.length > 0 ? resolvedContext : null);
    const contextPrefix =
      resolvedContext && resolvedContext.markdown.trim()
        ? `${resolvedContext.markdown.trim()}\n\n`
        : contextPaths.length > 0
          ? `[Context: ${contextPaths.map((f) => `@${f}`).join(", ")}]\n`
          : "";
    const prompt = `${contextPrefix}${effectiveRawPrompt}`;
    if (overrideAttachedFiles === undefined) {
      setAttachedFiles([]);
    }

    const targetSessionId = activeSession.id;
    const priorPath = activeBranchMessages(activeSession.messages, activeSession.activeHeadId);
    const priorContext: { role: string; content: string }[] = [];
    if (!activeSession.temporary && rules.content.trim()) {
      priorContext.push({
        role: "system",
        content: "Workspace rules & memory (" + rules.filename + "):\n" + rules.content.trim(),
      });
    }
    if (!activeSession.temporary && memoryContextBlock?.markdown.trim()) {
      priorContext.push({
        role: "system",
        content: memoryContextBlock.markdown.trim(),
      });
    }
    if (!activeSession.temporary) {
      const ragBlock = await fetchRagContext({
        query: prompt,
        project_id: activeProjectId,
        temporary_chat: false,
      }).catch(() => null);
      if (ragBlock && !ragBlock.suppressed && ragBlock.markdown.trim()) {
        priorContext.push({
          role: "system",
          content: ragBlock.markdown.trim(),
        });
      }
    }
    for (const m of priorPath) {
      if (m.content.trim()) priorContext.push({ role: m.role, content: m.content });
    }
    const userMsg: ChatMessageItem = {
      id: newNodeId(),
      parentId: priorPath.length > 0 ? priorPath[priorPath.length - 1].id : null,
      createdAtMs: Date.now(),
      role: "user",
      content: prompt,
      skillUsed,
      timestamp: nowLabel(),
    };

    const assistantId = newNodeId();
    const isFirstMessage = priorPath.length === 0;
    const derivedTitle = isFirstMessage
      ? rawPrompt.slice(0, 36) + (rawPrompt.length > 36 ? "…" : "")
      : activeSession.title;

    let targetModelId =
      selectedModelValue === "auto_delegate"
        ? slots.defaultChatModel?.id ?? "qwen2.5-coder-7b-q4"
        : selectedModelValue;
    let routedVia: string | undefined;
    let resolvedEffort: ReasoningEffort | undefined =
      reasoningEffort === "auto" ? undefined : reasoningEffort;
    const effortWasAuto = reasoningEffort === "auto";

    const abortController = new AbortController();
    streamAbortRef.current = abortController;
    const responseStartedAt = performance.now();
    setIsStreaming(true);
    setStreamingSessionId(activeSession.id);

    const autoCheckpoint: ChatCheckpoint = {
      id: nextUid("cp-auto"),
      label: `Before prompt #${priorPath.filter((m) => m.role === "user").length + 1}`,
      kind: "auto_before_prompt",
      preview: rawPrompt.slice(0, 72) + (rawPrompt.length > 72 ? "…" : ""),
      messageCount: priorPath.length,
      artifactSnapshot: activeArtifact ? { ...activeArtifact } : null,
      timestamp: nowLabel(),
    };
    setRewindNotice(null);

    setSessions((prev) =>
      prev.map((s) =>
        s.id === targetSessionId
          ? {
              ...s,
              title: derivedTitle,
              updatedAt: nowLabel(),
              activeHeadId: assistantId,
              checkpoints: [...s.checkpoints, autoCheckpoint],
              messages: [
                ...s.messages,
                userMsg,
                {
                  id: assistantId,
                  parentId: userMsg.id,
                  createdAtMs: Date.now() + 1,
                  role: "assistant",
                  content: "",
                  streaming: true,
                  timestamp: nowLabel(),
                },
              ],
            }
          : s
      )
    );

    try {
      if (selectedModelValue === "auto_delegate" && slots.decisionModel) {
        try {
          const decision = await routeTaskViaDecisionModel(
            slots.decisionModel.id,
            prompt,
            availableChatModels.map((m) => m.id),
            reasoningEffort,
            persistentMode,
            abortController.signal,
            effectivePlanMode
          );
          if (decision?.target_model) {
            targetModelId = decision.target_model;
            routedVia = `Auto-Delegate → ${decision.target_model}`;
          }
          if (decision?.reasoning_effort) {
            resolvedEffort = decision.reasoning_effort;
          }
        } catch (err) {
          if (abortController.signal.aborted) throw err;
          routedVia = `Auto-Delegate → ${targetModelId}`;
        }
      }

      const requestedMaxTokens =
        resolvedEffort !== undefined
          ? effectiveMaxOutputTokens(resolvedEffort, persistentMode)
          : reasoningEffort !== "auto"
            ? effectiveMaxOutputTokens(reasoningEffort, persistentMode)
            : undefined;

      const result = await streamChatCompletion(
        targetModelId,
        prompt,
        (delta) => {
          setSessions((prev) =>
            prev.map((s) => {
              if (s.id !== targetSessionId) return s;
              return {
                ...s,
                messages: s.messages.map((m) =>
                  m.id === assistantId ? { ...m, content: m.content + delta } : m
                ),
              };
            })
          );
        },
        reasoningEffort,
        persistentMode,
        requestedMaxTokens,
        abortController.signal,
        effectivePlanMode,
        priorContext
      );

      const extracted = extractFirstCodeBlock(result.content);
      const parsedPlan =
        result.planMode || effectivePlanMode
          ? await parseExecutionPlan(result.content, rawPrompt.slice(0, 60))
          : undefined;

      setSessions((prev) =>
        prev.map((s) => {
          if (s.id !== targetSessionId) return s;
          return {
            ...s,
            updatedAt: nowLabel(),
            messages: s.messages.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: result.content,
                    modelUsed: result.model,
                    routedVia,
                    reasoningEffort: result.reasoningEffort ?? resolvedEffort,
                    reasoningEffortAuto: effortWasAuto,
                    persistentMode: result.persistentMode ?? persistentMode,
                    planMode: Boolean(result.planMode ?? effectivePlanMode),
                    plan: parsedPlan,
                    maxTokensBudget: result.maxTokens ?? requestedMaxTokens,
                    artifactCode: extracted?.code,
                    artifactTitle: extracted?.title,
                    streaming: false,
                    latencyMs: Math.max(1, Math.round(performance.now() - responseStartedAt)),
                    completionTokens: estimateCompletionTokens(result.content),
                  }
                : m
            ),
          };
        })
      );

      const turnLatencyMs = Math.max(1, Math.round(performance.now() - responseStartedAt));
      const promptTok = estimateCompletionTokens(rawPrompt);
      const completionTok = estimateCompletionTokens(result.content);
      void recordUsageEvent({
        sessionId: targetSessionId,
        modelId: result.model || "qwen2.5-coder-7b-q4",
        source: "chat",
        promptTokens: promptTok,
        completionTokens: completionTok,
        latencyMs: turnLatencyMs,
      })
        .then(() => fetchUsageSummary())
        .then((ws) => setUsageSummary(ws))
        .catch(() => {});

      if (extracted) {
        setActiveArtifact({ title: extracted.title, code: extracted.code });
        const newArt: ArtifactItem = {
          id: nextUid("art"),
          title: extracted.title,
          language: extracted.language,
          code: extracted.code,
          source: "chat",
          updatedAt: shortDateLabel(),
          accent: "blue",
        };
        setArtifacts((prev) => [newArt, ...prev.filter((a) => a.title !== newArt.title)].slice(0, 12));
      }
    } catch (err) {
      const aborted = abortController.signal.aborted;
      const errText = aborted
        ? "Generation stopped."
        : `Unable to reach local model endpoint (${err instanceof Error ? err.message : "offline"}).`;
      setSessions((prev) =>
        prev.map((s) => {
          if (s.id !== targetSessionId) return s;
          return {
            ...s,
            messages: s.messages.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: m.content ? `${m.content}\n\n[${errText}]` : errText,
                    streaming: false,
                  }
                : m
            ),
          };
        })
      );
    } finally {
      if (streamAbortRef.current === abortController) {
        streamAbortRef.current = null;
        setIsStreaming(false);
        setStreamingSessionId(null);
      }
    }
  };


  const handleQueuePrompt = async () => {
    const trimmed = input.trim();
    if (!trimmed || !activeSession) return;
    setInput("");
    const snap = await enqueuePrompt({
      sessionId: activeSession.id,
      content: trimmed,
      attachedFiles: [...attachedFiles],
      planMode,
    });
    setPromptQueue(snap);
    setAttachedFiles([]);
  };

  const handleRecallLastQueued = async () => {
    if (!activeSession) return;
    const { item, snapshot } = await popLatestQueuedPrompt(activeSession.id);
    setPromptQueue(snapshot);
    if (item) {
      setInput(item.content);
      if (item.attached_files.length > 0) {
        setAttachedFiles(item.attached_files);
      }
    }
  };

  const handleEditQueuedPrompt = async (itemId: string, content: string) => {
    if (!activeSession) return;
    const snap = await updateQueuedPrompt({
      sessionId: activeSession.id,
      itemId,
      content,
    });
    setPromptQueue(snap);
  };

  const handleMoveQueuedPrompt = async (itemId: string, delta: number) => {
    if (!activeSession) return;
    const snap = await updateQueuedPrompt({
      sessionId: activeSession.id,
      itemId,
      delta,
    });
    setPromptQueue(snap);
  };

  const handleRemoveQueuedPrompt = async (itemId: string) => {
    if (!activeSession) return;
    const snap = await removeQueuedPrompt(activeSession.id, itemId);
    setPromptQueue(snap);
  };

  const handleSendQueuedNow = async (itemId: string) => {
    if (!activeSession) return;
    const { item, snapshot } = await takeQueuedPrompt(activeSession.id, itemId);
    setPromptQueue(snapshot);
    if (isStreaming) {
      stopActiveStream();
    }
    void handleSubmit(item.content, item.plan_mode, item.attached_files);
  };

  const handleToggleQueuePaused = async () => {
    if (!activeSession) return;
    const nextPaused = !promptQueue.paused;
    const snap = await setPromptQueuePaused(activeSession.id, nextPaused);
    setPromptQueue(snap);
    // If user just resumed while idle with queued items, kick off the next item
    if (!nextPaused && !isStreaming && snap.count > 0 && !queueDrainLockRef.current) {
      queueDrainLockRef.current = true;
      try {
        const { item, snapshot: after } = await popNextQueuedPrompt(activeSession.id);
        setPromptQueue(after);
        if (item) {
          void handleSubmit(item.content, item.plan_mode, item.attached_files);
        }
      } finally {
        queueDrainLockRef.current = false;
      }
    }
  };

  const handleClearQueue = async () => {
    if (!activeSession) return;
    const snap = await clearPromptQueue(activeSession.id);
    setPromptQueue(snap);
  };

  // Auto-drain FIFO queued follow-ups when an active stream completes
  useEffect(() => {
    const justFinishedStream = wasStreamingRef.current && !isStreaming;
    wasStreamingRef.current = isStreaming;
    if (
      !justFinishedStream ||
      !activeSession ||
      promptQueue.session_id !== activeSession.id ||
      promptQueue.paused ||
      promptQueue.count === 0 ||
      queueDrainLockRef.current
    ) {
      return;
    }
    queueDrainLockRef.current = true;
    popNextQueuedPrompt(activeSession.id)
      .then(({ item, snapshot }) => {
        setPromptQueue(snapshot);
        if (item) {
          void handleSubmit(item.content, item.plan_mode, item.attached_files);
        }
      })
      .catch(() => {})
      .finally(() => {
        queueDrainLockRef.current = false;
      });
  }, [isStreaming, activeSession, promptQueue]);

  const handleTogglePlanStep = useCallback((messageId: string, stepId: string) => {
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession?.id
          ? {
              ...s,
              messages: s.messages.map((m) =>
                m.id === messageId && m.plan
                  ? {
                      ...m,
                      plan: {
                        ...m.plan,
                        steps: m.plan.steps.map((st) =>
                          st.id === stepId ? { ...st, completed: !st.completed } : st
                        ),
                      },
                    }
                  : m
              ),
            }
          : s
      )
    );
  }, [activeSession?.id]);

  const handleOpenPlanAsArtifact = useCallback((plan: ExecutionPlan) => {
    const md = [
      `# ${plan.title}`,
      "",
      plan.summary,
      "",
      "## Steps",
      ...plan.steps.map((s, i) => `${i + 1}. [${s.completed ? "x" : " "}] ${s.title}`),
      "",
      "## Risks & Scope",
      ...plan.risks.map((r) => `- ${r}`),
    ].join("\n");
    setActiveArtifact({ title: plan.title, code: md });
    const newArt: ArtifactItem = {
      id: nextUid("art"),
      title: plan.title,
      language: "markdown",
      code: md,
      source: "chat",
      updatedAt: shortDateLabel(),
      accent: "emerald",
    };
    setArtifacts((prev) => [newArt, ...prev.filter((a) => a.title !== newArt.title)].slice(0, 12));
  }, []);

  const handleApproveAndExecutePlan = useCallback((messageId: string, plan: ExecutionPlan) => {
    if (isStreaming) return;
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession?.id
          ? {
              ...s,
              messages: s.messages.map((m) =>
                m.id === messageId && m.plan
                  ? { ...m, plan: { ...m.plan, status: "approved" } }
                  : m
              ),
            }
          : s
      )
    );
    setPlanMode(false);
    const pending = plan.steps.filter((s) => !s.completed);
    const stepsToRun = pending.length > 0 ? pending : plan.steps;
    const execPrompt = [
      `Execute approved plan: ${plan.title}`,
      "",
      "Steps:",
      ...stepsToRun.map((s, idx) => `${idx + 1}. ${s.title}`),
      "",
      "Verify all tests and build checks pass before finishing.",
    ].join("\n");
    void handleSubmit(execPrompt, false);
  }, [activeSession?.id, isStreaming, handleSubmit]);

  const runBranchAction = useCallback(
    async (action: BranchAction, nodeId: string) => {
      if (!activeSession || isStreaming) return;
      const head = activeSession.activeHeadId ?? null;
      let view: BranchView;
      try {
        view = await resolveConversationBranch(activeSession.messages, head, action, nodeId);
      } catch {
        view = resolveBranchesLocally(activeSession.messages, head, action, nodeId);
      }
      const sessionId = activeSession.id;
      setSessions((prev) =>
        prev.map((s) => (s.id === sessionId ? { ...s, activeHeadId: view.active_head } : s))
      );
      setBranchView(view);
    },
    [activeSession, isStreaming]
  );

  const handleToggleTemporary = useCallback(() => {
    updateActiveSession((s) => ({ ...s, temporary: !s.temporary }));
  }, [updateActiveSession]);

  // The sidebar is unmounted while Focus Mode is on, so its collapsed state survives untouched.
  const toggleFocusMode = useCallback(() => setFocusMode((active) => !active), []);

  // Global keyboard shortcuts (Ctrl/Cmd+K or Ctrl/Cmd+P for Search/Command Palette, Esc for Dictation)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "k" || e.key.toLowerCase() === "p")) {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        openTranscriptDrawer("find");
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "m") {
        e.preventDefault();
        setMemoryDrawerOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        toggleFocusMode();
      } else if (e.key === "Escape" && dictationState !== "idle") {
        cancelDictation();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dictationState, cancelDictation, toggleFocusMode]);

  const paletteActions: PaletteAction[] = useMemo(
    () => [
      { id: "new", label: "New chat", section: "Chat", shortcut: "Ctrl+K", onRun: handleNewChat },
      { id: "focus-mode", label: focusMode ? "Exit Conversation Focus Mode (/focus)" : "Enter Conversation Focus Mode (/focus)", section: "Workspace", shortcut: "Ctrl+Shift+O", onRun: toggleFocusMode },
      { id: "live-multimodal", label: "Live Multimodal Mode (/live)", section: "Workspace", shortcut: "/live", onRun: () => setLiveDrawerOpen(true) },
      { id: "modeling-3d", label: "3D Modeling Workbench (/3d)", section: "Workspace", shortcut: "/3d", onRun: () => setModeling3dOpen(true) },
      { id: "audio-overview", label: "Audio Overview Studio (/audio)", section: "Workspace", shortcut: "/audio", onRun: () => setAudioOverviewOpen(true) },
      { id: "scheduled", label: "Open Scheduled Routines", section: "Workspace", shortcut: "/scheduled", onRun: () => setActiveView("scheduled") },
      { id: "artifacts", label: "Open Artifacts Gallery", section: "Workspace", onRun: () => setActiveView("artifacts") },
      { id: "projects", label: "Open Projects", section: "Workspace", onRun: () => setActiveView("projects") },
      { id: "settings-models", label: "Models & Recommender", section: "Settings", shortcut: "Settings", onRun: () => openSettings("models") },
      { id: "settings-appearance", label: "Appearance (Dark / Light)", section: "Settings", shortcut: "Settings", onRun: () => openSettings("appearance") },
      { id: "settings-rules", label: "SUPERFORGE.md Rules", section: "Settings", shortcut: "Settings", onRun: () => openSettings("rules") },
      { id: "settings-mcp", label: "MCP Plugins", section: "Settings", shortcut: "Settings", onRun: () => openSettings("mcp") },
      { id: "branch", label: "Fork current chat branch", section: "Chat", shortcut: "/branch", onRun: () => { handleBranchSession(); } },
      { id: "queue-pause", label: promptQueue.paused ? "Resume Prompt Queue" : "Pause Prompt Queue", section: "Chat", shortcut: "/queue", onRun: () => { void handleToggleQueuePaused(); } },
      { id: "queue-clear", label: "Clear Prompt Queue", section: "Chat", shortcut: "/queue", onRun: () => { void handleClearQueue(); } },
      { id: "checkpoint", label: "Save rewind checkpoint", section: "Chat", shortcut: "/checkpoint", onRun: () => { handleCreateCheckpoint(); } },
      { id: "rewind", label: "Open Rewind Timeline", section: "Chat", shortcut: "/rewind", onRun: () => setRewindOpen(true) },
      { id: "subagents", label: "Dispatch Parallel Sub-Agents", section: "Chat", onRun: () => setSubAgentsOpen(true) },
      { id: "compare", label: "Compare models side-by-side (/compare)", section: "Chat", shortcut: "/compare", onRun: () => openCompare() },
      { id: "plan-mode", label: planMode ? "Disable Read-Only Plan Mode (/plan)" : "Enable Read-Only Plan Mode (/plan)", section: "Chat", shortcut: "/plan", onRun: () => setPlanMode((v) => !v) },
      { id: "compact", label: "Compact context (/compact)", section: "Chat", shortcut: "/compact", onRun: () => openContextDrawer() },
      { id: "usage-ledger", label: "Open Usage & Cost Ledger (/usage)", section: "Chat", shortcut: "/usage", onRun: () => setUsageDrawerOpen(true) },
      { id: "transcript-find", label: "Find in chats (/find)", section: "Chat", shortcut: "/find", onRun: () => openTranscriptDrawer("find") },
      { id: "transcript-export", label: "Export chat transcript (/export)", section: "Chat", shortcut: "/export", onRun: () => openTranscriptDrawer("export") },
      { id: "agent-memory", label: "Open Agent Memory Manager (/memory)", section: "Chat", shortcut: "/memory", onRun: () => setMemoryDrawerOpen(true) },
      { id: "cross-model-review", label: "Cross-Model Second-Opinion Review (/critique)", section: "Chat", shortcut: "/critique", onRun: () => openReviewDrawer() },
      { id: "lifecycle-hooks", label: "Open Lifecycle Hooks & Guardrails (/hooks)", section: "Chat", shortcut: "/hooks", onRun: () => setHooksDrawerOpen(true) },
      { id: "rag-studio", label: "Open Local Knowledge Base & Cited RAG (/rag)", section: "Chat", shortcut: "/rag", onRun: () => { setRagInitialQuery(""); setRagDrawerOpen(true); } },
      { id: "deep-research", label: "Deep Research Studio (/research)", section: "Chat", shortcut: "/research", onRun: () => { setResearchInitialTopic(""); setResearchDrawerOpen(true); } },
      { id: "git-pr-workbench", label: "Git & PR Workbench (/git)", section: "Workspace", shortcut: "/git", onRun: () => setGitDrawerOpen(true) },
      { id: "command-terminal", label: "Open Command Runner & Safety Gate (/run)", section: "Chat", shortcut: "/run", onRun: () => openCommandTerminal() },
      ...sessions.map((s) => {
        const lastMsg = s.messages[s.messages.length - 1];
        const preview = lastMsg
          ? lastMsg.content.replace(/\s+/g, " ").slice(0, 76) +
            (lastMsg.content.length > 76 ? "…" : "")
          : "Empty chat";
        const fullText = s.messages.map((m) => m.content).join(" ");
        return {
          id: `jump-${s.id}`,
          label: s.title,
          section: s.pinned ? "Pinned" : "Chats",
          subtitle: preview,
          searchText: fullText,
          onRun: () => {
            setActiveSessionId(s.id);
            if (s.projectId) setActiveProjectId(s.projectId);
            setActiveView("chat");
            setRewindNotice(null);
          },
        };
      }),
    ],
    [handleNewChat, openSettings, handleBranchSession, handleCreateCheckpoint, openContextDrawer, planMode, sessions]
  );

  // Exact startup Rules & Memory block injected ahead of the active branch (empty for temporary chats).
  const startupRulesText = useMemo(() => {
    if (!activeSession || activeSession.temporary || !rules.content.trim()) return "";
    return "Workspace rules & memory (" + rules.filename + "):\n" + rules.content.trim();
  }, [activeSession, rules]);

  const activeContextTurns = useMemo(
    () => activeMessages.map((m) => ({ role: m.role, content: m.content })),
    [activeMessages]
  );

  const contextBudgetKey = useMemo(
    () =>
      `${autoCompactThreshold}:${startupRulesText.length}:${activeContextTurns
        .map((t) => `${t.role}:${t.content.length}`)
        .join(",")}`,
    [autoCompactThreshold, startupRulesText, activeContextTurns]
  );

  // Live context budget from sf-core (Tauri IPC or mock server), scoped to this chat's active branch.
  useEffect(() => {
    let cancelled = false;
    fetchContextBudget({
      rules_text: startupRulesText,
      messages: activeContextTurns,
      window_tokens: DEFAULT_CONTEXT_WINDOW_TOKENS,
      auto_compact_threshold_percent: autoCompactThreshold,
    })
      .then((b) => {
        if (!cancelled) {
          setContextBudget(b);
          setSyncedBudgetKey(contextBudgetKey);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setContextBudget(null);
          setSyncedBudgetKey(contextBudgetKey);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [startupRulesText, activeContextTurns, autoCompactThreshold, contextBudgetKey]);

  const projectActivity = useMemo<Record<string, ProjectActivitySummary>>(() => {
    const map: Record<string, ProjectActivitySummary> = {};
    for (const p of projects) {
      map[p.id] = { runningThreads: 0, pendingPlans: 0, totalThreads: 0 };
    }
    for (const s of sessions) {
      const pid = s.projectId ?? activeProjectId;
      if (!map[pid]) {
        map[pid] = { runningThreads: 0, pendingPlans: 0, totalThreads: 0 };
      }
      map[pid].totalThreads += 1;
      if (streamingSessionId === s.id) {
        map[pid].runningThreads += 1;
      }
      if (s.messages.some((m) => m.plan && m.plan.status === "draft")) {
        map[pid].pendingPlans += 1;
      }
    }
    if (subAgentsRunningProjectId && map[subAgentsRunningProjectId]) {
      map[subAgentsRunningProjectId].runningThreads += 1;
    }
    return map;
  }, [projects, sessions, activeProjectId, streamingSessionId, subAgentsRunningProjectId]);

  const handleInsertSubAgentSynthesis = (report: SubAgentBatchReport) => {
    if (!activeSession) return;
    const synthId = newNodeId();
    const synthPath = activeBranchMessages(activeSession.messages, activeSession.activeHeadId);
    const msg: ChatMessageItem = {
      id: synthId,
      parentId: synthPath.length > 0 ? synthPath[synthPath.length - 1].id : null,
      createdAtMs: Date.now(),
      role: "assistant",
      content: report.synthesis_markdown,
      modelUsed: `${report.results.length} parallel sub-agents`,
      routedVia: "Parallel Sub-Agent Orchestrator",
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? {
              ...s,
              title: s.messages.length === 0 ? `Sub-Agents: ${report.goal.slice(0, 34)}` : s.title,
              messages: [...s.messages, msg],
              activeHeadId: synthId,
              updatedAt: "Just now",
            }
          : s
      )
    );
    setActiveView("chat");
  };

  const isEmptyHome = activeView === "chat" && (activeSession?.messages.length ?? 0) === 0;

  return (
    <div
      className={`app-shell${focusMode ? " focus-mode" : ""}`}
      data-theme={theme}
      data-focus-mode={focusMode ? "true" : "false"}
      data-testid="app-shell"
    >
      {!focusMode && (
      <ChatSidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        workspaceMode={workspaceMode}
        onChangeWorkspaceMode={handleSwitchWorkspaceMode}
        activeView={activeView}
        onSelectView={(v) => setActiveView(v)}
        onOpenGitWorkbench={() => setGitDrawerOpen(true)}
        sessions={sessions}
        projects={projects}
        activeSessionId={activeSession?.id ?? ""}
        activeProjectId={activeProjectId}
        streamingSessionId={streamingSessionId}
        projectActivity={projectActivity}
        routineCount={routines.filter((r) => r.enabled).length}
        artifactCount={artifacts.length}
        skillCount={skills.length}
        onNewChat={handleNewChat}
        onSelectSession={(id) => {
          setActiveSessionId(id);
          const target = sessions.find((s) => s.id === id);
          if (target?.projectId) setActiveProjectId(target.projectId);
          if (target?.mode) setWorkspaceMode(target.mode);
          setActiveView("chat");
          setActiveArtifact(null);
          setRewindNotice(null);
        }}
        onTogglePinSession={handleTogglePinSession}
        onDeleteSession={handleDeleteSession}
        onSelectProject={(id) => {
          setActiveProjectId(id);
          setActiveView("projects");
        }}
        onOpenSearch={() => setPaletteOpen(true)}
        onOpenSettings={() => openSettings("models")}
      />
      )}

      <div className="main-area">
        <main className="chat-column">
          {focusMode && (
            <div className="focus-mode-bar" role="status" data-testid="focus-mode-bar">
              <span>Conversation Focus Mode — sidebars hidden, draft preserved</span>
              <button
                type="button"
                className="ghost-btn"
                onClick={toggleFocusMode}
                data-testid="exit-focus-mode-btn"
              >
                Exit Focus (Ctrl+Shift+O)
              </button>
            </div>
          )}
          {gatingNotice && (
            <div className="gating-banner" role="status" data-testid="gating-banner">
              <div>
                <strong>{gatingNotice.feature} is inactive.</strong> {gatingNotice.message}
              </div>
              <div className="gating-actions">
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => {
                    setRecSlot(gatingNotice.targetSlot);
                    openSettings("models");
                  }}
                  data-testid="gating-open-settings-btn"
                >
                  Open Settings
                </button>
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => setGatingNotice(null)}
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {liveSessionActive && (
            <div className="live-banner" data-testid="live-banner">
              <span>Live multimodal session active ({slots.multimodalModel?.displayName})</span>
              <button
                type="button"
                className="ghost-btn"
                onClick={() => setLiveDrawerOpen(true)}
              >
                Open Live Workbench
              </button>
            </div>
          )}

          {activeView === "skills" && (
            <SkillsView
              skills={skills}
              errorMsg={skillError}
              onCreateSkill={handleCreateSkill}
              onDeleteSkill={handleDeleteSkill}
              onUseSkill={handleUseSkill}
            />
          )}

          {activeView === "scheduled" && (
            <ScheduledRoutinesView
              routines={routines}
              projects={projects}
              availableModels={availableChatModels}
              runningId={runningRoutineId}
              errorMsg={routineError}
              onCreateRoutine={handleCreateRoutine}
              onToggleRoutine={handleToggleRoutine}
              onRunRoutine={handleRunRoutine}
              onDeleteRoutine={handleDeleteRoutine}
              onOpenArtifact={handleOpenRoutineArtifact}
            />
          )}

          {activeView === "artifacts" && (
            <ArtifactsGalleryView
              artifacts={artifacts}
              onOpenArtifact={(a) => setActiveArtifact({ title: a.title, code: a.code })}
            />
          )}

          {activeView === "projects" && (
            <ProjectsView
              projects={projects}
              activeProjectId={activeProjectId}
              projectActivity={projectActivity}
              onSelectProject={setActiveProjectId}
              onTogglePinProject={(id) =>
                setProjects((prev) =>
                  prev.map((p) => (p.id === id ? { ...p, pinned: !p.pinned } : p))
                )
              }
              onStartChatInProject={(id) => {
                setActiveProjectId(id);
                handleNewChat(id);
              }}
            />
          )}

          {activeView === "plugins" && (
            <PluginsView
              plugins={mcpPlugins}
              onTogglePlugin={handleToggleMcpPlugin}
            />
          )}

          {activeView === "chat" && isEmptyHome && (
            <div className="home-center" data-testid="home-center">
              <div className="home-heading-row">
                <span className="forge-emblem" aria-hidden="true">❖</span>
                <h1 className="home-title">SUPER FORGE</h1>
              </div>

              <Composer
                value={input}
                onChange={setInput}
                onSubmit={() => void handleSubmit()}
                onStopStreaming={stopActiveStream}
                disabled={isStreaming}
                isStreaming={isStreaming}
                centered
                selectedModelValue={selectedModelValue}
                onChangeModelValue={setSelectedModelValue}
                availableModels={availableChatModels}
                reasoningEffort={reasoningEffort}
                onChangeReasoningEffort={setReasoningEffort}
                persistentMode={persistentMode}
                onTogglePersistentMode={() => setPersistentMode((v) => !v)}
                planMode={planMode}
                onTogglePlanMode={() => setPlanMode((v) => !v)}
                projects={projects}
                activeProjectId={activeProjectId}
                onChangeProject={handleChangeProject}
                attachedFiles={attachedFiles}
                contextMode={contextMode}
                onChangeContextMode={setContextMode}
                contextBudget={attachBudget}
                contextReceipt={lastContextBlock}
                onChangeContextBudget={setAttachBudget}
                onAttachFile={(f) =>
                  setAttachedFiles((prev) => (prev.includes(f) ? prev : [...prev, f]))
                }
                onRemoveAttachedFile={(f) =>
                  setAttachedFiles((prev) => prev.filter((item) => item !== f))
                }
                dictationState={dictationState}
                onTriggerDictation={handleTriggerDictation}
                liveSessionActive={liveSessionActive}
                onTriggerLiveMode={handleTriggerLiveMode}
                skills={skills}
                promptQueue={promptQueue}
                onQueuePrompt={() => void handleQueuePrompt()}
                onRecallLastQueued={() => void handleRecallLastQueued()}
                onEditQueuedPrompt={(id, text) => void handleEditQueuedPrompt(id, text)}
                onMoveQueuedPrompt={(id, delta) => void handleMoveQueuedPrompt(id, delta)}
                onRemoveQueuedPrompt={(id) => void handleRemoveQueuedPrompt(id)}
                onSendQueuedNow={(id) => void handleSendQueuedNow(id)}
                onToggleQueuePaused={() => void handleToggleQueuePaused()}
                onClearQueue={() => void handleClearQueue()}
              />

              <div className="home-temporary-row">
                <button
                  type="button"
                  className={`ghost-btn temporary-toggle ${activeSession.temporary ? "active" : ""}`}
                  aria-pressed={Boolean(activeSession.temporary)}
                  onClick={handleToggleTemporary}
                  title="Temporary (No-Memory) chat: skip workspace rules & memory and don't save this chat"
                  data-testid="home-temporary-chat-toggle"
                >
                  {activeSession.temporary ? "Temporary · No memory ✓" : "Temporary chat"}
                </button>
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => openCompare()}
                  title="Compare 2–4 models side-by-side on the same prompt (/compare)"
                  data-testid="home-compare-btn"
                >
                  Compare models
                </button>
              </div>

              {/* Recent Artifacts strip directly below composer bar */}
              <div className="recent-artifacts-strip" data-testid="recent-artifacts">
                <div className="recent-artifacts-header">
                  <span>Recent artifacts</span>
                  <button
                    type="button"
                    className="text-link-btn"
                    onClick={() => setActiveView("artifacts")}
                    data-testid="view-all-artifacts-btn"
                  >
                    View all
                  </button>
                </div>
                <div className="recent-artifacts-grid">
                  {artifacts.slice(0, 3).map((art) => (
                    <button
                      key={art.id}
                      type="button"
                      className={`artifact-card accent-${art.accent}`}
                      onClick={() => setActiveArtifact({ title: art.title, code: art.code })}
                      data-testid={`recent-artifact-${art.id}`}
                    >
                      <div className="artifact-card-preview">
                        <pre>{art.code.slice(0, 140)}</pre>
                      </div>
                      <div className="artifact-card-footer">
                        <span className="artifact-card-title">{art.title}</span>
                        <span className="artifact-card-meta">{art.updatedAt}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeView === "chat" && !isEmptyHome && (
            <>
              <header className="chat-header">
                <div className="chat-header-title">
                  <span>{activeSession.title}</span>
                  {activeSession.branchName !== "main" && (
                    <span className="chat-branch-pill">{activeSession.branchName}</span>
                  )}
                  {(branchView?.branch_count ?? 0) > 1 && (
                    <span
                      className="active-branch-indicator"
                      data-testid="active-branch-indicator"
                      title="This conversation has multiple branches; only the active branch's ancestor path is sent to the model"
                    >
                      ⎇ ${branchView?.branch_count} branches · active path ${activeMessages.length} msg
                      ${activeMessages.length === 1 ? "" : "s"}
                    </span>
                  )}
                  {activeSession.temporary && (
                    <span
                      className="temporary-chat-pill"
                      data-testid="temporary-chat-pill"
                      title="Temporary chat: workspace rules & memory are not used and this chat is not saved"
                    >
                      Temporary · No memory
                    </span>
                  )}
                  {(() => {
                    const scopedProject = projects.find(
                      (p) => p.id === (activeSession.projectId ?? activeProjectId)
                    );
                    return scopedProject ? (
                      <span
                        className="chat-project-pill"
                        title={scopedProject.path}
                        data-testid="chat-project-pill"
                      >
                        {scopedProject.name}
                      </span>
                    ) : null;
                  })()}
                  <button
                    type="button"
                    className={`chat-mode-tag mode-${workspaceMode}`}
                    onClick={() =>
                      handleSwitchWorkspaceMode(workspaceMode === "chat" ? "code" : "chat")
                    }
                    title="Switch between Regular Chat and Code · Local Workspace mode without leaving this thread"
                    data-testid="chat-mode-toggle"
                  >
                    {workspaceMode === "code" ? "Code" : "Chat"}
                  </button>
                </div>
                <div className="chat-header-actions">
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => openCommandTerminal()}
                    title="Open Sandboxed Command Runner & Safety Gate (/run)"
                    data-testid="open-command-terminal-btn"
                  >
                    Terminal
                  </button>
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => openCompare()}
                    title="Compare 2–4 models side-by-side on the same prompt (/compare)"
                    data-testid="open-compare-btn"
                  >
                    Compare
                  </button>
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => setSubAgentsOpen(true)}
                    title="Dispatch parallel role-scoped sub-agents with per-agent token accounting"
                    data-testid="open-subagents-btn"
                  >
                    Agents
                  </button>
                  <button
                    type="button"
                    className={`ghost-btn focus-toggle ${focusMode ? "active" : ""}`}
                    aria-pressed={focusMode}
                    onClick={toggleFocusMode}
                    title="Toggle Conversation Focus Mode (/focus · Ctrl+Shift+O)"
                    data-testid="focus-mode-toggle"
                  >
                    {focusMode ? "Focus ✓" : "Focus"}
                  </button>
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => handleBranchSession()}
                    title="Fork conversation into a new branch"
                    data-testid="fork-chat-btn"
                  >
                    Fork
                  </button>
                  <button
                    type="button"
                    className={`ghost-btn temporary-toggle ${activeSession.temporary ? "active" : ""}`}
                    aria-pressed={Boolean(activeSession.temporary)}
                    onClick={handleToggleTemporary}
                    title="Temporary (No-Memory) chat: skip workspace rules & memory and don't save this chat"
                    data-testid="temporary-chat-toggle"
                  >
                    {activeSession.temporary ? "Temporary ✓" : "Temporary"}
                  </button>
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => {
                      const label = handleCreateCheckpoint();
                      if (label) appendSystemNote(`Saved ${label}.`);
                    }}
                    title="Save manual rewind checkpoint"
                    data-testid="checkpoint-btn"
                  >
                    Checkpoint
                  </button>
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => setRewindOpen(true)}
                    title="Open Rewind timeline to restore any earlier checkpoint"
                    data-testid="rewind-open-btn"
                  >
                    Rewind{activeSession.checkpoints.length > 0 ? ` (${activeSession.checkpoints.length})` : ""}
                  </button>
                  <button
                    type="button"
                    className="token-pill memory-header-pill"
                    onClick={() => setMemoryDrawerOpen(true)}
                    aria-label="Open Agent Memory Manager"
                    title="Open inspectable Agent Memory Manager (/memory · Ctrl+Shift+M)"
                    data-testid="memory-header-pill"
                  >
                    Memory{memoryContextBlock ? ` (${memoryContextBlock.included_count})` : ""}
                  </button>
                  <button
                    type="button"
                    className="token-pill rag-header-pill"
                    onClick={() => { setRagInitialQuery(""); setRagDrawerOpen(true); }}
                    aria-label="Open Local Knowledge Base & Cited RAG"
                    title="Open Local Knowledge Base & Cited RAG Studio (/rag)"
                    data-testid="rag-header-pill"
                  >
                    RAG
                  </button>
                  <button
                    type="button"
                    className={`token-pill usage-header-pill ${usageSummary?.budget_status ?? "healthy"}`}
                    data-status={usageSummary?.budget_status ?? "healthy"}
                    onClick={() => setUsageDrawerOpen(true)}
                    aria-label="Open Usage & Cost Ledger"
                    title="Open transparent Usage, Token & Cost Ledger (/usage)"
                    data-testid="usage-ledger-pill"
                  >
                    <span className="usage-pill-dot" aria-hidden="true" />
                    {usageSummary
                      ? usageSummary.total_cost_usd === 0
                        ? `${usageSummary.total_tokens.toLocaleString()}t · $0`
                        : `${usageSummary.total_cost_usd.toFixed(2)}`
                      : "Usage"}
                  </button>
                  {contextBudget && (activeMessages.length > 0 || contextBudget.rules_tokens > 0) && (
                    <button
                      type="button"
                      className={`token-pill context-budget-pill ${contextBudget.status}`}
                      data-status={contextBudget.status}
                    data-budget-synced={rulesLoaded && syncedBudgetKey === contextBudgetKey ? "true" : "false"}
                      onClick={() => openContextDrawer()}
                      aria-label="Open Context & Compaction"
                      title={`Context window: ${contextBudget.total_tokens.toLocaleString()} / ${contextBudget.window_tokens.toLocaleString()} tokens (${contextBudget.usage_percent}%) — startup Rules & Memory ${contextBudget.rules_tokens.toLocaleString()}, user turns ${contextBudget.user_tokens.toLocaleString()}, assistant turns ${contextBudget.assistant_tokens.toLocaleString()}. Click to open Context & Compaction.`}
                      data-testid="context-budget-pill"
                    >
                      <span className="context-budget-dot" aria-hidden="true" />
                      {contextBudget.total_tokens.toLocaleString()} / {contextBudget.window_tokens.toLocaleString()} ·{" "}
                      {contextBudget.usage_percent < 0.1 && contextBudget.total_tokens > 0
                        ? "<0.1"
                        : contextBudget.usage_percent}% ctx
                      {contextBudget.rules_tokens > 0 && (
                        <span className="context-budget-startup" data-testid="context-budget-pill-startup">
                          · startup {contextBudget.rules_tokens.toLocaleString()}
                        </span>
                      )}
                    </button>
                  )}
                </div>
              </header>

              {activeSession?.compactionSnapshot && (
                <div className="rewind-status-banner compaction-snapshot-banner" role="status" data-testid="compaction-snapshot-banner">
                  <span>Pre-compaction snapshot saved — restore the original history in one click.</span>
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={handleRestoreCompaction}
                    data-testid="restore-compaction-btn"
                  >
                    Restore Pre-Compaction Snapshot
                  </button>
                </div>
              )}

              {rewindNotice && (
                <div className="rewind-status-banner" role="status" data-testid="rewind-status-banner">
                  <span>{rewindNotice}</span>
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => setRewindNotice(null)}
                  >
                    Dismiss
                  </button>
                </div>
              )}

              <div className="messages-scroll" data-testid="messages-list">
                <div className="messages-inner">
                  {activeMessages.map((msg) => {
                    const siblingFork = branchView?.forks.find((f) =>
                      f.siblings.some((sib) => sib.node_id === msg.id)
                    );
                    const pendingFork =
                      branchView?.active_head === msg.id
                        ? branchView.forks.find((f) => f.fork_point === msg.id)
                        : undefined;
                    const renderSwitcher = (
                      fork: NonNullable<typeof siblingFork>,
                      pending: boolean
                    ) => {
                      const activeIdx = fork.siblings.findIndex((sib) => sib.is_active);
                      const count = fork.siblings.length;
                      const go = (delta: number) => {
                        const base = activeIdx === -1 ? (delta > 0 ? -1 : count) : activeIdx;
                        const next = (base + delta + count) % count;
                        void runBranchAction("switch", fork.siblings[next].node_id);
                      };
                      return (
                        <div
                          className="branch-switcher"
                          data-testid="branch-switcher"
                          data-fork-point={fork.fork_point ?? "root"}
                          title="Switch between sibling branches at this fork"
                        >
                          <button
                            type="button"
                            className="branch-switcher-btn"
                            aria-label="Previous sibling branch"
                            data-testid="branch-prev-btn"
                            disabled={isStreaming}
                            onClick={() => go(-1)}
                          >
                            ‹
                          </button>
                          <span className="branch-switcher-label" data-testid="branch-switcher-label">
                            {pending || activeIdx === -1 ? "–" : activeIdx + 1} / {count}
                          </span>
                          <button
                            type="button"
                            className="branch-switcher-btn"
                            aria-label="Next sibling branch"
                            data-testid="branch-next-btn"
                            disabled={isStreaming}
                            onClick={() => go(1)}
                          >
                            ›
                          </button>
                        </div>
                      );
                    };
                    return (
                    <React.Fragment key={msg.id}>
                    <article
                      className={
                        "message-row " + msg.role + (highlightedMessageId === msg.id ? " search-hit" : "")
                      }
                      data-testid={"message-" + msg.role}
                      data-node-id={msg.id}
                      data-search-hit={highlightedMessageId === msg.id ? "true" : undefined}
                    >
                      <div className="message-bubble">
                        <div className="message-meta">
                          <span className="message-role">
                            {msg.role === "user" ? "You" : "Super Forge"}
                          </span>
                          {msg.skillUsed && (
                            <span
                              className="message-skill-pill"
                              data-testid="message-skill-badge"
                              title={`Expanded from ${msg.skillUsed.scope} skill ${msg.skillUsed.command}`}
                            >
                              Skill {msg.skillUsed.command}
                            </span>
                          )}
                          {msg.routedVia && (
                            <span className="message-tag">{msg.routedVia}</span>
                          )}
                          {!msg.routedVia && msg.modelUsed && (
                            <span className="message-tag">{msg.modelUsed}</span>
                          )}
                          {msg.role === "assistant" &&
                            !msg.streaming &&
                            typeof msg.latencyMs === "number" && (
                              <span
                                className="message-telemetry-pill"
                                data-testid="message-telemetry-pill"
                                title="Response latency and estimated completion tokens"
                              >
                                {msg.latencyMs} ms
                                {typeof msg.completionTokens === "number"
                                  ? ` · ~${msg.completionTokens} tok`
                                  : ""}
                              </span>
                            )}
                          {msg.reasoningEffort && (
                            <span
                              className="effort-tag"
                              data-testid="message-effort-tag"
                            >
                              {msg.reasoningEffortAuto
                                ? `Auto · ${REASONING_EFFORT_LABELS[msg.reasoningEffort]}`
                                : REASONING_EFFORT_LABELS[msg.reasoningEffort]}
                            </span>
                          )}
                          {msg.planMode && (
                            <span className="plan-tag" data-testid="message-plan-tag">
                              Read-Only Plan
                            </span>
                          )}
                          {msg.persistentMode && (
                            <span
                              className="persistent-tag"
                              data-testid="message-persistent-tag"
                            >
                              {msg.maxTokensBudget
                                ? `∞ Persistent · ${msg.maxTokensBudget.toLocaleString()} max`
                                : "∞ Persistent · 2x"}
                            </span>
                          )}
                          <span className="message-time">{msg.timestamp}</span>
                        </div>
                        <div className="message-content">
                          {msg.content || (msg.streaming ? "Thinking…" : "")}
                        </div>
                        {msg.plan && (
                          <div className="plan-card" data-testid="plan-card">
                            <div className="plan-card-header">
                              <div className="plan-card-title-wrap">
                                <span className="plan-badge">Read-Only Plan</span>
                                <strong className="plan-card-title">{msg.plan.title}</strong>
                              </div>
                              <span className={`plan-status-pill status-${msg.plan.status}`} data-testid="plan-status">
                                {msg.plan.status === "approved" ? "Approved" : msg.plan.status === "executed" ? "Executed" : "Draft"}
                              </span>
                            </div>
                            <p className="plan-card-summary">{msg.plan.summary}</p>
                            <ul className="plan-steps">
                              {msg.plan.steps.map((step) => (
                                <li key={step.id} className="plan-step-item">
                                  <label className="plan-step-label">
                                    <input
                                      type="checkbox"
                                      checked={step.completed}
                                      onChange={() => handleTogglePlanStep(msg.id, step.id)}
                                    />
                                    <span className={step.completed ? "completed" : ""}>{step.title}</span>
                                  </label>
                                </li>
                              ))}
                            </ul>
                            {msg.plan.risks.length > 0 && (
                              <div className="plan-risks">
                                <div className="plan-risks-title">Scope &amp; guardrails</div>
                                <ul>
                                  {msg.plan.risks.map((risk, idx) => (
                                    <li key={idx}>{risk}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            <div className="plan-actions">
                              <button
                                type="button"
                                className="ghost-btn"
                                onClick={() => handleOpenPlanAsArtifact(msg.plan!)}
                                data-testid="plan-open-artifact-btn"
                              >
                                Open as Artifact
                              </button>
                              <button
                                type="button"
                                className="primary-btn"
                                disabled={isStreaming || msg.plan.status === "approved"}
                                onClick={() => handleApproveAndExecutePlan(msg.id, msg.plan!)}
                                data-testid="approve-plan-btn"
                              >
                                {msg.plan.status === "approved" ? "Approved & Executing" : "Approve & Execute Plan"}
                              </button>
                            </div>
                          </div>
                        )}
                        {msg.artifactCode && msg.artifactTitle && (
                          <button
                            type="button"
                            className="artifact-chip"
                            onClick={() =>
                              setActiveArtifact({
                                title: msg.artifactTitle!,
                                code: msg.artifactCode!,
                              })
                            }
                          >
                            Open Artifact: {msg.artifactTitle}
                          </button>
                        )}
                        {!msg.streaming && (
                          <div className="message-actions">
                            <button
                              type="button"
                              className="message-fork-btn"
                              data-testid="message-fork-btn"
                              disabled={isStreaming}
                              title="Fork a new branch from this message (earlier context is kept, later replies stay on the other branch)"
                              onClick={() => void runBranchAction("fork", msg.id)}
                            >
                              ⑂ Fork
                            </button>
                            {siblingFork && renderSwitcher(siblingFork, false)}
                          </div>
                        )}
                      </div>
                    </article>
                    {pendingFork && (
                      <div className="branch-pending-row" data-testid="branch-pending-row">
                        <span>New branch from here — send a message, or switch back:</span>
                        {renderSwitcher(pendingFork, true)}
                      </div>
                    )}
                    </React.Fragment>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>
              </div>

              <div className="chat-composer-dock">
                <Composer
                  value={input}
                  onChange={setInput}
                  onSubmit={() => void handleSubmit()}
                  onStopStreaming={stopActiveStream}
                  disabled={isStreaming}
                  isStreaming={isStreaming}
                  selectedModelValue={selectedModelValue}
                  onChangeModelValue={setSelectedModelValue}
                  availableModels={availableChatModels}
                  reasoningEffort={reasoningEffort}
                  onChangeReasoningEffort={setReasoningEffort}
                  persistentMode={persistentMode}
                  onTogglePersistentMode={() => setPersistentMode((v) => !v)}
                  planMode={planMode}
                  onTogglePlanMode={() => setPlanMode((v) => !v)}
                  projects={projects}
                  activeProjectId={activeProjectId}
                  onChangeProject={handleChangeProject}
                  attachedFiles={attachedFiles}
                  contextMode={contextMode}
                  onChangeContextMode={setContextMode}
                  contextBudget={attachBudget}
                contextReceipt={lastContextBlock}
                  onChangeContextBudget={setAttachBudget}
                  onAttachFile={(f) =>
                    setAttachedFiles((prev) => (prev.includes(f) ? prev : [...prev, f]))
                  }
                  onRemoveAttachedFile={(f) =>
                    setAttachedFiles((prev) => prev.filter((item) => item !== f))
                  }
                  dictationState={dictationState}
                  onTriggerDictation={handleTriggerDictation}
                  liveSessionActive={liveSessionActive}
                  onTriggerLiveMode={handleTriggerLiveMode}
                  skills={skills}
                  promptQueue={promptQueue}
                  onQueuePrompt={() => void handleQueuePrompt()}
                  onRecallLastQueued={() => void handleRecallLastQueued()}
                  onEditQueuedPrompt={(id, text) => void handleEditQueuedPrompt(id, text)}
                  onMoveQueuedPrompt={(id, delta) => void handleMoveQueuedPrompt(id, delta)}
                  onRemoveQueuedPrompt={(id) => void handleRemoveQueuedPrompt(id)}
                  onSendQueuedNow={(id) => void handleSendQueuedNow(id)}
                  onToggleQueuePaused={() => void handleToggleQueuePaused()}
                  onClearQueue={() => void handleClearQueue()}
                />
              </div>
            </>
          )}
        </main>

        {!focusMode && activeArtifact && (
          <ArtifactCanvas
            title={activeArtifact.title}
            code={activeArtifact.code}
            onUpdateCode={(nextCode) => {
              const targetTitle = activeArtifact.title;
              setActiveArtifact((prev) => (prev ? { ...prev, code: nextCode } : null));
              setArtifacts((prev) =>
                prev.map((a) =>
                  a.title === targetTitle ? { ...a, code: nextCode, updatedAt: nowLabel() } : a
                )
              );
            }}
            onRequestSecondOpinion={(title, code) => openReviewDrawer({ title, content: code })}
            onClose={() => setActiveArtifact(null)}
          />
        )}
      </div>

      <SettingsModal
        open={settingsOpen}
        activeTab={settingsTab}
        onSelectTab={setSettingsTab}
        onClose={() => setSettingsOpen(false)}
        theme={theme}
        onSetTheme={setTheme}
        slots={slots}
        onSetDefaultChatMode={(mode) => {
          setSlots((prev) => ({ ...prev, defaultChatMode: mode }));
          if (mode === "auto_delegate") {
            setSelectedModelValue("auto_delegate");
          } else if (slots.defaultChatModel) {
            setSelectedModelValue(slots.defaultChatModel.id);
          }
        }}
        onClearSlot={handleClearSlot}
        hardwareSummary={hardwareSummary}
        hardwareProfile={hardwareProfile}
        recSlot={recSlot}
        recPriority={recPriority}
        recommendations={recommendations}
        loadingRecs={loadingRecs}
        onChangeRecSlot={setRecSlot}
        onChangeRecPriority={setRecPriority}
        onActivateModel={handleActivateModel}
        rules={rules}
        onChangeRules={(content) => {
          setRules((r) => ({ ...r, content }));
          setRulesSavedNotice(false);
        }}
        onSaveRules={() => {
          setRulesSavedNotice(true);
          window.setTimeout(() => setRulesSavedNotice(false), 1800);
        }}
        rulesSavedNotice={rulesSavedNotice}
        mcpPlugins={mcpPlugins}
        onToggleMcpPlugin={handleToggleMcpPlugin}
        dictationStyle={dictationStyle}
        onChangeDictationStyle={setDictationStyle}
        dictationCommandInstruction={dictationCommandInstruction}
        onChangeDictationCommandInstruction={setDictationCommandInstruction}
        onTestDictationHud={() => {
          setSettingsOpen(false);
          handleTriggerDictation();
        }}
      />

      <DictationHud
        state={dictationState}
        style={dictationStyle}
        commandInstruction={dictationCommandInstruction}
        onCancel={cancelDictation}
      />

      <CommandPalette
        open={paletteOpen}
        actions={paletteActions}
        modeLabel={
          planMode
            ? "Plan Mode (Read-Only)"
            : slots.defaultChatMode === "auto_delegate"
            ? "Auto-Delegate"
            : "Standard"
        }
        onClose={() => setPaletteOpen(false)}
      />

      <AudioOverviewDrawer
        open={audioOverviewOpen}
        activeSessionTitle={activeSession?.title ?? "Active Chat"}
        activeMessages={activeMessages}
        onClose={() => setAudioOverviewOpen(false)}
        onOpenInCanvas={(title, markdown) => {
          setAudioOverviewOpen(false);
          setActiveArtifact({ title, code: markdown });
          setArtifacts((prev) => [
            {
              id: nextUid("art"),
              title,
              language: "markdown",
              code: markdown,
              source: "chat",
              updatedAt: "Just now",
              accent: "emerald",
            },
            ...prev,
          ]);
        }}
      />

      <Modeling3dDrawer
        open={modeling3dOpen}
        onClose={() => setModeling3dOpen(false)}
        onOpenInCanvas={(title, markdown) => {
          setModeling3dOpen(false);
          setActiveArtifact({ title, code: markdown });
          setArtifacts((prev) => [
            {
              id: nextUid("art"),
              title,
              language: "markdown",
              code: markdown,
              source: "chat",
              updatedAt: "Just now",
              accent: "emerald",
            },
            ...prev,
          ]);
        }}
      />

      <LiveMultimodalDrawer
        open={liveDrawerOpen}
        modelSlots={slots}
        onClose={() => setLiveDrawerOpen(false)}
        onOpenModelSetup={() => { setRecSlot("multimodal"); openSettings("models"); }}
        onSessionActiveChange={setLiveSessionActive}
        onSendSummaryToChat={(markdown) => {
          setInput((prev) => (prev ? `${prev}\n\n${markdown}` : markdown));
          setActiveView("chat");
        }}
        onOpenInCanvas={(title, markdown) => {
          setActiveArtifact({ title, code: markdown });
          setArtifacts((prev) => [
            {
              id: nextUid("art"),
              title,
              language: "markdown",
              code: markdown,
              source: "chat",
              updatedAt: "Just now",
              accent: "blue",
            },
            ...prev,
          ]);
        }}
      />

      <SubAgentsDrawer
        open={subAgentsOpen}
        projectName={
          projects.find((p) => p.id === (activeSession?.projectId ?? activeProjectId))?.name ??
          "super-forge"
        }
        defaultGoal={input.trim() || activeSession?.title || ""}
        onRunningChange={(isRunning) =>
          setSubAgentsRunningProjectId(
            isRunning ? (activeSession?.projectId ?? activeProjectId) : null
          )
        }
        onInsertSynthesis={handleInsertSubAgentSynthesis}
        onOpenArtifact={(title, code) => {
          const item: ArtifactItem = {
            id: `art-subagents-${Date.now()}`,
            title,
            language: "markdown",
            code,
            source: "chat",
            updatedAt: "Just now",
            accent: "blue",
          };
          setArtifacts((prev) => [item, ...prev]);
          setActiveArtifact({ title: item.title, code: item.code });
        }}
        onClose={() => setSubAgentsOpen(false)}
      />

      <ModelCompareDrawer
        open={compareOpen}
        availableModels={availableChatModels}
        initialPrompt={compareInitialPrompt}
        reasoningEffort={reasoningEffort}
        persistentMode={persistentMode}
        planMode={planMode}
        onAdopt={handleAdoptComparison}
        onClose={() => setCompareOpen(false)}
      />

      <ContextCompactDrawer
        open={contextDrawerOpen}
        sessionTitle={activeSession?.title}
        rulesText={startupRulesText}
        messages={activeContextTurns}
        windowTokens={DEFAULT_CONTEXT_WINDOW_TOKENS}
        threshold={autoCompactThreshold}
        initialFocus={contextFocus}
        hasSnapshot={Boolean(activeSession?.compactionSnapshot)}
        onThresholdChange={setAutoCompactThreshold}
        onApply={handleApplyCompaction}
        onRestore={handleRestoreCompaction}
        onClose={closeContextDrawer}
      />

      <CommandTerminalDrawer
        open={commandTerminalOpen}
        workingDir={projects.find((p) => p.id === activeProjectId)?.path ?? "."}
        initialCommand={commandTerminalInitial}
        policyMode={commandPolicyMode}
        onChangePolicyMode={setCommandPolicyMode}
        auditLog={commandAuditLog}
        onRecordAudit={(entry) => setCommandAuditLog((prev) => [entry, ...prev].slice(0, 50))}
        onClose={() => setCommandTerminalOpen(false)}
      />

      <UsageLedgerDrawer
        open={usageDrawerOpen}
        activeSessionId={activeSession?.id ?? ""}
        activeSessionTitle={activeSession?.title ?? "Current Chat"}
        onSummaryChange={(ws) => setUsageSummary(ws)}
        onClose={() => setUsageDrawerOpen(false)}
      />

      <TranscriptDrawer
        open={transcriptOpen}
        initialTab={transcriptTab}
        initialQuery={transcriptQuery}
        sessions={transcriptSessions}
        activeSessionId={activeSession?.id ?? ""}
        onJump={handleTranscriptJump}
        onClose={closeTranscriptDrawer}
      />

      <MemoryDrawer
        open={memoryDrawerOpen}
        activeProjectId={activeProjectId}
        activeProjectName={projects.find((p) => p.id === activeProjectId)?.name ?? "Super Forge"}
        isTemporaryChat={Boolean(activeSession?.temporary)}
        onMemoriesChanged={setMemoryContextBlock}
        onClose={() => setMemoryDrawerOpen(false)}
      />

      <HooksDrawer open={hooksDrawerOpen} onClose={() => setHooksDrawerOpen(false)} />

      <GitWorkflowDrawer
        open={gitDrawerOpen}
        onOpenInCanvas={(title, markdown) => {
          setActiveArtifact({ title, code: markdown });
          setArtifacts((prev) => [
            {
              id: nextUid("art"),
              title,
              language: "markdown",
              code: markdown,
              source: "chat" as const,
              updatedAt: shortDateLabel(),
              accent: "emerald" as const,
            },
            ...prev.filter((a) => a.title !== title),
          ].slice(0, 12));
          setGitDrawerOpen(false);
        }}
        onSendToCritique={(title, markdown) => {
          setGitDrawerOpen(false);
          openReviewDrawer({
            title,
            content: markdown,
            focus: "Review this PR description against the listed changed files and manual test checklist.",
          });
        }}
        onClose={() => setGitDrawerOpen(false)}
      />

      <ResearchDrawer
        open={researchDrawerOpen}
        initialTopic={researchInitialTopic}
        isTemporaryChat={Boolean(activeSession?.temporary)}
        sessionMessages={
          activeSession
            ? activeBranchMessages(activeSession.messages, activeSession.activeHeadId)
                .filter((m) => m.content.trim())
                .map((m) => ({ role: m.role, content: m.content }))
            : []
        }
        onOpenInCanvas={(title, markdown) => {
          setActiveArtifact({ title, code: markdown });
          setArtifacts((prev) => [
            {
              id: nextUid("art"),
              title,
              language: "markdown",
              code: markdown,
              source: "chat" as const,
              updatedAt: shortDateLabel(),
              accent: "emerald" as const,
            },
            ...prev.filter((a) => a.title !== title),
          ].slice(0, 12));
          setResearchDrawerOpen(false);
        }}
        onClose={() => setResearchDrawerOpen(false)}
      />

      <RagDrawer
        open={ragDrawerOpen}
        activeProjectId={activeProjectId}
        activeProjectName={projects.find((p) => p.id === activeProjectId)?.name ?? "Super Forge"}
        isTemporaryChat={Boolean(activeSession?.temporary)}
        initialQuery={ragInitialQuery}
        onInsertCitation={(hit: RagCitationHit) => {
          const ref = `Cite ${hit.citation_id} (${hit.doc_title}): "${hit.snippet.slice(0, 140)}"`;
          setInput((prev) => (prev.trim() ? `${prev.trim()}\n${ref}` : ref));
          setRagDrawerOpen(false);
        }}
        onClose={() => setRagDrawerOpen(false)}
      />

      <CrossModelReviewDrawer
        open={reviewDrawerOpen}
        availableModels={availableChatModels}
        defaultAuthorModelId={
          selectedModelValue === "auto_delegate"
            ? slots.defaultChatModel?.id ?? availableChatModels[0]?.id ?? "qwen2.5-coder-14b-q4"
            : selectedModelValue
        }
        initialTitle={reviewInitialTitle}
        initialContent={reviewInitialContent}
        initialFocus={reviewInitialFocus}
        onInsertReport={(report: CrossModelReviewReport) => {
          appendSystemNote(report.markdown_report);
          fetchUsageSummary()
            .then((ws) => setUsageSummary(ws))
            .catch(() => {});
        }}
        onClose={() => setReviewDrawerOpen(false)}
      />

      <RewindDrawer
        open={rewindOpen}
        checkpoints={activeSession?.checkpoints ?? []}
        currentMessageCount={activeSession?.messages.length ?? 0}
        onRewind={handleRewindToCheckpoint}
        onCreateManualCheckpoint={() => {
          handleCreateCheckpoint();
        }}
        onClose={() => setRewindOpen(false)}
      />
    </div>
  );
}

export default App;
