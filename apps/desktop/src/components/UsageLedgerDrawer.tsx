import React, { useEffect, useState } from "react";
import {
  clearUsageLedger,
  exportUsageCsv,
  fetchUsageSummary,
  updateUsageBudget,
  updateUsageWorkflowCap,
} from "../lib/api";
import { UsageSource, UsageSummary } from "../types/domain";

interface UsageLedgerDrawerProps {
  open: boolean;
  activeSessionId: string;
  activeSessionTitle: string;
  onSummaryChange?: (summary: UsageSummary) => void;
  onClose: () => void;
}

const fmtUsd = (n: number) => (n === 0 ? "$0.00" : n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);
const fmtNum = (n: number) => n.toLocaleString();

const WORKFLOW_LABELS: Record<UsageSource, string> = {
  chat: "Chat",
  compare: "Compare & Cross-Model Review",
  sub_agent: "Sub-Agents",
  routine: "Scheduled Routines",
  deep_research: "Deep Research",
  audio_overview: "Audio Overview Studio",
};

const workflowLabel = (source: UsageSource) => WORKFLOW_LABELS[source] ?? source;

export const UsageLedgerDrawer: React.FC<UsageLedgerDrawerProps> = ({
  open,
  activeSessionId,
  activeSessionTitle,
  onSummaryChange,
  onClose,
}) => {
  const [scope, setScope] = useState<"session" | "workspace">("workspace");
  const [summary, setSummary] = useState<UsageSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [budgetInput, setBudgetInput] = useState("5.00");
  const [warnInput, setWarnInput] = useState("80");
  const [capWorkflow, setCapWorkflow] = useState<UsageSource>("sub_agent");
  const [capAmountInput, setCapAmountInput] = useState("1.00");

  const loadSummary = async (targetScope: "session" | "workspace" = scope) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchUsageSummary(targetScope === "session" ? activeSessionId : undefined);
      setSummary(data);
      setBudgetInput(data.daily_budget_usd.toFixed(2));
      setWarnInput(String(data.warn_at_percent));
      if (targetScope === "workspace") {
        onSummaryChange?.(data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load usage ledger");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setNotice(null);
    void loadSummary(scope);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, scope, activeSessionId]);

  if (!open) return null;

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const daily = Number(budgetInput);
    const warn = Math.round(Number(warnInput));
    if (!Number.isFinite(daily) || daily < 0) {
      setError("Daily budget must be a non-negative dollar amount.");
      return;
    }
    if (!Number.isFinite(warn) || warn < 0 || warn > 100) {
      setError("Warning threshold must be between 0 and 100%.");
      return;
    }
    setError(null);
    try {
      const updatedWorkspace = await updateUsageBudget(daily, warn);
      onSummaryChange?.(updatedWorkspace);
      const refreshed =
        scope === "session" ? await fetchUsageSummary(activeSessionId) : updatedWorkspace;
      setSummary(refreshed);
      setNotice(`Saved daily budget: ${fmtUsd(daily)} (warn at ${warn}%).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update budget");
    }
  };

  const handleSaveWorkflowCap = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = capAmountInput.trim();
    const capVal = trimmed === "" ? null : Number(trimmed);
    if (capVal !== null && (!Number.isFinite(capVal) || capVal < 0)) {
      setError("Workflow cap must be a non-negative dollar amount (or leave blank to clear).");
      return;
    }
    setError(null);
    try {
      const updatedWorkspace = await updateUsageWorkflowCap(capWorkflow, capVal);
      onSummaryChange?.(updatedWorkspace);
      const refreshed =
        scope === "session" ? await fetchUsageSummary(activeSessionId) : updatedWorkspace;
      setSummary(refreshed);
      setNotice(
        capVal === null
          ? `Cleared daily cap for ${workflowLabel(capWorkflow)}.`
          : `Set ${workflowLabel(capWorkflow)} daily cap to ${fmtUsd(capVal)}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update workflow cap");
    }
  };

  const handleClearWorkflowCap = async (source: UsageSource) => {
    setError(null);
    try {
      const updatedWorkspace = await updateUsageWorkflowCap(source, null);
      onSummaryChange?.(updatedWorkspace);
      const refreshed =
        scope === "session" ? await fetchUsageSummary(activeSessionId) : updatedWorkspace;
      setSummary(refreshed);
      setNotice(`Cleared daily cap for ${workflowLabel(source)}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clear workflow cap");
    }
  };

  const handleReset = async () => {
    setError(null);
    try {
      const cleared = await clearUsageLedger(scope === "session" ? activeSessionId : undefined);
      setSummary(cleared);
      const ws = scope === "workspace" ? cleared : await fetchUsageSummary();
      onSummaryChange?.(ws);
      setNotice(scope === "session" ? "Cleared usage for this chat." : "Cleared all workspace usage.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clear usage ledger");
    }
  };

  const triggerDownload = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    if (!summary) return;
    triggerDownload(
      `super-forge-usage-${scope}.json`,
      JSON.stringify(summary, null, 2),
      "application/json"
    );
    setNotice("Exported usage ledger as JSON.");
  };

  const handleExportCsv = async () => {
    try {
      const csv = await exportUsageCsv(scope === "session" ? activeSessionId : undefined);
      triggerDownload(`super-forge-usage-${scope}.csv`, csv, "text/csv;charset=utf-8");
      setNotice("Exported usage ledger as CSV.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to export CSV");
    }
  };

  const pctBar = summary ? Math.min(100, Math.max(0, summary.budget_used_percent)) : 0;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Usage & Cost Ledger"
      data-testid="usage-ledger-drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card usage-drawer-card">
        <div className="modal-header">
          <div>
            <h2>Usage &amp; Cost Ledger</h2>
            <p className="modal-subtitle">
              Transparent per-model token burn, cloud cost estimates, local $0 savings, and daily budget alerts.
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close Usage & Cost Ledger"
            data-testid="close-usage-ledger-btn"
          >
            ×
          </button>
        </div>

        <div className="usage-drawer-body">
          <div className="usage-scope-bar">
            <div className="artifact-mode-tabs" role="tablist" aria-label="Usage scope">
              <button
                type="button"
                role="tab"
                aria-selected={scope === "workspace"}
                className={`artifact-mode-tab ${scope === "workspace" ? "active" : ""}`}
                onClick={() => setScope("workspace")}
                data-testid="usage-scope-workspace"
              >
                All Workspace
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={scope === "session"}
                className={`artifact-mode-tab ${scope === "session" ? "active" : ""}`}
                onClick={() => setScope("session")}
                data-testid="usage-scope-session"
              >
                This Chat ({activeSessionTitle.slice(0, 22)})
              </button>
            </div>
            <div className="usage-export-actions">
              <button
                type="button"
                className="subtle-btn"
                onClick={handleExportJson}
                disabled={!summary}
                data-testid="usage-export-json-btn"
              >
                Export JSON
              </button>
              <button
                type="button"
                className="subtle-btn"
                onClick={() => void handleExportCsv()}
                disabled={!summary}
                data-testid="usage-export-csv-btn"
              >
                Export CSV
              </button>
              <button
                type="button"
                className="subtle-btn"
                onClick={() => void handleReset()}
                disabled={loading}
                data-testid="usage-reset-btn"
              >
                Reset
              </button>
            </div>
          </div>

          {error && (
            <div className="artifact-diff-error" role="alert" data-testid="usage-error">
              {error}
            </div>
          )}
          {notice && (
            <div className="artifact-diff-notice" data-testid="usage-notice">
              {notice}
            </div>
          )}

          {summary && (
            <>
              <div className="usage-kpi-grid">
                <div className="usage-kpi-card">
                  <span className="usage-kpi-label">Total Tokens</span>
                  <strong className="usage-kpi-value" data-testid="usage-total-tokens">
                    {fmtNum(summary.total_tokens)}
                  </strong>
                  <span className="usage-kpi-sub">
                    {fmtNum(summary.total_prompt_tokens)} in · {fmtNum(summary.total_completion_tokens)} out
                  </span>
                </div>
                <div className="usage-kpi-card">
                  <span className="usage-kpi-label">Estimated Cloud Spend</span>
                  <strong className="usage-kpi-value" data-testid="usage-total-cost">
                    {fmtUsd(summary.total_cost_usd)}
                  </strong>
                  <span className="usage-kpi-sub">
                    {summary.cloud_events} cloud · {summary.local_events} local turn{summary.local_events === 1 ? "" : "s"}
                  </span>
                </div>
                <div className="usage-kpi-card">
                  <span className="usage-kpi-label">Local Savings vs Cloud</span>
                  <strong className="usage-kpi-value usage-savings" data-testid="usage-local-savings">
                    {fmtUsd(summary.estimated_cloud_savings_usd)}
                  </strong>
                  <span className="usage-kpi-sub">On-device runs cost $0.00</span>
                </div>
                <div className="usage-kpi-card">
                  <span className="usage-kpi-label">Daily Budget Status</span>
                  <strong
                    className={`usage-kpi-value usage-status-${summary.budget_status}`}
                    data-testid="usage-budget-status"
                  >
                    {summary.budget_status.toUpperCase()} ({summary.budget_used_percent.toFixed(1)}%)
                  </strong>
                  <div className="usage-budget-track">
                    <div
                      className={`usage-budget-fill usage-fill-${summary.budget_status}`}
                      style={{ width: `${pctBar}%` }}
                    />
                  </div>
                </div>
              </div>

              <form className="usage-budget-form" onSubmit={handleSaveBudget}>
                <label className="usage-field">
                  <span>Daily Budget (USD)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={budgetInput}
                    onChange={(e) => setBudgetInput(e.target.value)}
                    data-testid="usage-daily-budget-input"
                  />
                </label>
                <label className="usage-field">
                  <span>Warn At (%)</span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={warnInput}
                    onChange={(e) => setWarnInput(e.target.value)}
                    data-testid="usage-warn-percent-input"
                  />
                </label>
                <button
                  type="submit"
                  className="primary-btn"
                  data-testid="usage-save-budget-btn"
                >
                  Save Budget
                </button>
              </form>

              <div className="usage-section">
                <h3>By Model</h3>
                {summary.by_model.length === 0 ? (
                  <p className="usage-empty">No model runs recorded in this scope yet.</p>
                ) : (
                  <div className="usage-table" data-testid="usage-model-breakdown">
                    {summary.by_model.map((row) => (
                      <div key={row.model_id} className="usage-row">
                        <div className="usage-row-main">
                          <strong>{row.model_id}</strong>
                          <span className={`usage-origin-pill ${row.is_local ? "local" : "cloud"}`}>
                            {row.is_local ? "Local $0" : "Cloud"}
                          </span>
                        </div>
                        <div className="usage-row-metrics">
                          <span>{row.requests} req</span>
                          <span>{fmtNum(row.total_tokens)} tok</span>
                          <span>{fmtUsd(row.cost_usd)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="usage-section">
                <h3>By Workflow</h3>
                <p className="usage-section-hint">
                  How each workflow draws on the shared usage allowance—with optional per-workflow daily caps so one heavy workflow cannot exhaust your entire budget.
                </p>
                <form className="usage-budget-form usage-workflow-cap-form" onSubmit={handleSaveWorkflowCap}>
                  <label className="usage-field">
                    <span>Workflow Cap Target</span>
                    <select
                      value={capWorkflow}
                      onChange={(e) => setCapWorkflow(e.target.value as UsageSource)}
                      data-testid="usage-cap-workflow-select"
                    >
                      {(Object.keys(WORKFLOW_LABELS) as UsageSource[]).map((src) => (
                        <option key={src} value={src}>
                          {WORKFLOW_LABELS[src]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="usage-field">
                    <span>Per-Workflow Cap (USD)</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="e.g. 1.00"
                      value={capAmountInput}
                      onChange={(e) => setCapAmountInput(e.target.value)}
                      data-testid="usage-cap-amount-input"
                    />
                  </label>
                  <button
                    type="submit"
                    className="subtle-btn"
                    data-testid="usage-save-workflow-cap-btn"
                  >
                    Set Cap
                  </button>
                  {summary.workflow_caps_usd && summary.workflow_caps_usd[capWorkflow] !== undefined && (
                    <button
                      type="button"
                      className="subtle-btn"
                      onClick={() => void handleClearWorkflowCap(capWorkflow)}
                      data-testid="usage-clear-workflow-cap-btn"
                    >
                      Clear Cap
                    </button>
                  )}
                </form>
                {summary.by_source.length === 0 ? (
                  <p className="usage-empty" data-testid="usage-workflow-empty">
                    No workflow usage recorded in this scope yet.
                  </p>
                ) : (
                  <div className="usage-table" data-testid="usage-workflow-breakdown">
                    {summary.by_source.map((row) => {
                      const share =
                        summary.total_tokens > 0
                          ? Math.round((row.total_tokens / summary.total_tokens) * 1000) / 10
                          : 0;
                      const local = row.local_requests ?? 0;
                      const cloud = row.cloud_requests ?? 0;
                      return (
                        <div key={row.source} className="usage-row usage-workflow-row" data-testid={`usage-workflow-${row.source}`}>
                          <div className="usage-row-main usage-workflow-main">
                            <strong>{workflowLabel(row.source)}</strong>
                            <span className="usage-workflow-share">
                              {share}% of tokens · {(row.budget_share_percent ?? 0).toFixed(1)}% of daily budget
                            </span>
                            {row.cap_usd != null && (
                              <span
                                className={`usage-origin-pill usage-status-${row.cap_status ?? "healthy"}`}
                                data-testid={`usage-workflow-cap-${row.source}`}
                              >
                                Cap {fmtUsd(row.cap_usd)} ({(row.cap_used_percent ?? 0).toFixed(1)}% · {(row.cap_status ?? "healthy").toUpperCase()})
                              </span>
                            )}
                            <div className="usage-budget-track usage-workflow-track" aria-hidden="true">
                              <div className="usage-budget-fill" style={{ width: `${Math.min(100, share)}%` }} />
                            </div>
                          </div>
                          <div className="usage-row-metrics">
                            <span>{row.requests} call{row.requests === 1 ? "" : "s"}</span>
                            <span>{fmtNum(row.total_tokens)} tok</span>
                            <span className="usage-origin-pill local">{local} local $0</span>
                            <span className={`usage-origin-pill ${cloud > 0 ? "cloud" : ""}`}>{cloud} cloud</span>
                            <span>{fmtUsd(row.cost_usd)}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {summary.recent_events.length > 0 && (
                <div className="usage-section">
                  <h3>Recent Turns ({summary.recent_events.length})</h3>
                  <div className="usage-table" data-testid="usage-recent-events">
                    {summary.recent_events.slice(0, 8).map((ev) => (
                      <div key={ev.id} className="usage-row">
                        <div className="usage-row-main">
                          <span>{ev.model_id}</span>
                          <span className="effort-tag">{ev.source}</span>
                        </div>
                        <div className="usage-row-metrics">
                          <span>{fmtNum(ev.prompt_tokens + ev.completion_tokens)} tok</span>
                          <span>{ev.latency_ms} ms</span>
                          <span>{fmtUsd(ev.estimated_cost_usd)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
