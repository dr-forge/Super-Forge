import React, { useEffect, useMemo, useRef, useState } from "react";
import { listMemories, planDeepResearch, runDeepResearch } from "../lib/api";
import type {
  ResearchCitation,
  ResearchPlan,
  ResearchReport,
  ResearchSessionMessage,
  ResearchSourceKind,
} from "../types/domain";

interface ResearchDrawerProps {
  open: boolean;
  initialTopic?: string;
  isTemporaryChat: boolean;
  sessionMessages: ResearchSessionMessage[];
  onOpenInCanvas: (title: string, markdown: string) => void;
  onClose: () => void;
}

type ResearchPhase = "setup" | "plan" | "report";

const SOURCE_OPTIONS: { kind: ResearchSourceKind; label: string; hint: string }[] = [
  { kind: "workspace_files", label: "Workspace Files", hint: "Indexed project files" },
  { kind: "knowledge_base", label: "Knowledge Base", hint: "Local RAG documents" },
  { kind: "agent_memory", label: "Agent Memory", hint: "Saved memories" },
  { kind: "active_session", label: "Active Session", hint: "Messages in this chat" },
];

const PERSISTENT_SOURCES: ResearchSourceKind[] = ["knowledge_base", "agent_memory"];

const sourceLabel = (kind: ResearchSourceKind) =>
  SOURCE_OPTIONS.find((s) => s.kind === kind)?.label ?? kind;

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function slugify(text: string): string {
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || "report";
}

/** Splits finding text into plain segments and [R#] citation references. */
function splitCitationRefs(text: string): { text: string; citationId?: string }[] {
  const parts: { text: string; citationId?: string }[] = [];
  const re = /\[(R\d+)\]/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    parts.push({ text: m[0], citationId: m[1] });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

export const ResearchDrawer: React.FC<ResearchDrawerProps> = ({
  open,
  initialTopic = "",
  isTemporaryChat,
  sessionMessages,
  onOpenInCanvas,
  onClose,
}) => {
  const [phase, setPhase] = useState<ResearchPhase>("setup");
  const [topic, setTopic] = useState(initialTopic);
  const [sources, setSources] = useState<ResearchSourceKind[]>(
    SOURCE_OPTIONS.map((s) => s.kind)
  );
  const [plan, setPlan] = useState<ResearchPlan | null>(null);
  const [report, setReport] = useState<ResearchReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});
  const nextStepSeq = useRef(1);

  useEffect(() => {
    if (!open) return;
    setPhase("setup");
    setTopic(initialTopic);
    setPlan(null);
    setReport(null);
    setError(null);
    setNotice(null);
    setHighlighted(null);
  }, [open, initialTopic]);

  const effectiveSources = useMemo(
    () => (isTemporaryChat ? sources.filter((s) => !PERSISTENT_SOURCES.includes(s)) : sources),
    [sources, isTemporaryChat]
  );

  if (!open) return null;

  const toggleSource = (kind: ResearchSourceKind) => {
    setSources((prev) => (prev.includes(kind) ? prev.filter((s) => s !== kind) : [...prev, kind]));
  };

  const handleGeneratePlan = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!topic.trim()) {
      setError("Enter a research topic first.");
      return;
    }
    if (effectiveSources.length === 0) {
      setError("Select at least one available source.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const next = await planDeepResearch({
        topic: topic.trim(),
        sources: effectiveSources,
        temporaryChat: isTemporaryChat,
      });
      setPlan(next);
      nextStepSeq.current = next.steps.length + 1;
      setPhase("plan");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate research plan");
    } finally {
      setBusy(false);
    }
  };

  const updateStep = (id: string, patch: Partial<ResearchPlan["steps"][number]>) => {
    setPlan((prev) =>
      prev ? { ...prev, steps: prev.steps.map((s) => (s.id === id ? { ...s, ...patch } : s)) } : prev
    );
  };

  const removeStep = (id: string) => {
    setPlan((prev) => (prev ? { ...prev, steps: prev.steps.filter((s) => s.id !== id) } : prev));
  };

  const addStep = () => {
    setPlan((prev) => {
      if (!prev) return prev;
      const n = nextStepSeq.current++;
      return {
        ...prev,
        steps: [
          ...prev.steps,
          { id: `custom-step-${n}`, title: `Custom step ${n}`, query: prev.topic, enabled: true },
        ],
      };
    });
  };

  const handleRun = async () => {
    if (!plan) return;
    if (!plan.steps.some((s) => s.enabled)) {
      setError("Enable at least one research step before running.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      let memoryEntries;
      if (!isTemporaryChat && plan.sources.includes("agent_memory")) {
        memoryEntries = await listMemories().catch(() => undefined);
      }
      const result = await runDeepResearch({
        plan,
        sessionMessages,
        temporaryChat: isTemporaryChat,
        memoryEntries,
      });
      setReport(result);
      setHighlighted(null);
      setPhase("report");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run research");
    } finally {
      setBusy(false);
    }
  };

  const focusCitation = (id: string) => {
    setHighlighted(id);
    const el = cardRefs.current[id];
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  const handleCopy = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report.markdown);
      setNotice("Copied report Markdown to clipboard.");
    } catch {
      setNotice("Clipboard unavailable — use Download .md instead.");
    }
  };

  const handleDownload = () => {
    if (!report) return;
    downloadText(`deep-research-${slugify(report.topic)}.md`, report.markdown, "text/markdown;charset=utf-8");
    setNotice("Downloaded report as Markdown.");
  };

  const enabledStepCount = plan ? plan.steps.filter((s) => s.enabled).length : 0;
  const citationById = new Map<string, ResearchCitation>(
    (report?.citations ?? []).map((c) => [c.id, c])
  );

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Deep Research Studio"
      data-testid="research-drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="drawer-panel research-drawer-panel">
        <header className="drawer-header">
          <div>
            <h2 className="drawer-title">Deep Research Studio</h2>
            <p className="drawer-subtitle">
              Local-first research: review an editable plan, then get a cited report grounded only in your local sources.
            </p>
          </div>
          <div className="research-header-actions">
            <ol className="research-phase-indicator" aria-label="Research phase">
              {(["setup", "plan", "report"] as ResearchPhase[]).map((p, i) => (
                <li key={p} className={phase === p ? "active" : ""} data-testid={`research-phase-${p}`}>
                  {i + 1}. {p === "setup" ? "Topic & sources" : p === "plan" ? "Edit plan" : "Cited report"}
                </li>
              ))}
            </ol>
            <button
              type="button"
              className="ghost-btn"
              onClick={onClose}
              aria-label="Close Deep Research Studio"
              data-testid="close-research-btn"
            >
              Close
            </button>
          </div>
        </header>

        {isTemporaryChat && (
          <div className="rag-temp-banner" data-testid="research-temp-banner">
            Temporary (No-Memory) chat is active — Knowledge Base and Agent Memory are excluded from research.
          </div>
        )}
        {error && (
          <div className="rag-error-banner" role="alert" data-testid="research-error">
            {error}
          </div>
        )}
        {notice && (
          <div className="rag-notice-banner" data-testid="research-notice">
            {notice}
          </div>
        )}

        <div className="rag-drawer-body research-drawer-body">
          {phase === "setup" && (
            <form className="research-setup" onSubmit={(e) => void handleGeneratePlan(e)}>
              <label className="research-field">
                <span>Research topic</span>
                <input
                  type="text"
                  className="text-input"
                  placeholder="e.g. How does the desktop shell talk to the Rust core?"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  data-testid="research-topic-input"
                  autoFocus
                />
              </label>
              <fieldset className="research-sources">
                <legend>Sources to research</legend>
                {SOURCE_OPTIONS.map((opt) => {
                  const suppressed = isTemporaryChat && PERSISTENT_SOURCES.includes(opt.kind);
                  return (
                    <label
                      key={opt.kind}
                      className={`research-source-option ${suppressed ? "suppressed" : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={!suppressed && sources.includes(opt.kind)}
                        disabled={suppressed}
                        onChange={() => toggleSource(opt.kind)}
                        data-testid={`research-source-${opt.kind}`}
                      />
                      <span>
                        <strong>{opt.label}</strong>
                        <small>{suppressed ? "Suppressed in Temporary chat" : opt.hint}</small>
                      </span>
                    </label>
                  );
                })}
              </fieldset>
              <div className="research-actions">
                <button
                  type="submit"
                  className="primary-btn"
                  disabled={busy || !topic.trim()}
                  data-testid="research-generate-plan-btn"
                >
                  {busy ? "Planning…" : "Generate Plan"}
                </button>
              </div>
            </form>
          )}

          {phase === "plan" && plan && (
            <section className="research-plan" data-testid="research-plan-view">
              <div className="research-plan-meta">
                <strong data-testid="research-plan-topic">{plan.topic}</strong>
                <span className="pill-tag" data-testid="research-plan-sources">
                  {plan.sources.map(sourceLabel).join(" · ")}
                </span>
                <span className="pill-tag subtle">~{plan.estimated_tokens.toLocaleString()} est. tokens</span>
              </div>
              <p className="research-plan-hint">
                Edit the plan before spending time: toggle steps, rewrite titles and queries, remove or add steps.
              </p>
              <ol className="research-step-list">
                {plan.steps.map((step, idx) => (
                  <li
                    key={step.id}
                    className={`research-step ${step.enabled ? "" : "disabled"}`}
                    data-testid={`research-step-${idx}`}
                  >
                    <label className="research-step-toggle">
                      <input
                        type="checkbox"
                        checked={step.enabled}
                        onChange={(e) => updateStep(step.id, { enabled: e.target.checked })}
                        aria-label={`Enable step ${idx + 1}`}
                        data-testid={`research-step-toggle-${idx}`}
                      />
                    </label>
                    <div className="research-step-fields">
                      <input
                        type="text"
                        className="text-input research-step-title"
                        value={step.title}
                        onChange={(e) => updateStep(step.id, { title: e.target.value })}
                        aria-label={`Step ${idx + 1} title`}
                        data-testid={`research-step-title-${idx}`}
                      />
                      <input
                        type="text"
                        className="text-input research-step-query"
                        value={step.query}
                        onChange={(e) => updateStep(step.id, { query: e.target.value })}
                        aria-label={`Step ${idx + 1} query`}
                        placeholder="Search query"
                        data-testid={`research-step-query-${idx}`}
                      />
                    </div>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => removeStep(step.id)}
                      aria-label={`Remove step ${idx + 1}`}
                      data-testid={`research-step-remove-${idx}`}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ol>
              <div className="research-actions">
                <button type="button" className="subtle-btn" onClick={addStep} data-testid="research-add-step-btn">
                  + Add Step
                </button>
                <button
                  type="button"
                  className="subtle-btn"
                  onClick={() => setPhase("setup")}
                  data-testid="research-back-to-setup-btn"
                >
                  ← Edit topic &amp; sources
                </button>
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => void handleRun()}
                  disabled={busy || enabledStepCount === 0}
                  data-testid="research-run-btn"
                >
                  {busy ? "Researching…" : `Run Research (${enabledStepCount} step${enabledStepCount === 1 ? "" : "s"})`}
                </button>
              </div>
            </section>
          )}

          {phase === "report" && report && (
            <section className="research-report" data-testid="research-report-view">
              <div className="research-stats" data-testid="research-report-stats">
                <div className="research-stat">
                  <span>Steps run</span>
                  <strong data-testid="research-stat-steps">{report.sections.length}</strong>
                </div>
                <div className="research-stat">
                  <span>Sources scanned</span>
                  <strong data-testid="research-stat-sources">{report.sources_scanned}</strong>
                </div>
                <div className="research-stat">
                  <span>Citations</span>
                  <strong data-testid="research-stat-citations">{report.citations.length}</strong>
                </div>
                <div className="research-stat">
                  <span>Est. tokens</span>
                  <strong data-testid="research-stat-tokens">{report.token_estimate.toLocaleString()}</strong>
                </div>
              </div>

              <div className="research-actions">
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => onOpenInCanvas(`Deep Research: ${report.topic}`, report.markdown)}
                  data-testid="research-open-canvas-btn"
                >
                  Open in Artifact Canvas
                </button>
                <button type="button" className="subtle-btn" onClick={() => void handleCopy()} data-testid="research-copy-md-btn">
                  Copy Markdown
                </button>
                <button type="button" className="subtle-btn" onClick={handleDownload} data-testid="research-download-md-btn">
                  Download .md
                </button>
                <button
                  type="button"
                  className="subtle-btn"
                  onClick={() => setPhase("plan")}
                  data-testid="research-edit-plan-btn"
                >
                  ← Edit plan &amp; rerun
                </button>
              </div>

              <h3 className="rag-section-title">Findings by Step</h3>
              {report.sections.map((section, idx) => (
                <article key={section.step_id} className="research-report-section" data-testid={`research-section-${idx}`}>
                  <h4>
                    {idx + 1}. {section.heading}
                  </h4>
                  {section.findings.split("\n").map((line, li) => (
                    <p key={li} className="research-finding-line">
                      {splitCitationRefs(line).map((part, pi) =>
                        part.citationId && citationById.has(part.citationId) ? (
                          <button
                            key={pi}
                            type="button"
                            className={`research-citation-pill ${highlighted === part.citationId ? "active" : ""}`}
                            onClick={() => focusCitation(part.citationId!)}
                            aria-label={`Show source ${part.citationId}`}
                            data-testid={`research-cite-${part.citationId}`}
                          >
                            {part.text}
                          </button>
                        ) : (
                          <span key={pi}>{part.text}</span>
                        )
                      )}
                    </p>
                  ))}
                </article>
              ))}

              <h3 className="rag-section-title">Sources &amp; Citations</h3>
              {report.citations.length === 0 ? (
                <p className="usage-empty">No local passages matched this plan.</p>
              ) : (
                <div className="research-citation-list" data-testid="research-citation-list">
                  {report.citations.map((c) => (
                    <article
                      key={c.id}
                      ref={(el) => {
                        cardRefs.current[c.id] = el;
                      }}
                      className={`rag-hit-card research-citation-card ${highlighted === c.id ? "highlighted" : ""}`}
                      data-highlighted={highlighted === c.id ? "true" : "false"}
                      data-testid={`research-source-${c.id}`}
                    >
                      <div className="rag-hit-header">
                        <div>
                          <code className="rag-citation-tag">[{c.id}]</code> <strong>{c.source_label}</strong>{" "}
                          <span className="pill-tag subtle">{sourceLabel(c.source_kind)}</span>
                        </div>
                        <span className="pill-tag">score {c.score.toFixed(2)}</span>
                      </div>
                      <p className="rag-hit-snippet">{c.excerpt}</p>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
