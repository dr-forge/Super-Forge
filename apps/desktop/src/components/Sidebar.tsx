import { ChatSessionItem, ModelSlotsConfig } from "../types/domain";

interface SidebarProps {
  sessions: ChatSessionItem[];
  activeSessionId: string;
  slots: ModelSlotsConfig;
  onSelectSession: (id: string) => void;
  onNewSession: () => void;
  onCreateCheckpoint: () => void;
  onRewindCheckpoint: (count: number) => void;
  onOpenSlotSetup: (slot: "chat" | "decision" | "stt" | "multimodal") => void;
}

export function Sidebar({
  sessions,
  activeSessionId,
  slots,
  onSelectSession,
  onNewSession,
  onCreateCheckpoint,
  onRewindCheckpoint,
  onOpenSlotSetup,
}: SidebarProps) {
  const activeSession = sessions.find((s) => s.id === activeSessionId);

  return (
    <aside className="sidebar" data-testid="workspace-sidebar">
      <div>
        <div className="sidebar-section-title">
          <span>Sessions &amp; Branches</span>
          <button type="button" className="icon-btn" onClick={onNewSession}>
            + New
          </button>
        </div>
        {sessions.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`session-item ${s.id === activeSessionId ? "active" : ""}`}
            onClick={() => onSelectSession(s.id)}
          >
            <span style={{ fontWeight: 600 }}>{s.title}</span>
            <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
              {s.branchName} • {s.messages.length} msgs
            </span>
          </button>
        ))}
      </div>

      {activeSession && (
        <div>
          <div className="sidebar-section-title">
            <span>Checkpoints</span>
            <button type="button" className="icon-btn" onClick={onCreateCheckpoint}>
              Save
            </button>
          </div>
          {activeSession.checkpoints.length === 0 ? (
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
              No checkpoints saved yet.
            </div>
          ) : (
            activeSession.checkpoints.map((cp) => (
              <button
                key={cp.id}
                type="button"
                className="slot-pill"
                style={{ width: "100%" }}
                onClick={() => onRewindCheckpoint(cp.messageCount)}
              >
                <span>{cp.label}</span>
                <span style={{ color: "var(--accent)" }}>Rewind</span>
              </button>
            ))
          )}
        </div>
      )}

      <div>
        <div className="sidebar-section-title">
          <span>4-Slot Model Status</span>
        </div>
        <button
          type="button"
          className="slot-pill"
          style={{ width: "100%" }}
          onClick={() => onOpenSlotSetup("chat")}
        >
          <span>
            <span className={`slot-dot ${slots.defaultChatModel || slots.defaultChatMode === "auto_delegate" ? "on" : "off"}`} />
            1. Chat
          </span>
          <span style={{ color: "var(--text-muted)" }}>
            {slots.defaultChatMode === "auto_delegate"
              ? "Auto-Delegate"
              : slots.defaultChatModel?.id ?? "Inactive"}
          </span>
        </button>

        <button
          type="button"
          className="slot-pill"
          style={{ width: "100%" }}
          onClick={() => onOpenSlotSetup("decision")}
        >
          <span>
            <span className={`slot-dot ${slots.decisionModel ? "on" : "off"}`} />
            2. Decision
          </span>
          <span style={{ color: "var(--text-muted)" }}>
            {slots.decisionModel?.id ?? "Inactive"}
          </span>
        </button>

        <button
          type="button"
          className="slot-pill"
          style={{ width: "100%" }}
          onClick={() => onOpenSlotSetup("stt")}
        >
          <span>
            <span className={`slot-dot ${slots.sttModel ? "on" : "off"}`} />
            3. STT &amp; TTS
          </span>
          <span style={{ color: "var(--text-muted)" }}>
            {slots.sttModel?.id ?? "Inactive"}
          </span>
        </button>

        <button
          type="button"
          className="slot-pill"
          style={{ width: "100%" }}
          onClick={() => onOpenSlotSetup("multimodal")}
        >
          <span>
            <span className={`slot-dot ${slots.multimodalModel ? "on" : "off"}`} />
            4. Multimodal
          </span>
          <span style={{ color: "var(--text-muted)" }}>
            {slots.multimodalModel?.id ?? "Inactive"}
          </span>
        </button>
      </div>
    </aside>
  );
}
