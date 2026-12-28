import { KeyboardEvent, useEffect, useMemo, useState } from "react";
import {
  DictationState,
  ModelRef,
  ProjectItem,
  PromptQueueSnapshot,
  ReasoningEffortSetting,
  SkillDefinition,
  ContextAttachMode,
  ResolvedContextBlock,
  WorkspaceFileSummary,
} from "../types/domain";
import { searchWorkspaceFiles } from "../lib/api";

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
  { command: "/research", description: "Open Local-First Deep Research Studio with editable plan & cited report (/research [topic])" },
  { command: "/git", description: "Open Local-First Git & PR Workflow Workbench: status, diffs, pre-commit checks, commit & PR drafts" },
  { command: "/live", description: "Open Live Multimodal Mode (Skydive-style audio, screen share, camera & image workbench)" },
  { command: "/3d", description: "Open Local-First 3D Modeling Workbench (parametric CAD, STL/OBJ export)" },
  { command: "/focus", description: "Toggle distraction-free Conversation Focus Mode (Ctrl+Shift+O)" },
  { command: "/settings", description: "Open Settings" },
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
  contextMode: ContextAttachMode;
  onChangeContextMode: (mode: ContextAttachMode) => void;
  contextBudget: number;
  onChangeContextBudget: (budget: number) => void;
  contextReceipt?: ResolvedContextBlock | null;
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
  contextMode,
  onChangeContextMode,
  contextBudget,
  onChangeContextBudget,
  contextReceipt = null,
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

  const [mentionDismissed, setMentionDismissed] = useState(false);
  const [mentionActiveIdx, setMentionActiveIdx] = useState(0);
  const [workspaceEntries, setWorkspaceEntries] = useState<WorkspaceFileSummary[]>([]);
  const [attachFilter, setAttachFilter] = useState("");

  // Active "@query" mention at the end of the composer text (e.g. "explain @rout").
  const mentionMatch = useMemo(() => {
    const m = /(^|\s)@([^\s@]*)$/.exec(value);
    if (!m) return null;
    return { start: value.length - m[2].length - 1, query: m[2] };
  }, [value]);
  const mentionQuery = mentionMatch?.query ?? null;

  useEffect(() => {
    setMentionDismissed(false);
    setMentionActiveIdx(0);
  }, [mentionQuery]);

  const pickerQuery = mentionQuery !== null ? mentionQuery : attachMenuOpen ? attachFilter : null;
  useEffect(() => {
    if (pickerQuery === null) return;
    let cancelled = false;
    searchWorkspaceFiles(pickerQuery, 12)
      .then((rows) => {
        if (!cancelled) setWorkspaceEntries(rows);
      })
      .catch(() => {
        if (!cancelled) setWorkspaceEntries([]);
      });
    return () => {
      cancelled = true;
    };
  }, [pickerQuery]);

  const mentionOpen =
    mentionMatch !== null && !mentionDismissed && !slashOpen && workspaceEntries.length > 0;

  const tokensByPath = useMemo(() => {
    const map = new Map<string, WorkspaceFileSummary>();
    for (const e of workspaceEntries) map.set(e.path, e);
    return map;
  }, [workspaceEntries]);

  const chooseMention = (path: string) => {
    if (!mentionMatch) return;
    onChange(value.slice(0, mentionMatch.start) + "@" + path + " ");
    onAttachFile(path);
    setMentionDismissed(true);
  };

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
    if (mentionOpen) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setMentionActiveIdx((idx) => (idx + 1) % workspaceEntries.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setMentionActiveIdx((idx) => (idx - 1 + workspaceEntries.length) % workspaceEntries.length);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setMentionDismissed(true);
        return;
      }
      if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) {
        e.preventDefault();
        const chosen = workspaceEntries[mentionActiveIdx] ?? workspaceEntries[0];
        if (chosen) chooseMention(chosen.path);
        return;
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
      {mentionOpen && (
        <div
          className="slash-popover mention-popover"
          role="listbox"
          aria-label="Workspace @ context picker"
          data-testid="mention-popover"
        >
          <div className="attach-popover-title">
            @ workspace context · {contextMode === "inline" ? "inline contents" : "path only"} · budget{" "}
            {contextBudget.toLocaleString()} tokens
          </div>
          {workspaceEntries.map((entry, idx) => (
            <button
              key={entry.path}
              type="button"
              role="option"
              aria-selected={idx === mentionActiveIdx}
              className={"slash-item mention-item " + (idx === mentionActiveIdx ? "active" : "")}
              data-testid="mention-option"
              onMouseEnter={() => setMentionActiveIdx(idx)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => chooseMention(entry.path)}
            >
              <span className="slash-cmd">
                {entry.kind === "directory" ? "▸ " : ""}@{entry.path}
                {entry.kind === "directory" ? "/" : ""}
              </span>
              <span className="mention-meta">
                ~{entry.token_estimate} tok · {entry.line_count} lines
              </span>
            </button>
          ))}
        </div>
      )}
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
        {contextReceipt && contextReceipt.items.length > 0 && attachedFiles.length === 0 && (
          <div className="context-receipt" data-testid="context-receipt">
            <span className="context-receipt-title">
              @ context sent · {contextReceipt.mode === "inline" ? "inline" : "path only"} · ~
              {contextReceipt.total_tokens} / {contextReceipt.token_budget} tok
            </span>
            {contextReceipt.items.map((item) => (
              <span
                key={item.path}
                className={"context-receipt-item status-" + item.status}
                data-testid="context-receipt-item"
              >
                @{item.path} · {item.status.replace("_", " ")}
                {item.status === "truncated"
                  ? " (~" + item.included_tokens + "/" + item.full_tokens + " tok)"
                  : ""}
              </span>
            ))}
          </div>
        )}
        {attachedFiles.length > 0 && (
          <div className="attached-chips" data-testid="attached-chips">
            {attachedFiles.map((file) => (
              <span key={file} className="attached-chip">
                <span>@{file}</span>
                {tokensByPath.get(file) && (
                  <span className="attached-chip-tokens">~{tokensByPath.get(file)?.token_estimate} tok</span>
                )}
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
                <div className="attach-popover attach-popover-wide" data-testid="attach-popover">
                  <div className="attach-popover-title">Attach @ workspace context</div>
                  <input
                    type="text"
                    className="attach-filter"
                    placeholder="Filter files and folders…"
                    aria-label="Filter workspace files"
                    data-testid="attach-filter"
                    value={attachFilter}
                    onChange={(e) => setAttachFilter(e.target.value)}
                  />
                  <div className="attach-controls">
                    <div className="attach-mode-toggle" role="group" aria-label="Context attach mode">
                      <button
                        type="button"
                        className={contextMode === "inline" ? "active" : ""}
                        aria-pressed={contextMode === "inline"}
                        data-testid="attach-mode-inline"
                        onClick={() => onChangeContextMode("inline")}
                      >
                        Inline contents
                      </button>
                      <button
                        type="button"
                        className={contextMode === "path_only" ? "active" : ""}
                        aria-pressed={contextMode === "path_only"}
                        data-testid="attach-mode-path"
                        onClick={() => onChangeContextMode("path_only")}
                      >
                        Path only
                      </button>
                    </div>
                    <select
                      className="attach-budget"
                      aria-label="Context token budget"
                      data-testid="attach-budget"
                      value={contextBudget}
                      onChange={(e) => onChangeContextBudget(Number(e.target.value))}
                    >
                      {[400, 1200, 4000].map((b) => (
                        <option key={b} value={b}>
                          {b.toLocaleString()} tok budget
                        </option>
                      ))}
                    </select>
                  </div>
                  {workspaceEntries.length === 0 && (
                    <div className="attach-empty" data-testid="attach-empty">
                      No matching workspace files
                    </div>
                  )}
                  {workspaceEntries.map((entry) => (
                    <button
                      key={entry.path}
                      type="button"
                      className="attach-option attach-option-row"
                      data-testid="attach-option"
                      onClick={() => {
                        onAttachFile(entry.path);
                        setAttachMenuOpen(false);
                        setAttachFilter("");
                      }}
                    >
                      <span>
                        @{entry.path}
                        {entry.kind === "directory" ? "/" : ""}
                      </span>
                      <span className="mention-meta">~{entry.token_estimate} tok</span>
                    </button>
                  ))}
                  <div className="attach-hint">Tip: type @ in the composer to search files inline.</div>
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
