import { useEffect, useState } from "react";
import { buildContextHandoff, compactConversationContext, fetchContextBudget } from "../lib/api";
import {
  AutoCompactThreshold,
  CompactionResult,
  ContextBudget,
  ContextTurn,
  HandoffPackResult,
} from "../types/domain";

export const KEEP_RECENT_OPTIONS = [1, 2, 4, 6, 8] as const;
export const THRESHOLD_OPTIONS: { value: AutoCompactThreshold; label: string }[] = [
  { value: 50, label: "50%" },
  { value: 75, label: "75%" },
  { value: 90, label: "90%" },
  { value: 0, label: "Off" },
];

interface ContextCompactDrawerProps {
  open: boolean;
  sessionTitle?: string;
  rulesText: string;
  messages: ContextTurn[];
  windowTokens: number;
  threshold: AutoCompactThreshold;
  initialFocus: string;
  hasSnapshot: boolean;
  onThresholdChange: (value: AutoCompactThreshold) => void;
  onApply: (result: CompactionResult, keepRecent: number) => void;
  onRestore: () => void;
  onClose: () => void;
}

const fmt = (n: number) => n.toLocaleString();

export function ContextCompactDrawer({
  open,
  sessionTitle,
  rulesText,
  messages,
  windowTokens,
  threshold,
  initialFocus,
  hasSnapshot,
  onThresholdChange,
  onApply,
  onRestore,
  onClose,
}: ContextCompactDrawerProps) {
  const [budget, setBudget] = useState<ContextBudget | null>(null);
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const [keepRecent, setKeepRecent] = useState<number>(4);
  const [focus, setFocus] = useState(initialFocus);
  const [preview, setPreview] = useState<CompactionResult | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [handoff, setHandoff] = useState<HandoffPackResult | null>(null);
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const [handoffCopied, setHandoffCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFocus(initialFocus);
    setPreview(null);
    setPreviewError(null);
    setHandoff(null);
    setHandoffError(null);
    setHandoffCopied(false);
    // Reset only when the drawer opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetchContextBudget({
      rules_text: rulesText,
      messages,
      window_tokens: windowTokens,
      auto_compact_threshold_percent: threshold,
    })
      .then((b) => {
        if (!cancelled) {
          setBudget(b);
          setBudgetError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setBudgetError(err instanceof Error ? err.message : "Budget unavailable");
      });
    return () => {
      cancelled = true;
    };
  }, [open, rulesText, messages, windowTokens, threshold]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const conversationTokens = budget ? budget.user_tokens + budget.assistant_tokens : 0;
  const startupShare =
    budget && budget.total_tokens > 0 ? Math.round((budget.rules_tokens / budget.total_tokens) * 100) : 0;

  const handleBuildHandoff = async () => {
    setHandoffError(null);
    setHandoffCopied(false);
    try {
      const pack = await buildContextHandoff({
        title: sessionTitle,
        messages,
        focus: focus.trim() || undefined,
        max_tokens: 600,
      });
      setHandoff(pack);
    } catch (err) {
      setHandoff(null);
      setHandoffError(err instanceof Error ? err.message : "Handoff pack failed");
    }
  };

  const handleCopyHandoff = async () => {
    if (!handoff) return;
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(handoff.markdown).catch(() => {});
    }
    setHandoffCopied(true);
  };

  const handlePreview = async () => {
    setPreviewError(null);
    try {
      const result = await compactConversationContext({
        messages,
        keep_recent: keepRecent,
        focus: focus.trim() || undefined,
      });
      setPreview(result);
    } catch (err) {
      setPreview(null);
      setPreviewError(err instanceof Error ? err.message : "Compaction failed");
    }
  };

  return (
    <div
      className="rewind-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Context & Compaction"
      data-testid="context-compact-drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="rewind-modal context-modal">
        <div className="rewind-header">
          <div>
            <h3>Context &amp; Compaction</h3>
            <p className="rewind-subtitle">
              Inspect the live context window budget and compact older turns on demand (/compact).
            </p>
          </div>
          <div className="rewind-header-actions">
            {hasSnapshot && (
              <button
                type="button"
                className="secondary-btn"
                onClick={onRestore}
                data-testid="context-restore-btn"
              >
                Restore Pre-Compaction Snapshot
              </button>
            )}
            <button
              type="button"
              className="ghost-btn"
              onClick={onClose}
              aria-label="Close context and compaction"
              data-testid="close-context-btn"
            >
              Close
            </button>
          </div>
        </div>

        <div className="context-budget-card" data-testid="context-budget-breakdown">
          {budgetError && <div className="compare-error">{budgetError}</div>}
          {budget && (
            <>
              <div className="context-budget-summary">
                <span data-testid="context-budget-total">
                  {fmt(budget.total_tokens)} / {fmt(budget.window_tokens)} tokens
                </span>
                <span
                  className={"context-status-chip " + budget.status}
                  data-testid="context-budget-status"
                  data-status={budget.status}
                >
                  {budget.usage_percent}% · {budget.status}
                </span>
                <span className="context-muted">{fmt(budget.remaining_tokens)} remaining</span>
              </div>
              <div className="context-budget-bar" aria-hidden="true">
                <span className="seg rules" style={{ width: (budget.rules_tokens / budget.window_tokens) * 100 + "%" }} />
                <span className="seg user" style={{ width: (budget.user_tokens / budget.window_tokens) * 100 + "%" }} />
                <span
                  className="seg assistant"
                  style={{ width: (budget.assistant_tokens / budget.window_tokens) * 100 + "%" }}
                />
              </div>
              <dl className="context-budget-grid">
                <dt>
                  <span className="dot rules" /> Startup Rules &amp; Memory
                </dt>
                <dd data-testid="context-budget-rules">
                  {fmt(budget.rules_tokens)} tok ({startupShare}% of used)
                </dd>
                <dt>
                  <span className="dot user" /> User turns
                </dt>
                <dd data-testid="context-budget-user">{fmt(budget.user_tokens)} tok</dd>
                <dt>
                  <span className="dot assistant" /> Assistant turns
                </dt>
                <dd data-testid="context-budget-assistant">{fmt(budget.assistant_tokens)} tok</dd>
                <dt>Conversation turns total</dt>
                <dd>{fmt(conversationTokens)} tok</dd>
              </dl>
              {budget.should_recommend_compact && (
                <div className="context-recommend" data-testid="context-recommend-compact">
                  Usage reached your {budget.auto_compact_threshold_percent}% auto-compact warning threshold —
                  preview a compaction below.
                </div>
              )}
            </>
          )}
        </div>

        <div className="context-controls">
          <div className="context-control">
            <span className="compare-label">Compaction warning threshold</span>
            <div className="rewind-scope-bar" role="radiogroup" aria-label="Compaction warning threshold">
              {THRESHOLD_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={threshold === opt.value}
                  className={"rewind-scope-btn " + (threshold === opt.value ? "active" : "")}
                  onClick={() => onThresholdChange(opt.value)}
                  data-testid={"context-threshold-" + (opt.value === 0 ? "off" : opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <label className="context-control">
            <span className="compare-label">Keep recent messages</span>
            <select
              className="context-select"
              value={keepRecent}
              onChange={(e) => {
                setKeepRecent(Number(e.target.value));
                setPreview(null);
              }}
              data-testid="context-keep-recent"
            >
              {KEEP_RECENT_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="context-control context-focus">
            <span className="compare-label">Focus (optional)</span>
            <input
              type="text"
              className="compare-prompt-input"
              placeholder="e.g. focus on the auth migration"
              value={focus}
              onChange={(e) => {
                setFocus(e.target.value);
                setPreview(null);
              }}
              data-testid="context-focus-input"
            />
          </label>
        </div>

        <div className="compare-actions">
          <button
            type="button"
            className="secondary-btn"
            onClick={handlePreview}
            data-testid="context-preview-btn"
          >
            Preview Compaction
          </button>
          <button
            type="button"
            className="primary-btn"
            disabled={!preview}
            onClick={() => preview && onApply(preview, keepRecent)}
            data-testid="context-apply-btn"
          >
            Apply Compaction
          </button>
          <button
            type="button"
            className="secondary-btn"
            disabled={messages.length === 0}
            onClick={handleBuildHandoff}
            data-testid="context-handoff-btn"
          >
            Build 600-Token Handoff
          </button>
          <span className="compare-hint">
            {messages.length} message{messages.length === 1 ? "" : "s"} on the active branch
          </span>
        </div>

        {previewError && (
          <div className="compare-error" data-testid="context-preview-error">
            {previewError}
          </div>
        )}

        {preview && (
          <div className="context-preview" data-testid="context-preview">
            <div className="context-preview-stats" data-testid="context-preview-stats">
              {fmt(preview.tokens_before)} → {fmt(preview.tokens_after)} tokens · saves{" "}
              {fmt(preview.tokens_saved)} tokens · {preview.compacted_count} summarized ·{" "}
              {preview.kept_count} kept
            </div>
            <pre className="context-preview-summary" data-testid="context-preview-summary">
              {preview.summary_markdown}
            </pre>
          </div>
        )}
        {handoffError && (
          <div className="compare-error" data-testid="context-handoff-error">
            {handoffError}
          </div>
        )}

        {handoff && (
          <div className="context-preview" data-testid="context-handoff-preview">
            <div
              className="context-preview-stats"
              style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}
            >
              <span data-testid="context-handoff-stats">
                600-Token Handoff Pack · ~{fmt(handoff.estimated_tokens)} tokens (from{" "}
                {fmt(handoff.source_tokens)} · {handoff.reduction_percent}% smaller)
              </span>
              <button
                type="button"
                className="secondary-btn"
                onClick={handleCopyHandoff}
                data-testid="context-handoff-copy-btn"
              >
                {handoffCopied ? "Copied Handoff" : "Copy Handoff"}
              </button>
            </div>
            <pre className="context-preview-summary" data-testid="context-handoff-markdown">
              {handoff.markdown}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
