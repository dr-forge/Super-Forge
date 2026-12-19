import React, { useEffect, useMemo, useState } from "react";
import { compareModels } from "../lib/api";
import {
  COMPARISON_MAX_MODELS,
  COMPARISON_MIN_MODELS,
  ModelComparisonCandidate,
  ModelComparisonReport,
  ModelRef,
  ReasoningEffortSetting,
} from "../types/domain";

interface ModelCompareDrawerProps {
  open: boolean;
  availableModels: ModelRef[];
  initialPrompt: string;
  reasoningEffort: ReasoningEffortSetting;
  persistentMode: boolean;
  planMode: boolean;
  onAdopt: (prompt: string, candidate: ModelComparisonCandidate) => void;
  onClose: () => void;
}

export const ModelCompareDrawer: React.FC<ModelCompareDrawerProps> = ({
  open,
  availableModels,
  initialPrompt,
  reasoningEffort,
  persistentMode,
  planMode,
  onAdopt,
  onClose,
}) => {
  const [selected, setSelected] = useState<string[]>([]);
  const [prompt, setPrompt] = useState(initialPrompt);
  const [report, setReport] = useState<ModelComparisonReport | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPrompt(initialPrompt);
    setReport(null);
    setError(null);
    setSelected(availableModels.slice(0, Math.min(3, availableModels.length)).map((m) => m.id));
    // Reset only when the drawer opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const names = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of availableModels) map.set(m.id, m.displayName);
    return map;
  }, [availableModels]);

  if (!open) return null;

  const toggleModel = (id: string) => {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((m) => m !== id);
      if (prev.length >= COMPARISON_MAX_MODELS) return prev;
      return [...prev, id];
    });
  };

  const canRun =
    !running &&
    prompt.trim().length > 0 &&
    selected.length >= COMPARISON_MIN_MODELS &&
    selected.length <= COMPARISON_MAX_MODELS;

  const handleCompare = async () => {
    if (!canRun) return;
    setRunning(true);
    setError(null);
    try {
      const res = await compareModels({
        prompt: prompt.trim(),
        model_ids: selected,
        reasoning_effort: reasoningEffort === "auto" ? undefined : reasoningEffort,
        persistent_mode: persistentMode,
        plan_mode: planMode,
      });
      setReport(res);
    } catch (err) {
      setReport(null);
      setError(err instanceof Error ? err.message : "Comparison failed");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div
      className="rewind-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Multi-Model Compare"
      data-testid="compare-drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="rewind-modal compare-modal">
        <div className="rewind-header">
          <div>
            <h3>Multi-Model Compare</h3>
            <p className="rewind-subtitle">
              Run the same prompt across {COMPARISON_MIN_MODELS}–{COMPARISON_MAX_MODELS} models side-by-side with latency and token telemetry.
            </p>
          </div>
          <div className="rewind-header-actions">
            <button
              type="button"
              className="ghost-btn"
              onClick={onClose}
              aria-label="Close multi-model compare"
              data-testid="close-compare-btn"
            >
              Close
            </button>
          </div>
        </div>

        <div className="compare-controls">
          <span className="compare-label">
            Models ({selected.length} selected · pick {COMPARISON_MIN_MODELS}–{COMPARISON_MAX_MODELS})
          </span>
          <div className="compare-model-chips" data-testid="compare-model-chips">
            {availableModels.map((m) => {
              const isSel = selected.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  className={"compare-model-chip" + (isSel ? " selected" : "")}
                  aria-pressed={isSel}
                  disabled={!isSel && selected.length >= COMPARISON_MAX_MODELS}
                  onClick={() => toggleModel(m.id)}
                  data-testid={"compare-model-" + m.id}
                >
                  {isSel ? "✓ " : ""}
                  {m.displayName}
                </button>
              );
            })}
            {availableModels.length < COMPARISON_MIN_MODELS && (
              <span className="compare-hint">Activate at least 2 chat models in Settings → Models.</span>
            )}
          </div>
          <textarea
            className="compare-prompt-input"
            rows={3}
            value={prompt}
            placeholder="Prompt to compare across models…"
            onChange={(e) => setPrompt(e.target.value)}
            data-testid="compare-prompt-input"
          />
          <div className="compare-actions">
            <button
              type="button"
              className="primary-sm-btn"
              disabled={!canRun}
              onClick={() => void handleCompare()}
              data-testid="run-compare-btn"
            >
              {running ? "Comparing…" : "Compare Side-by-Side"}
            </button>
            <span className="compare-hint">
              {reasoningEffort === "auto" ? "Effort: Auto (medium)" : "Effort: " + reasoningEffort}
              {persistentMode ? " · Persistent" : ""}
              {planMode ? " · Plan Mode" : ""}
            </span>
            {error && (
              <span className="compare-error" data-testid="compare-error">
                {error}
              </span>
            )}
          </div>
        </div>

        <div className="compare-body">
          {report ? (
            <div
              className="compare-grid"
              data-testid="compare-grid"
              style={{
                gridTemplateColumns:
                  "repeat(" + Math.max(1, report.candidates.length) + ", minmax(0, 1fr))",
              }}
            >
              {report.candidates.map((c) => {
                const fastest = report.fastest_model_id === c.model_id;
                const detailed = report.most_detailed_model_id === c.model_id;
                return (
                  <article
                    key={c.model_id}
                    className="compare-card"
                    data-testid={"compare-card-" + c.model_id}
                  >
                    <div className="compare-card-header">
                      <span className="compare-card-model">{names.get(c.model_id) ?? c.model_id}</span>
                      <span className="compare-badges">
                        {fastest && (
                          <span
                            className="compare-badge compare-badge-fastest"
                            data-testid="compare-badge-fastest"
                          >
                            ⚡ Fastest
                          </span>
                        )}
                        {detailed && (
                          <span
                            className="compare-badge compare-badge-detailed"
                            data-testid="compare-badge-detailed"
                          >
                            Most Detailed
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="compare-telemetry" data-testid="compare-telemetry">
                      <span>{c.latency_ms} ms</span>
                      <span>~{c.completion_tokens} tok</span>
                      <span>{c.tokens_per_sec.toFixed(1)} tok/s</span>
                    </div>
                    {c.error ? (
                      <p className="compare-error">{c.error}</p>
                    ) : (
                      <pre className="compare-card-content" data-testid="compare-card-content">
                        {c.content}
                      </pre>
                    )}
                    <button
                      type="button"
                      className="secondary-btn compare-adopt-btn"
                      disabled={Boolean(c.error)}
                      onClick={() => onAdopt(report.prompt, c)}
                      data-testid={"compare-adopt-" + c.model_id}
                    >
                      Adopt into chat
                    </button>
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="compare-hint" data-testid="compare-empty">
              Select models, enter a prompt, and run a side-by-side comparison.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
