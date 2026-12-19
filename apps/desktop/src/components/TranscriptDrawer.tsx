import { useEffect, useMemo, useState } from "react";
import { exportTranscript, searchTranscripts } from "../lib/api";
import {
  TranscriptExport,
  TranscriptExportFormat,
  TranscriptExportScope,
  TranscriptMessage,
  TranscriptSearchHit,
  TranscriptSearchResult,
  TranscriptSession,
} from "../types/domain";

export type TranscriptDrawerTab = "find" | "export";

export interface TranscriptDrawerSession extends TranscriptSession {
  temporary?: boolean;
}

interface TranscriptDrawerProps {
  open: boolean;
  initialTab: TranscriptDrawerTab;
  initialQuery: string;
  sessions: TranscriptDrawerSession[];
  activeSessionId: string;
  onJump: (hit: TranscriptSearchHit) => void;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return bytes + " B";
  return (bytes / 1024).toFixed(1) + " KB";
}

function downloadLocalFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime + ";charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Renders a snippet with every occurrence of the query wrapped in <mark>. */
function HighlightedSnippet({ text, query, caseSensitive }: { text: string; query: string; caseSensitive: boolean }) {
  const parts = useMemo(() => {
    const q = query.trim();
    if (!q) return [{ text, hit: false }];
    const hay = caseSensitive ? text : text.toLowerCase();
    const needle = caseSensitive ? q : q.toLowerCase();
    const out: { text: string; hit: boolean }[] = [];
    let cursor = 0;
    while (cursor < text.length) {
      const at = hay.indexOf(needle, cursor);
      if (at === -1) break;
      if (at > cursor) out.push({ text: text.slice(cursor, at), hit: false });
      out.push({ text: text.slice(at, at + needle.length), hit: true });
      cursor = at + needle.length;
    }
    if (cursor < text.length) out.push({ text: text.slice(cursor), hit: false });
    return out;
  }, [text, query, caseSensitive]);
  return (
    <>
      {parts.map((p, i) =>
        p.hit ? (
          <mark key={i} className="transcript-mark">
            {p.text}
          </mark>
        ) : (
          <span key={i}>{p.text}</span>
        )
      )}
    </>
  );
}

export function TranscriptDrawer({
  open,
  initialTab,
  initialQuery,
  sessions,
  activeSessionId,
  onJump,
  onClose,
}: TranscriptDrawerProps) {
  const [tab, setTab] = useState<TranscriptDrawerTab>(initialTab);
  const [query, setQuery] = useState(initialQuery);
  const [scope, setScope] = useState<"all" | "active">("all");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [result, setResult] = useState<TranscriptSearchResult | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [activeHit, setActiveHit] = useState(0);

  const [format, setFormat] = useState<TranscriptExportFormat>("markdown");
  const [exportScope, setExportScope] = useState<TranscriptExportScope>("active_branch");
  const [exported, setExported] = useState<TranscriptExport | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? sessions[0];

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setQuery(initialQuery);
    setExportNotice(null);
    setActiveHit(0);
  }, [open, initialTab, initialQuery]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Debounced search through sf-core.
  useEffect(() => {
    if (!open || tab !== "find") return;
    if (!query.trim()) {
      setResult(null);
      setSearchError(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const pool = scope === "active" && activeSession ? [activeSession] : sessions;
      searchTranscripts({
        query,
        case_sensitive: caseSensitive,
        include_inactive_branches: includeInactive,
        sessions: pool.map((s) => ({
          id: s.id,
          title: s.title,
          messages: s.messages,
          active_head_id: s.active_head_id,
        })),
      })
        .then((r) => {
          if (cancelled) return;
          setResult(r);
          setSearchError(null);
          setActiveHit(0);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setResult(null);
          setSearchError(err instanceof Error ? err.message : "Search failed");
        });
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, tab, query, scope, caseSensitive, includeInactive, sessions, activeSession]);

  // Live export preview (exact bytes) whenever format/scope or the chat changes.
  useEffect(() => {
    if (!open || tab !== "export" || !activeSession) return;
    let cancelled = false;
    const messages: TranscriptMessage[] = activeSession.messages;
    exportTranscript({
      title: activeSession.title,
      format,
      scope: exportScope,
      messages,
      active_head_id: activeSession.active_head_id,
      exported_at: new Date().toISOString(),
    })
      .then((e) => {
        if (cancelled) return;
        setExported(e);
        setExportError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setExported(null);
        setExportError(err instanceof Error ? err.message : "Export failed");
      });
    return () => {
      cancelled = true;
    };
  }, [open, tab, format, exportScope, activeSession]);

  if (!open) return null;

  const hits = result?.hits ?? [];

  const jump = (index: number) => {
    const hit = hits[index];
    if (!hit) return;
    setActiveHit(index);
    onJump(hit);
  };

  const handleCopy = async () => {
    if (!exported) return;
    try {
      await navigator.clipboard.writeText(exported.content);
      setExportNotice("Copied " + exported.filename + " to clipboard.");
    } catch {
      setExportNotice("Clipboard unavailable — use Download instead.");
    }
  };

  return (
    <div
      className="rewind-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Find & Export Transcripts"
      data-testid="transcript-drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="rewind-modal transcript-modal">
        <div className="rewind-header">
          <div>
            <h3>Find &amp; Export Transcripts</h3>
            <p className="rewind-subtitle">
              Search every local chat with snippets, then jump straight to the matching message, or export this
              conversation as Markdown or JSON (/find · /export).
            </p>
          </div>
          <div className="rewind-header-actions">
            <button type="button" className="ghost-btn" onClick={onClose} aria-label="Close find and export" data-testid="transcript-close-btn">
              ✕
            </button>
          </div>
        </div>

        <div className="transcript-tabs" role="tablist" aria-label="Transcript tools">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "find"}
            className={`transcript-tab ${tab === "find" ? "active" : ""}`}
            onClick={() => setTab("find")}
            data-testid="transcript-tab-find"
          >
            Find in chats
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "export"}
            className={`transcript-tab ${tab === "export" ? "active" : ""}`}
            onClick={() => setTab("export")}
            data-testid="transcript-tab-export"
          >
            Export transcript
          </button>
        </div>

        {tab === "find" && (
          <div className="transcript-body" data-testid="transcript-find-panel">
            <input
              className="transcript-search-input"
              data-testid="transcript-search-input"
              autoFocus
              placeholder="Search messages across your chats… (Enter jumps to next match)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && hits.length > 0) {
                  e.preventDefault();
                  jump(e.shiftKey ? (activeHit - 1 + hits.length) % hits.length : activeHit);
                }
              }}
            />
            <div className="transcript-options">
              <div className="transcript-scope" role="group" aria-label="Search scope">
                <button
                  type="button"
                  className={`transcript-scope-btn ${scope === "all" ? "active" : ""}`}
                  aria-pressed={scope === "all"}
                  onClick={() => setScope("all")}
                  data-testid="transcript-scope-all"
                >
                  All chats
                </button>
                <button
                  type="button"
                  className={`transcript-scope-btn ${scope === "active" ? "active" : ""}`}
                  aria-pressed={scope === "active"}
                  onClick={() => setScope("active")}
                  data-testid="transcript-scope-active"
                >
                  This chat
                </button>
              </div>
              <label className="transcript-check">
                <input
                  type="checkbox"
                  checked={caseSensitive}
                  onChange={(e) => setCaseSensitive(e.target.checked)}
                  data-testid="transcript-case-toggle"
                />
                Match case
              </label>
              <label className="transcript-check">
                <input
                  type="checkbox"
                  checked={includeInactive}
                  onChange={(e) => setIncludeInactive(e.target.checked)}
                  data-testid="transcript-branches-toggle"
                />
                Include inactive branches
              </label>
            </div>

            {searchError && (
              <div className="transcript-error" role="alert" data-testid="transcript-search-error">
                {searchError}
              </div>
            )}

            {result && (
              <div className="transcript-summary" data-testid="transcript-search-summary">
                <span>
                  {result.total_hits} matching message{result.total_hits === 1 ? "" : "s"} ·{" "}
                  {result.total_occurrences} occurrence{result.total_occurrences === 1 ? "" : "s"} in{" "}
                  {result.sessions_matched} chat{result.sessions_matched === 1 ? "" : "s"}
                  {result.truncated ? ` (showing first ${result.hits.length})` : ""}
                </span>
                {hits.length > 0 && (
                  <span className="transcript-nav">
                    <button
                      type="button"
                      className="ghost-btn"
                      aria-label="Previous match"
                      data-testid="transcript-prev-btn"
                      onClick={() => jump((activeHit - 1 + hits.length) % hits.length)}
                    >
                      ‹
                    </button>
                    <span data-testid="transcript-nav-label">
                      {activeHit + 1} / {hits.length}
                    </span>
                    <button
                      type="button"
                      className="ghost-btn"
                      aria-label="Next match"
                      data-testid="transcript-next-btn"
                      onClick={() => jump((activeHit + 1) % hits.length)}
                    >
                      ›
                    </button>
                  </span>
                )}
              </div>
            )}

            <div className="transcript-results" role="listbox" aria-label="Search results" data-testid="transcript-results">
              {hits.map((hit, idx) => (
                <button
                  key={hit.session_id + ":" + hit.message_id}
                  type="button"
                  role="option"
                  aria-selected={idx === activeHit}
                  className={`transcript-hit ${idx === activeHit ? "active" : ""}`}
                  data-testid="transcript-hit"
                  data-message-id={hit.message_id}
                  onClick={() => jump(idx)}
                >
                  <span className="transcript-hit-meta">
                    <span className="transcript-hit-chat">{hit.session_title}</span>
                    <span className="transcript-hit-role">{hit.role === "user" ? "You" : "Super Forge"}</span>
                    <span className="transcript-hit-index">#{hit.message_index + 1}</span>
                    {hit.occurrences > 1 && <span className="transcript-hit-count">×{hit.occurrences}</span>}
                    {!hit.on_active_branch && (
                      <span className="transcript-hit-branch" data-testid="transcript-hit-inactive">
                        other branch
                      </span>
                    )}
                  </span>
                  <span className="transcript-hit-snippet">
                    <HighlightedSnippet text={hit.snippet} query={result?.query ?? query} caseSensitive={caseSensitive} />
                  </span>
                </button>
              ))}
              {result && hits.length === 0 && (
                <div className="empty-note" data-testid="transcript-no-results">
                  No messages match “{result.query}”.
                </div>
              )}
              {!result && !searchError && (
                <div className="empty-note">Type to search your local chat history. Nothing leaves this device.</div>
              )}
            </div>
          </div>
        )}

        {tab === "export" && (
          <div className="transcript-body" data-testid="transcript-export-panel">
            <div className="transcript-export-target" data-testid="transcript-export-target">
              Exporting: <strong>{activeSession?.title ?? "Current chat"}</strong>
              {activeSession?.temporary && <span className="temporary-chat-pill">Temporary · not saved</span>}
            </div>
            <div className="transcript-options">
              <div className="transcript-scope" role="group" aria-label="Export format">
                <button
                  type="button"
                  className={`transcript-scope-btn ${format === "markdown" ? "active" : ""}`}
                  aria-pressed={format === "markdown"}
                  onClick={() => setFormat("markdown")}
                  data-testid="transcript-format-md"
                >
                  Markdown (.md)
                </button>
                <button
                  type="button"
                  className={`transcript-scope-btn ${format === "json" ? "active" : ""}`}
                  aria-pressed={format === "json"}
                  onClick={() => setFormat("json")}
                  data-testid="transcript-format-json"
                >
                  JSON (.json)
                </button>
              </div>
              <div className="transcript-scope" role="group" aria-label="Export scope">
                <button
                  type="button"
                  className={`transcript-scope-btn ${exportScope === "active_branch" ? "active" : ""}`}
                  aria-pressed={exportScope === "active_branch"}
                  onClick={() => setExportScope("active_branch")}
                  data-testid="transcript-export-scope-active"
                >
                  Active branch
                </button>
                <button
                  type="button"
                  className={`transcript-scope-btn ${exportScope === "all_branches" ? "active" : ""}`}
                  aria-pressed={exportScope === "all_branches"}
                  onClick={() => setExportScope("all_branches")}
                  data-testid="transcript-export-scope-all"
                >
                  All branches
                </button>
              </div>
            </div>

            {exportError && (
              <div className="transcript-error" role="alert" data-testid="transcript-export-error">
                {exportError}
              </div>
            )}

            {exported && (
              <>
                <div className="transcript-export-stats" data-testid="transcript-export-stats">
                  <span data-testid="transcript-export-filename">{exported.filename}</span>
                  <span>
                    {exported.message_count} messages ({exported.user_message_count} you ·{" "}
                    {exported.assistant_message_count} Super Forge) · {formatBytes(exported.byte_size)} · ~
                    {exported.estimated_tokens.toLocaleString()} tok
                  </span>
                </div>
                <pre className="transcript-export-preview" data-testid="transcript-export-preview">
                  {exported.content}
                </pre>
                <div className="transcript-export-actions">
                  <button
                    type="button"
                    className="primary-btn"
                    data-testid="transcript-download-btn"
                    onClick={() => {
                      downloadLocalFile(exported.filename, exported.content, exported.mime_type);
                      setExportNotice("Downloaded " + exported.filename + " (" + formatBytes(exported.byte_size) + ").");
                    }}
                  >
                    Download {format === "markdown" ? "Markdown" : "JSON"}
                  </button>
                  <button type="button" className="secondary-btn" data-testid="transcript-copy-btn" onClick={() => void handleCopy()}>
                    Copy to clipboard
                  </button>
                  {exportNotice && (
                    <span className="transcript-notice" role="status" data-testid="transcript-export-notice">
                      {exportNotice}
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
