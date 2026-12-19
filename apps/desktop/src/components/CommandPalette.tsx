import React, { KeyboardEvent, useEffect, useMemo, useState } from "react";

export interface PaletteAction {
  id: string;
  label: string;
  section: string;
  subtitle?: string;
  searchText?: string;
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
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.section.toLowerCase().includes(q) ||
        (a.subtitle && a.subtitle.toLowerCase().includes(q)) ||
        (a.searchText && a.searchText.toLowerCase().includes(q))
    );
  }, [actions, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, filtered.length]);

  useEffect(() => {
    if (!open) return;
    const onGlobalKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onGlobalKey);
    return () => window.removeEventListener("keydown", onGlobalKey);
  }, [open, onClose]);

  if (!open) return null;

  const runAction = (action: PaletteAction | undefined) => {
    if (!action) return;
    action.onRun();
    onClose();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((idx) => (idx + 1) % filtered.length);
      }
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((idx) => (idx - 1 + filtered.length) % filtered.length);
      }
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      runAction(filtered[activeIndex]);
    }
  };

  return (
    <div className="modal-backdrop" data-testid="command-palette" onClick={onClose}>
      <div className="palette-card" onClick={(e) => e.stopPropagation()}>
        <input
          className="palette-input"
          data-testid="palette-input"
          autoFocus
          placeholder="Search chats, messages, commands, or settings… (↑↓ Enter · Esc)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <div className="palette-list" role="listbox" aria-label="Command palette results">
          {filtered.map((action, idx) => (
            <button
              key={action.id}
              type="button"
              role="option"
              aria-selected={idx === activeIndex}
              className={`palette-item ${idx === activeIndex ? "active" : ""}`}
              data-testid={idx === activeIndex ? "palette-item-active" : "palette-item"}
              onMouseEnter={() => setActiveIndex(idx)}
              onClick={() => runAction(action)}
            >
              <div className="palette-item-main">
                <span className="palette-item-label">{action.label}</span>
                {action.subtitle && (
                  <span className="palette-subtitle">{action.subtitle}</span>
                )}
              </div>
              <span className="palette-section">{action.section}</span>
            </button>
          ))}
          {filtered.length === 0 && <div className="empty-note">No matching chats or commands.</div>}
        </div>
      </div>
    </div>
  );
};
