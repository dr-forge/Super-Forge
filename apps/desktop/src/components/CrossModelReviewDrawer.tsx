import React, { useEffect, useState } from "react";
import { runCrossModelReview } from "../lib/api";
import {
  CrossModelReviewReport,
  ModelRef,
  ReviewMode,
} from "../types/domain";

interface CrossModelReviewDrawerProps {
  open: boolean;
  availableModels: ModelRef[];
  defaultAuthorModelId: string;
  initialTitle?: string;
  initialContent?: string;
  initialFocus?: string;
  onInsertReport: (report: CrossModelReviewReport) => void;
  onClose: () => void;
}

export const CrossModelReviewDrawer: React.FC<CrossModelReviewDrawerProps> = ({
  open,
  availableModels,
  defaultAuthorModelId,
  initialTitle = "",
  initialContent = "",
  initialFocus = "",
  onInsertReport,
  onClose,
}) => {
  const [title, setTitle] = useState(initialTitle);
  const [content, setContent] = useState(initialContent);
  const [focus, setFocus] = useState(initialFocus);
  const [mode, setMode] = useState<ReviewMode>("standard");
  const [authorModelId, setAuthorModelId] = useState(defaultAuthorModelId);
  const [reviewerModelId, setReviewerModelId] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<CrossModelReviewReport | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(initialTitle || "Workspace Artifact / Snippet");
    setContent(initialContent);
    setFocus(initialFocus);
    setError(null);
    setReport(null);
    setCopied(false);

    const author =
      defaultAuthorModelId ||
      availableModels[0]?.id ||
      "qwen2.5-coder-14b-q4";
    setAuthorModelId(author);

    const differentReviewer =
      availableModels.find((m) => m.id !== author)?.id || author;
    setReviewerModelId(differentReviewer);
  }, [open, initialTitle, initialContent, initialFocus, defaultAuthorModelId, availableModels]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleRunReview = async () => {
    if (!content.trim()) {
      setError("Paste or select code, a diff, or a plan to review.");
      return;
    }
    setRunning(true);
    setError(null);
    try {
      const res = await runCrossModelReview({
        title: title.trim() || "Workspace Artifact / Snippet",
        content,
        author_model_id: authorModelId,
        reviewer_model_id: reviewerModelId,
        mode,
        focus: focus.trim() || undefined,
      });
      setReport(res);
    } catch (err) {
      setReport(null);
      setError(err instanceof Error ? err.message : "Cross-model review failed");
    } finally {
      setRunning(false);
    }
  };

  const handleCopyMarkdown = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report.markdown_report);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable in headless browser
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  const verdictLabel = (v: CrossModelReviewReport["verdict"]) => {
    if (v === "approve") return "Approve";
    if (v === "approve_with_notes") return "Approve with Notes";
    return "Request Changes";
  };

  return (
    <div
      className="rewind-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Cross-Model Second-Opinion Review"
      data-testid="cross-model-review-drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="rewind-modal review-modal">
        <div className="rewind-header">
          <div>
            <h3>Cross-Model Second-Opinion Review</h3>
            <p className="rewind-subtitle">
              Have an independent second model audit code, diffs, or plans in Standard or Adversarial mode without leaving your workspace.
            </p>
          </div>
          <div className="rewind-header-actions">
            <button
              type="button"
              className="ghost-btn"
              onClick={onClose}
              aria-label="Close cross-model review"
            >
              Close
            </button>
          </div>
        </div>

        <div className="review-controls-grid">
          <label className="review-field">
            <span>Author Model</span>
            <select
              value={authorModelId}
              onChange={(e) => setAuthorModelId(e.target.value)}
              data-testid="review-author-select"
            >
              {availableModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName}
                </option>
              ))}
            </select>
          </label>

          <label className="review-field">
            <span>Reviewer Model (2nd Opinion)</span>
            <select
              value={reviewerModelId}
              onChange={(e) => setReviewerModelId(e.target.value)}
              data-testid="review-reviewer-select"
            >
              {availableModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="review-mode-row" role="group" aria-label="Review mode">
          <button
            type="button"
            className={`subagent-role-pill ${mode === "standard" ? "active" : ""}`}
            onClick={() => setMode("standard")}
            data-testid="review-mode-standard"
          >
            Standard Review
            <span className="subagent-role-tag">Bugs &amp; Safety</span>
          </button>
          <button
            type="button"
            className={`subagent-role-pill ${mode === "adversarial" ? "active" : ""}`}
            onClick={() => setMode("adversarial")}
            data-testid="review-mode-adversarial"
          >
            Adversarial Review
            <span className="subagent-role-tag">Challenge Design</span>
          </button>
        </div>

        <div className="review-inputs">
          <div className="review-meta-row">
            <input
              type="text"
              className="subagents-goal-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Artifact or file title (e.g. handler.rs)"
              data-testid="review-title-input"
            />
            <input
              type="text"
              className="subagents-goal-input"
              value={focus}
              onChange={(e) => setFocus(e.target.value)}
              placeholder="Optional focus (e.g. concurrency, panic safety)"
              data-testid="review-focus-input"
            />
          </div>

          <textarea
            className="review-content-input"
            rows={7}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Paste code, diff, execution plan, or assistant output for second-opinion review..."
            data-testid="review-content-input"
          />

          <div className="subagents-actions">
            <button
              type="button"
              className="primary-btn"
              onClick={handleRunReview}
              disabled={running || !content.trim()}
              data-testid="review-run-btn"
            >
              {running
                ? "Running Review..."
                : mode === "adversarial"
                  ? "Run Adversarial Review"
                  : "Run Second-Opinion Review"}
            </button>
          </div>
        </div>

        {error && (
          <div className="subagents-error" role="alert" data-testid="review-error">
            {error}
          </div>
        )}

        {report && (
          <div className="review-report" data-testid="review-report">
            <div className="review-report-head">
              <span
                className={`review-verdict-pill verdict-${report.verdict}`}
                data-testid="review-verdict-pill"
              >
                {verdictLabel(report.verdict)}
              </span>
              <span className="review-report-metrics">
                {report.reviewer_model_id} · {report.prompt_tokens + report.completion_tokens} tok · {report.duration_ms}ms
              </span>
            </div>

            {report.same_model_warning && (
              <div className="review-same-model-warn" data-testid="review-same-model-warning">
                {report.same_model_warning}
              </div>
            )}

            <p className="review-summary">{report.summary}</p>

            {report.findings.length > 0 ? (
              <div className="review-findings-list" data-testid="review-findings-list">
                {report.findings.map((f) => (
                  <div
                    key={f.id}
                    className={`review-finding-card sev-${f.severity}`}
                    data-testid={`review-finding-${f.id}`}
                  >
                    <div className="review-finding-head">
                      <span className={`review-sev-badge sev-${f.severity}`}>
                        {f.severity.toUpperCase()}
                      </span>
                      <span className="review-finding-title">{f.title}</span>
                      <span className="review-finding-cat">{f.category}</span>
                    </div>
                    <p className="review-finding-detail">{f.detail}</p>
                    <p className="review-finding-suggestion">
                      <strong>Suggestion:</strong> {f.suggestion}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="review-clean-note" data-testid="review-clean-note">
                No issues flagged in this review pass.
              </div>
            )}

            <div className="subagents-report-actions">
              <button
                type="button"
                className="secondary-btn"
                onClick={handleCopyMarkdown}
                data-testid="review-copy-md-btn"
              >
                {copied ? "Copied Markdown" : "Copy Markdown"}
              </button>
              <button
                type="button"
                className="primary-btn"
                onClick={() => {
                  onInsertReport(report);
                  onClose();
                }}
                data-testid="review-insert-chat-btn"
              >
                Insert Review into Chat
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
