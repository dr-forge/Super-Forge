import React from "react";
import { DictationState, ModelRef } from "../types/domain";

export interface SlashCommandDef {
  command: string;
  description: string;
}

export const SLASH_COMMANDS: SlashCommandDef[] = [
  { command: "/help", description: "Show available slash commands" },
  { command: "/clear", description: "Clear messages in the current chat" },
  { command: "/branch", description: "Fork the current conversation into a new branch" },
  { command: "/checkpoint", description: "Save a rewindable checkpoint" },
  { command: "/rewind", description: "Rewind to the latest checkpoint" },
  { command: "/settings", description: "Open Settings" },
];

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  disabled?: boolean;
  selectedModelValue: string;
  availableChatModels: ModelRef[];
  onModelChange: (value: string) => void;
  dictationState: DictationState;
  sttActive: boolean;
  multimodalActive: boolean;
  onTriggerDictation: () => void;
  onTriggerLiveMode: () => void;
}

export const Composer: React.FC<ComposerProps> = ({
  value,
  onChange,
  onSubmit,
  disabled,
  selectedModelValue,
  availableChatModels,
  onModelChange,
  dictationState,
  sttActive,
  multimodalActive,
  onTriggerDictation,
  onTriggerLiveMode,
}) => {
  const trimmed = value.trim();
  const showSlashMenu = trimmed.startsWith("/") && !trimmed.includes(" ");
  const matchingCommands = showSlashMenu
    ? SLASH_COMMANDS.filter((c) => c.command.startsWith(trimmed.toLowerCase()))
    : [];

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (trimmed && !disabled) {
        onSubmit();
      }
    }
  };

  return (
    <div className="composer-shell">
      {showSlashMenu && matchingCommands.length > 0 && (
        <div className="slash-popover" data-testid="slash-popover" role="listbox">
          {matchingCommands.map((item) => (
            <button
              key={item.command}
              type="button"
              className="slash-item"
              onClick={() => onChange(`${item.command} `)}
            >
              <span className="slash-cmd">{item.command}</span>
              <span className="slash-desc">{item.description}</span>
            </button>
          ))}
        </div>
      )}

      <div className="composer-card">
        <textarea
          className="composer-textarea"
          data-testid="prompt-input"
          placeholder="Message Super Forge..."
          rows={2}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
        />

        <div className="composer-toolbar">
          <div className="composer-left">
            <label className="model-switcher-wrap" aria-label="Select chat model">
              <select
                className="model-switcher-select"
                data-testid="model-switcher"
                value={selectedModelValue}
                onChange={(e) => onModelChange(e.target.value)}
              >
                <option value="auto_delegate">Auto-Delegate</option>
                {availableChatModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="composer-right">
            <button
              type="button"
              className={`composer-action-btn ${dictationState !== "idle" ? "is-active" : ""} ${!sttActive ? "is-gated" : ""}`}
              onClick={onTriggerDictation}
              data-testid="mic-btn"
              title={sttActive ? "Voice dictation" : "Voice dictation (requires STT model in Settings)"}
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="5.5" y="2" width="5" height="8" rx="2.5" />
                <path d="M3.5 7.5A4.5 4.5 0 0 0 12.5 7.5M8 12V14.2M5.8 14.2H10.2" />
              </svg>
              <span>Mic</span>
            </button>

            <button
              type="button"
              className={`composer-action-btn ${!multimodalActive ? "is-gated" : ""}`}
              onClick={onTriggerLiveMode}
              data-testid="live-btn"
              title={multimodalActive ? "Live multimodal mode" : "Live mode (requires Multimodal model in Settings)"}
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                <circle cx="8" cy="8" r="2.2" />
                <path d="M4.6 4.6a4.8 4.8 0 0 0 0 6.8M11.4 4.6a4.8 4.8 0 0 1 0 6.8" />
              </svg>
              <span>Live</span>
            </button>

            <button
              type="button"
              className="send-btn"
              data-testid="send-btn"
              disabled={!trimmed || disabled}
              onClick={onSubmit}
              aria-label="Send message"
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M8 13V3M3.5 7.5L8 3L12.5 7.5" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
