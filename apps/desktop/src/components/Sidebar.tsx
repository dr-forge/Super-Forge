import { useState } from "react";
import { ChatSessionItem, ModelSlotsConfig, WorkspaceRulesItem } from "../types/domain";

interface SidebarProps {
  sessions: ChatSessionItem[];
  activeSessionId: string;
  slots: ModelSlotsConfig;
  rules: WorkspaceRulesItem;
  onSelectSession: (id: string) => void;
  onNewSession: () => void;
  onCreateCheckpoint: () => void;
  onRewindCheckpoint: (count: number) => void;
  onOpenSlotSetup: (slot: "chat" | "decision" | "stt" | "multimodal") => void;
  onSaveRules: (content: string) => void;
}

export function Sidebar({
  sessions,
  activeSessionId,
  slots,
  rules,
  onSelectSession,
  onNewSession,
  onCreateCheckpoint,
  onRewindCheckpoint,
  onOpenSlotSetup,
  onSaveRules,
}: SidebarProps) {
  const [tab, setTab] = useState<"sessions" | "rules">("sessions");
  const [rulesDraft, setRulesDraft] = useState(rules.content);
  const activeSession = sessions.find((s) => s.id === activeSessionId);

  return (
    <aside className="sidebar" data-testid="workspace-sidebar">
      <div className="sidebar-tabs">
        <button
          type="button"
          className={`icon-btn ${tab === "sessions" ? "active" : ""}`}
          style={{ flex: 1 }}
          onClick={() => setTab("sessions")}
          data-testid="sidebar-tab-sessions"
        >
          Sessions
        </button>
        <button
          type="button"
          className={`icon-btn ${tab === "rules" ? "active" : ""}`}
          style={{ flex: 1 }}
          onClick={() => {
            setRulesDraft(rules.content);
            setTab("rules");
          }}
          data-testid="sidebar-tab-rules"
        >
          Rules
        </button>
      </div>

      {tab === "rules" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="sidebar-section-title">
            <span>{rules.filename}</span>
          </div>
          <textarea
            className="rules-textarea"
            rows={12}
            value={rulesDraft}
            onChange={(e) => setRulesDraft(e.target.value)}
            data-testid="sidebar-rules-input"
          />
          <button
            type="button"
            className="send-btn"
            onClick={() => onSaveRules(rulesDraft)}
            data-testid="sidebar-save-rules"
          >
            Save Rules
          </button>
        </div>
      ) : (
        <>
          <div>
            <div className="sidebar-section-title">
              <span>Sessions &amp; Branches</span>
              <button
                type="button"
                className="icon-btn"
                onClick={onNewSession}
                data-testid="sidebar-new-session"
              >
                + New
              </button>
            </div>
            {sessions.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`session-item ${s.id === activeSessionId ? "active" : ""}`}
                data-testid={`session-branch-${s.branchName}`}
                onClick={() => onSelectSession(s.id)}
              >
                <span style={{ fontWeight: 600 }}>{s.title}</span>
                <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  {s.branchName}
                  {s.parentBranchName ? ` (from ${s.parentBranchName})` : ""} • {s.messages.length} msgs
                </span>
              </button>
            ))}
          </div>

          {activeSession && (
            <div>
              <div className="sidebar-section-title">
                <span>Checkpoints</span>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={onCreateCheckpoint}
                  data-testid="sidebar-save-checkpoint"
                >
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
                    data-testid={`rewind-checkpoint-${cp.id}`}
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
                <span
                  className={`slot-dot ${slots.defaultChatModel || slots.defaultChatMode === "auto_delegate" ? "on" : "off"}`}
                />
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
        </>
      )}
    </aside>
  );
}
