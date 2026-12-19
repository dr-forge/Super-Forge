//! Deterministic lifecycle hooks & fail-closed guardrail evaluation (/hooks).
//!
//! Inspired by Claude Code lifecycle hooks and hardened against fail-open guard
//! patterns highlighted in recent AI coding-agent hook audits (Dec 2026).

use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

pub const MAX_HOOK_NAME_CHARS: usize = 80;
pub const MAX_HOOK_PATTERN_CHARS: usize = 240;
pub const MAX_HOOK_MESSAGE_CHARS: usize = 280;
pub const MAX_HOOKS: usize = 64;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HookEvent {
    PreCommand,
    PostCommand,
    PreSend,
    OnArtifact,
    OnStop,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HookAction {
    Deny,
    RequireApproval,
    Warn,
    Log,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum HookFailMode {
    #[default]
    FailClosed,
    FailOpen,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum HookMatchKind {
    #[default]
    Contains,
    Prefix,
    Glob,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HookDefinition {
    pub id: String,
    pub name: String,
    pub event: HookEvent,
    pub match_kind: HookMatchKind,
    pub pattern: String,
    pub action: HookAction,
    pub fail_mode: HookFailMode,
    pub enabled: bool,
    pub description: String,
    pub message: String,
    pub built_in: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CreateHookInput {
    pub name: String,
    pub event: HookEvent,
    #[serde(default)]
    pub match_kind: HookMatchKind,
    pub pattern: String,
    pub action: HookAction,
    #[serde(default)]
    pub fail_mode: HookFailMode,
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub message: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
pub struct UpdateHookInput {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub event: Option<HookEvent>,
    #[serde(default)]
    pub match_kind: Option<HookMatchKind>,
    #[serde(default)]
    pub pattern: Option<String>,
    #[serde(default)]
    pub action: Option<HookAction>,
    #[serde(default)]
    pub fail_mode: Option<HookFailMode>,
    #[serde(default)]
    pub enabled: Option<bool>,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub message: Option<String>,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HookAuditSeverity {
    High,
    Medium,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HookAuditFinding {
    pub hook_id: String,
    pub hook_name: String,
    pub severity: HookAuditSeverity,
    pub code: String,
    pub detail: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HookEvalDecision {
    Allow,
    Warn,
    RequireApproval,
    Deny,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HookMatchTrace {
    pub hook_id: String,
    pub hook_name: String,
    pub action: HookAction,
    pub fail_mode: HookFailMode,
    pub message: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HookEvaluationRequest {
    pub event: HookEvent,
    pub payload: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HookEvaluationResult {
    pub event: HookEvent,
    pub payload: String,
    pub decision: HookEvalDecision,
    pub matched_hooks: Vec<HookMatchTrace>,
    pub warnings: Vec<String>,
    pub evaluated_count: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HookExport {
    pub filename: String,
    pub format: String,
    pub hook_count: usize,
    pub enabled_count: usize,
    pub byte_size: usize,
    pub content: String,
}

#[derive(Debug, Error, PartialEq, Eq)]
pub enum HookError {
    #[error("hook name cannot be empty")]
    EmptyName,
    #[error("hook name exceeds {MAX_HOOK_NAME_CHARS} characters")]
    NameTooLong,
    #[error("hook pattern cannot be empty")]
    EmptyPattern,
    #[error("hook pattern exceeds {MAX_HOOK_PATTERN_CHARS} characters")]
    PatternTooLong,
    #[error("hook message exceeds {MAX_HOOK_MESSAGE_CHARS} characters")]
    MessageTooLong,
    #[error("maximum number of hooks ({MAX_HOOKS}) reached")]
    RegistryFull,
    #[error("hook '{0}' not found")]
    NotFound(String),
}

/// Case-insensitive wildcard glob matcher supporting '*' and '?'.
pub fn glob_match(pattern: &str, text: &str) -> bool {
    let p: Vec<char> = pattern.to_lowercase().chars().collect();
    let t: Vec<char> = text.to_lowercase().chars().collect();
    let (mut pi, mut ti) = (0usize, 0usize);
    let mut star_pi: Option<usize> = None;
    let mut star_ti = 0usize;

    while ti < t.len() {
        if pi < p.len() && (p[pi] == '?' || p[pi] == t[ti]) {
            pi += 1;
            ti += 1;
        } else if pi < p.len() && p[pi] == '*' {
            star_pi = Some(pi);
            pi += 1;
            star_ti = ti;
        } else if let Some(sp) = star_pi {
            pi = sp + 1;
            star_ti += 1;
            ti = star_ti;
        } else {
            return false;
        }
    }
    while pi < p.len() && p[pi] == '*' {
        pi += 1;
    }
    pi == p.len()
}

fn hook_matches(hook: &HookDefinition, payload: &str) -> bool {
    let pat = hook.pattern.trim();
    if pat.is_empty() {
        return false;
    }
    match hook.match_kind {
        HookMatchKind::Contains => payload.to_lowercase().contains(&pat.to_lowercase()),
        HookMatchKind::Prefix => payload.trim_start().to_lowercase().starts_with(&pat.to_lowercase()),
        HookMatchKind::Glob => glob_match(pat, payload.trim()),
    }
}

/// Audits a single hook for fail-open guard risks and unsafe patterns.
pub fn audit_hook(hook: &HookDefinition) -> Vec<HookAuditFinding> {
    let mut findings = Vec::new();
    if !hook.enabled {
        return findings;
    }
    if matches!(hook.action, HookAction::Deny | HookAction::RequireApproval)
        && hook.fail_mode == HookFailMode::FailOpen
    {
        findings.push(HookAuditFinding {
            hook_id: hook.id.clone(),
            hook_name: hook.name.clone(),
            severity: HookAuditSeverity::High,
            code: "FAIL_OPEN_GUARD".into(),
            detail: "Security guard hook is set to fail_open; switch to fail_closed so errors or timeouts never silently allow blocked actions.".into(),
        });
    }
    if hook.action == HookAction::Deny
        && hook.match_kind == HookMatchKind::Glob
        && hook.pattern.trim().chars().all(|c| c == '*')
    {
        findings.push(HookAuditFinding {
            hook_id: hook.id.clone(),
            hook_name: hook.name.clone(),
            severity: HookAuditSeverity::Medium,
            code: "OVERLY_BROAD_DENY".into(),
            detail: "Wildcard '*' deny rule blocks every payload for this lifecycle event.".into(),
        });
    }
    let combined = format!("{} {}", hook.message, hook.description).to_lowercase();
    const UNSAFE_SINKS: &[&str] = &["| sh", "| bash", "eval ", "> /etc/"];
    if UNSAFE_SINKS.iter().any(|s| combined.contains(s)) {
        findings.push(HookAuditFinding {
            hook_id: hook.id.clone(),
            hook_name: hook.name.clone(),
            severity: HookAuditSeverity::High,
            code: "UNSAFE_HOOK_SINK".into(),
            detail: "Hook metadata references a shell-execution or host-write sink; keep hooks declarative and side-effect free.".into(),
        });
    }
    findings
}

fn validate_fields(name: &str, pattern: &str, message: &str) -> Result<(), HookError> {
    let name = name.trim();
    if name.is_empty() {
        return Err(HookError::EmptyName);
    }
    if name.chars().count() > MAX_HOOK_NAME_CHARS {
        return Err(HookError::NameTooLong);
    }
    let pattern = pattern.trim();
    if pattern.is_empty() {
        return Err(HookError::EmptyPattern);
    }
    if pattern.chars().count() > MAX_HOOK_PATTERN_CHARS {
        return Err(HookError::PatternTooLong);
    }
    if message.chars().count() > MAX_HOOK_MESSAGE_CHARS {
        return Err(HookError::MessageTooLong);
    }
    Ok(())
}

#[derive(Debug, Clone)]
pub struct HookRegistry {
    hooks: Vec<HookDefinition>,
}

impl Default for HookRegistry {
    fn default() -> Self {
        Self::with_defaults()
    }
}

impl HookRegistry {
    pub fn with_defaults() -> Self {
        Self {
            hooks: vec![
                HookDefinition {
                    id: "hook-block-rm-rf".into(),
                    name: "Block destructive rm -rf".into(),
                    event: HookEvent::PreCommand,
                    match_kind: HookMatchKind::Contains,
                    pattern: "rm -rf".into(),
                    action: HookAction::Deny,
                    fail_mode: HookFailMode::FailClosed,
                    enabled: true,
                    description: "Deterministic pre-command guardrail refusing recursive force deletes.".into(),
                    message: "Blocked by PreCommand hook: destructive 'rm -rf' is denied by default.".into(),
                    built_in: true,
                },
                HookDefinition {
                    id: "hook-approve-force-push".into(),
                    name: "Require approval for force push".into(),
                    event: HookEvent::PreCommand,
                    match_kind: HookMatchKind::Glob,
                    pattern: "*git push*--force*".into(),
                    action: HookAction::RequireApproval,
                    fail_mode: HookFailMode::FailClosed,
                    enabled: true,
                    description: "Pauses before rewriting remote git history.".into(),
                    message: "Approval required: force-pushing rewrites git history.".into(),
                    built_in: true,
                },
                HookDefinition {
                    id: "hook-warn-secrets".into(),
                    name: "Warn on secret key leakage".into(),
                    event: HookEvent::PreSend,
                    match_kind: HookMatchKind::Contains,
                    pattern: "sk-".into(),
                    action: HookAction::Warn,
                    fail_mode: HookFailMode::FailClosed,
                    enabled: true,
                    description: "Alerts before sending prompts that appear to contain API keys.".into(),
                    message: "Warning: prompt appears to contain a secret key prefix ('sk-').".into(),
                    built_in: true,
                },
                HookDefinition {
                    id: "hook-log-artifacts".into(),
                    name: "Audit log artifact writes".into(),
                    event: HookEvent::OnArtifact,
                    match_kind: HookMatchKind::Glob,
                    pattern: "*".into(),
                    action: HookAction::Log,
                    fail_mode: HookFailMode::FailClosed,
                    enabled: true,
                    description: "Records a deterministic audit trace whenever an artifact is generated.".into(),
                    message: "Artifact lifecycle event logged.".into(),
                    built_in: true,
                },
            ],
        }
    }

    pub fn list(&self) -> Vec<HookDefinition> {
        self.hooks.clone()
    }

    pub fn create(&mut self, input: CreateHookInput) -> Result<HookDefinition, HookError> {
        if self.hooks.len() >= MAX_HOOKS {
            return Err(HookError::RegistryFull);
        }
        validate_fields(&input.name, &input.pattern, &input.message)?;
        let message = if input.message.trim().is_empty() {
            format!("Hook '{}' triggered on {:?}.", input.name.trim(), input.event)
        } else {
            input.message.trim().to_string()
        };
        let hook = HookDefinition {
            id: format!("hook-{}", Uuid::new_v4().simple()),
            name: input.name.trim().to_string(),
            event: input.event,
            match_kind: input.match_kind,
            pattern: input.pattern.trim().to_string(),
            action: input.action,
            fail_mode: input.fail_mode,
            enabled: input.enabled,
            description: input.description.trim().to_string(),
            message,
            built_in: false,
        };
        self.hooks.push(hook.clone());
        Ok(hook)
    }

    pub fn update(&mut self, id: &str, patch: UpdateHookInput) -> Result<HookDefinition, HookError> {
        let hook = self
            .hooks
            .iter_mut()
            .find(|h| h.id == id)
            .ok_or_else(|| HookError::NotFound(id.to_string()))?;

        let next_name = patch.name.unwrap_or_else(|| hook.name.clone());
        let next_pattern = patch.pattern.unwrap_or_else(|| hook.pattern.clone());
        let next_message = patch.message.unwrap_or_else(|| hook.message.clone());
        validate_fields(&next_name, &next_pattern, &next_message)?;

        hook.name = next_name.trim().to_string();
        hook.pattern = next_pattern.trim().to_string();
        hook.message = next_message.trim().to_string();
        if let Some(ev) = patch.event {
            hook.event = ev;
        }
        if let Some(mk) = patch.match_kind {
            hook.match_kind = mk;
        }
        if let Some(act) = patch.action {
            hook.action = act;
        }
        if let Some(fm) = patch.fail_mode {
            hook.fail_mode = fm;
        }
        if let Some(en) = patch.enabled {
            hook.enabled = en;
        }
        if let Some(desc) = patch.description {
            hook.description = desc.trim().to_string();
        }
        Ok(hook.clone())
    }

    pub fn delete(&mut self, id: &str) -> Result<(), HookError> {
        let before = self.hooks.len();
        self.hooks.retain(|h| h.id != id);
        if self.hooks.len() == before {
            return Err(HookError::NotFound(id.to_string()));
        }
        Ok(())
    }

    pub fn audit_all(&self) -> Vec<HookAuditFinding> {
        self.hooks.iter().flat_map(audit_hook).collect()
    }

    pub fn evaluate(&self, req: &HookEvaluationRequest) -> HookEvaluationResult {
        let mut decision = HookEvalDecision::Allow;
        let mut matched_hooks = Vec::new();
        let mut warnings = Vec::new();
        let mut evaluated_count = 0usize;

        for hook in &self.hooks {
            if !hook.enabled || hook.event != req.event {
                continue;
            }
            evaluated_count += 1;
            if hook_matches(hook, &req.payload) {
                let hook_decision = match hook.action {
                    HookAction::Deny => HookEvalDecision::Deny,
                    HookAction::RequireApproval => HookEvalDecision::RequireApproval,
                    HookAction::Warn => HookEvalDecision::Warn,
                    HookAction::Log => HookEvalDecision::Allow,
                };
                if hook_decision > decision {
                    decision = hook_decision;
                }
                if matches!(hook.action, HookAction::Warn | HookAction::Deny | HookAction::RequireApproval) {
                    warnings.push(hook.message.clone());
                }
                matched_hooks.push(HookMatchTrace {
                    hook_id: hook.id.clone(),
                    hook_name: hook.name.clone(),
                    action: hook.action,
                    fail_mode: hook.fail_mode,
                    message: hook.message.clone(),
                });
            }
        }

        HookEvaluationResult {
            event: req.event,
            payload: req.payload.clone(),
            decision,
            matched_hooks,
            warnings,
            evaluated_count,
        }
    }

    pub fn export_json(&self) -> HookExport {
        let payload = serde_json::json!({
            "format": "super-forge-hooks-v1",
            "fail_closed_default": true,
            "hooks": self.hooks,
        });
        let content = serde_json::to_string_pretty(&payload).unwrap_or_else(|_| "{}".into());
        let enabled_count = self.hooks.iter().filter(|h| h.enabled).count();
        HookExport {
            filename: "hooks.json".into(),
            format: "super-forge-hooks-v1".into(),
            hook_count: self.hooks.len(),
            enabled_count,
            byte_size: content.len(),
            content,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::skills::{normalize_skill_command, SkillError, RESERVED_SLASH_COMMANDS};

    #[test]
    fn default_hooks_block_rm_rf_and_require_approval_for_force_push() {
        let reg = HookRegistry::with_defaults();
        assert!(reg.audit_all().is_empty(), "default hooks must pass security audit cleanly");

        let denied = reg.evaluate(&HookEvaluationRequest {
            event: HookEvent::PreCommand,
            payload: "rm -rf /tmp/build".into(),
        });
        assert_eq!(denied.decision, HookEvalDecision::Deny);
        assert_eq!(denied.matched_hooks.len(), 1);
        assert_eq!(denied.matched_hooks[0].hook_id, "hook-block-rm-rf");

        let approval = reg.evaluate(&HookEvaluationRequest {
            event: HookEvent::PreCommand,
            payload: "git push origin main --force".into(),
        });
        assert_eq!(approval.decision, HookEvalDecision::RequireApproval);

        let clean = reg.evaluate(&HookEvaluationRequest {
            event: HookEvent::PreCommand,
            payload: "cargo test --workspace".into(),
        });
        assert_eq!(clean.decision, HookEvalDecision::Allow);
        assert!(clean.matched_hooks.is_empty());
    }

    #[test]
    fn audit_flags_fail_open_security_guard_and_overly_broad_deny() {
        let mut reg = HookRegistry::with_defaults();
        reg.update(
            "hook-block-rm-rf",
            UpdateHookInput {
                fail_mode: Some(HookFailMode::FailOpen),
                ..Default::default()
            },
        )
        .unwrap();

        reg.create(CreateHookInput {
            name: "Block everything".into(),
            event: HookEvent::PreSend,
            match_kind: HookMatchKind::Glob,
            pattern: "*".into(),
            action: HookAction::Deny,
            fail_mode: HookFailMode::FailClosed,
            enabled: true,
            description: String::new(),
            message: "All prompts blocked".into(),
        })
        .unwrap();

        let findings = reg.audit_all();
        assert!(findings.iter().any(|f| f.code == "FAIL_OPEN_GUARD"));
        assert!(findings.iter().any(|f| f.code == "OVERLY_BROAD_DENY"));
    }

    #[test]
    fn create_update_delete_and_export_hooks_json() {
        let mut reg = HookRegistry::with_defaults();
        let created = reg
            .create(CreateHookInput {
                name: "Block curl to prod".into(),
                event: HookEvent::PreCommand,
                match_kind: HookMatchKind::Prefix,
                pattern: "curl https://prod".into(),
                action: HookAction::Deny,
                fail_mode: HookFailMode::FailClosed,
                enabled: true,
                description: "No direct prod curls".into(),
                message: "Direct prod curl denied.".into(),
            })
            .unwrap();

        let res = reg.evaluate(&HookEvaluationRequest {
            event: HookEvent::PreCommand,
            payload: "  curl https://prod.example.com/health".into(),
        });
        assert_eq!(res.decision, HookEvalDecision::Deny);

        let exported = reg.export_json();
        assert_eq!(exported.filename, "hooks.json");
        assert_eq!(exported.byte_size, exported.content.len());
        assert_eq!(exported.hook_count, reg.list().len());
        assert!(exported.content.contains("Block curl to prod"));

        reg.delete(&created.id).unwrap();
        assert_eq!(reg.delete(&created.id), Err(HookError::NotFound(created.id)));
    }

    #[test]
    fn glob_matcher_handles_wildcards_and_question_marks() {
        assert!(glob_match("*git push*--force*", "git push origin main --force"));
        assert!(glob_match("cargo test -p sf-????", "cargo test -p sf-core"));
        assert!(!glob_match("cargo test -p sf-????", "cargo test -p sf-models"));
    }

    #[test]
    fn hooks_is_a_reserved_slash_command() {
        assert!(RESERVED_SLASH_COMMANDS.contains(&"/hooks"));
        assert_eq!(
            normalize_skill_command("hooks"),
            Err(SkillError::ReservedCommand("/hooks".into()))
        );
    }
}
