import React, { useCallback, useEffect, useState } from "react";
import {
  createMemory,
  deleteMemory,
  exportMemoriesMarkdown,
  fetchMemoryContext,
  listMemories,
  updateMemory,
} from "../lib/api";
import {
  MemoryContextBlock,
  MemoryEntry,
  MemoryExport,
  MemoryKind,
  MemoryScope,
} from "../types/domain";

interface MemoryDrawerProps {
  open: boolean;
  activeProjectId: string;
  activeProjectName: string;
  isTemporaryChat: boolean;
  onMemoriesChanged?: (contextBlock: MemoryContextBlock) => void;
  onClose: () => void;
}

const KIND_OPTIONS: { value: MemoryKind; label: string }[] = [
  { value: "preference", label: "Preference" },
  { value: "project_fact", label: "Project Fact" },
  { value: "architecture", label: "Architecture" },
  { value: "convention", label: "Convention" },
  { value: "decision", label: "Decision" },
];

function downloadMarkdownFile(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const MemoryDrawer: React.FC<MemoryDrawerProps> = ({
  open,
  activeProjectId,
  activeProjectName,
  isTemporaryChat,
  onMemoriesChanged,
  onClose,
}) => {
  const [entries, setEntries] = useState<MemoryEntry[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [scopeFilter, setScopeFilter] = useState<"all" | MemoryScope>("all");
  const [kindFilter, setKindFilter] = useState<"all" | MemoryKind>("all");
  const [contextBlock, setContextBlock] = useState<MemoryContextBlock | null>(null);
  const [contextExpanded, setContextExpanded] = useState(false);
  const [exportPreview, setExportPreview] = useState<MemoryExport | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Quick-add form state
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [kind, setKind] = useState<MemoryKind>("preference");
  const [scope, setScope] = useState<MemoryScope>("project");
  const [tagsText, setTagsText] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [list, ctx, exp] = await Promise.all([
        listMemories({
          q: searchQuery || undefined,
          scope: scopeFilter === "all" ? undefined : scopeFilter,
          kind: kindFilter === "all" ? undefined : kindFilter,
          project_id: scopeFilter === "project" ? activeProjectId : undefined,
        }),
        fetchMemoryContext(activeProjectId),
        exportMemoriesMarkdown(activeProjectId),
      ]);
      setEntries(list);
      setContextBlock(ctx);
      setExportPreview(exp);
      onMemoriesChanged?.(ctx);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to load memories");
    } finally {
      setLoading(false);
    }
  }, [searchQuery, scopeFilter, kindFilter, activeProjectId, onMemoriesChanged]);

  useEffect(() => {
    if (!open) return;
    void refreshAll();
  }, [open, refreshAll]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const tags = tagsText
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      await createMemory({
        title,
        content,
        kind,
        scope,
        project_id: scope === "project" ? activeProjectId : null,
        tags,
        pinned: false,
        enabled: true,
      });
      setTitle("");
      setContent("");
      setTagsText("");
      await refreshAll();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not add memory");
    } finally {
      setSubmitting(false);
    }
  };

  const handleTogglePin = async (entry: MemoryEntry) => {
    try {
      await updateMemory(entry.id, { pinned: !entry.pinned });
      await refreshAll();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not update memory");
    }
  };

  const handleToggleEnabled = async (entry: MemoryEntry) => {
    try {
      await updateMemory(entry.id, { enabled: !entry.enabled });
      await refreshAll();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not update memory");
    }
  };

  const handleDelete = async (entry: MemoryEntry) => {
    try {
      await deleteMemory(entry.id);
      await refreshAll();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not delete memory");
    }
  };

  const handleCopyExport = async () => {
    if (!exportPreview) return;
    try {
      await navigator.clipboard.writeText(exportPreview.markdown);
      setExportNotice(`Copied ${exportPreview.filename} (${exportPreview.byte_len} bytes).`);
    } catch {
      setExportNotice("Clipboard unavailable — use Download MEMORY.md instead.");
    }
  };

  const handleDownloadExport = () => {
    if (!exportPreview) return;
    downloadMarkdownFile(exportPreview.filename, exportPreview.markdown);
    setExportNotice(`Downloaded ${exportPreview.filename} (${exportPreview.byte_len} bytes).`);
  };

  return (
    <div
      className="rewind-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Agent Memory Manager"
      data-testid="memory-drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="rewind-modal memory-modal">
        <div className="rewind-header">
          <div>
            <h3>Agent Memory Manager</h3>
            <p className="rewind-subtitle">
              Inspect, pin, toggle, and export local memories injected into {activeProjectName} chats (/memory · Ctrl+Shift+M).
            </p>
          </div>
          <div className="rewind-header-actions">
            <button
              type="button"
              className="ghost-btn"
              onClick={onClose}
              aria-label="Close Agent Memory Manager"
              data-testid="memory-close-btn"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Live Injected Context Preview Bar */}
        <div className="memory-context-bar" data-testid="memory-context-preview">
          <div className="memory-context-bar-row">
            <div>
              <strong>Injected Context Preview</strong>
              <span className="memory-context-meta" data-testid="memory-context-stats">
                {contextBlock
                  ? `${contextBlock.included_count} enabled · ~${contextBlock.estimated_tokens} tokens (${contextBlock.byte_len} B)`
                  : "Loading..."}
              </span>
            </div>
            <button
              type="button"
              className="ghost-btn"
              data-testid="memory-context-toggle"
              onClick={() => setContextExpanded((v) => !v)}
            >
              {contextExpanded ? "Hide Markdown" : "Inspect Markdown"}
            </button>
          </div>
          {isTemporaryChat && (
            <div className="memory-temp-warning" data-testid="memory-temp-suppression">
              Temporary chat active — agent memories are automatically suppressed and will not be injected.
            </div>
          )}
          {contextExpanded && (
            <pre className="memory-context-pre" data-testid="memory-context-markdown">
              {contextBlock?.markdown || "(No enabled memories for this project.)"}
            </pre>
          )}
        </div>

        {/* Search & Filters */}
        <div className="memory-toolbar">
          <input
            type="search"
            className="text-input memory-search"
            placeholder="Search memories by title, content, or tag..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            data-testid="memory-search-input"
          />
          <div className="mode-toggle-group" role="group" aria-label="Scope filter">
            {(["all", "global", "project"] as const).map((sc) => (
              <button
                key={sc}
                type="button"
                className={`seg-btn ${scopeFilter === sc ? "active" : ""}`}
                data-testid={`memory-scope-${sc}`}
                onClick={() => setScopeFilter(sc)}
              >
                {sc === "all" ? "All" : sc === "global" ? "Global" : "Project"}
              </button>
            ))}
          </div>
          <select
            className="select-input memory-kind-select"
            aria-label="Filter by memory kind"
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as "all" | MemoryKind)}
            data-testid="memory-kind-filter"
          >
            <option value="all">All kinds</option>
            {KIND_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Quick-Add Form */}
        <form className="memory-add-form" onSubmit={handleAddMemory} data-testid="memory-add-form">
          <div className="memory-form-row">
            <input
              type="text"
              className="text-input"
              placeholder="Memory title (e.g. Prefer strict Rust warnings)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              data-testid="memory-add-title"
            />
            <select
              className="select-input"
              aria-label="Memory kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as MemoryKind)}
              data-testid="memory-add-kind"
            >
              {KIND_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              className="select-input"
              aria-label="Memory scope"
              value={scope}
              onChange={(e) => setScope(e.target.value as MemoryScope)}
              data-testid="memory-add-scope"
            >
              <option value="project">Project</option>
              <option value="global">Global</option>
            </select>
          </div>
          <textarea
            className="text-input memory-content-input"
            rows={2}
            placeholder="Concise fact, convention, or preference the agent should remember..."
            value={content}
            onChange={(e) => setContent(e.target.value)}
            data-testid="memory-add-content"
          />
          <div className="memory-form-row">
            <input
              type="text"
              className="text-input"
              placeholder="Tags (comma-separated, e.g. rust, ui, workflow)"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              data-testid="memory-add-tags"
            />
            <button
              type="submit"
              className="primary-sm-btn"
              disabled={submitting}
              data-testid="memory-add-submit"
            >
              {submitting ? "Saving..." : "Add Memory"}
            </button>
          </div>
          {formError && (
            <div className="memory-form-error" role="alert" data-testid="memory-form-error">
              {formError}
            </div>
          )}
        </form>

        {/* Memory Cards List */}
        <div className="memory-list" data-testid="memory-list">
          {loading && entries.length === 0 ? (
            <div className="memory-empty">Loading memories...</div>
          ) : entries.length === 0 ? (
            <div className="memory-empty">No memories match your current filters.</div>
          ) : (
            entries.map((entry) => (
              <div
                key={entry.id}
                className={`memory-card ${entry.enabled ? "" : "disabled"} ${entry.pinned ? "pinned" : ""}`}
                data-testid={`memory-card-${entry.id}`}
              >
                <div className="memory-card-top">
                  <div className="memory-card-title-group">
                    <span className="memory-card-title">{entry.title}</span>
                    <span className="memory-badge kind">{entry.kind.replace("_", " ")}</span>
                    <span className="memory-badge scope">{entry.scope}</span>
                    {entry.pinned && <span className="memory-badge pinned">Pinned</span>}
                    {!entry.enabled && <span className="memory-badge off">Disabled</span>}
                  </div>
                  <div className="memory-card-actions">
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() => handleTogglePin(entry)}
                      data-testid={`memory-pin-${entry.id}`}
                      title={entry.pinned ? "Unpin memory" : "Pin memory"}
                    >
                      {entry.pinned ? "Unpin" : "Pin"}
                    </button>
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() => handleToggleEnabled(entry)}
                      data-testid={`memory-toggle-${entry.id}`}
                    >
                      {entry.enabled ? "Disable" : "Enable"}
                    </button>
                    <button
                      type="button"
                      className="ghost-btn danger"
                      onClick={() => handleDelete(entry)}
                      data-testid={`memory-delete-${entry.id}`}
                    >
                      Delete
                    </button>
                  </div>
                </div>
                <p className="memory-card-content">{entry.content}</p>
                {entry.tags.length > 0 && (
                  <div className="memory-card-tags">
                    {entry.tags.map((tag) => (
                      <span key={tag} className="memory-tag">
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Export MEMORY.md Footer */}
        <div className="memory-export-footer" data-testid="memory-export-footer">
          <div className="memory-export-info">
            <strong>Export MEMORY.md</strong>
            <span data-testid="memory-export-bytes">
              {exportPreview
                ? `${exportPreview.entry_count} entries · ${exportPreview.byte_len} bytes UTF-8`
                : "Preparing export..."}
            </span>
            {exportNotice && (
              <span className="memory-export-notice" data-testid="memory-export-notice">
                {exportNotice}
              </span>
            )}
          </div>
          <div className="memory-export-actions">
            <button
              type="button"
              className="secondary-btn"
              onClick={handleCopyExport}
              disabled={!exportPreview}
              data-testid="memory-export-copy"
            >
              Copy Markdown
            </button>
            <button
              type="button"
              className="primary-sm-btn"
              onClick={handleDownloadExport}
              disabled={!exportPreview}
              data-testid="memory-export-download"
            >
              Download MEMORY.md
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
