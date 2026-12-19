import { useEffect, useState } from "react";
import { ChatCheckpoint, RestoreScope } from "../types/domain";

interface RewindDrawerProps {
  open: boolean;
  checkpoints: ChatCheckpoint[];
  currentMessageCount: number;
  onRewind: (checkpointId: string, scope: RestoreScope) => void;
  onCreateManualCheckpoint: () => void;
  onClose: () => void;
}

export function RewindDrawer({
  open,
  checkpoints,
  currentMessageCount,
  onRewind,
  onCreateManualCheckpoint,
  onClose,
}: RewindDrawerProps) {
  const [scope, setScope] = useState<RestoreScope>("conversation_and_artifacts");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const reversed = [...checkpoints].reverse();

  return (
    <div
      className="rewind-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Rewind Checkpoints"
      data-testid="rewind-drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="rewind-modal">
        <div className="rewind-header">
          <div>
            <h3>Rewind Timeline</h3>
            <p className="rewind-subtitle">
              Jump back to any earlier prompt or manual checkpoint ({currentMessageCount} active msgs)
            </p>
          </div>
          <div className="rewind-header-actions">
            <button
              type="button"
              className="secondary-btn"
              onClick={onCreateManualCheckpoint}
              data-testid="rewind-save-now-btn"
            >
              + Save Checkpoint
            </button>
            <button
              type="button"
              className="ghost-btn"
              onClick={onClose}
              aria-label="Close rewind timeline"
            >
              Close
            </button>
          </div>
        </div>

        <div className="rewind-scope-bar" role="radiogroup" aria-label="Restore scope">
          <button
            type="button"
            className={"rewind-scope-btn " + (scope === "conversation_and_artifacts" ? "active" : "")}
            onClick={() => setScope("conversation_and_artifacts")}
            data-testid="rewind-scope-both"
          >
            Conversation + Artifact
          </button>
          <button
            type="button"
            className={"rewind-scope-btn " + (scope === "conversation_only" ? "active" : "")}
            onClick={() => setScope("conversation_only")}
            data-testid="rewind-scope-conversation"
          >
            Conversation only
          </button>
        </div>

        <div className="rewind-scope-notice" data-testid="rewind-scope-notice">
          <strong>Transparent scope:</strong> Restores conversation state
          {scope === "conversation_and_artifacts"
            ? " and the active artifact snapshot"
            : " only (leaves active artifact untouched)"}
          . External shell commands and filesystem edits are not reverted.
        </div>

        <div className="rewind-list">
          {reversed.length === 0 ? (
            <div className="rewind-empty">
              No checkpoints saved in this chat yet. Send a message (auto-checkpoints before every prompt) or click Save Checkpoint.
            </div>
          ) : (
            reversed.map((cp) => {
              const clampedCount = Math.min(cp.messageCount, currentMessageCount);
              const willRemove = Math.max(0, currentMessageCount - clampedCount);
              const isManual = cp.kind !== "auto_before_prompt";
              return (
                <div
                  key={cp.id}
                  className="rewind-item"
                  data-testid="rewind-checkpoint-item"
                >
                  <div className="rewind-item-main">
                    <div className="rewind-item-top">
                      <span className={"rewind-badge " + (isManual ? "manual" : "auto")}>
                        {isManual ? "Manual" : "Auto"}
                      </span>
                      <span className="rewind-item-label">{cp.label}</span>
                      <span className="rewind-item-time">{cp.timestamp}</span>
                    </div>
                    {cp.preview && (
                      <div className="rewind-item-preview">{cp.preview}</div>
                    )}
                    <div className="rewind-item-meta">
                      <span>{clampedCount} msgs</span>
                      <span>·</span>
                      <span>
                        {willRemove > 0
                          ? "removes " + willRemove + " later msg" + (willRemove === 1 ? "" : "s")
                          : "at current turn"}
                      </span>
                      {cp.artifactSnapshot && (
                        <>
                          <span>·</span>
                          <span className="rewind-artifact-tag">
                            Artifact: {cp.artifactSnapshot.title}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => onRewind(cp.id, scope)}
                    data-testid={"rewind-to-" + cp.id}
                  >
                    Rewind here
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
