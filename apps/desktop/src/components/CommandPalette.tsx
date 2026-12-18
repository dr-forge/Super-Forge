import { useMemo, useState } from "react";

export interface PaletteAction {
  id: string;
  label: string;
  shortcut?: string;
  onRun: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  actions: PaletteAction[];
  onClose: () => void;
}

export function CommandPalette({ open, actions, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter((a) => a.label.toLowerCase().includes(q));
  }, [actions, query]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      data-testid="command-palette"
    >
      <div className="palette-card" onClick={(e) => e.stopPropagation()}>
        <input
          autoFocus
          className="palette-input"
          placeholder="Type a command or search..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          data-testid="command-palette-input"
        />
        <div className="palette-list">
          {filtered.map((action) => (
            <button
              key={action.id}
              type="button"
              className="palette-item"
              data-testid={`palette-action-${action.id}`}
              onClick={() => {
                action.onRun();
                setQuery("");
                onClose();
              }}
            >
              <span>{action.label}</span>
              {action.shortcut && (
                <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  {action.shortcut}
                </span>
              )}
            </button>
          ))}
          {filtered.length === 0 && (
            <div style={{ padding: 12, color: "var(--text-muted)" }}>
              No matching commands.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
