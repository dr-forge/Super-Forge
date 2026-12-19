import { useCallback, useEffect, useState } from "react";
import {
  createHook,
  deleteHook,
  evaluateHooks,
  exportHooksJson,
  listHooks,
  updateHook,
} from "../lib/api";
import {
  HookAction,
  HookAuditFinding,
  HookDefinition,
  HookEvaluationResult,
  HookEvent,
  HookExport,
  HookFailMode,
  HookMatchKind,
} from "../types/domain";

interface HooksDrawerProps {
  open: boolean;
  onClose: () => void;
}

const EVENT_OPTIONS: { value: HookEvent; label: string }[] = [
  { value: "pre_command", label: "PreCommand" },
  { value: "post_command", label: "PostCommand" },
  { value: "pre_send", label: "PreSend" },
  { value: "on_artifact", label: "OnArtifact" },
  { value: "on_stop", label: "OnStop" },
];

const ACTION_OPTIONS: { value: HookAction; label: string }[] = [
  { value: "deny", label: "Deny" },
  { value: "require_approval", label: "Require Approval" },
  { value: "warn", label: "Warn" },
  { value: "log", label: "Log" },
];

const MATCH_OPTIONS: { value: HookMatchKind; label: string }[] = [
  { value: "contains", label: "Contains" },
  { value: "prefix", label: "Prefix" },
  { value: "glob", label: "Glob (*)" },
];

export function HooksDrawer({ open, onClose }: HooksDrawerProps) {
  const [hooks, setHooks] = useState<HookDefinition[]>([]);
  const [findings, setFindings] = useState<HookAuditFinding[]>([]);
  const [filterEvent, setFilterEvent] = useState<HookEvent | "all">("all");
  const [error, setError] = useState<string | null>(null);

  // Create form
  const [name, setName] = useState("");
  const [event, setEvent] = useState<HookEvent>("pre_command");
  const [matchKind, setMatchKind] = useState<HookMatchKind>("contains");
  const [pattern, setPattern] = useState("");
  const [action, setAction] = useState<HookAction>("deny");
  const [failMode, setFailMode] = useState<HookFailMode>("fail_closed");
  const [message, setMessage] = useState("");

  // Dry-run simulator
  const [simEvent, setSimEvent] = useState<HookEvent>("pre_command");
  const [simPayload, setSimPayload] = useState("rm -rf /tmp/build");
  const [simResult, setSimResult] = useState<HookEvaluationResult | null>(null);

  // Export state
  const [exportInfo, setExportInfo] = useState<HookExport | null>(null);
  const [copied, setCopied] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const res = await listHooks();
      setHooks(res.hooks);
      setFindings(res.audit_findings);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load hooks");
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void refresh();
    setSimResult(null);
    setExportInfo(null);
    setCopied(false);
  }, [open, refresh]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const visibleHooks =
    filterEvent === "all" ? hooks : hooks.filter((h) => h.event === filterEvent);

  const handleCreate = async () => {
    setError(null);
    try {
      await createHook({
        name,
        event,
        match_kind: matchKind,
        pattern,
        action,
        fail_mode: failMode,
        enabled: true,
        message,
      });
      setName("");
      setPattern("");
      setMessage("");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create hook");
    }
  };

  const handleToggleEnabled = async (hook: HookDefinition) => {
    try {
      await updateHook(hook.id, { enabled: !hook.enabled });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update hook");
    }
  };

  const handleToggleFailMode = async (hook: HookDefinition) => {
    try {
      const next: HookFailMode =
        hook.fail_mode === "fail_closed" ? "fail_open" : "fail_closed";
      await updateHook(hook.id, { fail_mode: next });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update fail mode");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteHook(id);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete hook");
    }
  };

  const handleDryRun = async () => {
    setError(null);
    try {
      const res = await evaluateHooks({ event: simEvent, payload: simPayload });
      setSimResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Dry-run failed");
    }
  };

  const handleExport = async () => {
    try {
      const exp = await exportHooksJson();
      setExportInfo(exp);
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(exp.content).catch(() => {});
        setCopied(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed");
    }
  };

  return (
    <div
      className="rewind-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Lifecycle Hooks & Guardrails"
      data-testid="hooks-drawer"
      onClick={onClose}
    >
      <div
        className="rewind-modal compare-modal"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 820, maxHeight: "88vh", overflowY: "auto" }}
      >
        <div className="rewind-header">
          <div>
            <h2 style={{ margin: 0 }}>Lifecycle Hooks &amp; Fail-Closed Guardrails</h2>
            <p className="muted" style={{ margin: "4px 0 0", fontSize: 12 }}>
              Deterministic lifecycle rules that run every time — defaulting to fail-closed with live
              security auditing and dry-run simulation.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close hooks">
            ✕
          </button>
        </div>

        {error && (
          <div className="compare-error" data-testid="hooks-error">
            {error}
          </div>
        )}

        {/* Security Audit Banner */}
        <div
          data-testid="hooks-audit-banner"
          style={{
            padding: "10px 12px",
            borderRadius: 8,
            marginBottom: 12,
            border: "1px solid var(--border-subtle)",
            background: findings.length > 0 ? "rgba(239, 68, 68, 0.1)" : "rgba(16, 185, 129, 0.08)",
          }}
        >
          <div style={{ fontWeight: 600, fontSize: 13 }}>
            {findings.length === 0
              ? "Security Audit: All enabled hooks are fail-closed and clean (0 findings)"
              : `Security Audit: ${findings.length} finding${findings.length === 1 ? "" : "s"} detected`}
          </div>
          {findings.map((f, idx) => (
            <div
              key={`${f.hook_id}-${f.code}-${idx}`}
              data-testid={`hook-audit-finding-${f.code}`}
              style={{ fontSize: 12, marginTop: 4 }}
            >
              <strong>[{f.severity.toUpperCase()} · {f.code}]</strong> {f.hook_name}: {f.detail}
            </div>
          ))}
        </div>

        {/* Filter bar + Export */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
            marginBottom: 12,
          }}
        >
          <div className="rewind-scope-bar">
            <button
              type="button"
              className={"rewind-scope-btn " + (filterEvent === "all" ? "active" : "")}
              onClick={() => setFilterEvent("all")}
              data-testid="hooks-filter-all"
            >
              All ({hooks.length})
            </button>
            {EVENT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={"rewind-scope-btn " + (filterEvent === opt.value ? "active" : "")}
                onClick={() => setFilterEvent(opt.value)}
                data-testid={`hooks-filter-${opt.value}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="secondary-btn"
            onClick={handleExport}
            data-testid="hooks-export-btn"
          >
            {copied ? "Copied hooks.json" : "Export hooks.json"}
          </button>
        </div>

        {exportInfo && (
          <div
            data-testid="hooks-export-summary"
            style={{ fontSize: 12, marginBottom: 10, opacity: 0.85 }}
          >
            Exported <code>{exportInfo.filename}</code> · {exportInfo.hook_count} hooks (
            {exportInfo.enabled_count} enabled) · {exportInfo.byte_size} bytes
          </div>
        )}

        {/* Active Hooks List */}
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
          {visibleHooks.map((h) => (
            <div
              key={h.id}
              data-testid={`hook-card-${h.id}`}
              style={{
                padding: "10px 12px",
                borderRadius: 8,
                border: "1px solid var(--border-subtle)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: 12,
                opacity: h.enabled ? 1 : 0.55,
              }}
            >
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <strong>{h.name}</strong>
                  <span className="pill-badge">{h.event}</span>
                  <span className="pill-badge">{h.action}</span>
                  <span className="pill-badge" data-testid={`hook-failmode-${h.id}`}>
                    {h.fail_mode}
                  </span>
                </div>
                <div style={{ fontSize: 12, marginTop: 4 }}>
                  Match ({h.match_kind}): <code>{h.pattern}</code>
                </div>
                <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                  {h.message}
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => handleToggleFailMode(h)}
                  data-testid={`hook-toggle-failmode-${h.id}`}
                >
                  {h.fail_mode === "fail_closed" ? "Set FailOpen" : "Set FailClosed"}
                </button>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => handleToggleEnabled(h)}
                  data-testid={`hook-toggle-enabled-${h.id}`}
                >
                  {h.enabled ? "Disable" : "Enable"}
                </button>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => handleDelete(h.id)}
                  data-testid={`hook-delete-${h.id}`}
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Dry-Run Simulator */}
        <div
          style={{
            padding: 12,
            borderRadius: 8,
            border: "1px solid var(--border-subtle)",
            marginBottom: 16,
          }}
        >
          <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>
            Dry-Run Hook Simulator
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <select
              className="context-select"
              value={simEvent}
              onChange={(e) => setSimEvent(e.target.value as HookEvent)}
              data-testid="hooks-sim-event"
            >
              {EVENT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              className="compare-prompt-input"
              style={{ flex: 1, minWidth: 220 }}
              value={simPayload}
              onChange={(e) => setSimPayload(e.target.value)}
              placeholder="Command or prompt payload to test"
              data-testid="hooks-sim-payload"
            />
            <button
              type="button"
              className="primary-btn"
              onClick={handleDryRun}
              data-testid="hooks-sim-run-btn"
            >
              Run Dry-Run
            </button>
          </div>
          {simResult && (
            <div data-testid="hooks-sim-result" style={{ marginTop: 8, fontSize: 12 }}>
              Decision:{" "}
              <strong data-testid="hooks-sim-decision">{simResult.decision.toUpperCase()}</strong>{" "}
              ({simResult.matched_hooks.length} matched / {simResult.evaluated_count} evaluated)
              {simResult.matched_hooks.map((m) => (
                <div key={m.hook_id} style={{ marginTop: 4 }}>
                  • <strong>{m.hook_name}</strong> ({m.action}, {m.fail_mode}): {m.message}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Create New Hook Form */}
        <div
          style={{
            padding: 12,
            borderRadius: 8,
            border: "1px solid var(--border-subtle)",
          }}
        >
          <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>Add Lifecycle Hook</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <input
              type="text"
              className="compare-prompt-input"
              placeholder="Hook name (e.g. Block prod deploy)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              data-testid="hooks-create-name"
            />
            <input
              type="text"
              className="compare-prompt-input"
              placeholder="Match pattern (e.g. deploy-prod.sh)"
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
              data-testid="hooks-create-pattern"
            />
            <select
              className="context-select"
              value={event}
              onChange={(e) => setEvent(e.target.value as HookEvent)}
              data-testid="hooks-create-event"
            >
              {EVENT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              className="context-select"
              value={matchKind}
              onChange={(e) => setMatchKind(e.target.value as HookMatchKind)}
              data-testid="hooks-create-match-kind"
            >
              {MATCH_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              className="context-select"
              value={action}
              onChange={(e) => setAction(e.target.value as HookAction)}
              data-testid="hooks-create-action"
            >
              {ACTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              className="context-select"
              value={failMode}
              onChange={(e) => setFailMode(e.target.value as HookFailMode)}
              data-testid="hooks-create-failmode"
            >
              <option value="fail_closed">Fail-Closed (Recommended)</option>
              <option value="fail_open">Fail-Open (Audited)</option>
            </select>
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <input
              type="text"
              className="compare-prompt-input"
              style={{ flex: 1 }}
              placeholder="Notice message when triggered"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              data-testid="hooks-create-message"
            />
            <button
              type="button"
              className="primary-btn"
              onClick={handleCreate}
              data-testid="hooks-create-submit"
            >
              Create Hook
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
