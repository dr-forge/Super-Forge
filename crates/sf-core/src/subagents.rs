use serde::{Deserialize, Serialize};

use crate::routines::RoutineSafetyPolicy;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SubAgentRole {
    Explorer,
    Reviewer,
    Implementer,
    Tester,
}

impl SubAgentRole {
    pub fn label(self) -> &'static str {
        match self {
            Self::Explorer => "Explorer",
            Self::Reviewer => "Reviewer",
            Self::Implementer => "Implementer",
            Self::Tester => "Tester",
        }
    }

    pub fn is_read_only(self) -> bool {
        matches!(self, Self::Explorer | Self::Reviewer)
    }

    pub fn default_safety_policy(self) -> RoutineSafetyPolicy {
        if self.is_read_only() {
            RoutineSafetyPolicy::ReadOnlyOnly
        } else {
            RoutineSafetyPolicy::DecisionModelReviewed
        }
    }

    pub fn default_model_hint(self) -> &'static str {
        match self {
            Self::Explorer => "qwen2.5-coder-7b-q4",
            Self::Reviewer => "qwen2.5-coder-14b-q4",
            Self::Implementer => "qwen2.5-coder-14b-q4",
            Self::Tester => "qwen2.5-coder-7b-q4",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SubAgentStatus {
    Queued,
    Running,
    Completed,
    Blocked,
    Failed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SubAgentTask {
    pub id: String,
    pub role: SubAgentRole,
    pub title: String,
    pub prompt: String,
    pub read_only: bool,
    pub safety_policy: RoutineSafetyPolicy,
    #[serde(default)]
    pub workspace_scope: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SubAgentRunResult {
    pub task_id: String,
    pub role: SubAgentRole,
    pub title: String,
    pub status: SubAgentStatus,
    pub model_used: String,
    pub prompt_tokens: u32,
    pub completion_tokens: u32,
    pub total_tokens: u32,
    pub duration_ms: u64,
    #[serde(default)]
    pub workspace_scope: String,
    pub safety_verdict: String,
    pub summary: String,
    pub output_markdown: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SubAgentBatchReport {
    pub goal: String,
    pub project_name: String,
    pub results: Vec<SubAgentRunResult>,
    pub completed_count: usize,
    pub blocked_count: usize,
    pub failed_count: usize,
    pub total_prompt_tokens: u32,
    pub total_completion_tokens: u32,
    pub total_tokens: u32,
    pub synthesis_markdown: String,
}

/// Decomposes a user goal into parallel, role-scoped sub-agent tasks with explicit safety policies.
/// Defaults to `[Explorer, Reviewer, Tester]` when `roles` is empty, and deduplicates roles.
pub fn plan_subagent_tasks(
    goal: &str,
    project_name: &str,
    roles: &[SubAgentRole],
) -> Vec<SubAgentTask> {
    let clean_goal = {
        let trimmed = goal.trim();
        if trimmed.is_empty() {
            "Audit active workspace architecture and verify regressions"
        } else {
            trimmed
        }
    };
    let clean_project = {
        let trimmed = project_name.trim();
        if trimmed.is_empty() {
            "super-forge"
        } else {
            trimmed
        }
    };

    let default_roles = [
        SubAgentRole::Explorer,
        SubAgentRole::Reviewer,
        SubAgentRole::Tester,
    ];
    let source = if roles.is_empty() {
        &default_roles[..]
    } else {
        roles
    };

    let mut seen: Vec<SubAgentRole> = Vec::with_capacity(source.len());
    for &role in source {
        if !seen.contains(&role) {
            seen.push(role);
        }
    }

    seen.into_iter()
        .enumerate()
        .map(|(idx, role)| {
            let (title, prompt) = match role {
                SubAgentRole::Explorer => (
                    format!("Map {} modules & call sites", clean_project),
                    format!(
                        "[Read-Only Explorer] Inspect '{}' to map relevant modules, data shapes, and call paths for: {}",
                        clean_project, clean_goal
                    ),
                ),
                SubAgentRole::Reviewer => (
                    "Audit edge cases & safety boundaries".to_string(),
                    format!(
                        "[Read-Only Reviewer] Audit '{}' for edge cases, state invariants, and safety risks related to: {}",
                        clean_project, clean_goal
                    ),
                ),
                SubAgentRole::Implementer => (
                    "Draft minimal clean patch".to_string(),
                    format!(
                        "[Implementer] Propose the smallest clean implementation diff in '{}' for: {}",
                        clean_project, clean_goal
                    ),
                ),
                SubAgentRole::Tester => (
                    "Design regression & E2E checks".to_string(),
                    format!(
                        "[Tester] Specify deterministic unit, integration, and E2E verification cases in '{}' for: {}",
                        clean_project, clean_goal
                    ),
                ),
            };

            let id = format!("agent-{}-{}", idx + 1, role.label().to_lowercase());
            let workspace_scope = if role.is_read_only() {
                format!("worktree: sf-{id} (read-only snapshot)")
            } else {
                format!("worktree: sf-{id} (isolated branch)")
            };
            SubAgentTask {
                id,
                role,
                title,
                prompt,
                read_only: role.is_read_only(),
                safety_policy: role.default_safety_policy(),
                workspace_scope,
            }
        })
        .collect()
}

/// Aggregates parallel sub-agent outcomes into a structured report with per-agent token accounting.
pub fn build_subagent_batch_report(
    goal: &str,
    project_name: &str,
    results: Vec<SubAgentRunResult>,
) -> SubAgentBatchReport {
    let mut completed_count = 0usize;
    let mut blocked_count = 0usize;
    let mut failed_count = 0usize;
    let mut total_prompt_tokens = 0u32;
    let mut total_completion_tokens = 0u32;

    for r in &results {
        match r.status {
            SubAgentStatus::Completed => completed_count += 1,
            SubAgentStatus::Blocked => blocked_count += 1,
            SubAgentStatus::Failed => failed_count += 1,
            SubAgentStatus::Queued | SubAgentStatus::Running => {}
        }
        total_prompt_tokens = total_prompt_tokens.saturating_add(r.prompt_tokens);
        total_completion_tokens = total_completion_tokens.saturating_add(r.completion_tokens);
    }

    let total_tokens = total_prompt_tokens.saturating_add(total_completion_tokens);

    let mut synthesis = format!(
        "## Parallel Sub-Agent Synthesis ({})\n\n**Goal:** {}\n\n- **Completed:** {} · **Blocked:** {} · **Failed:** {}\n- **Total Tokens:** {} ({} prompt + {} completion)\n",
        project_name,
        goal,
        completed_count,
        blocked_count,
        failed_count,
        total_tokens,
        total_prompt_tokens,
        total_completion_tokens
    );

    for r in &results {
        synthesis.push_str(&format!(
            "\n### {} ({:?}) — {} · {} tok\n{}\n",
            r.role.label(),
            r.status,
            r.model_used,
            r.total_tokens,
            r.summary
        ));
    }

    SubAgentBatchReport {
        goal: goal.to_string(),
        project_name: project_name.to_string(),
        results,
        completed_count,
        blocked_count,
        failed_count,
        total_prompt_tokens,
        total_completion_tokens,
        total_tokens,
        synthesis_markdown: synthesis,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plans_deduplicated_parallel_tasks_with_role_policies() {
        let tasks = plan_subagent_tasks(
            "Harden SSE reconnection",
            "super-forge",
            &[
                SubAgentRole::Explorer,
                SubAgentRole::Implementer,
                SubAgentRole::Explorer,
                SubAgentRole::Tester,
            ],
        );
        assert_eq!(tasks.len(), 3);
        assert_eq!(tasks[0].role, SubAgentRole::Explorer);
        assert!(tasks[0].read_only);
        assert_eq!(tasks[0].safety_policy, RoutineSafetyPolicy::ReadOnlyOnly);
        assert_eq!(tasks[1].role, SubAgentRole::Implementer);
        assert!(!tasks[1].read_only);
        assert_eq!(
            tasks[1].safety_policy,
            RoutineSafetyPolicy::DecisionModelReviewed
        );
        assert_eq!(tasks[2].role, SubAgentRole::Tester);
    }

    #[test]
    fn empty_roles_defaults_to_explorer_reviewer_tester() {
        let tasks = plan_subagent_tasks("Audit session rewind", "sf-core", &[]);
        let roles: Vec<SubAgentRole> = tasks.iter().map(|t| t.role).collect();
        assert_eq!(
            roles,
            vec![
                SubAgentRole::Explorer,
                SubAgentRole::Reviewer,
                SubAgentRole::Tester
            ]
        );
    }

    #[test]
    fn batch_report_aggregates_tokens_statuses_and_synthesis() {
        let report = build_subagent_batch_report(
            "Audit streaming parser",
            "super-forge",
            vec![
                SubAgentRunResult {
                    task_id: "agent-1-explorer".into(),
                    role: SubAgentRole::Explorer,
                    title: "Map modules".into(),
                    status: SubAgentStatus::Completed,
                    model_used: "qwen2.5-coder-7b-q4".into(),
                    prompt_tokens: 120,
                    completion_tokens: 80,
                    total_tokens: 200,
                    duration_ms: 42,
                    workspace_scope: "worktree: sf-test (read-only snapshot)".into(),
                safety_verdict: "Allowed (read-only)".into(),
                    summary: "Mapped 3 streaming modules.".into(),
                    output_markdown: "- api.ts\n- mock-server".into(),
                },
                SubAgentRunResult {
                    task_id: "agent-2-implementer".into(),
                    role: SubAgentRole::Implementer,
                    title: "Patch".into(),
                    status: SubAgentStatus::Blocked,
                    model_used: "safety-gate".into(),
                    prompt_tokens: 0,
                    completion_tokens: 0,
                    total_tokens: 0,
                    duration_ms: 5,
                    workspace_scope: "worktree: sf-test (read-only snapshot)".into(),
                safety_verdict: "Blocked: destructive pattern detected".into(),
                    summary: "Blocked before execution.".into(),
                    output_markdown: "Blocked by safety policy.".into(),
                },
            ],
        );

        assert_eq!(report.completed_count, 1);
        assert_eq!(report.blocked_count, 1);
        assert_eq!(report.failed_count, 0);
        assert_eq!(report.total_prompt_tokens, 120);
        assert_eq!(report.total_completion_tokens, 80);
        assert_eq!(report.total_tokens, 200);
        assert!(report.synthesis_markdown.contains("Parallel Sub-Agent Synthesis"));
        assert!(report.synthesis_markdown.contains("Mapped 3 streaming modules."));
    }

    #[test]
    fn planned_subagents_carry_isolated_worktree_scopes() {
        let tasks = plan_subagent_tasks(
            "Verify worktree isolation",
            "super-forge",
            &[SubAgentRole::Explorer, SubAgentRole::Implementer],
        );
        assert_eq!(tasks.len(), 2);
        assert!(tasks[0].workspace_scope.contains("worktree: sf-agent-1-explorer"));
        assert!(tasks[0].workspace_scope.contains("read-only snapshot"));
        assert!(tasks[1].workspace_scope.contains("worktree: sf-agent-2-implementer"));
        assert!(tasks[1].workspace_scope.contains("isolated branch"));
    }
}
