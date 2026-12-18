import { useEffect, useMemo, useState } from "react";
import { CommandPalette, PaletteAction } from "./components/CommandPalette";
import { DictationHud } from "./components/DictationHud";
import { McpPluginsDrawer } from "./components/McpPluginsDrawer";
import { ModelSetupModal } from "./components/ModelSetupModal";
import { ProjectRulesModal } from "./components/ProjectRulesModal";
import { Sidebar } from "./components/Sidebar";
import {
  fetchHardware,
  fetchMcpPlugins,
  fetchWorkspaceRules,
  routeTaskViaDecisionModel,
  streamChatCompletion,
} from "./lib/api";
import { checkCapability, GatingResult } from "./lib/gating";
import {
  AgentMode,
  ChatSessionItem,
  HardwareProfile,
  McpPluginItem,
  ModelSlotsConfig,
  ThemeMode,
  WorkspaceRulesItem,
} from "./types/domain";

const INITIAL_SLOTS: ModelSlotsConfig = {
  defaultChatMode: "auto_delegate",
  defaultChatModel: {
    id: "qwen2.5-coder-7b-q4",
    displayName: "Qwen2.5-Coder 7B Instruct (Q4_K_M)",
    provider: "llama_cpp",
  },
  decisionModel: {
    id: "qwen2.5-1.5b-decision-q4",
    displayName: "Qwen2.5 1.5B Instruct (Q4_K_M)",
    provider: "llama_cpp",
  },
  sttModel: null,
  ttsModel: null,
  multimodalModel: null,
};

const DEFAULT_PLUGINS: McpPluginItem[] = [
  {
    id: "filesystem",
    name: "Local Filesystem",
    description: "Scoped read/write access inside the active workspace directory.",
    transport: "stdio",
    enabled: true,
  },
  {
    id: "git-workflows",
    name: "Git & PR Workflows",
    description: "Branch inspection, inline diff review, commit history, and PR helpers.",
    transport: "stdio",
    enabled: true,
  },
  {
    id: "local-rag",
    name: "Local Codebase RAG",
    description: "Incremental symbol & semantic index over local repositories.",
    transport: "stdio",
    enabled: false,
  },
  {
    id: "sandboxed-terminal",
    name: "Sandboxed Terminal",
    description: "Command execution with Decision Model safety review in auto-mode.",
    transport: "stdio",
    enabled: true,
  },
  {
    id: "web-research",
    name: "Web Search & Docs",
    description: "Fetch documentation and run deep research queries.",
    transport: "http",
    enabled: false,
  },
];

const DEFAULT_RULES: WorkspaceRulesItem = {
  filename: "SUPERFORGE.md",
  content:
    "# Super Forge Project Rules\n\n- Prefer clean, minimal domain types.\n- Run workspace tests before merging.\n",
};

interface SlashCommandSpec {
  cmd: string;
  usage: string;
  description: string;
}

const SLASH_COMMANDS: SlashCommandSpec[] = [
  { cmd: "/help", usage: "/help", description: "List available slash commands" },
  { cmd: "/clear", usage: "/clear", description: "Clear active session messages" },
  { cmd: "/theme", usage: "/theme", description: "Toggle Dark / Light mode" },
  { cmd: "/models", usage: "/models", description: "Open 4-Slot Model Setup & Recommender" },
  { cmd: "/branch", usage: "/branch <name>", description: "Fork a new chat branch from current state" },
  { cmd: "/checkpoint", usage: "/checkpoint <label>", description: "Save a rewindable checkpoint" },
  { cmd: "/rewind", usage: "/rewind", description: "Rewind active session to latest checkpoint" },
  { cmd: "/mcp", usage: "/mcp", description: "Open One-Click MCP Plugins drawer" },
  { cmd: "/rules", usage: "/rules", description: "Edit workspace Project Rules & Memory" },
];

const AGENT_MODES: AgentMode[] = ["Build", "Plan", "Chat"];

function extractCodeArtifact(content: string): string | undefined {
  const match = content.match(/\x60\x60\x60[a-zA-Z]*\n([\s\S]*?)\x60\x60\x60/);
  return match?.[1]?.trim();
}

function formatMemoryBudget(hw: HardwareProfile | null): string {
  if (!hw) return "local hardware";
  const maxVram = hw.gpus.reduce((max, g) => Math.max(max, g.vram_mb), 0);
  if (maxVram > 0) {
    return `${(maxVram / 1024).toFixed(1)} GB VRAM`;
  }
  return `${(hw.total_ram_mb / 1024).toFixed(1)} GB RAM`;
}

function countActiveSlots(slots: ModelSlotsConfig): number {
  let count = 0;
  if (slots.defaultChatModel || slots.defaultChatMode === "auto_delegate") count += 1;
  if (slots.decisionModel) count += 1;
  if (slots.sttModel || slots.ttsModel) count += 1;
  if (slots.multimodalModel) count += 1;
  return count;
}

export function App() {
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [agentMode, setAgentMode] = useState<AgentMode>("Build");
  const [slots, setSlots] = useState<ModelSlotsConfig>(INITIAL_SLOTS);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [artifactOpen, setArtifactOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [setupSlot, setSetupSlot] = useState<"chat" | "decision" | "stt" | "multimodal">("chat");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [dictationOpen, setDictationOpen] = useState(false);
  const [mcpOpen, setMcpOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [liveModeActive, setLiveModeActive] = useState(false);
  const [gatingAlert, setGatingAlert] = useState<Extract<GatingResult, { allowed: false }> | null>(null);

  const [hardware, setHardware] = useState<HardwareProfile | null>(null);
  const [plugins, setPlugins] = useState<McpPluginItem[]>(DEFAULT_PLUGINS);
  const [rules, setRules] = useState<WorkspaceRulesItem>(DEFAULT_RULES);
  const [totalTokens, setTotalTokens] = useState(0);

  const [sessions, setSessions] = useState<ChatSessionItem[]>([
    {
      id: "session-main",
      title: "Workspace Session",
      branchName: "main",
      messages: [],
      checkpoints: [],
    },
  ]);
  const [activeSessionId, setActiveSessionId] = useState("session-main");
  const [prompt, setPrompt] = useState("");
  const [sending, setSending] = useState(false);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0],
    [sessions, activeSessionId]
  );

  const latestArtifact = useMemo(() => {
    for (let i = activeSession.messages.length - 1; i >= 0; i--) {
      if (activeSession.messages[i].artifactCode) {
        return activeSession.messages[i].artifactCode;
      }
    }
    return undefined;
  }, [activeSession]);

  const slashSuggestions = useMemo(() => {
    if (!prompt.startsWith("/")) return [];
    const token = prompt.split(/\s+/)[0].toLowerCase();
    return SLASH_COMMANDS.filter((c) => c.cmd.startsWith(token));
  }, [prompt]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    fetchHardware()
      .then((res) => setHardware(res.profile))
      .catch(() => {});
    fetchMcpPlugins()
      .then((list) => {
        if (list.length > 0) setPlugins(list);
      })
      .catch(() => {});
    fetchWorkspaceRules()
      .then((r) => setRules(r))
      .catch(() => {});
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === "p" ||
          e.key.toLowerCase() === "k" ||
          e.code === "KeyP" ||
          e.code === "KeyK")
      ) {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === "Escape") {
        setPaletteOpen(false);
        setSetupOpen(false);
        setDictationOpen(false);
        setMcpOpen(false);
        setRulesOpen(false);
      } else if (e.key === "Tab" && !setupOpen && !paletteOpen && !mcpOpen && !rulesOpen) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "TEXTAREA" || tag === "BODY") {
          e.preventDefault();
          setAgentMode((curr) => AGENT_MODES[(AGENT_MODES.indexOf(curr) + 1) % AGENT_MODES.length]);
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setupOpen, paletteOpen, mcpOpen, rulesOpen]);

  function openSetupFor(slot: "chat" | "decision" | "stt" | "multimodal") {
    setGatingAlert(null);
    setSetupSlot(slot);
    setSetupOpen(true);
  }

  function triggerDictation() {
    const gate = checkCapability(slots, "voice_dictation");
    if (!gate.allowed) {
      setGatingAlert(gate);
      return;
    }
    setGatingAlert(null);
    setDictationOpen(true);
  }

  function triggerLiveMultimodal() {
    const gate = checkCapability(slots, "live_multimodal");
    if (!gate.allowed) {
      setGatingAlert(gate);
      return;
    }
    setGatingAlert(null);
    setLiveModeActive((v) => !v);
  }

  function createCheckpoint(label?: string) {
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? {
              ...s,
              checkpoints: [
                ...s.checkpoints,
                {
                  id: `cp-${Date.now()}`,
                  label: label?.trim() || `Checkpoint #${s.checkpoints.length + 1}`,
                  messageCount: s.messages.length,
                },
              ],
            }
          : s
      )
    );
  }

  function rewindToCount(count: number) {
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? { ...s, messages: s.messages.slice(0, count) }
          : s
      )
    );
  }

  function forkBranch(branchName?: string, upToMessageIndex?: number) {
    const sanitized =
      branchName?.trim().replace(/\s+/g, "-") || `branch-${sessions.length}`;
    const sliceEnd =
      typeof upToMessageIndex === "number"
        ? upToMessageIndex + 1
        : activeSession.messages.length;
    const forkedMessages = activeSession.messages.slice(0, sliceEnd);
    const id = `session-${Date.now()}`;
    setSessions((prev) => [
      ...prev,
      {
        id,
        title: activeSession.title,
        branchName: sanitized,
        parentBranchName: activeSession.branchName,
        messages: forkedMessages,
        checkpoints: [],
      },
    ]);
    setActiveSessionId(id);
    setSidebarOpen(true);
  }

  function appendSystemNote(content: string) {
    const note = {
      id: `sys-${Date.now()}`,
      role: "assistant" as const,
      content,
      modelUsed: "super-forge",
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id ? { ...s, messages: [...s.messages, note] } : s
      )
    );
  }

  function executeSlashCommand(input: string): boolean {
    const trimmed = input.trim();
    if (!trimmed.startsWith("/")) return false;
    const [rawCmd, ...rest] = trimmed.split(/\s+/);
    const cmd = rawCmd.toLowerCase();
    const arg = rest.join(" ").trim();

    switch (cmd) {
      case "/help":
        appendSystemNote(
          "Available slash commands:\n" +
            SLASH_COMMANDS.map((c) => `• ${c.usage} — ${c.description}`).join("\n")
        );
        return true;
      case "/clear":
        setSessions((prev) =>
          prev.map((s) =>
            s.id === activeSession.id ? { ...s, messages: [] } : s
          )
        );
        setArtifactOpen(false);
        return true;
      case "/theme":
        setTheme((t) => (t === "dark" ? "light" : "dark"));
        return true;
      case "/models":
        openSetupFor("chat");
        return true;
      case "/branch":
        forkBranch(arg || undefined);
        return true;
      case "/checkpoint":
        createCheckpoint(arg || undefined);
        setSidebarOpen(true);
        return true;
      case "/rewind": {
        const latest = activeSession.checkpoints[activeSession.checkpoints.length - 1];
        if (latest) {
          rewindToCount(latest.messageCount);
        }
        return true;
      }
      case "/mcp":
        setMcpOpen(true);
        return true;
      case "/rules":
        setRulesOpen(true);
        return true;
      default:
        return false;
    }
  }

  async function handleSend() {
    const text = prompt.trim();
    if (!text || sending) return;

    if (text.startsWith("/") && executeSlashCommand(text)) {
      setPrompt("");
      return;
    }

    const gate = checkCapability(slots, "chat");
    if (!gate.allowed) {
      setGatingAlert(gate);
      return;
    }

    setSending(true);
    setPrompt("");
    const sessionId = activeSession.id;
    const nowTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const userMsg = {
      id: `u-${Date.now()}`,
      role: "user" as const,
      content: text,
      timestamp: nowTime,
    };

    setSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? {
              ...s,
              title: s.messages.length === 0 ? text.slice(0, 32) : s.title,
              messages: [...s.messages, userMsg],
            }
          : s
      )
    );

    const assistantId = `a-${Date.now() + 1}`;

    try {
      let targetModel = slots.defaultChatModel?.id ?? "qwen2.5-coder-7b-q4";
      let routedVia: string | undefined;

      if (slots.defaultChatMode === "auto_delegate" && slots.decisionModel) {
        const available = [
          slots.defaultChatModel?.id,
          slots.decisionModel.id,
          slots.multimodalModel?.id,
        ].filter((v): v is string => Boolean(v));

        const route = await routeTaskViaDecisionModel(
          slots.decisionModel.id,
          text,
          available
        );
        targetModel = route.target_model;
        routedVia = `Auto-Delegate (${slots.decisionModel.id}) -> ${route.target_model}`;
      }

      // Insert placeholder streaming assistant message
      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                messages: [
                  ...s.messages,
                  {
                    id: assistantId,
                    role: "assistant" as const,
                    content: "",
                    modelUsed: targetModel,
                    routedVia,
                    streaming: true,
                    timestamp: nowTime,
                  },
                ],
              }
            : s
        )
      );

      const completion = await streamChatCompletion(targetModel, text, (delta) => {
        setSessions((prev) =>
          prev.map((s) =>
            s.id === sessionId
              ? {
                  ...s,
                  messages: s.messages.map((m) =>
                    m.id === assistantId ? { ...m, content: m.content + delta } : m
                  ),
                }
              : s
          )
        );
      });

      const artifactCode = extractCodeArtifact(completion.content);
      if (artifactCode) {
        setArtifactOpen(true);
      }
      setTotalTokens((prev) => prev + completion.totalTokens);

      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                messages: s.messages.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        content: completion.content,
                        modelUsed: completion.model,
                        artifactCode,
                        streaming: false,
                      }
                    : m
                ),
              }
            : s
        )
      );
    } catch (err) {
      const errorMsg = {
        id: `e-${Date.now()}`,
        role: "assistant" as const,
        content: `Model backend error: ${err instanceof Error ? err.message : String(err)}`,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };
      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                messages: [
                  ...s.messages.filter((m) => m.id !== assistantId),
                  errorMsg,
                ],
              }
            : s
        )
      );
    } finally {
      setSending(false);
    }
  }

  const paletteActions: PaletteAction[] = [
    {
      id: "model-setup",
      label: "Open 4-Slot Model Setup & Recommender",
      shortcut: "/models",
      onRun: () => openSetupFor("chat"),
    },
    {
      id: "mcp-plugins",
      label: "Manage One-Click MCP Plugins",
      shortcut: "/mcp",
      onRun: () => setMcpOpen(true),
    },
    {
      id: "project-rules",
      label: "Edit Project Rules & Memory (SUPERFORGE.md)",
      shortcut: "/rules",
      onRun: () => setRulesOpen(true),
    },
    {
      id: "toggle-theme",
      label: `Switch to ${theme === "dark" ? "Light" : "Dark"} Mode`,
      shortcut: "/theme",
      onRun: () => setTheme((t) => (t === "dark" ? "light" : "dark")),
    },
    {
      id: "toggle-sidebar",
      label: sidebarOpen ? "Hide Workspace Sidebar" : "Show Workspace Sidebar",
      onRun: () => setSidebarOpen((v) => !v),
    },
    {
      id: "create-checkpoint",
      label: "Create Session Checkpoint",
      shortcut: "/checkpoint",
      onRun: () => {
        createCheckpoint();
        setSidebarOpen(true);
      },
    },
    {
      id: "fork-branch",
      label: "Fork New Chat Branch",
      shortcut: "/branch",
      onRun: () => forkBranch(),
    },
    {
      id: "start-dictation",
      label: "Start Voice Dictation HUD",
      onRun: triggerDictation,
    },
    {
      id: "toggle-live",
      label: "Toggle Live Multimodal Mode",
      onRun: triggerLiveMultimodal,
    },
    {
      id: "cycle-agent",
      label: "Cycle Agent Mode (Build / Plan / Chat)",
      shortcut: "Tab",
      onRun: () =>
        setAgentMode((curr) => AGENT_MODES[(AGENT_MODES.indexOf(curr) + 1) % AGENT_MODES.length]),
    },
  ];

  const isHome = activeSession.messages.length === 0;
  const activeModelLabel =
    slots.defaultChatMode === "auto_delegate"
      ? `Auto-Delegate (${slots.defaultChatModel?.id ?? "unassigned"})`
      : slots.defaultChatModel?.id ?? "No model active";
  const activeSlotsCount = countActiveSlots(slots);

  const promptCard = (
    <div className="prompt-wrapper">
      {slashSuggestions.length > 0 && (
        <div className="slash-popover" data-testid="slash-popover">
          {slashSuggestions.map((item) => (
            <button
              key={item.cmd}
              type="button"
              className="slash-item"
              data-testid={`slash-opt-${item.cmd.slice(1)}`}
              onClick={() => {
                if (item.cmd === "/branch" || item.cmd === "/checkpoint") {
                  setPrompt(`${item.cmd} `);
                } else {
                  setPrompt("");
                  executeSlashCommand(item.cmd);
                }
              }}
            >
              <span className="slash-cmd">{item.usage}</span>
              <span className="slash-desc">{item.description}</span>
            </button>
          ))}
        </div>
      )}
      <div className="prompt-card">
        <textarea
          className="prompt-textarea"
          placeholder="Ask anything..."
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          data-testid="prompt-input"
        />
        <div className="prompt-footer">
          <div className="prompt-meta">
            <button
              type="button"
              className="mode-chip"
              data-testid="agent-mode-chip"
              onClick={() =>
                setAgentMode(
                  (curr) => AGENT_MODES[(AGENT_MODES.indexOf(curr) + 1) % AGENT_MODES.length]
                )
              }
            >
              {agentMode}
            </button>
            <button
              type="button"
              className="model-badge"
              data-testid="active-model-badge"
              onClick={() => openSetupFor("chat")}
            >
              {activeModelLabel}
            </button>
          </div>
          <div className="prompt-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={triggerDictation}
              data-testid="dictation-trigger"
            >
              Mic
            </button>
            <button
              type="button"
              className={`icon-btn ${liveModeActive ? "active" : ""}`}
              onClick={triggerLiveMultimodal}
              data-testid="live-multimodal-trigger"
            >
              Live
            </button>
            <button
              type="button"
              className="send-btn"
              disabled={sending || !prompt.trim()}
              onClick={handleSend}
              data-testid="send-prompt-btn"
            >
              {sending ? "..." : "Send"}
            </button>
          </div>
        </div>
      </div>
      {isHome && (
        <div className="key-hints">
          <span>
            <kbd>tab</kbd> agents
          </span>
          <span>
            <kbd>ctrl+p</kbd> commands
          </span>
          <span>
            <kbd>/</kbd> slash commands
          </span>
        </div>
      )}
    </div>
  );

  return (
    <div className="app-shell" data-testid="app-shell">
      <header className={`topbar ${!isHome ? "bordered" : ""}`}>
        <div className="topbar-group">
          <button
            type="button"
            className={`icon-btn ${sidebarOpen ? "active" : ""}`}
            onClick={() => setSidebarOpen((v) => !v)}
            data-testid="sidebar-toggle"
          >
            Workspace
          </button>
          {!isHome && (
            <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              {activeSession.title} · <span data-testid="active-branch-label">{activeSession.branchName}</span>
            </span>
          )}
        </div>
        <div className="topbar-group">
          <button
            type="button"
            className="icon-btn"
            onClick={() => openSetupFor("chat")}
            data-testid="open-model-setup"
          >
            Models
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setPaletteOpen(true)}
            data-testid="open-command-palette"
          >
            Commands
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            data-testid="theme-toggle"
          >
            {theme === "dark" ? "Light" : "Dark"}
          </button>
        </div>
      </header>

      <div className="workspace-body">
        {sidebarOpen && (
          <Sidebar
            sessions={sessions}
            activeSessionId={activeSession.id}
            slots={slots}
            rules={rules}
            onSelectSession={setActiveSessionId}
            onNewSession={() => {
              const id = `session-${Date.now()}`;
              setSessions((prev) => [
                ...prev,
                {
                  id,
                  title: "New Session",
                  branchName: `branch-${prev.length}`,
                  messages: [],
                  checkpoints: [],
                },
              ]);
              setActiveSessionId(id);
            }}
            onCreateCheckpoint={() => createCheckpoint()}
            onRewindCheckpoint={rewindToCount}
            onOpenSlotSetup={openSetupFor}
            onSaveRules={(content) => setRules((r) => ({ ...r, content }))}
          />
        )}

        <main className="center-stage">
          {gatingAlert && (
            <div className="gating-banner" data-testid="capability-gating-banner">
              <div>
                <div className="gating-banner-title">{gatingAlert.title}</div>
                <div className="gating-banner-msg">{gatingAlert.message}</div>
              </div>
              <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                <button
                  type="button"
                  className="send-btn"
                  onClick={() => openSetupFor(gatingAlert.targetSlot)}
                  data-testid="gating-open-settings"
                >
                  Open Model Setup
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setGatingAlert(null)}
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {liveModeActive && (
            <div className="live-banner" data-testid="live-multimodal-active">
              <span>
                Live Multimodal Mode active ({slots.multimodalModel?.displayName})
              </span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setLiveModeActive(false)}
              >
                Stop Live
              </button>
            </div>
          )}

          {isHome ? (
            <div className="home-stage">
              <div className="wordmark" aria-label="Super Forge">
                <span className="wordmark-left">super</span>
                <span className="wordmark-right">forge</span>
              </div>
              {promptCard}
              <div className="home-tip">
                <strong>Tip</strong> Configure your 4 model slots or switch to Auto-Delegate in{" "}
                <button
                  type="button"
                  className="model-badge"
                  onClick={() => openSetupFor("chat")}
                >
                  Models
                </button>
                .
              </div>
            </div>
          ) : (
            <>
              <div className="chat-stream" data-testid="chat-stream">
                {activeSession.messages.map((m, idx) => (
                  <div key={m.id} className={`msg-card ${m.role}`} data-testid={`msg-${m.role}`}>
                    <div className="msg-header">
                      <span>{m.role === "user" ? "You" : m.modelUsed ?? "Assistant"}</span>
                      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        {m.routedVia && (
                          <span className="route-badge" data-testid="auto-delegate-badge">
                            {m.routedVia}
                          </span>
                        )}
                        <button
                          type="button"
                          className="fork-btn"
                          data-testid="fork-msg-btn"
                          onClick={() => forkBranch(`fork-${idx + 1}`, idx)}
                        >
                          Fork
                        </button>
                        <span>{m.timestamp}</span>
                      </div>
                    </div>
                    <div className="msg-content">
                      {m.content}
                      {m.streaming && <span className="stream-cursor">▍</span>}
                    </div>
                  </div>
                ))}
              </div>
              <div className="chat-composer-dock">{promptCard}</div>
            </>
          )}
        </main>

        {artifactOpen && latestArtifact && (
          <aside className="artifact-pane" data-testid="artifact-pane">
            <div className="artifact-header">
              <span>Artifact Canvas</span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setArtifactOpen(false)}
              >
                Close
              </button>
            </div>
            <div className="artifact-body">
              <pre className="artifact-code">{latestArtifact}</pre>
            </div>
          </aside>
        )}
      </div>

      <footer className="app-footer">
        <span data-testid="footer-path">~</span>
        <div className="footer-telemetry" data-testid="footer-telemetry">
          <span>{totalTokens} tok</span>
          <span>·</span>
          <span>{formatMemoryBudget(hardware)}</span>
          <span>·</span>
          <span>{activeSlotsCount}/4 slots</span>
          <span>·</span>
          <span data-testid="footer-version">0.1.0</span>
        </div>
      </footer>

      <ModelSetupModal
        open={setupOpen}
        initialSlot={setupSlot}
        slots={slots}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
        onUpdateSlots={setSlots}
        onClose={() => setSetupOpen(false)}
      />

      <McpPluginsDrawer
        open={mcpOpen}
        plugins={plugins}
        onTogglePlugin={(id) =>
          setPlugins((prev) =>
            prev.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p))
          )
        }
        onClose={() => setMcpOpen(false)}
      />

      <ProjectRulesModal
        open={rulesOpen}
        rules={rules}
        onSave={(content) => setRules((r) => ({ ...r, content }))}
        onClose={() => setRulesOpen(false)}
      />

      <CommandPalette
        open={paletteOpen}
        actions={paletteActions}
        onClose={() => setPaletteOpen(false)}
      />

      <DictationHud
        open={dictationOpen}
        onInjectText={(text) =>
          setPrompt((prev) => (prev ? `${prev} ${text}` : text))
        }
        onClose={() => setDictationOpen(false)}
      />
    </div>
  );
}
