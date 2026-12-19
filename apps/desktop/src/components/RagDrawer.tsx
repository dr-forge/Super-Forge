import { useEffect, useState } from "react";
import {
  addRagDocument,
  deleteRagDocument,
  exportRagDocuments,
  listRagDocuments,
  queryRagDocuments,
  toggleRagDocument,
} from "../lib/api";
import type {
  RagCitationHit,
  RagDocument,
  RagQueryResult,
  RagScope,
} from "../types/domain";

interface RagDrawerProps {
  open: boolean;
  activeProjectId: string;
  activeProjectName: string;
  isTemporaryChat: boolean;
  initialQuery?: string;
  onInsertCitation: (citation: RagCitationHit) => void;
  onClose: () => void;
}

export function RagDrawer({
  open,
  activeProjectId,
  activeProjectName,
  isTemporaryChat,
  initialQuery = "",
  onInsertCitation,
  onClose,
}: RagDrawerProps) {
  const [documents, setDocuments] = useState<RagDocument[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add document form state
  const [title, setTitle] = useState("");
  const [sourcePath, setSourcePath] = useState("");
  const [scope, setScope] = useState<RagScope>("global");
  const [tagsRaw, setTagsRaw] = useState("");
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Live BM25 retrieval tester
  const [queryText, setQueryText] = useState(initialQuery);
  const [queryResult, setQueryResult] = useState<RagQueryResult | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    setQueryText(initialQuery);
    let cancelled = false;
    setLoading(true);
    setError(null);
    listRagDocuments(activeProjectId)
      .then((docs) => {
        if (!cancelled) setDocuments(docs);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load knowledge base");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    if (initialQuery.trim()) {
      queryRagDocuments({ query: initialQuery.trim(), project_id: activeProjectId, top_k: 5 })
        .then((res) => {
          if (!cancelled) setQueryResult(res);
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [open, activeProjectId, initialQuery]);

  if (!open) return null;

  const enabledDocs = documents.filter((d) => d.enabled).length;
  const totalChunks = documents.reduce((acc, d) => acc + d.chunk_count, 0);

  async function handleAddDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      setError("Title and document content are required.");
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const tags = tagsRaw
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const created = await addRagDocument({
        title: title.trim(),
        source_path: sourcePath.trim() || null,
        content: content.trim(),
        scope,
        project_id: scope === "project" ? activeProjectId : null,
        enabled: true,
        tags,
      });
      setDocuments((prev) => {
        const rest = prev.filter((d) => d.id !== created.id);
        return [...rest, created].sort((a, b) => a.id.localeCompare(b.id));
      });
      setTitle("");
      setSourcePath("");
      setTagsRaw("");
      setContent("");
      setNotice(`Indexed "${created.title}" into ${created.chunk_count} chunk(s).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to index document");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggle(doc: RagDocument) {
    setError(null);
    try {
      const updated = await toggleRagDocument(doc.id, !doc.enabled);
      setDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to toggle document");
    }
  }

  async function handleDelete(id: string) {
    setError(null);
    try {
      await deleteRagDocument(id);
      setDocuments((prev) => prev.filter((d) => d.id !== id));
      setNotice(`Removed "${id}" from local knowledge base.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete document");
    }
  }

  async function handleRunQuery(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!queryText.trim()) return;
    setSearching(true);
    setError(null);
    try {
      const res = await queryRagDocuments({
        query: queryText.trim(),
        project_id: activeProjectId,
        top_k: 5,
        only_enabled: true,
      });
      setQueryResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Retrieval query failed");
    } finally {
      setSearching(false);
    }
  }

  async function handleExport(format: "json" | "markdown") {
    setError(null);
    try {
      const exp = await exportRagDocuments(format);
      const filename = format === "markdown" ? "knowledge-base.md" : "knowledge-base.json";
      const mime = format === "markdown" ? "text/markdown;charset=utf-8" : "application/json;charset=utf-8";
      const blob = new Blob([exp.content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      setNotice(`Exported ${exp.doc_count} document(s) (${exp.chunk_count} chunks) to ${filename}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed");
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Local Knowledge Base & Cited RAG Studio"
      data-testid="rag-drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="drawer-panel rag-drawer-panel">
        <header className="drawer-header">
          <div>
            <h2 className="drawer-title">Local Knowledge Base &amp; Cited RAG</h2>
            <p className="drawer-subtitle">
              BM25 local retrieval with exact <code>[doc-id#cN]</code> citations. Active project: <strong>{activeProjectName}</strong>
            </p>
          </div>
          <div className="rag-header-actions">
            <span className="pill-tag" data-testid="rag-summary-badge">
              {enabledDocs}/{documents.length} active · {totalChunks} chunks
            </span>
            <button type="button" className="ghost-btn" data-testid="rag-export-md" onClick={() => void handleExport("markdown")}>
              Export MD
            </button>
            <button type="button" className="ghost-btn" data-testid="rag-export-json" onClick={() => void handleExport("json")}>
              Export JSON
            </button>
            <button type="button" className="ghost-btn" onClick={onClose} aria-label="Close RAG drawer">
              Close
            </button>
          </div>
        </header>

        {isTemporaryChat && (
          <div className="rag-temp-banner" data-testid="rag-temp-suppressed-banner">
            Temporary (No-Memory) chat is active — automatic RAG context injection into chat prompts is suppressed.
          </div>
        )}

        {error && <div className="rag-error-banner" role="alert">{error}</div>}
        {notice && <div className="rag-notice-banner" data-testid="rag-notice">{notice}</div>}

        <div className="rag-drawer-body">
          <section className="rag-section">
            <h3 className="rag-section-title">Live Citation Retrieval Tester</h3>
            <form className="rag-query-form" onSubmit={(e) => void handleRunQuery(e)}>
              <input
                type="text"
                className="text-input"
                placeholder="Ask or search your local docs (e.g. VRAM hardware detection)..."
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                data-testid="rag-query-input"
              />
              <button
                type="submit"
                className="primary-btn"
                disabled={searching || !queryText.trim()}
                data-testid="rag-query-run"
              >
                {searching ? "Searching..." : "Retrieve"}
              </button>
            </form>

            {queryResult && (
              <div className="rag-hits-list" data-testid="rag-query-results">
                <div className="rag-hits-meta">
                  {queryResult.hits.length} hit(s) across {queryResult.searched_docs} doc(s) / {queryResult.searched_chunks} chunk(s)
                </div>
                {queryResult.hits.length === 0 ? (
                  <div className="empty-workspace-note">No matching chunks found for this query.</div>
                ) : (
                  queryResult.hits.map((hit) => (
                    <article key={hit.citation_id} className="rag-hit-card" data-testid={`rag-hit-${hit.doc_id}`}>
                      <div className="rag-hit-header">
                        <div>
                          <code className="rag-citation-tag">{hit.citation_id}</code>{" "}
                          <strong>{hit.doc_title}</strong>
                          {hit.source_path && <span className="pill-tag subtle">{hit.source_path}</span>}
                        </div>
                        <div className="rag-hit-actions">
                          <span className="pill-tag">score {hit.score.toFixed(2)}</span>
                          <button
                            type="button"
                            className="ghost-btn"
                            data-testid={`rag-cite-btn-${hit.doc_id}`}
                            onClick={() => {
                              onInsertCitation(hit);
                              setNotice(`Inserted ${hit.citation_id} into composer.`);
                            }}
                          >
                            Cite in chat
                          </button>
                        </div>
                      </div>
                      <p className="rag-hit-snippet">{hit.snippet}</p>
                      {hit.matched_terms.length > 0 && (
                        <div className="rag-hit-terms">
                          Matched: {hit.matched_terms.join(", ")}
                        </div>
                      )}
                    </article>
                  ))
                )}
              </div>
            )}
          </section>

          <section className="rag-section">
            <h3 className="rag-section-title">Add Local Document</h3>
            <form className="rag-add-form" onSubmit={(e) => void handleAddDoc(e)}>
              <div className="rag-form-row">
                <input
                  type="text"
                  className="text-input"
                  placeholder="Document title (e.g. Q4 Security Spec)"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  data-testid="rag-doc-title"
                />
                <input
                  type="text"
                  className="text-input"
                  placeholder="Source path (optional, e.g. docs/spec.md)"
                  value={sourcePath}
                  onChange={(e) => setSourcePath(e.target.value)}
                  data-testid="rag-doc-source"
                />
              </div>
              <div className="rag-form-row">
                <select
                  className="text-input"
                  value={scope}
                  onChange={(e) => setScope(e.target.value as RagScope)}
                  data-testid="rag-doc-scope"
                >
                  <option value="global">Global (all projects)</option>
                  <option value="project">Project ({activeProjectName})</option>
                </select>
                <input
                  type="text"
                  className="text-input"
                  placeholder="Tags (comma-separated)"
                  value={tagsRaw}
                  onChange={(e) => setTagsRaw(e.target.value)}
                  data-testid="rag-doc-tags"
                />
              </div>
              <textarea
                className="text-input rag-content-textarea"
                rows={4}
                placeholder="Paste local notes, runbooks, RFCs, or excerpts to index..."
                value={content}
                onChange={(e) => setContent(e.target.value)}
                data-testid="rag-doc-content"
              />
              <div className="rag-form-actions">
                <button
                  type="submit"
                  className="primary-btn"
                  disabled={submitting}
                  data-testid="rag-doc-submit"
                >
                  {submitting ? "Indexing..." : "Index Document"}
                </button>
              </div>
            </form>
          </section>

          <section className="rag-section">
            <h3 className="rag-section-title">Indexed Documents ({documents.length})</h3>
            {loading ? (
              <div className="empty-workspace-note">Loading local knowledge base...</div>
            ) : documents.length === 0 ? (
              <div className="empty-workspace-note">No documents indexed yet.</div>
            ) : (
              <div className="rag-docs-list">
                {documents.map((doc) => (
                  <div key={doc.id} className="rag-doc-row" data-testid={`rag-doc-row-${doc.id}`}>
                    <div className="rag-doc-info">
                      <div className="rag-doc-title-row">
                        <strong>{doc.title}</strong>
                        <span className="pill-tag subtle">{doc.scope}</span>
                        <span className="pill-tag subtle">{doc.chunk_count} chunk(s)</span>
                        <span className="pill-tag subtle">~{doc.token_estimate}t</span>
                      </div>
                      {doc.source_path && <div className="rag-doc-source">{doc.source_path}</div>}
                      <div className="rag-doc-preview">
                        {doc.content.length > 140 ? `${doc.content.slice(0, 140)}...` : doc.content}
                      </div>
                    </div>
                    <div className="rag-doc-controls">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={doc.enabled}
                        aria-label={`Toggle ${doc.title}`}
                        className={`toggle-switch ${doc.enabled ? "on" : ""}`}
                        data-testid={`rag-doc-toggle-${doc.id}`}
                        onClick={() => void handleToggle(doc)}
                      />
                      <button
                        type="button"
                        className="ghost-btn danger"
                        data-testid={`rag-doc-delete-${doc.id}`}
                        onClick={() => void handleDelete(doc.id)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
