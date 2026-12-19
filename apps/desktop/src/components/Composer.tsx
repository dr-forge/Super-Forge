import { KeyboardEvent, useEffect, useState } from "react";
import {
  DictationState,
  ModelRef,
  ProjectItem,
  PromptQueueSnapshot,
  ReasoningEffortSetting,
  SkillDefinition,
} from "../types/domain";

export interface SlashCommandItem {
  command: string;
  description: string;
  badge?: string;
}

export const SLASH_COMMANDS: SlashCommandItem[] = [
  { command: "/help", description: "Show available commands" },
  { command: "/clear", description: "Clear messages in the active chat" },
  { command: "/branch", description: "Fork the current conversation into a new branch" },
  { command: "/checkpoint", description: "Save a manual rewind checkpoint at the current turn" },
  { command: "/rewind", description: "Open the Rewind timeline to restore any earlier checkpoint" },
  { command: "/compact", description: "Summarize the current thread to free context window space" },
  { command: "/plan", description: "Toggle Read-Only Plan Mode (plan first, approve before executing)" },
  { command: "/persistent", description: "Toggle Persistent Mode (2x max output tokens)" },
  { command: "/scheduled", description: "Open local Scheduled Routines" },
  { command: "/skills", description: "Open Custom Skills & Slash Commands library" },
  { command: "/compare", description: "Compare 2–4 models side-by-side on the same prompt" },
  { command: "/run", description: "Open Sandboxed Command Runner & Safety Gate (/run <cmd>)" },
  { command: "/queue", description: "Queue a follow-up prompt, or pause/resume/clear (/queue <text>)" },
  { command: "/usage", description: "Open transparent Usage, Token & Cost Ledger with daily budget alerts" },
  { command: "/find", description: "Find messages across chats and jump to the match (/find <text>)" },
  { command: "/export", description: "Export this chat transcript as Markdown or JSON" },
  { command: "/memory", description: "Open inspectable Agent Memory Manager & MEMORY.md export" },
  { command: "/critique", description: "Run Cross-Model Second-Opinion or Adversarial Review (/critique [focus])" },
  { command: "/hooks", description: "Open Deterministic Lifecycle Hooks & Fail-Closed Guardrail Studio" },
  { command: "/rag", description: "Open Local Knowledge Base & Cited RAG Studio (/rag [query])" },
  { command: "/settings", description: "Open Settings" },
];

const QUICK_CONTEXT_FILES = [
  "crates/sf-core/src/routines.rs",
  "crates/sf-decision/src/engine.rs",
  "apps/desktop/src/App.tsx",
  "SUPERFORGE.md",
];

interface ComposerProps {
  value: string;
  onChange: (val: string) => void;
  onSubmit: () => void;
  onStopStreaming?: () => void;
  disabled: boolean;
  isStreaming: boolean;
  centered?: boolean;
  selectedModelValue: string;
  onChangeModelValue: (val: string) => void;
  availableModels: ModelRef[];
  reasoningEffort: ReasoningEffortSetting;
  onChangeReasoningEffort: (effort: ReasoningEffortSetting) => void;
  persistentMode: boolean;
  onTogglePersistentMode: () => void;
  planMode: boolean;
  onTogglePlanMode: () => void;
  projects: ProjectItem[];
  activeProjectId: string;
  onChangeProject: (projectId: string) => void;
  attachedFiles: string[];
  onAttachFile: (path: string) => void;
  onRemoveAttachedFile: (path: string) => void;
  dictationState: DictationState;
  onTriggerDictation: () => void;
  liveSessionActive: boolean;
  onTriggerLiveMode: () => void;
  skills?: SkillDefinition[];
  promptQueue?: PromptQueueSnapshot;
  onQueuePrompt?: () => void;
  onRecallLastQueued?: () => void;
  onEditQueuedPrompt?: (itemId: string, content: string) => void;
  onMoveQueuedPrompt?: (itemId: string, delta: number) => void;
  onRemoveQueuedPrompt?: (itemId: string) => void;
  onSendQueuedNow?: (itemId: string) => void;
  onToggleQueuePaused?: () => void;
  onClearQueue?: () => void;
}

export function Composer({
  value,
  onChange,
  onSubmit,
  onStopStreaming,
  disabled,
  isStreaming,
  centered = false,
  selectedModelValue,
  onChangeModelValue,
  availableModels,
  reasoningEffort,
  onChangeReasoningEffort,
  persistentMode,
  onTogglePersistentMode,
  planMode,
  onTogglePlanMode,
  projects,
  activeProjectId,
  onChangeProject,
  attachedFiles,
  onAttachFile,
  onRemoveAttachedFile,
  dictationState,
  onTriggerDictation,
  liveSessionActive,
  onTriggerLiveMode,
  skills = [],
  promptQueue,
  onQueuePrompt,
  onRecallLastQueued,
  onEditQueuedPrompt,
  onMoveQueuedPrompt,
  onRemoveQueuedPrompt,
  onSendQueuedNow,
  onToggleQueuePaused,
  onClearQueue,
}: ComposerProps) {
  const [editingQueueId, setEditingQueueId] = useState<string | null>(null);
  const [editingQueueText, setEditingQueueText] = useState("");
  const queuedItems = promptQueue?.items ?? [];
  const queuePaused = promptQueue?.paused ?? false;
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [slashDismissed, setSlashDismissed] = useState(false);
  const [slashActiveIdx, setSlashActiveIdx] = useState(0);

  const slashCandidate = value.startsWith("/") && !value.includes(" ");
  const allSlashItems: SlashCommandItem[] = [
    ...SLASH_COMMANDS,
    ...skills.map((s) => ({
      command: s.command,
      description: s.description,
      badge: s.scope,
    })),
  ];
  const filteredCommands = slashCandidate
    ? allSlashItems.filter((c) => c.command.startsWith(value.toLowerCase()))
    : [];
  const slashOpen = slashCandidate && !slashDismissed && filteredCommands.length > 0;

  useEffect(() => {
    setSlashDismissed(false);
    setSlashActiveIdx(0);
  }, [value]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (slashOpen) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSlashActiveIdx((idx) => (idx + 1) % filteredCommands.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSlashActiveIdx((idx) => (idx - 1 + filteredCommands.length) % filteredCommands.length);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setSlashDismissed(true);
        return;
      }
      if (e.key === "Tab") {
        e.preventDefault();
        const chosen = filteredCommands[slashActiveIdx] ?? filteredCommands[0];
        if (chosen) onChange(chosen.command + " ");
        return;
      }
      if (e.key === "Enter" && !e.shiftKey) {
        const exactMatch = filteredCommands.some((c) => c.command === value.trim().toLowerCase());
        if (!exactMatch) {
          e.preventDefault();
          const chosen = filteredCommands[slashActiveIdx] ?? filteredCommands[0];
          if (chosen) onChange(chosen.command + " ");
          return;
        }
      }
    }
    if (e.key === "ArrowUp" && !value && queuedItems.length > 0 && onRecallLastQueued) {
      e.preventDefault();
      onRecallLastQueued();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (isStreaming && value.trim() && onQueuePrompt) {
        onQueuePrompt();
        return;
      }
      if (!disabled && value.trim()) {
        onSubmit();
      }
    }
  };

  return (
    <div className={"composer-wrap " + (centered ? "centered" : "")}>
      {slashOpen && (
        <div className="slash-popover" role="listbox" aria-label="Slash commands" data-testid="slash-popover">
          {filteredCommands.map((item, idx) => (
            <button
              key={item.command}
              type="button"
              role="option"
              aria-selected={idx === slashActiveIdx}
              className={"slash-item " + (idx === slashActiveIdx ? "active" : "")}
              onMouseEnter={() => setSlashActiveIdx(idx)}
              onClick={() => onChange(item.command + " ")}
            >
              <span className="slash-cmd">{item.command}</span>
              <span className="slash-desc">{item.description}</span>
              {item.badge && <span className="slash-badge">{item.badge}</span>}
            </button>
          ))}
        </div>
      )}

      {queuedItems.length > 0 && (
        <div className="prompt-queue-tray" data-testid="prompt-queue-tray" aria-label="Queued follow-up prompts">
          <div className="prompt-queue-header">
            <div className="prompt-queue-title">
              <span>Queued follow-ups ({queuedItems.length})</span>
              {queuePaused && <span className="prompt-queue-paused-pill" data-testid="queue-paused-pill">Paused</span>}
            </div>
            <div className="prompt-queue-actions">
              {onToggleQueuePaused && (
                <button
                  type="button"
                  className="queue-hdr-btn"
                  data-testid="queue-pause-btn"
                  onClick={onToggleQueuePaused}
                >
                  {queuePaused ? "Resume" : "Pause"}
                </button>
              )}
              {onClearQueue && (
                <button
                  type="button"
                  className="queue-hdr-btn"
                  data-testid="queue-clear-btn"
                  onClick={onClearQueue}
                >
                  Clear
                </button>
              )}
            </div>
          </div>
          <div className="prompt-queue-list">
            {queuedItems.map((item, idx) => {
              const isEditing = editingQueueId === item.id;
              return (
                <div key={item.id} className="prompt-queue-item" data-testid="queued-prompt-item">
                  <span className="prompt-queue-index">#{idx + 1}</span>
                  {isEditing ? (
                    <div className="prompt-queue-edit-row">
                      <input
                        type="text"
                        className="prompt-queue-edit-input"
                        data-testid="queue-edit-input"
                        value={editingQueueText}
                        onChange={(e) => setEditingQueueText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && editingQueueText.trim()) {
                            onEditQueuedPrompt?.(item.id, editingQueueText.trim());
                            setEditingQueueId(null);
                          } else if (e.key === "Escape") {
                            setEditingQueueId(null);
                          }
                        }}
                        autoFocus
                      />
                      <button
                        type="button"
                        className="queue-item-btn"
                        data-testid="queue-edit-save-btn"
                        onClick={() => {
                          if (editingQueueText.trim()) {
                            onEditQueuedPrompt?.(item.id, editingQueueText.trim());
                            setEditingQueueId(null);
                          }
                        }}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className="queue-item-btn"
                        onClick={() => setEditingQueueId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className="prompt-queue-text" title={item.content}>
                        {item.content}
                      </span>
                      <div className="prompt-queue-item-actions">
                        {onMoveQueuedPrompt && idx > 0 && (
                          <button
                            type="button"
                            className="queue-item-btn"
                            title="Move up"
                            aria-label="Move queued prompt up"
                            data-testid="queue-move-up-btn"
                            onClick={() => onMoveQueuedPrompt(item.id, -1)}
                          >
                            ↑
                          </button>
                        )}
                        {onMoveQueuedPrompt && idx < queuedItems.length - 1 && (
                          <button
                            type="button"
                            className="queue-item-btn"
                            title="Move down"
                            aria-label="Move queued prompt down"
                            data-testid="queue-move-down-btn"
                            onClick={() => onMoveQueuedPrompt(item.id, 1)}
                          >
                            ↓
                          </button>
                        )}
                        {onEditQueuedPrompt && (
                          <button
                            type="button"
                            className="queue-item-btn"
                            data-testid="queue-edit-btn"
                            onClick={() => {
                              setEditingQueueId(item.id);
                              setEditingQueueText(item.content);
                            }}
                          >
                            Edit
                          </button>
                        )}
                        {onSendQueuedNow && (
                          <button
                            type="button"
                            className="queue-item-btn primary"
                            data-testid="queue-send-now-btn"
                            onClick={() => onSendQueuedNow(item.id)}
                          >
                            Send now
                          </button>
                        )}
                        {onRemoveQueuedPrompt && (
                          <button
                            type="button"
                            className="queue-item-btn"
                            aria-label="Remove queued prompt"
                            data-testid="queue-remove-btn"
                            onClick={() => onRemoveQueuedPrompt(item.id)}
                          >
                            ×
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="composer-card">
        {attachedFiles.length > 0 && (
          <div className="attached-chips" data-testid="attached-chips">
            {attachedFiles.map((file) => (
              <span key={file} className="attached-chip">
                <span>@{file}</span>
                <button
                  type="button"
                  onClick={() => onRemoveAttachedFile(file)}
                  aria-label={`Remove ${file}`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}

        <textarea
          className="composer-input"
          rows={centered ? 2 : 1}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={isStreaming ? "Type a follow-up and press Enter to queue…" : planMode ? "Describe what to plan (read-only — no edits or shell execution)…" : "How can I help you today?"}
          aria-label="Prompt input"
          data-testid="prompt-input"
        />

        <div className="composer-inner-footer">
          <div className="composer-inner-left">
            <div className="attach-wrap">
              <button
                type="button"
                className="composer-circle-btn"
                onClick={() => setAttachMenuOpen((v) => !v)}
                aria-label="Attach workspace context"
                title="Attach @file context"
                data-testid="attach-context-btn"
              >
                +
              </button>
              {attachMenuOpen && (
                <div className="attach-popover" data-testid="attach-popover">
                  <div className="attach-popover-title">Attach @file context</div>
                  {QUICK_CONTEXT_FILES.map((file) => (
                    <button
                      key={file}
                      type="button"
                      className="attach-option"
                      onClick={() => {
                        onAttachFile(file);
                        setAttachMenuOpen(false);
                      }}
                    >
                      @{file}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="composer-inner-right">
            <button
              type="button"
              className={`composer-icon-btn ${dictationState !== "idle" ? "active" : ""}`}
              onClick={onTriggerDictation}
              title="Voice dictation"
              aria-label="Voice dictation"
              data-testid="mic-btn"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <rect x="9" y="2" width="6" height="12" rx="3" />
                <path d="M5 10a7 7 0 0 0 14 0" />
                <line x1="12" y1="19" x2="12" y2="22" />
              </svg>
            </button>

            <button
              type="button"
              className={`composer-icon-btn ${liveSessionActive ? "active" : ""}`}
              onClick={onTriggerLiveMode}
              title="Live multimodal mode"
              aria-label="Live multimodal mode"
              data-testid="live-btn"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <line x1="4" y1="10" x2="4" y2="14" />
                <line x1="8" y1="6" x2="8" y2="18" />
                <line x1="12" y1="3" x2="12" y2="21" />
                <line x1="16" y1="7" x2="16" y2="17" />
                <line x1="20" y1="10" x2="20" y2="14" />
              </svg>
            </button>

            {isStreaming && onStopStreaming ? (
              <>
                {value.trim() && onQueuePrompt && (
                  <button
                    type="button"
                    className="queue-inline-btn"
                    onClick={onQueuePrompt}
                    title="Queue follow-up prompt (Enter)"
                    data-testid="queue-prompt-btn"
                  >
                    + Queue
                  </button>
                )}
                <button
                  type="button"
                  className="send-btn stop-btn"
                  onClick={onStopStreaming}
                  aria-label="Stop response"
                  title="Stop streaming"
                  data-testid="stop-stream-btn"
                >
                  ■
                </button>
              </>
            ) : (
              <button
                type="button"
                className="send-btn"
                onClick={onSubmit}
                disabled={disabled || !value.trim()}
                aria-label="Send message"
                data-testid="send-btn"
              >
                ↑
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Directly below composer card: understated borderless inline controls */}
      <div className="composer-below-bar" data-testid="composer-below-bar">
        <div className="composer-below-left">
          <div className="below-control-wrap">
            <svg
              className="below-leading-icon"
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden="true"
            >
              <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
            </svg>
            <select
              className="below-select below-select--with-icon"
              aria-label="Project or folder"
              value={activeProjectId}
              onChange={(e) => onChangeProject(e.target.value)}
              data-testid="project-selector"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <svg
              className="below-chevron"
              width="11"
              height="11"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </div>
        </div>

        <div className="composer-below-right">
          <div className="below-control-wrap">
            <select
              className="below-select"
              aria-label="Select model"
              value={selectedModelValue}
              onChange={(e) => onChangeModelValue(e.target.value)}
              data-testid="model-switcher"
            >
              <option value="auto_delegate">Auto-Delegate</option>
              {availableModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName}
                </option>
              ))}
            </select>
            <svg
              className="below-chevron"
              width="11"
              height="11"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </div>

          <div className="below-control-wrap">
            <select
              className="below-select"
              aria-label="Reasoning effort"
              value={reasoningEffort}
              onChange={(e) => onChangeReasoningEffort(e.target.value as ReasoningEffortSetting)}
              title="Reasoning effort level"
              data-testid="effort-selector"
            >
              <option value="auto">Auto</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="extra_high">Extra High</option>
            </select>
            <svg
              className="below-chevron"
              width="11"
              height="11"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </div>

          <button
            type="button"
            className={`below-toggle-btn ${planMode ? "active plan-active" : ""}`}
            onClick={onTogglePlanMode}
            aria-pressed={planMode}
            title="Read-Only Plan Mode: design a structured step-by-step plan before editing or running commands"
            data-testid="plan-mode-toggle"
          >
            <span>Plan</span>
            {planMode && <span className="below-toggle-hint">RO</span>}
          </button>

          <button
            type="button"
            className={`below-toggle-btn ${persistentMode ? "active" : ""}`}
            onClick={onTogglePersistentMode}
            aria-pressed={persistentMode}
            title="Persistent Mode: keep verifying across stages with 2x maximum output tokens"
            data-testid="persistent-toggle"
          >
            <span className="below-infinity" aria-hidden="true">∞</span>
            <span>Persistent</span>
            {persistentMode && <span className="below-toggle-hint">2x</span>}
          </button>
        </div>
      </div>
    </div>
  );
}
