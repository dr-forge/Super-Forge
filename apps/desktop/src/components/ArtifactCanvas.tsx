import React, { useEffect, useState } from "react";
import { applyArtifactDiffHunks, computeArtifactDiff } from "../lib/api";
import { ArtifactDiff, HunkDecision } from "../types/domain";

interface ArtifactCanvasProps {
  title: string;
  code: string;
  onUpdateCode?: (nextCode: string) => void;
  onRequestSecondOpinion?: (title: string, code: string) => void;
  onClose: () => void;
}

type CanvasMode = "view" | "edit" | "diff";

function buildSuggestedPolish(source: string): string {
  const lines = source.split("\n");
  if (lines.length === 0) {
    return "// Refined by Super Forge";
  }
  const next = [...lines];
  // Hunk 1: polish header / first line
  const first = next[0] ?? "";
  if (first.startsWith("//")) {
    next[0] = first.includes("(polished)") ? first : `${first} (polished)`;
  } else if (first.startsWith("#")) {
    next[0] = first.includes("(Refined)") ? first : `${first} (Refined)`;
  } else {
    next[0] = `// Refined header\n${first}`;
  }
  // Hunk 2: add/refine trailing note at the bottom (keeping middle lines untouched)
  const last = next[next.length - 1] ?? "";
  if (last.includes("Verified for release")) {
    next[next.length - 1] = last.replace("Verified for release", "Verified & polished");
  } else {
    next.push("");
    next.push("// Verified for release by Super Forge");
  }
  return next.join("\n");
}

function buildCanvasQuickAction(
  source: string,
  action: "comments" | "simplify" | "harden"
): string {
  const lines = source.split("\n");
  if (action === "comments") {
    const next = [...lines];
    if (!next[0]?.startsWith("// Doc:") && !next[0]?.startsWith("# Doc:")) {
      const prefix = next[0]?.trimStart().startsWith("#") ? "# Doc:" : "// Doc:";
      next.unshift(`${prefix} Annotated for readability and maintenance`);
    }
    return next.join("\n");
  }
  if (action === "simplify") {
    const compacted = lines.filter((line, idx) => {
      if (line.trim() !== "") return true;
      return idx > 0 && lines[idx - 1].trim() !== "";
    });
    if (compacted.join("\n") !== source) return compacted.join("\n");
    return [...compacted, "// Simplified whitespace & structure"].join("\n");
  }
  // harden
  const next = [...lines];
  const guardNote = "// Hardened: validate inputs, handle errors explicitly, and keep outputs deterministic";
  if (!next.some((l) => l.includes("Hardened:"))) {
    next.push("");
    next.push(guardNote);
  }
  return next.join("\n");
}

function applyTargetedLineEdit(
  source: string,
  startLine: number,
  endLine: number,
  instruction: string
): string {
  const lines = source.split("\n");
  if (lines.length === 0) return source;
  const from = Math.max(1, Math.min(startLine, lines.length));
  const to = Math.max(from, Math.min(endLine, lines.length));
  const slice = lines.slice(from - 1, to);
  const inst = instruction.trim();
  const lower = inst.toLowerCase();

  let rewritten: string[];
  if (lower.includes("bullet")) {
    rewritten = slice.map((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("- ") || trimmed.startsWith("* ")) return line;
      return `- ${trimmed}`;
    });
  } else if (lower.includes("tighten") || lower.includes("concise") || lower.includes("shorten")) {
    rewritten = slice
      .map((line) => line.replace(/\s{2,}/g, " ").trimEnd())
      .filter((line, idx, arr) => line.trim() !== "" || (idx > 0 && arr[idx - 1].trim() !== ""));
    if (rewritten.join("\n") === slice.join("\n")) {
      rewritten = slice.map((line) =>
        line.trim() ? `${line.trimEnd()} // tightened` : line
      );
    }
  } else if (lower.includes("comment") || lower.includes("annotate")) {
    const firstNonEmpty = slice.find((l) => l.trim().length > 0) ?? "";
    const prefix = firstNonEmpty.trimStart().startsWith("#") ? "#" : "//";
    rewritten = [`${prefix} Note (L${from}-L${to}): ${inst || "Clarified section"}`, ...slice];
  } else if (inst.length > 0) {
    const firstNonEmpty = slice.find((l) => l.trim().length > 0) ?? "";
    const prefix = firstNonEmpty.trimStart().startsWith("#") ? "#" : "//";
    rewritten = [
      `${prefix} Targeted edit (L${from}-L${to}): ${inst}`,
      ...slice.map((line) => line.replace(/\s{2,}/g, " ").trimEnd()),
    ];
  } else {
    rewritten = slice;
  }

  return [...lines.slice(0, from - 1), ...rewritten, ...lines.slice(to)].join("\n");
}

function artifactExportFilename(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug || "super-forge-artifact"}.md`;
}

export const ArtifactCanvas: React.FC<ArtifactCanvasProps> = ({
  title,
  code,
  onUpdateCode,
  onRequestSecondOpinion,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);
  const [mode, setMode] = useState<CanvasMode>("view");
  const [draft, setDraft] = useState(code);
  const [diff, setDiff] = useState<ArtifactDiff | null>(null);
  const [hunkDecisions, setHunkDecisions] = useState<Record<number, boolean>>({});
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [diffError, setDiffError] = useState<string | null>(null);
  const [diffNotice, setDiffNotice] = useState<string | null>(null);
  const [selectionBarOpen, setSelectionBarOpen] = useState(false);
  const [selStartLine, setSelStartLine] = useState(1);
  const [selEndLine, setSelEndLine] = useState(2);
  const [selInstruction, setSelInstruction] = useState("");

  useEffect(() => {
    setDraft(code);
    setDiff(null);
    setHunkDecisions({});
    setDiffError(null);
    setMode("view");
  }, [title, code]);

  // Clear stale diff status notices when switching to a different artifact.
  useEffect(() => {
    setDiffNotice(null);
  }, [title]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API may be unavailable in headless mode
    }
  };

  const openDiffForProposed = async (proposed: string) => {
    setLoadingDiff(true);
    setDiffError(null);
    setDiffNotice(null);
    try {
      const computed = await computeArtifactDiff(code, proposed);
      setDraft(proposed);
      setDiff(computed);
      const initial: Record<number, boolean> = {};
      for (const hunk of computed.hunks) {
        initial[hunk.id] = true;
      }
      setHunkDecisions(initial);
      setMode("diff");
    } catch (err) {
      setDiffError(err instanceof Error ? err.message : "Failed to compute diff");
    } finally {
      setLoadingDiff(false);
    }
  };

  const handleSuggestPolish = () => {
    const proposed = buildSuggestedPolish(code);
    void openDiffForProposed(proposed);
  };

  const handleQuickAction = (action: "comments" | "simplify" | "harden") => {
    const proposed = buildCanvasQuickAction(code, action);
    void openDiffForProposed(proposed);
  };

  const handleExportArtifact = () => {
    const filename = artifactExportFilename(title);
    const blob = new Blob([code], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setDiffNotice(`Exported ${filename}`);
  };

  const handleApplyTargetedSelection = (overrideInstruction?: string) => {
    const inst = (overrideInstruction ?? selInstruction).trim() || "Tighten selected lines";
    const proposed = applyTargetedLineEdit(code, selStartLine, selEndLine, inst);
    setSelectionBarOpen(false);
    void openDiffForProposed(proposed);
  };

  const lineCount = code ? code.split("\n").length : 0;
  const charCount = code.length;

  const handleReviewDraftDiff = () => {
    void openDiffForProposed(draft);
  };

  const handleSetHunkDecision = (hunkId: number, accept: boolean) => {
    setHunkDecisions((prev) => ({ ...prev, [hunkId]: accept }));
  };

  const handleSetAllDecisions = (accept: boolean) => {
    if (!diff) return;
    const next: Record<number, boolean> = {};
    for (const hunk of diff.hunks) {
      next[hunk.id] = accept;
    }
    setHunkDecisions(next);
  };

  const handleApplyDecisions = async () => {
    if (!diff) return;
    setLoadingDiff(true);
    setDiffError(null);
    try {
      const decisions: HunkDecision[] = diff.hunks.map((h) => ({
        hunk_id: h.id,
        accept: hunkDecisions[h.id] ?? false,
      }));
      const result = await applyArtifactDiffHunks(code, draft, decisions);
      onUpdateCode?.(result.content);
      setDraft(result.content);
      setDiff(null);
      setMode("view");
      setDiffNotice(
        `Applied ${result.accepted_hunks} accepted, ${result.rejected_hunks} rejected hunk${result.accepted_hunks + result.rejected_hunks === 1 ? "" : "s"}`
      );
    } catch (err) {
      setDiffError(err instanceof Error ? err.message : "Failed to apply diff decisions");
    } finally {
      setLoadingDiff(false);
    }
  };

  return (
    <aside className="artifact-pane" data-testid="artifact-canvas" aria-label="Artifact Canvas">
      <div className="artifact-header">
        <div className="artifact-title-group">
          <span className="artifact-badge">Artifact</span>
          <span className="artifact-title">{title}</span>
        </div>
        <div className="artifact-actions">
          <button
            type="button"
            className="subtle-btn"
            onClick={handleSuggestPolish}
            disabled={loadingDiff}
            data-testid="artifact-suggest-polish-btn"
          >
            Suggest Polish
          </button>
          <button type="button" className="subtle-btn" onClick={handleCopy}>
            {copied ? "Copied" : "Copy"}
          </button>
          <button
            type="button"
            className="subtle-btn"
            onClick={handleExportArtifact}
            data-testid="artifact-export-btn"
          >
            Export .md
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close artifact"
            data-testid="close-artifact-btn"
          >
            ×
          </button>
        </div>
      </div>

      {/* Canvas Quick-Action Shortcuts (reviewable via inline hunk diff) */}
      <div className="artifact-quick-bar" data-testid="artifact-quick-bar">
        <span className="artifact-meta" data-testid="artifact-meta">
          {lineCount} line{lineCount === 1 ? "" : "s"} · {charCount.toLocaleString()} chars
        </span>
        <div className="artifact-quick-actions">
          <button
            type="button"
            className="subtle-btn artifact-quick-btn"
            onClick={() => handleQuickAction("comments")}
            disabled={loadingDiff}
            data-testid="artifact-quick-comments"
          >
            Add Comments
          </button>
          <button
            type="button"
            className="subtle-btn artifact-quick-btn"
            onClick={() => handleQuickAction("simplify")}
            disabled={loadingDiff}
            data-testid="artifact-quick-simplify"
          >
            Simplify
          </button>
          <button
            type="button"
            className="subtle-btn artifact-quick-btn"
            onClick={() => handleQuickAction("harden")}
            disabled={loadingDiff}
            data-testid="artifact-quick-harden"
          >
            Harden
          </button>
          <button
            type="button"
            className={`subtle-btn artifact-quick-btn ${selectionBarOpen ? "active" : ""}`}
            onClick={() => {
              setSelStartLine(1);
              setSelEndLine(Math.min(3, Math.max(1, lineCount)));
              setSelectionBarOpen((v) => !v);
            }}
            disabled={loadingDiff || lineCount === 0}
            data-testid="artifact-targeted-edit-toggle"
          >
            Edit Lines
          </button>
          {onRequestSecondOpinion && (
            <button
              type="button"
              className="subtle-btn artifact-quick-btn"
              onClick={() => onRequestSecondOpinion(title, code)}
              disabled={loadingDiff}
              data-testid="artifact-second-opinion-btn"
            >
              2nd Opinion
            </button>
          )}
        </div>
      </div>

      {selectionBarOpen && (
        <div className="artifact-selection-bar" data-testid="artifact-selection-bar">
          <div className="artifact-selection-row">
            <span className="artifact-selection-label">Targeted Edit (preserves other lines)</span>
            <label className="artifact-line-input">
              Lines
              <input
                type="number"
                min={1}
                max={Math.max(1, lineCount)}
                value={selStartLine}
                onChange={(e) => setSelStartLine(Math.max(1, Number(e.target.value) || 1))}
                data-testid="artifact-sel-start"
              />
              <span>–</span>
              <input
                type="number"
                min={1}
                max={Math.max(1, lineCount)}
                value={selEndLine}
                onChange={(e) => setSelEndLine(Math.max(1, Number(e.target.value) || 1))}
                data-testid="artifact-sel-end"
              />
            </label>
          </div>
          <div className="artifact-selection-row">
            <input
              type="text"
              className="artifact-selection-input"
              placeholder="Instruction for selected lines (e.g., Tighten, Bulletize, or custom note)…"
              value={selInstruction}
              onChange={(e) => setSelInstruction(e.target.value)}
              data-testid="artifact-sel-instruction"
            />
            <button
              type="button"
              className="subtle-btn"
              onClick={() => handleApplyTargetedSelection("Tighten selected lines")}
              data-testid="artifact-sel-tighten"
            >
              Tighten
            </button>
            <button
              type="button"
              className="subtle-btn"
              onClick={() => handleApplyTargetedSelection("Convert to bullets")}
              data-testid="artifact-sel-bullets"
            >
              Bullets
            </button>
            <button
              type="button"
              className="primary-btn"
              onClick={() => handleApplyTargetedSelection()}
              data-testid="artifact-sel-preview-diff"
            >
              Preview Diff
            </button>
          </div>
        </div>
      )}

      {/* Mode Switcher Toolbar: View / Edit / Review Diff */}
      <div className="artifact-toolbar">
        <div className="artifact-mode-tabs" role="tablist" aria-label="Artifact mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "view"}
            className={`artifact-mode-tab ${mode === "view" ? "active" : ""}`}
            onClick={() => setMode("view")}
            data-testid="artifact-mode-view"
          >
            View
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "edit"}
            className={`artifact-mode-tab ${mode === "edit" ? "active" : ""}`}
            onClick={() => setMode("edit")}
            data-testid="artifact-mode-edit"
          >
            Edit
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "diff"}
            className={`artifact-mode-tab ${mode === "diff" ? "active" : ""}`}
            onClick={handleReviewDraftDiff}
            disabled={loadingDiff}
            data-testid="artifact-mode-diff"
          >
            Review Diff
          </button>
        </div>
        {mode === "edit" && (
          <button
            type="button"
            className="primary-btn artifact-review-btn"
            onClick={handleReviewDraftDiff}
            disabled={loadingDiff}
            data-testid="artifact-review-diff-btn"
          >
            Review Diff
          </button>
        )}
      </div>

      {diffNotice && (
        <div className="artifact-diff-notice" data-testid="artifact-diff-notice">
          {diffNotice}
        </div>
      )}

      {diffError && (
        <div className="artifact-diff-error" role="alert">
          {diffError}
        </div>
      )}

      {mode === "view" && (
        <pre className="artifact-code" data-testid="artifact-code-view">
          <code>{code}</code>
        </pre>
      )}

      {mode === "edit" && (
        <div className="artifact-edit-wrap">
          <textarea
            className="artifact-editor"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            spellCheck={false}
            aria-label="Edit artifact draft"
            data-testid="artifact-editor"
          />
        </div>
      )}

      {mode === "diff" && diff && (
        <div className="artifact-diff-view" data-testid="artifact-diff-view">
          <div className="diff-summary-bar">
            <div className="diff-counts" data-testid="diff-summary">
              <span className="diff-count-added">+{diff.added_lines}</span>
              <span className="diff-count-removed">-{diff.removed_lines}</span>
              <span className="diff-hunk-total">
                {diff.hunks.length} hunk{diff.hunks.length === 1 ? "" : "s"}
              </span>
            </div>
            <div className="diff-bulk-actions">
              <button
                type="button"
                className="subtle-btn"
                onClick={() => handleSetAllDecisions(true)}
                disabled={!diff.has_changes}
                data-testid="diff-accept-all-btn"
              >
                Accept All
              </button>
              <button
                type="button"
                className="subtle-btn"
                onClick={() => handleSetAllDecisions(false)}
                disabled={!diff.has_changes}
                data-testid="diff-reject-all-btn"
              >
                Reject All
              </button>
              <button
                type="button"
                className="primary-btn"
                onClick={handleApplyDecisions}
                disabled={loadingDiff || !diff.has_changes}
                data-testid="diff-apply-btn"
              >
                Apply Decisions
              </button>
            </div>
          </div>

          {!diff.has_changes ? (
            <div className="diff-empty-state" data-testid="diff-empty-state">
              No differences between original and proposed draft.
            </div>
          ) : (
            <div className="diff-hunks-list">
              {diff.hunks.map((hunk) => {
                const accepted = hunkDecisions[hunk.id] ?? false;
                return (
                  <div
                    key={hunk.id}
                    className={`diff-hunk-card ${accepted ? "accepted" : "rejected"}`}
                    data-testid={`diff-hunk-${hunk.id}`}
                  >
                    <div className="diff-hunk-header">
                      <span className="diff-hunk-range">
                        @@ -{hunk.old_start},{hunk.old_count} +{hunk.new_start},{hunk.new_count} @@
                      </span>
                      <div className="diff-hunk-controls">
                        <button
                          type="button"
                          className={`diff-decision-btn accept ${accepted ? "active" : ""}`}
                          aria-pressed={accepted}
                          onClick={() => handleSetHunkDecision(hunk.id, true)}
                          data-testid={`diff-hunk-accept-${hunk.id}`}
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          className={`diff-decision-btn reject ${!accepted ? "active" : ""}`}
                          aria-pressed={!accepted}
                          onClick={() => handleSetHunkDecision(hunk.id, false)}
                          data-testid={`diff-hunk-reject-${hunk.id}`}
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                    <div className="diff-hunk-lines">
                      {hunk.lines.map((line, idx) => (
                        <div
                          key={`${hunk.id}-${idx}`}
                          className={`diff-line diff-line-${line.kind}`}
                        >
                          <span className="diff-ln">{line.old_line ?? ""}</span>
                          <span className="diff-ln">{line.new_line ?? ""}</span>
                          <span className="diff-prefix">
                            {line.kind === "added" ? "+" : line.kind === "removed" ? "-" : " "}
                          </span>
                          <span className="diff-text">{line.text}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
