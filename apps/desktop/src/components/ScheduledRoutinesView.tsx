import { useState } from "react";
import {
  ModelRef,
  ProjectItem,
  RoutineArtifact,
  RoutineCadence,
  RoutineSafetyPolicy,
  ScheduledRoutine,
} from "../types/domain";

interface ScheduledRoutinesViewProps {
  routines: ScheduledRoutine[];
  projects: ProjectItem[];
  availableModels: ModelRef[];
  runningId: string | null;
  errorMsg: string | null;
  onCreateRoutine: (input: {
    name: string;
    prompt: string;
    project_path: string;
    cadence: RoutineCadence;
    model_slot: string;
    safety_policy: RoutineSafetyPolicy;
  }) => Promise<void>;
  onToggleRoutine: (id: string) => Promise<void>;
  onRunRoutine: (id: string) => Promise<void>;
  onDeleteRoutine: (id: string) => Promise<void>;
  onOpenArtifact: (artifact: RoutineArtifact) => void;
}

const CADENCE_LABELS: Record<RoutineCadence, string> = {
  manual: "Manual",
  hourly: "Hourly",
  daily: "Daily",
  weekly: "Weekly",
  on_repo_change: "On Repo Change",
};

const POLICY_LABELS: Record<RoutineSafetyPolicy, string> = {
  read_only_only: "Read-Only Only",
  decision_model_reviewed: "Decision Model Reviewed",
  require_manual_approval: "Manual Approval",
};

export function ScheduledRoutinesView({
  routines,
  projects,
  availableModels,
  runningId,
  errorMsg,
  onCreateRoutine,
  onToggleRoutine,
  onRunRoutine,
  onDeleteRoutine,
  onOpenArtifact,
}: ScheduledRoutinesViewProps) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [projectPath, setProjectPath] = useState(
    projects[0]?.path || "/workspace/super-forge"
  );
  const [cadence, setCadence] = useState<RoutineCadence>("daily");
  const [modelSlot, setModelSlot] = useState("auto_delegate");
  const [safetyPolicy, setSafetyPolicy] = useState<RoutineSafetyPolicy>(
    "decision_model_reviewed"
  );
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !prompt.trim()) return;
    setSubmitting(true);
    try {
      await onCreateRoutine({
        name: name.trim(),
        prompt: prompt.trim(),
        project_path: projectPath,
        cadence,
        model_slot: modelSlot,
        safety_policy: safetyPolicy,
      });
      setName("");
      setPrompt("");
      setCreating(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="workspace-view" data-testid="scheduled-view">
      <header className="workspace-view-header">
        <div>
          <h2 className="workspace-view-title">Scheduled Routines</h2>
          <p className="workspace-view-sub">
            Local-first autonomous tasks guarded by Decision Model safety review — no cloud usage caps.
          </p>
        </div>
        <button
          type="button"
          className="primary-btn"
          onClick={() => setCreating((v) => !v)}
          data-testid="new-routine-btn"
        >
          {creating ? "Cancel" : "+ New routine"}
        </button>
      </header>

      {errorMsg && (
        <div className="gating-banner" role="alert" data-testid="routine-error-banner">
          {errorMsg}
        </div>
      )}

      {creating && (
        <form
          className="routine-form"
          onSubmit={handleSubmit}
          data-testid="routine-create-form"
        >
          <div className="routine-form-grid">
            <label className="form-field">
              <span>Routine name</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Nightly Rust Test & Coverage Audit"
                required
                data-testid="routine-name-input"
              />
            </label>

            <label className="form-field">
              <span>Project workspace</span>
              <select
                value={projectPath}
                onChange={(e) => setProjectPath(e.target.value)}
                data-testid="routine-project-select"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.path}>
                    {p.name} ({p.path})
                  </option>
                ))}
              </select>
            </label>

            <label className="form-field">
              <span>Cadence</span>
              <select
                value={cadence}
                onChange={(e) => setCadence(e.target.value as RoutineCadence)}
                data-testid="routine-cadence-select"
              >
                <option value="manual">Manual</option>
                <option value="hourly">Hourly</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="on_repo_change">On Repo Change</option>
              </select>
            </label>

            <label className="form-field">
              <span>Model slot</span>
              <select
                value={modelSlot}
                onChange={(e) => setModelSlot(e.target.value)}
                data-testid="routine-model-select"
              >
                <option value="auto_delegate">Auto-Delegate (Decision Model)</option>
                {availableModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName}
                  </option>
                ))}
              </select>
            </label>

            <label className="form-field">
              <span>Safety policy</span>
              <select
                value={safetyPolicy}
                onChange={(e) => setSafetyPolicy(e.target.value as RoutineSafetyPolicy)}
                data-testid="routine-safety-select"
              >
                <option value="decision_model_reviewed">Decision Model Reviewed</option>
                <option value="read_only_only">Read-Only Only</option>
                <option value="require_manual_approval">Require Manual Approval</option>
              </select>
            </label>
          </div>

          <label className="form-field">
            <span>Task prompt</span>
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe what the routine should inspect, verify, or generate..."
              required
              data-testid="routine-prompt-input"
            />
          </label>

          <div className="routine-form-actions">
            <button
              type="submit"
              className="primary-btn"
              disabled={submitting || !name.trim() || !prompt.trim()}
              data-testid="save-routine-btn"
            >
              {submitting ? "Creating..." : "Create routine"}
            </button>
          </div>
        </form>
      )}

      <div className="routine-list" data-testid="routine-list">
        {routines.map((r) => (
          <article key={r.id} className="routine-card" data-testid={`routine-card-${r.id}`}>
            <div className="routine-card-top">
              <div className="routine-card-title-row">
                <button
                  type="button"
                  role="switch"
                  aria-checked={r.enabled}
                  className={`toggle-switch ${r.enabled ? "on" : ""}`}
                  onClick={() => onToggleRoutine(r.id)}
                  title={r.enabled ? "Pause routine" : "Enable routine"}
                  data-testid={`routine-toggle-${r.id}`}
                />
                <h3>{r.name}</h3>
                <span className="pill-tag">{CADENCE_LABELS[r.cadence]}</span>
                <span className="pill-tag subtle">{POLICY_LABELS[r.safety_policy]}</span>
              </div>

              <div className="routine-card-actions">
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => onRunRoutine(r.id)}
                  disabled={runningId === r.id}
                  data-testid={`routine-run-${r.id}`}
                >
                  {runningId === r.id ? "Running..." : "Run now"}
                </button>
                <button
                  type="button"
                  className="ghost-btn danger"
                  onClick={() => onDeleteRoutine(r.id)}
                  aria-label={`Delete ${r.name}`}
                  data-testid={`routine-delete-${r.id}`}
                >
                  Delete
                </button>
              </div>
            </div>

            <p className="routine-prompt">{r.prompt}</p>
            <div className="routine-meta">
              <span>Workspace: {r.project_path}</span>
              <span>Model: {r.model_slot === "auto_delegate" ? "Auto-Delegate" : r.model_slot}</span>
              <span>Runs: {r.run_history.length}</span>
            </div>

            {r.run_history.length > 0 && (
              <div className="routine-runs" data-testid={`routine-runs-${r.id}`}>
                {r.run_history.slice(0, 3).map((run) => (
                  <div key={run.id} className="routine-run-row">
                    <span
                      className={`run-status-pill ${run.status}`}
                      data-testid="routine-run-status"
                    >
                      {run.status === "succeeded"
                        ? "Succeeded"
                        : run.status === "blocked_by_safety"
                        ? "Blocked by safety"
                        : "Failed"}
                    </span>
                    <span className="run-summary">{run.summary}</span>
                    <span className="run-verdict">{run.safety_verdict}</span>
                    {run.artifact && (
                      <button
                        type="button"
                        className="text-link-btn"
                        onClick={() => onOpenArtifact(run.artifact!)}
                        data-testid="routine-open-artifact-btn"
                      >
                        Open Artifact
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
