import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArtifactCanvas } from "./components/ArtifactCanvas";
import { ChatSidebar } from "./components/ChatSidebar";
import { CommandPalette, PaletteAction } from "./components/CommandPalette";
import { Composer, SLASH_COMMANDS } from "./components/Composer";
import { DictationHud } from "./components/DictationHud";
import { SettingsModal } from "./components/SettingsModal";
import {
  cleanupDictationPassA,
  fetchHardware,
  fetchMcpPlugins,
  fetchRecommendations,
  fetchWorkspaceRules,
  routeTaskViaDecisionModel,
  streamChatCompletion,
} from "./lib/api";
import {
  CatalogSlot,
  ChatMessageItem,
  ChatSessionItem,
  DictationState,
  DictationStyle,
  HardwareProfile,
  McpPluginItem,
  ModelRef,
  ModelSlotsConfig,
  PreferencePriority,
  Recommendation,
  SettingsTab,
  ThemeMode,
  WorkspaceRulesItem,
} from "./types/domain";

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

function nowLabel(): string {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function makeSession(index: number, title = "New chat", branchName = "main"): ChatSessionItem {
  return {
    id: `chat-${Date.now()}-${index}`,
    title,
    branchName,
    updatedAt: nowLabel(),
    messages: [],
    checkpoints: [],
  };
}

function extractFirstCodeBlock(text: string): { code: string; title: string } | null {
  const match = text.match(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/);
  if (!match) return null;
  const lang = match[1]?.trim() || "snippet";
  const code = match[2].trim();
  if (!code) return null;
  return { code, title: `artifact.${lang}` };
}

export function App() {
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [sessions, setSessions] = useState<ChatSessionItem[]>(() => [makeSession(1)]);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => "");

  useEffect(() => {
    if (!activeSessionId && sessions.length > 0) {
      setActiveSessionId(sessions[0].id);
    }
  }, [activeSessionId, sessions]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0],
    [sessions, activeSessionId]
  );

  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [totalTokens, setTotalTokens] = useState(0);

  const [slots, setSlots] = useState<ModelSlotsConfig>(INITIAL_SLOTS);
  const [availableChatModels, setAvailableChatModels] = useState<ModelRef[]>(INITIAL_CHAT_MODELS);

  // Composer inline model switcher value: "auto_delegate" or model id
  const [selectedModelValue, setSelectedModelValue] = useState<string>("auto_delegate");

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

  // Rules & MCP
  const [rules, setRules] = useState<WorkspaceRulesItem>({
    filename: "SUPERFORGE.md",
    content: "# Super Forge Workspace Rules\n- Keep changes minimal and verified.\n",
  });
  const [rulesSavedNotice, setRulesSavedNotice] = useState(false);
  const [mcpPlugins, setMcpPlugins] = useState<McpPluginItem[]>([]);

  // Dictation & Live mode
  const [dictationState, setDictationState] = useState<DictationState>("idle");
  const [dictationStyle, setDictationStyle] = useState<DictationStyle>("Polished");
  const [liveSessionActive, setLiveSessionActive] = useState(false);
  const dictationTimersRef = useRef<number[]>([]);

  // Polite gating notice
  const [gatingNotice, setGatingNotice] = useState<{
    feature: string;
    message: string;
    targetSlot: CatalogSlot;
  } | null>(null);

  // Artifact Canvas
  const [activeArtifact, setActiveArtifact] = useState<{ title: string; code: string } | null>(null);

  // Quiet Command Palette (Ctrl+K / Ctrl+P)
  const [paletteOpen, setPaletteOpen] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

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
        setHardwareSummary("Local Linux VM · hardware telemetry offline");
      });

    fetchMcpPlugins()
      .then((plugins) => setMcpPlugins(plugins))
      .catch(() => {});

    fetchWorkspaceRules()
      .then((r) => setRules(r))
      .catch(() => {});
  }, []);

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

  const handleNewChat = useCallback(() => {
    const next = makeSession(sessions.length + 1);
    setSessions((prev) => [next, ...prev]);
    setActiveSessionId(next.id);
    setActiveArtifact(null);
    setGatingNotice(null);
  }, [sessions.length]);

  const handleDeleteSession = useCallback(
    (id: string) => {
      setSessions((prev) => {
        const remaining = prev.filter((s) => s.id !== id);
        if (remaining.length === 0) {
          const fresh = makeSession(1);
          setActiveSessionId(fresh.id);
          return [fresh];
        }
        if (id === activeSessionId) {
          setActiveSessionId(remaining[0].id);
        }
        return remaining;
      });
    },
    [activeSessionId]
  );

  const handleCreateCheckpoint = useCallback(() => {
    if (!activeSession) return;
    const count = activeSession.messages.length;
    const cp = {
      id: `cp-${Date.now()}`,
      label: `Checkpoint #${activeSession.checkpoints.length + 1} (${count} msgs)`,
      messageCount: count,
      timestamp: nowLabel(),
    };
    updateActiveSession((s) => ({
      ...s,
      checkpoints: [...s.checkpoints, cp],
    }));
    return cp.label;
  }, [activeSession, updateActiveSession]);

  const handleRewindCheckpoint = useCallback(() => {
    if (!activeSession || activeSession.checkpoints.length === 0) return false;
    const latest = activeSession.checkpoints[activeSession.checkpoints.length - 1];
    updateActiveSession((s) => ({
      ...s,
      messages: s.messages.slice(0, latest.messageCount),
      updatedAt: nowLabel(),
    }));
    return latest.label;
  }, [activeSession, updateActiveSession]);

  const handleBranchSession = useCallback(
    (fromMessageIndex?: number) => {
      if (!activeSession) return;
      const sliced =
        typeof fromMessageIndex === "number"
          ? activeSession.messages.slice(0, fromMessageIndex + 1)
          : [...activeSession.messages];
      const branchNum = sessions.length + 1;
      const forked: ChatSessionItem = {
        id: `chat-${Date.now()}-branch`,
        title: activeSession.title === "New chat" ? `Branch ${branchNum}` : activeSession.title,
        branchName: `branch-${branchNum}`,
        parentBranchName: activeSession.branchName,
        updatedAt: nowLabel(),
        messages: sliced,
        checkpoints: [],
      };
      setSessions((prev) => [forked, ...prev]);
      setActiveSessionId(forked.id);
      return forked.branchName;
    },
    [activeSession, sessions.length]
  );

  const appendSystemNote = useCallback(
    (content: string) => {
      const msg: ChatMessageItem = {
        id: `sys-${Date.now()}`,
        role: "assistant",
        content,
        modelUsed: "system",
        timestamp: nowLabel(),
      };
      updateActiveSession((s) => ({
        ...s,
        updatedAt: nowLabel(),
        messages: [...s.messages, msg],
      }));
    },
    [updateActiveSession]
  );

  const handleModelSwitcherChange = (val: string) => {
    setSelectedModelValue(val);
    if (val === "auto_delegate") {
      setSlots((prev) => ({ ...prev, defaultChatMode: "auto_delegate" }));
    } else {
      const found = availableChatModels.find((m) => m.id === val) ?? null;
      setSlots((prev) => ({
        ...prev,
        defaultChatMode: "direct",
        defaultChatModel: found ?? prev.defaultChatModel,
      }));
    }
  };

  const handleActivateModel = (slot: CatalogSlot, model: ModelRef) => {
    setSlots((prev) => {
      if (slot === "chat") {
        return { ...prev, defaultChatModel: model };
      }
      if (slot === "decision") {
        return { ...prev, decisionModel: model };
      }
      if (slot === "stt") {
        return { ...prev, sttModel: model };
      }
      if (slot === "tts") {
        return { ...prev, ttsModel: model };
      }
      return { ...prev, multimodalModel: model };
    });

    if (slot === "chat") {
      setAvailableChatModels((prev) =>
        prev.some((m) => m.id === model.id) ? prev : [model, ...prev]
      );
    }
    if (slot === "stt" || slot === "multimodal") {
      setGatingNotice(null);
    }
  };

  const handleClearSlot = (slot: CatalogSlot) => {
    setSlots((prev) => {
      if (slot === "stt") return { ...prev, sttModel: null, ttsModel: null };
      if (slot === "multimodal") {
        setLiveSessionActive(false);
        return { ...prev, multimodalModel: null };
      }
      return prev;
    });
  };

  const cancelDictation = useCallback(() => {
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

    const t1 = window.setTimeout(() => setDictationState("transcribing"), 400);
    const t2 = window.setTimeout(() => setDictationState("cleaning"), 800);
    const t3 = window.setTimeout(async () => {
      setDictationState("injecting");
      let cleaned = "Inspect the Super Forge workspace build.";
      try {
        cleaned = await cleanupDictationPassA(
          "um inspect the the superforge workspace build period"
        );
      } catch {
        // Fallback when mock server is offline
      }
      setInput((prev) => (prev ? `${prev} ${cleaned}` : cleaned));
      const t4 = window.setTimeout(() => setDictationState("idle"), 350);
      dictationTimersRef.current.push(t4);
    }, 1200);

    dictationTimersRef.current = [t1, t2, t3];
  }, [slots.sttModel, dictationState, cancelDictation]);

  const handleTriggerLiveMode = useCallback(() => {
    if (!slots.multimodalModel) {
      setGatingNotice({
        feature: "Live Multimodal Mode",
        message:
          "Live audio/video mode requires an active Multimodal model. Download and activate one in Settings → Models.",
        targetSlot: "multimodal",
      });
      return;
    }
    setGatingNotice(null);
    setLiveSessionActive((prev) => !prev);
  }, [slots.multimodalModel]);

  const handleSubmit = async () => {
    const prompt = input.trim();
    if (!prompt || isStreaming || !activeSession) return;
    setInput("");
    setGatingNotice(null);

    // Handle slash commands locally
    if (prompt.startsWith("/")) {
      const cmd = prompt.split(/\s+/)[0].toLowerCase();
      if (cmd === "/help") {
        appendSystemNote(
          SLASH_COMMANDS.map((c) => `${c.command} — ${c.description}`).join("\n")
        );
        return;
      }
      if (cmd === "/clear") {
        updateActiveSession((s) => ({ ...s, messages: [], updatedAt: nowLabel() }));
        setActiveArtifact(null);
        return;
      }
      if (cmd === "/settings") {
        openSettings("models");
        return;
      }
      if (cmd === "/checkpoint") {
        const label = handleCreateCheckpoint();
        appendSystemNote(`Saved ${label}.`);
        return;
      }
      if (cmd === "/rewind") {
        const rewound = handleRewindCheckpoint();
        if (!rewound) {
          appendSystemNote("No checkpoints saved in this chat yet. Run /checkpoint first.");
        }
        return;
      }
      if (cmd === "/branch") {
        const name = handleBranchSession();
        if (name) {
          appendSystemNote(`Branched conversation onto ${name}.`);
        }
        return;
      }
    }

    const userMsg: ChatMessageItem = {
      id: `u-${Date.now()}`,
      role: "user",
      content: prompt,
      timestamp: nowLabel(),
    };

    const assistantId = `a-${Date.now() + 1}`;
    const isFirstMessage = activeSession.messages.length === 0;
    const derivedTitle = isFirstMessage
      ? prompt.slice(0, 36) + (prompt.length > 36 ? "…" : "")
      : activeSession.title;

    let targetModelId =
      selectedModelValue === "auto_delegate"
        ? slots.defaultChatModel?.id ?? "qwen2.5-coder-7b-q4"
        : selectedModelValue;
    let routedVia: string | undefined;

    setIsStreaming(true);

    updateActiveSession((s) => ({
      ...s,
      title: derivedTitle,
      updatedAt: nowLabel(),
      messages: [
        ...s.messages,
        userMsg,
        {
          id: assistantId,
          role: "assistant",
          content: "",
          streaming: true,
          timestamp: nowLabel(),
        },
      ],
    }));

    try {
      if (selectedModelValue === "auto_delegate" && slots.decisionModel) {
        try {
          const decision = await routeTaskViaDecisionModel(
            slots.decisionModel.id,
            prompt,
            availableChatModels.map((m) => m.id)
          );
          if (decision?.target_model) {
            targetModelId = decision.target_model;
            routedVia = `Auto-Delegate → ${decision.target_model}`;
          }
        } catch {
          routedVia = `Auto-Delegate → ${targetModelId}`;
        }
      }

      const result = await streamChatCompletion(targetModelId, prompt, (delta) => {
        setSessions((prev) =>
          prev.map((s) => {
            if (s.id !== activeSession.id) return s;
            return {
              ...s,
              messages: s.messages.map((m) =>
                m.id === assistantId ? { ...m, content: m.content + delta } : m
              ),
            };
          })
        );
      });

      const artifact = extractFirstCodeBlock(result.content);
      setTotalTokens((t) => t + result.totalTokens);

      setSessions((prev) =>
        prev.map((s) => {
          if (s.id !== activeSession.id) return s;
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
                    artifactCode: artifact?.code,
                    artifactTitle: artifact?.title,
                    streaming: false,
                  }
                : m
            ),
          };
        })
      );

      if (artifact) {
        setActiveArtifact(artifact);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Request failed";
      setSessions((prev) =>
        prev.map((s) => {
          if (s.id !== activeSession.id) return s;
          return {
            ...s,
            messages: s.messages.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: `Unable to reach model backend (${message}). Start sf-mock-server or configure a runtime in Settings → Models.`,
                    streaming: false,
                  }
                : m
            ),
          };
        })
      );
    } finally {
      setIsStreaming(false);
    }
  };

  // Keyboard shortcuts (Ctrl+K / Ctrl+P command palette, Esc cancel/close)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "k" || e.key.toLowerCase() === "p")) {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      } else if (e.key === "Escape") {
        if (dictationState !== "idle") {
          cancelDictation();
        } else if (paletteOpen) {
          setPaletteOpen(false);
        } else if (settingsOpen) {
          setSettingsOpen(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dictationState, cancelDictation, paletteOpen, settingsOpen]);

  const paletteActions: PaletteAction[] = useMemo(
    () => [
      { id: "new-chat", label: "New chat", section: "Chats", onRun: handleNewChat },
      { id: "toggle-sidebar", label: "Toggle chat sidebar", section: "View", onRun: () => setSidebarCollapsed((c) => !c) },
      { id: "settings-models", label: "Settings: Models & Recommender", section: "Settings", onRun: () => openSettings("models") },
      { id: "settings-appearance", label: "Settings: Appearance (Dark / Light)", section: "Settings", onRun: () => openSettings("appearance") },
      { id: "settings-rules", label: "Settings: Rules & Memory", section: "Settings", onRun: () => openSettings("rules") },
      { id: "settings-mcp", label: "Settings: MCP Plugins", section: "Settings", onRun: () => openSettings("mcp") },
      { id: "settings-dictation", label: "Settings: Dictation", section: "Settings", onRun: () => openSettings("dictation") },
      { id: "checkpoint", label: "Save checkpoint", section: "Session", onRun: () => { handleCreateCheckpoint(); } },
      { id: "branch", label: "Fork current chat branch", section: "Session", onRun: () => { handleBranchSession(); } },
    ],
    [handleNewChat, openSettings, handleCreateCheckpoint, handleBranchSession]
  );

  const activeSlotsCount = [
    slots.defaultChatModel,
    slots.decisionModel,
    slots.sttModel,
    slots.multimodalModel,
  ].filter(Boolean).length;

  const isEmptyChat = !activeSession || activeSession.messages.length === 0;

  return (
    <div className="app-shell" data-theme={theme} data-testid="app-shell">
      <ChatSidebar
        sessions={sessions}
        activeSessionId={activeSession?.id ?? ""}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        onSelectSession={(id) => {
          setActiveSessionId(id);
          setActiveArtifact(null);
        }}
        onNewChat={handleNewChat}
        onDeleteSession={handleDeleteSession}
        onOpenSettings={() => openSettings("models")}
      />

      <div className="workspace-column">
        {gatingNotice && (
          <div className="gating-banner" data-testid="gating-banner" role="alert">
            <span>
              <strong>{gatingNotice.feature}:</strong> {gatingNotice.message}
            </span>
            <div className="gating-actions">
              <button
                type="button"
                className="primary-sm-btn"
                data-testid="gating-open-settings-btn"
                onClick={() => {
                  setRecSlot(gatingNotice.targetSlot);
                  openSettings("models");
                }}
              >
                Open Settings → Models
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label="Dismiss notice"
                onClick={() => setGatingNotice(null)}
              >
                ×
              </button>
            </div>
          </div>
        )}

        {liveSessionActive && (
          <div className="live-banner" data-testid="live-session-banner">
            <span className="live-dot" />
            <span>
              Live multimodal active ({slots.multimodalModel?.displayName}) — audio, video & image stream ready.
            </span>
            <button
              type="button"
              className="subtle-btn"
              onClick={() => setLiveSessionActive(false)}
            >
              End Live
            </button>
          </div>
        )}

        <div className={`workspace-body ${activeArtifact ? "with-artifact" : ""}`}>
          <main className="chat-stage">
            {isEmptyChat ? (
              <div className="empty-home" data-testid="empty-home">
                <div className="empty-hero">
                  <h1 className="hero-title">Super Forge</h1>
                  <p className="hero-subtitle">Local-first AI workspace</p>
                </div>
                <div className="empty-composer-wrap">
                  <Composer
                    value={input}
                    onChange={setInput}
                    onSubmit={handleSubmit}
                    disabled={isStreaming}
                    selectedModelValue={selectedModelValue}
                    availableChatModels={availableChatModels}
                    onModelChange={handleModelSwitcherChange}
                    dictationState={dictationState}
                    sttActive={Boolean(slots.sttModel)}
                    multimodalActive={Boolean(slots.multimodalModel)}
                    onTriggerDictation={handleTriggerDictation}
                    onTriggerLiveMode={handleTriggerLiveMode}
                  />
                </div>
              </div>
            ) : (
              <>
                <div className="messages-scroll" data-testid="messages-list">
                  <div className="messages-inner">
                    {activeSession.messages.map((msg, idx) => (
                      <article
                        key={msg.id}
                        className={`message-item role-${msg.role}`}
                        data-testid={`message-${msg.role}`}
                      >
                        <div className="message-header">
                          <span className="message-author">
                            {msg.role === "user" ? "You" : "Super Forge"}
                          </span>
                          {msg.routedVia && (
                            <span className="message-meta-pill">{msg.routedVia}</span>
                          )}
                          {!msg.routedVia && msg.modelUsed && msg.modelUsed !== "system" && (
                            <span className="message-meta-pill">{msg.modelUsed}</span>
                          )}
                          <span className="message-time">{msg.timestamp}</span>
                        </div>

                        <div className="message-body">{msg.content || (msg.streaming ? "…" : "")}</div>

                        {!msg.streaming && (
                          <div className="message-actions">
                            {msg.artifactCode && (
                              <button
                                type="button"
                                className="msg-action-btn"
                                onClick={() =>
                                  setActiveArtifact({
                                    title: msg.artifactTitle ?? "artifact.code",
                                    code: msg.artifactCode!,
                                  })
                                }
                              >
                                Open Artifact
                              </button>
                            )}
                            <button
                              type="button"
                              className="msg-action-btn"
                              onClick={() => handleBranchSession(idx)}
                            >
                              Fork
                            </button>
                            <button
                              type="button"
                              className="msg-action-btn"
                              onClick={() => { handleCreateCheckpoint(); }}
                            >
                              Checkpoint
                            </button>
                          </div>
                        )}
                      </article>
                    ))}
                    <div ref={messagesEndRef} />
                  </div>
                </div>

                <div className="docked-composer-wrap">
                  <Composer
                    value={input}
                    onChange={setInput}
                    onSubmit={handleSubmit}
                    disabled={isStreaming}
                    selectedModelValue={selectedModelValue}
                    availableChatModels={availableChatModels}
                    onModelChange={handleModelSwitcherChange}
                    dictationState={dictationState}
                    sttActive={Boolean(slots.sttModel)}
                    multimodalActive={Boolean(slots.multimodalModel)}
                    onTriggerDictation={handleTriggerDictation}
                    onTriggerLiveMode={handleTriggerLiveMode}
                  />
                </div>
              </>
            )}
          </main>

          {activeArtifact && (
            <ArtifactCanvas
              title={activeArtifact.title}
              code={activeArtifact.code}
              onClose={() => setActiveArtifact(null)}
            />
          )}
        </div>

        <footer className="telemetry-footer" data-testid="telemetry-footer">
          <span>{hardwareSummary}</span>
          <span className="telemetry-sep">·</span>
          <span>{activeSlotsCount}/4 slots active</span>
          <span className="telemetry-sep">·</span>
          <span>{totalTokens} tokens</span>
          <span className="telemetry-spacer" />
          <span>v0.1.0</span>
        </footer>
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
        onToggleMcpPlugin={(id) =>
          setMcpPlugins((prev) =>
            prev.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p))
          )
        }
        dictationStyle={dictationStyle}
        onChangeDictationStyle={setDictationStyle}
        onTestDictationHud={() => {
          setSettingsOpen(false);
          handleTriggerDictation();
        }}
      />

      <DictationHud state={dictationState} onCancel={cancelDictation} />

      <CommandPalette
        open={paletteOpen}
        actions={paletteActions}
        onClose={() => setPaletteOpen(false)}
      />
    </div>
  );
}

export default App;
