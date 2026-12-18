import { useEffect, useState } from "react";
import { WorkspaceRulesItem } from "../types/domain";

interface ProjectRulesModalProps {
  open: boolean;
  rules: WorkspaceRulesItem;
  onSave: (content: string) => void;
  onClose: () => void;
}

export function ProjectRulesModal({
  open,
  rules,
  onSave,
  onClose,
}: ProjectRulesModalProps) {
  const [draft, setDraft] = useState(rules.content);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDraft(rules.content);
    setSavedNotice(false);
  }, [rules.content, open]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      data-testid="project-rules-modal"
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <strong>Project Rules &amp; Memory</strong>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {rules.filename} — injected into workspace context
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            data-testid="close-rules-modal"
          >
            Close
          </button>
        </div>

        <div className="modal-body">
          <textarea
            className="rules-textarea"
            rows={10}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setSavedNotice(false);
            }}
            data-testid="project-rules-input"
          />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {savedNotice ? "Saved to workspace rules." : "Markdown rules applied per workspace."}
            </span>
            <button
              type="button"
              className="send-btn"
              data-testid="save-project-rules"
              onClick={() => {
                onSave(draft);
                setSavedNotice(true);
              }}
            >
              Save Rules
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
