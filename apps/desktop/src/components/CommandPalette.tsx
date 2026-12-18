import React, { useEffect, useState } from "react";

export interface PaletteAction {
  id: string;
  label: string;
  section: string;
  onRun: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  actions: PaletteAction[];
  onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  actions,
  onClose,
}) => {
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (open) setQuery("");
  }, [open]);

  if (!open) return null;

  const filtered = actions.filter(
    (a) =>
      a.label.toLowerCase().includes(query.toLowerCase()) ||
      a.section.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="modal-backdrop" data-testid="command-palette" onClick={onClose}>
      <div className="palette-card" onClick={(e) => e.stopPropagation()}>
        <input
          className="palette-input"
          data-testid="palette-input"
          autoFocus
          placeholder="Jump to action or setting..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="palette-list">
          {filtered.map((action) => (
            <button
              key={action.id}
              type="button"
              className="palette-item"
              onClick={() => {
                action.onRun();
                onClose();
              }}
            >
              <span>{action.label}</span>
              <span className="palette-section">{action.section}</span>
            </button>
          ))}
          {filtered.length === 0 && <div className="empty-note">No matching commands.</div>}
        </div>
      </div>
    </div>
  );
};
