import { useEffect, useState } from "react";
import {
  SubAgentBatchReport,
  SubAgentRole,
  SubAgentTask,
} from "../types/domain";
import { planSubAgents, runSubAgents } from "../lib/api";

const ALL_ROLES: { id: SubAgentRole; label: string; desc: string }[] = [
  { id: "explorer", label: "Explorer", desc: "Read-only codebase map" },
  { id: "reviewer", label: "Reviewer", desc: "Read-only risk & invariant audit" },
  { id: "implementer", label: "Implementer", desc: "Minimal patch proposal" },
  { id: "tester", label: "Tester", desc: "Unit & E2E verification plan" },
];

interface SubAgentsDrawerProps {
  open: boolean;
  projectName: string;
  defaultGoal?: string;
  onRunningChange?: (running: boolean) => void;
  onInsertSynthesis: (report: SubAgentBatchReport) => void;
  onOpenArtifact: (title: string, code: string) => void;
  onClose: () => void;
}

export function SubAgentsDrawer({
  open,
  projectName,
  defaultGoal = "",
  onRunningChange,
  onInsertSynthesis,
  onOpenArtifact,
  onClose,
}: SubAgentsDrawerProps) {
  const [goal, setGoal] = useState(defaultGoal);
  const [selectedRoles, setSelectedRoles] = useState<SubAgentRole[]>([
    "explorer",
    "reviewer",
    "tester",
  ]);
  const [tasks, setTasks] = useState<SubAgentTask[]>([]);
  const [report, setReport] = useState<SubAgentBatchReport | null>(null);
  const [planning, setPlanning] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedSynthesis, setCopiedSynthesis] = useState(false);

  useEffect(() => {
    if (open && defaultGoal && !goal.trim()) {
      setGoal(defaultGoal);
    }
  }, [open, defaultGoal, goal]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const toggleRole = (role: SubAgentRole) => {
    setSelectedRoles((prev) => {
      if (prev.includes(role)) {
        return prev.length > 1 ? prev.filter((r) => r !== role) : prev;
      }
      return [...prev, role];
    });
  };

  const handlePlan = async () => {
    const cleanGoal = goal.trim() || "Audit workspace modules and verify tests";
    setPlanning(true);
    setError(null);
    try {
      const planned = await planSubAgents({
        goal: cleanGoal,
        project_name: projectName,
        roles: selectedRoles,
      });
      setTasks(planned);
      setReport(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to plan sub-agents");
    } finally {
      setPlanning(false);
    }
  };

  const handleRun = async () => {
    const cleanGoal = goal.trim() || "Audit workspace modules and verify tests";
    setRunning(true);
    onRunningChange?.(true);
    setError(null);
    try {
      const res = await runSubAgents({
        goal: cleanGoal,
        project_name: projectName,
        roles: selectedRoles,
        tasks: tasks.length > 0 ? tasks : undefined,
      });
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run sub-agents");
    } finally {
      setRunning(false);
      onRunningChange?.(false);
    }
  };

  const updateTaskPrompt = (idx: number, nextPrompt: string) => {
    setTasks((prev) =>
      prev.map((t, i) => (i === idx ? { ...t, prompt: nextPrompt } : t))
    );
  };

  return (
    <div
      className="rewind-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Parallel Sub-Agents"
      data-testid="subagents-drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="rewind-modal subagents-modal">
        <div className="rewind-header">
          <div>
            <h3>Parallel Sub-Agents</h3>
            <p className="rewind-subtitle">
              Dispatch role-scoped local agents in parallel for <strong>{projectName}</strong> with per-agent token accounting &amp; safety isolation.
            </p>
          </div>
          <div className="rewind-header-actions">
            <button
              type="button"
              className="ghost-btn"
              onClick={onClose}
              aria-label="Close parallel sub-agents"
            >
              Close
            </button>
          </div>
        </div>

        <div className="subagents-form">
          <label className="subagents-label" htmlFor="subagents-goal">
            Shared Goal
          </label>
          <input
            id="subagents-goal"
            type="text"
            className="subagents-goal-input"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="e.g., Audit SSE streaming parser and add regression tests"
            data-testid="subagents-goal-input"
          />

          <div className="subagents-roles" role="group" aria-label="Sub-agent roles">
            {ALL_ROLES.map((r) => {
              const active = selectedRoles.includes(r.id);
              return (
                <button
                  key={r.id}
                  type="button"
                  className={`subagent-role-pill ${active ? "active" : ""}`}
                  onClick={() => toggleRole(r.id)}
                  title={r.desc}
                  data-testid={`subagent-role-${r.id}`}
                >
                  <span>{r.label}</span>
                  <span className="subagent-role-tag">
                    {r.id === "explorer" || r.id === "reviewer" ? "RO" : "RW"}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="subagents-actions">
            <button
              type="button"
              className="secondary-btn"
              onClick={handlePlan}
              disabled={planning || running}
              data-testid="subagents-plan-btn"
            >
              {planning ? "Planning..." : "Plan Sub-Tasks"}
            </button>
            <button
              type="button"
              className="primary-btn"
              onClick={handleRun}
              disabled={running || planning}
              data-testid="subagents-run-btn"
            >
              {running
                ? "Running in Parallel..."
                : `Dispatch ${tasks.length > 0 ? tasks.length : selectedRoles.length} Parallel Sub-Agents`}
            </button>
          </div>
        </div>

        {error && (
          <div className="subagents-error" role="alert">
            {error}
          </div>
        )}

        {tasks.length > 0 && (
          <div className="subagents-task-list" data-testid="subagents-task-list">
            <div className="subagents-section-title">
              Planned Sub-Tasks ({tasks.length}) — edit prompts before dispatch
            </div>
            {tasks.map((t, idx) => (
              <div key={t.id} className="subagent-task-card">
                <div className="subagent-task-head">
                  <span className="subagent-badge role">{t.role}</span>
                  <span className="subagent-task-title">{t.title}</span>
                  <span className="subagent-badge policy">
                    {t.read_only ? "Read-Only" : "Decision Guarded"}
                  </span>
                </div>
                {t.workspace_scope && (
                  <div className="subagent-scope-pill" data-testid={`subagent-task-scope-${idx}`}>
                    {t.workspace_scope}
                  </div>
                )}
                <textarea
                  className="subagent-task-prompt"
                  rows={2}
                  value={t.prompt}
                  onChange={(e) => updateTaskPrompt(idx, e.target.value)}
                  data-testid={`subagent-task-prompt-${idx}`}
                />
              </div>
            ))}
          </div>
        )}

        {report && (
          <div className="subagents-report" data-testid="subagents-report">
            <div className="subagents-batch-summary" data-testid="subagents-batch-summary">
              <span>
                <strong>{report.completed_count}</strong> completed
              </span>
              <span>·</span>
              <span>
                <strong>{report.blocked_count}</strong> blocked
              </span>
              <span>·</span>
              <span>
                <strong>{report.total_tokens}</strong> total tokens ({report.total_prompt_tokens} in / {report.total_completion_tokens} out)
              </span>
            </div>

            <div className="subagents-results-list">
              {report.results.map((res) => (
                <div
                  key={res.task_id}
                  className={`subagent-result-card status-${res.status}`}
                  data-testid={`subagent-result-${res.task_id}`}
                >
                  <div className="subagent-result-head">
                    <span className={`subagent-status-pill ${res.status}`}>
                      {res.status}
                    </span>
                    <span className="subagent-result-role">{res.role}</span>
                    <span className="subagent-result-title">{res.title}</span>
                    <span className="subagent-result-metrics">
                      {res.model_used} · {res.total_tokens} tok · {res.duration_ms}ms
                    </span>
                  </div>
                  <div className="subagent-result-summary">{res.summary}</div>
                  <div className="subagent-result-safety">
                    Safety: {res.safety_verdict}
                    {res.workspace_scope ? ` · ${res.workspace_scope}` : ""}
                  </div>
                  <pre className="subagent-result-output">{res.output_markdown}</pre>
                </div>
              ))}
            </div>

            <div className="subagents-report-actions">
              <button
                type="button"
                className="secondary-btn"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(report.synthesis_markdown);
                  } catch {
                    // Clipboard unavailable in headless browser
                  }
                  setCopiedSynthesis(true);
                  setTimeout(() => setCopiedSynthesis(false), 1500);
                }}
                data-testid="subagents-copy-synthesis-btn"
              >
                {copiedSynthesis ? "Copied Synthesis" : "Copy Synthesis"}
              </button>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => {
                  onOpenArtifact(
                    `Sub-Agent Report: ${report.project_name}`,
                    report.synthesis_markdown
                  );
                  onClose();
                }}
                data-testid="subagents-open-artifact-btn"
              >
                Open as Artifact
              </button>
              <button
                type="button"
                className="primary-btn"
                onClick={() => {
                  onInsertSynthesis(report);
                  onClose();
                }}
                data-testid="subagents-insert-chat-btn"
              >
                Insert Synthesis into Chat
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
