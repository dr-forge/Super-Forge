import React, { useCallback, useEffect, useState } from "react";
import {
  draftGitCommitMessage,
  draftGitPrDescription,
  fetchGitFileDiff,
  fetchGitWorkflowSnapshot,
} from "../lib/api";
import type {
  GitChangedFile,
  GitCommitDraft,
  GitFileDiff,
  GitPrDraft,
  GitWorkflowSnapshot,
} from "../types/domain";

interface GitWorkflowDrawerProps {
  open: boolean;
  onOpenInCanvas: (title: string, markdown: string) => void;
  onSendToCritique: (title: string, markdown: string) => void;
  onClose: () => void;
}

function fileStates(f: GitChangedFile): string[] {
  const out: string[] = [];
  if (f.staged) out.push("staged");
  if (f.unstaged) out.push("unstaged");
  if (f.untracked) out.push("untracked");
  return out;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const SEVERITY_LABEL: Record<string, string> = { block: "Block", warn: "Warn", info: "Info" };

export const GitWorkflowDrawer: React.FC<GitWorkflowDrawerProps> = ({
  open,
  onOpenInCanvas,
  onSendToCritique,
  onClose,
}) => {
  const [pathInput, setPathInput] = useState("");
  const [activePath, setActivePath] = useState<string | undefined>(undefined);
  const [snapshot, setSnapshot] = useState<GitWorkflowSnapshot | null>(null);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [diff, setDiff] = useState<GitFileDiff | null>(null);
  const [commitDraft, setCommitDraft] = useState<GitCommitDraft | null>(null);
  const [prDraft, setPrDraft] = useState<GitPrDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async (path?: string) => {
    setBusy(true);
    setError(null);
    setDiff(null);
    setSelectedFile(null);
    setCommitDraft(null);
    setPrDraft(null);
    try {
      const snap = await fetchGitWorkflowSnapshot(path);
      setSnapshot(snap);
      setActivePath(path);
      if (!snap.is_git_repo) {
        setError(snap.error ?? "Not a git repository.");
      } else if (snap.files.length > 0) {
        const first = snap.files[0].path;
        setSelectedFile(first);
        setDiff(await fetchGitFileDiff(first, path));
      }
    } catch (err) {
      setSnapshot(null);
      setError(err instanceof Error ? err.message : "Failed to inspect git repository");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setPathInput("");
    setNotice(null);
    void load(undefined);
  }, [open, load]);

  if (!open) return null;

  const selectFile = async (file: string) => {
    setSelectedFile(file);
    setError(null);
    try {
      setDiff(await fetchGitFileDiff(file, activePath));
    } catch (err) {
      setDiff(null);
      setError(err instanceof Error ? err.message : "Failed to load diff");
    }
  };

  const handleDraftCommit = async () => {
    setError(null);
    try {
      setCommitDraft(await draftGitCommitMessage(activePath));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to draft commit message");
    }
  };

  const handleDraftPr = async () => {
    setError(null);
    try {
      setPrDraft(await draftGitPrDescription(activePath));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to draft PR description");
    }
  };

  const handleCopy = async (text: string, label: string) => {
    const ok = await copyText(text);
    setNotice(ok ? `${label} copied to clipboard.` : `Could not copy ${label.toLowerCase()} automatically; select the text and copy manually.`);
  };

  const prMarkdown = prDraft ? `# ${prDraft.title}\n\n${prDraft.description}` : "";
  const isRepo = Boolean(snapshot?.is_git_repo);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Git & PR Workflow Workbench"
      data-testid="git-drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="drawer-panel git-drawer-panel">
        <header className="drawer-header">
          <div>
            <h2 className="drawer-title">Git &amp; PR Workflow Workbench</h2>
            <p className="drawer-subtitle">
              Local-first, read-only review: branch status, changed files in reading order, diffs, pre-commit safety checks, and commit / PR drafts.
            </p>
          </div>
          <button
            type="button"
            className="ghost-btn"
            onClick={onClose}
            aria-label="Close Git & PR Workflow Workbench"
            data-testid="close-git-btn"
          >
            Close
          </button>
        </header>

        <form
          className="git-path-row"
          onSubmit={(e) => {
            e.preventDefault();
            void load(pathInput.trim() || undefined);
          }}
        >
          <input
            type="text"
            className="text-input"
            placeholder="Repository path (defaults to the current workspace root)"
            value={pathInput}
            onChange={(e) => setPathInput(e.target.value)}
            data-testid="git-path-input"
            aria-label="Repository path"
          />
          <button type="submit" className="secondary-btn" data-testid="git-refresh-btn" disabled={busy}>
            {busy ? "Inspecting..." : "Inspect"}
          </button>
        </form>

        {error && (
          <div className="rag-error-banner" role="alert" data-testid="git-error">
            {error}
          </div>
        )}
        {notice && (
          <div className="rag-notice-banner" data-testid="git-notice">
            {notice}
          </div>
        )}

        {isRepo && snapshot && (
          <div className="git-drawer-body">
            <div className="git-branch-bar" data-testid="git-branch-bar">
              <span className="git-branch-name" data-testid="git-branch-name">
                {snapshot.branch.name || "(unknown branch)"}
              </span>
              {snapshot.branch.head_short && <span className="git-chip">@ {snapshot.branch.head_short}</span>}
              <span className="git-chip" data-testid="git-ahead-behind">
                ↑{snapshot.branch.ahead} ↓{snapshot.branch.behind}
                {snapshot.branch.upstream ? ` · ${snapshot.branch.upstream}` : " · no upstream"}
              </span>
              <span className="git-chip" data-testid="git-change-counts">
                {snapshot.staged_count} staged · {snapshot.unstaged_count} unstaged · {snapshot.untracked_count} untracked
              </span>
              <span className="git-chip">
                +{snapshot.total_additions} / -{snapshot.total_deletions}
              </span>
              <span className="git-repo-root" title={snapshot.repo_root ?? ""}>
                {snapshot.repo_root}
              </span>
            </div>

            <div className="git-main-grid">
              <section className="git-files-panel" aria-label="Changed files">
                <div className="git-section-title">Changed Files · reading order</div>
                {snapshot.files.length === 0 && (
                  <div className="git-empty" data-testid="git-clean-state">
                    Working tree clean — no local changes.
                  </div>
                )}
                <ul className="git-file-list" data-testid="git-file-list">
                  {snapshot.files.map((f) => (
                    <li key={f.path}>
                      <button
                        type="button"
                        className={`git-file-row ${selectedFile === f.path ? "active" : ""}`}
                        data-testid="git-file-row"
                        data-path={f.path}
                        onClick={() => void selectFile(f.path)}
                      >
                        <span className="git-file-pos">{f.reading_position}.</span>
                        <span className="git-file-path">{f.path}</span>
                        <span className={`git-order-badge order-${f.reading_order}`} data-testid="git-reading-badge">
                          {f.reading_order_label}
                        </span>
                        <span className="git-file-meta">
                          {fileStates(f).map((s) => (
                            <span key={s} className={`git-state-badge state-${s}`} data-testid={`git-state-${s}`}>
                              {s}
                            </span>
                          ))}
                          <span className="git-stat-add">+{f.additions}</span>
                          <span className="git-stat-del">-{f.deletions}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>

                <div className="git-section-title">Recent Commits</div>
                <ul className="git-commit-list" data-testid="git-recent-commits">
                  {snapshot.recent_commits.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                  {snapshot.recent_commits.length === 0 && <li>No commits yet.</li>}
                </ul>
              </section>

              <section className="git-diff-panel" aria-label="File diff" data-testid="git-diff-viewer">
                <div className="git-section-title">
                  Diff{selectedFile ? ` · ${selectedFile}` : ""}
                  {diff && (
                    <span className="git-diff-stats">
                      +{diff.added_lines} / -{diff.removed_lines}
                    </span>
                  )}
                </div>
                {!selectedFile && <div className="git-empty">Select a changed file to view its diff.</div>}
                {diff?.error && <div className="git-empty">{diff.error}</div>}
                {diff?.binary && <div className="git-empty">Binary file — no line diff.</div>}
                {diff &&
                  diff.hunks.map((h, hi) => (
                    <div key={`${h.source}-${hi}`} className="git-hunk" data-testid="git-diff-hunk">
                      <div className="git-hunk-header">
                        <span className={`git-state-badge state-${h.source}`}>{h.source}</span> {h.header}
                      </div>
                      {h.lines.map((l, li) => (
                        <div key={li} className={`git-diff-line kind-${l.kind}`} data-testid={`git-diff-line-${l.kind}`}>
                          <span className="git-diff-no">{l.old_line ?? ""}</span>
                          <span className="git-diff-no">{l.new_line ?? ""}</span>
                          <span className="git-diff-sign">
                            {l.kind === "added" ? "+" : l.kind === "removed" ? "-" : " "}
                          </span>
                          <span className="git-diff-text">{l.text}</span>
                        </div>
                      ))}
                    </div>
                  ))}
                {diff?.truncated && <div className="git-empty">Diff truncated for display.</div>}
              </section>
            </div>

            <section className="git-preflight" aria-label="Pre-Commit Safety Checks" data-testid="git-preflight-panel">
              <div className="git-section-title">
                Pre-Commit Safety Checks
                <span
                  className={`git-chip ${snapshot.blocking_findings > 0 ? "git-chip-block" : ""}`}
                  data-testid="git-preflight-summary"
                >
                  {snapshot.preflight.length} finding{snapshot.preflight.length === 1 ? "" : "s"} ·{" "}
                  {snapshot.blocking_findings} blocking
                </span>
              </div>
              {snapshot.preflight.length === 0 ? (
                <div className="git-empty" data-testid="git-preflight-clean">
                  No secrets, debug markers, or large files detected in added lines.
                </div>
              ) : (
                <ul className="git-finding-list">
                  {snapshot.preflight.map((f, i) => (
                    <li key={i} className={`git-finding sev-${f.severity}`} data-testid="git-preflight-finding">
                      <span className={`git-sev-badge sev-${f.severity}`} data-testid={`git-sev-${f.severity}`}>
                        {SEVERITY_LABEL[f.severity] ?? f.severity}
                      </span>
                      <span className="git-finding-loc">
                        {f.file || "repository"}
                        {f.line !== null ? `:${f.line}` : ""}
                      </span>
                      <span className="git-finding-msg">{f.message}</span>
                      {f.excerpt && <code className="git-finding-excerpt">{f.excerpt}</code>}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className="git-drafts-grid">
              <section className="git-draft" aria-label="Commit message draft">
                <div className="git-section-title">Commit Message Draft</div>
                <div className="git-draft-actions">
                  <button type="button" className="primary-sm-btn" onClick={() => void handleDraftCommit()} data-testid="git-draft-commit-btn">
                    Draft Commit Message
                  </button>
                  {commitDraft && commitDraft.message && (
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={() => void handleCopy(commitDraft.message, "Commit message")}
                      data-testid="git-copy-commit-btn"
                    >
                      Copy
                    </button>
                  )}
                </div>
                {commitDraft && (
                  <pre className="git-draft-text" data-testid="git-commit-draft">
                    {commitDraft.message || "Working tree clean — nothing to commit."}
                  </pre>
                )}
              </section>

              <section className="git-draft" aria-label="PR description draft">
                <div className="git-section-title">PR Description Draft</div>
                <div className="git-draft-actions">
                  <button type="button" className="primary-sm-btn" onClick={() => void handleDraftPr()} data-testid="git-draft-pr-btn">
                    Draft PR Description
                  </button>
                  {prDraft && (
                    <>
                      <button
                        type="button"
                        className="secondary-btn"
                        onClick={() => void handleCopy(prMarkdown, "PR description")}
                        data-testid="git-copy-pr-btn"
                      >
                        Copy
                      </button>
                      <button
                        type="button"
                        className="secondary-btn"
                        onClick={() => onOpenInCanvas(`PR Draft: ${snapshot.branch.name}`, prMarkdown)}
                        data-testid="git-pr-canvas-btn"
                      >
                        Open in Artifact Canvas
                      </button>
                      <button
                        type="button"
                        className="secondary-btn"
                        onClick={() => onSendToCritique(`PR Draft: ${snapshot.branch.name}`, prMarkdown)}
                        data-testid="git-pr-critique-btn"
                      >
                        Send to /critique
                      </button>
                    </>
                  )}
                </div>
                {prDraft && (
                  <pre className="git-draft-text" data-testid="git-pr-draft">
                    {prMarkdown}
                  </pre>
                )}
              </section>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
