import { useEffect, useMemo, useState } from "react";
import { CommandPalette, PaletteAction } from "./components/CommandPalette";
import { DictationHud } from "./components/DictationHud";
import { ModelSetupModal } from "./components/ModelSetupModal";
import { Sidebar } from "./components/Sidebar";
import { routeTaskViaDecisionModel, sendChatCompletion } from "./lib/api";
import { checkCapability, GatingResult } from "./lib/gating";
import {
  AgentMode,
  ChatSessionItem,
  ModelSlotsConfig,
  ThemeMode,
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
  // Optional slots start inactive so polite capability gating is clear until user activates them
  sttModel: null,
  ttsModel: null,
  multimodalModel: null,
};

const AGENT_MODES: AgentMode[] = ["Build", "Plan", "Chat"];

function extractCodeArtifact(content: string): string | undefined {
  const match = content.match(/\x60\x60\x60[a-zA-Z]*\n([\s\S]*?)\x60\x60\x60/);
  return match?.[1]?.trim();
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
  const [liveModeActive, setLiveModeActive] = useState(false);
  const [gatingAlert, setGatingAlert] = useState<Extract<GatingResult, { allowed: false }> | null>(null);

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

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "p" || e.key.toLowerCase() === "k" || e.code === "KeyP" || e.code === "KeyK")) {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === "Escape") {
        setPaletteOpen(false);
        setSetupOpen(false);
        setDictationOpen(false);
      } else if (e.key === "Tab" && !setupOpen && !paletteOpen) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "TEXTAREA" || tag === "BODY") {
          e.preventDefault();
          setAgentMode((curr) => AGENT_MODES[(AGENT_MODES.indexOf(curr) + 1) % AGENT_MODES.length]);
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setupOpen, paletteOpen]);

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

  async function handleSend() {
    const text = prompt.trim();
    if (!text || sending) return;

    const gate = checkCapability(slots, "chat");
    if (!gate.allowed) {
      setGatingAlert(gate);
      return;
    }

    setSending(true);
    setPrompt("");
    const userMsg = {
      id: `u-${Date.now()}`,
      role: "user" as const,
      content: text,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? {
              ...s,
              title: s.messages.length === 0 ? text.slice(0, 32) : s.title,
              messages: [...s.messages, userMsg],
            }
          : s
      )
    );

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

      const completion = await sendChatCompletion(targetModel, text);
      const artifactCode = extractCodeArtifact(completion.content);
      if (artifactCode) {
        setArtifactOpen(true);
      }

      const assistantMsg = {
        id: `a-${Date.now()}`,
        role: "assistant" as const,
        content: completion.content,
        modelUsed: completion.model,
        routedVia,
        artifactCode,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };

      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSession.id
            ? { ...s, messages: [...s.messages, assistantMsg] }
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
          s.id === activeSession.id
            ? { ...s, messages: [...s.messages, errorMsg] }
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
      onRun: () => openSetupFor("chat"),
    },
    {
      id: "toggle-theme",
      label: `Switch to ${theme === "dark" ? "Light" : "Dark"} Mode`,
      onRun: () => setTheme((t) => (t === "dark" ? "light" : "dark")),
    },
    {
      id: "toggle-sidebar",
      label: sidebarOpen ? "Hide Workspace Sidebar" : "Show Workspace Sidebar",
      onRun: () => setSidebarOpen((v) => !v),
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

  const promptCard = (
    <div className="prompt-wrapper">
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
              {activeSession.title}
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
            onCreateCheckpoint={() => {
              setSessions((prev) =>
                prev.map((s) =>
                  s.id === activeSession.id
                    ? {
                        ...s,
                        checkpoints: [
                          ...s.checkpoints,
                          {
                            id: `cp-${Date.now()}`,
                            label: `Checkpoint #${s.checkpoints.length + 1}`,
                            messageCount: s.messages.length,
                          },
                        ],
                      }
                    : s
                )
              );
            }}
            onRewindCheckpoint={(count) => {
              setSessions((prev) =>
                prev.map((s) =>
                  s.id === activeSession.id
                    ? { ...s, messages: s.messages.slice(0, count) }
                    : s
                )
              );
            }}
            onOpenSlotSetup={openSetupFor}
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
                {activeSession.messages.map((m) => (
                  <div key={m.id} className={`msg-card ${m.role}`} data-testid={`msg-${m.role}`}>
                    <div className="msg-header">
                      <span>{m.role === "user" ? "You" : m.modelUsed ?? "Assistant"}</span>
                      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        {m.routedVia && (
                          <span className="route-badge" data-testid="auto-delegate-badge">
                            {m.routedVia}
                          </span>
                        )}
                        <span>{m.timestamp}</span>
                      </div>
                    </div>
                    <div className="msg-content">{m.content}</div>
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
        <span data-testid="footer-version">0.1.0</span>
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
