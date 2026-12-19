//! Context window budget accounting and deterministic on-demand compaction (/compact).

use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::compare::estimate_token_count;

/// Default context window used when a request does not specify one (matches the desktop default).
pub const DEFAULT_CONTEXT_WINDOW_TOKENS: usize = 128_000;
/// Default auto-compact warning threshold (percent of the window).
pub const DEFAULT_AUTO_COMPACT_THRESHOLD_PERCENT: u8 = 75;
/// Usage at or above this percent of the window is always reported as critical.
pub const CRITICAL_USAGE_PERCENT: f64 = 90.0;
/// Default number of most recent messages kept verbatim by compaction.
pub const DEFAULT_KEEP_RECENT_MESSAGES: usize = 4;
/// Default target token budget for a fresh-session handoff pack.
pub const DEFAULT_HANDOFF_MAX_TOKENS: usize = 600;

const EXCERPT_CHARS: usize = 160;
const MAX_GOAL_LINES: usize = 6;
const MAX_DECISION_LINES: usize = 6;
const MAX_ARTIFACT_LINES: usize = 6;

/// One conversation turn on the active branch.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ContextTurn {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Error, PartialEq, Eq)]
pub enum ContextError {
    #[error("context window must be greater than 0 tokens")]
    InvalidWindow,
    #[error("auto-compact threshold must be between 1 and 100 percent (or 0 for off), got {0}")]
    InvalidThreshold(u8),
    #[error("keep_recent must be at least 1, got {0}")]
    InvalidKeepRecent(usize),
    #[error("conversation has no messages to package into a handoff")]
    EmptyConversation,
    #[error(
        "not enough messages to compact: {message_count} message(s) with keep_recent={keep_recent}; need at least {needed}"
    )]
    NotEnoughMessages {
        message_count: usize,
        keep_recent: usize,
        needed: usize,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ContextBudgetStatus {
    Healthy,
    Warning,
    Critical,
}

/// Input for [`compute_context_budget`]. `messages` is the active branch in root-to-head order.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
pub struct ContextBudgetRequest {
    /// Workspace rules & memory injected at startup (empty for temporary chats).
    #[serde(default)]
    pub rules_text: String,
    #[serde(default)]
    pub messages: Vec<ContextTurn>,
    #[serde(default)]
    pub window_tokens: Option<usize>,
    /// Percent of the window at which compaction is recommended; `0` disables the recommendation.
    #[serde(default)]
    pub auto_compact_threshold_percent: Option<u8>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ContextBudget {
    pub rules_tokens: usize,
    pub user_tokens: usize,
    pub assistant_tokens: usize,
    pub total_tokens: usize,
    pub window_tokens: usize,
    pub auto_compact_threshold_percent: u8,
    pub auto_compact_threshold_tokens: usize,
    pub usage_percent: f64,
    pub remaining_tokens: usize,
    pub status: ContextBudgetStatus,
    pub should_recommend_compact: bool,
}

fn round_tenth(value: f64) -> f64 {
    (value * 10.0).round() / 10.0
}

/// Computes the live context window budget, separating startup rules & memory overhead from
/// user and assistant turns.
pub fn compute_context_budget(req: &ContextBudgetRequest) -> Result<ContextBudget, ContextError> {
    let window_tokens = req.window_tokens.unwrap_or(DEFAULT_CONTEXT_WINDOW_TOKENS);
    if window_tokens == 0 {
        return Err(ContextError::InvalidWindow);
    }
    let threshold = req
        .auto_compact_threshold_percent
        .unwrap_or(DEFAULT_AUTO_COMPACT_THRESHOLD_PERCENT);
    if threshold > 100 {
        return Err(ContextError::InvalidThreshold(threshold));
    }

    let rules_tokens = estimate_token_count(&req.rules_text);
    let mut user_tokens = 0;
    let mut assistant_tokens = 0;
    let mut system_tokens = 0;
    for m in &req.messages {
        let tokens = estimate_token_count(&m.content);
        match m.role.as_str() {
            "user" => user_tokens += tokens,
            // System turns other than the rules block (e.g. branch notes) still occupy the window.
            "system" => system_tokens += tokens,
            _ => assistant_tokens += tokens,
        }
    }
    let total_tokens = rules_tokens + user_tokens + assistant_tokens + system_tokens;
    let usage_percent = round_tenth(total_tokens as f64 * 100.0 / window_tokens as f64);
    let threshold_tokens = (window_tokens as u128 * threshold as u128 / 100) as usize;
    let reached_threshold = threshold > 0 && total_tokens >= threshold_tokens;
    let status = if usage_percent >= CRITICAL_USAGE_PERCENT {
        ContextBudgetStatus::Critical
    } else if reached_threshold {
        ContextBudgetStatus::Warning
    } else {
        ContextBudgetStatus::Healthy
    };

    Ok(ContextBudget {
        rules_tokens,
        user_tokens,
        assistant_tokens,
        total_tokens,
        window_tokens,
        auto_compact_threshold_percent: threshold,
        auto_compact_threshold_tokens: threshold_tokens,
        usage_percent,
        remaining_tokens: window_tokens.saturating_sub(total_tokens),
        status,
        should_recommend_compact: reached_threshold,
    })
}

/// Input for [`compact_context`]. `messages` is the active branch in root-to-head order.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
pub struct CompactionRequest {
    #[serde(default)]
    pub messages: Vec<ContextTurn>,
    /// Number of most recent messages kept verbatim (defaults to 4, must be >= 1).
    #[serde(default)]
    pub keep_recent: Option<usize>,
    /// Optional user focus instruction, e.g. `/compact focus on the auth migration`.
    #[serde(default)]
    pub focus: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CompactionResult {
    pub tokens_before: usize,
    pub tokens_after: usize,
    pub tokens_saved: usize,
    pub compacted_count: usize,
    pub kept_count: usize,
    pub summary_markdown: String,
    pub kept_messages: Vec<ContextTurn>,
}

fn excerpt(text: &str) -> String {
    let flat = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut chars = flat.chars();
    let head: String = chars.by_ref().take(EXCERPT_CHARS).collect();
    if chars.next().is_some() {
        format!("{head}…")
    } else {
        head
    }
}

fn push_unique(list: &mut Vec<String>, value: String, max: usize) {
    if !value.is_empty() && list.len() < max && !list.contains(&value) {
        list.push(value);
    }
}

fn fence_cue(lang: &str, lines: &[&str]) -> String {
    let first = lines
        .iter()
        .map(|l| l.trim())
        .find(|l| !l.is_empty())
        .unwrap_or("");
    let label = if lang.is_empty() { "code" } else { lang };
    format!("{label} block ({} lines): {}", lines.len(), excerpt(first))
}

/// Collects fenced code blocks and inline code spans as artifact cues.
fn artifact_cues(content: &str) -> Vec<String> {
    let mut cues = Vec::new();
    let mut in_fence = false;
    let mut fence_lang = String::new();
    let mut fence_lines: Vec<&str> = Vec::new();
    for line in content.lines() {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix("```") {
            if in_fence {
                cues.push(fence_cue(&fence_lang, &fence_lines));
                in_fence = false;
                fence_lines.clear();
            } else {
                in_fence = true;
                fence_lang = rest.trim().to_string();
            }
            continue;
        }
        if in_fence {
            fence_lines.push(line);
            continue;
        }
        let mut parts = line.split('`');
        parts.next();
        while let (Some(span), Some(_)) = (parts.next(), parts.next()) {
            let span = span.trim();
            if !span.is_empty() {
                cues.push(format!("`{}`", excerpt(span)));
            }
        }
    }
    if in_fence {
        // Unterminated fence still counts as an artifact cue.
        cues.push(fence_cue(&fence_lang, &fence_lines));
    }
    cues
}

/// Deterministically summarizes older turns into a markdown recap while keeping the most
/// recent `keep_recent` messages verbatim. All truncation is char-based and UTF-8 safe.
pub fn compact_context(req: &CompactionRequest) -> Result<CompactionResult, ContextError> {
    let keep_recent = req.keep_recent.unwrap_or(DEFAULT_KEEP_RECENT_MESSAGES);
    if keep_recent == 0 {
        return Err(ContextError::InvalidKeepRecent(keep_recent));
    }
    let message_count = req.messages.len();
    if message_count < keep_recent + 1 {
        return Err(ContextError::NotEnoughMessages {
            message_count,
            keep_recent,
            needed: keep_recent + 1,
        });
    }
    let split = message_count - keep_recent;
    let older = &req.messages[..split];
    let kept = &req.messages[split..];

    let mut goals = Vec::new();
    let mut decisions = Vec::new();
    let mut artifacts = Vec::new();
    for m in older {
        if m.role == "user" {
            push_unique(&mut goals, excerpt(&m.content), MAX_GOAL_LINES);
        } else {
            let decision = m
                .content
                .lines()
                .map(str::trim)
                .find(|l| !l.is_empty() && !l.starts_with("```"))
                .unwrap_or("");
            push_unique(&mut decisions, excerpt(decision), MAX_DECISION_LINES);
        }
        for cue in artifact_cues(&m.content) {
            push_unique(&mut artifacts, cue, MAX_ARTIFACT_LINES);
        }
    }

    let mut lines = vec![format!(
        "**Compacted context summary** — {} earlier message{} summarized; the {} most recent kept verbatim.",
        older.len(),
        if older.len() == 1 { "" } else { "s" },
        kept.len()
    )];
    if let Some(focus) = req.focus.as_deref().map(str::trim).filter(|f| !f.is_empty()) {
        lines.push(format!("- Focus: {}", excerpt(focus)));
    }
    if !goals.is_empty() {
        lines.push("- User goals:".into());
        lines.extend(goals.iter().map(|g| format!("  - {g}")));
    }
    if !decisions.is_empty() {
        lines.push("- Assistant decisions:".into());
        lines.extend(decisions.iter().map(|d| format!("  - {d}")));
    }
    if !artifacts.is_empty() {
        lines.push("- Code & artifact cues:".into());
        lines.extend(artifacts.iter().map(|a| format!("  - {a}")));
    }
    let summary_markdown = lines.join("\n");

    let tokens_before: usize = req.messages.iter().map(|m| estimate_token_count(&m.content)).sum();
    let kept_tokens: usize = kept.iter().map(|m| estimate_token_count(&m.content)).sum();
    let tokens_after = estimate_token_count(&summary_markdown) + kept_tokens;

    Ok(CompactionResult {
        tokens_before,
        tokens_after,
        tokens_saved: tokens_before.saturating_sub(tokens_after),
        compacted_count: older.len(),
        kept_count: kept.len(),
        summary_markdown,
        kept_messages: kept.to_vec(),
    })
}

/// Input for [`build_handoff_pack`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
pub struct HandoffPackRequest {
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub messages: Vec<ContextTurn>,
    #[serde(default)]
    pub focus: Option<String>,
    #[serde(default)]
    pub max_tokens: Option<usize>,
}

/// Compact, structured Markdown handoff pack designed to seed a fresh session
/// without pasting a huge raw transcript (avoids context rot & redundant input spend).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct HandoffPackResult {
    pub markdown: String,
    pub estimated_tokens: usize,
    pub source_tokens: usize,
    pub tokens_saved: usize,
    pub reduction_percent: f64,
    pub within_budget: bool,
    pub turn_count: usize,
}

/// Builds a token-budgeted (default 600 tokens) structured Markdown session handoff pack.
pub fn build_handoff_pack(req: &HandoffPackRequest) -> Result<HandoffPackResult, ContextError> {
    if req.messages.is_empty() {
        return Err(ContextError::EmptyConversation);
    }
    let max_tokens = req.max_tokens.unwrap_or(DEFAULT_HANDOFF_MAX_TOKENS);
    if max_tokens == 0 {
        return Err(ContextError::InvalidWindow);
    }

    let title = req
        .title
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("Active Session");

    let mut goals = Vec::new();
    let mut decisions = Vec::new();
    let mut artifacts = Vec::new();

    for m in &req.messages {
        if m.role == "user" {
            push_unique(&mut goals, excerpt(&m.content), 4);
        } else {
            let decision = m
                .content
                .lines()
                .map(str::trim)
                .find(|l| !l.is_empty() && !l.starts_with("```"))
                .unwrap_or("");
            push_unique(&mut decisions, excerpt(decision), 4);
        }
        for cue in artifact_cues(&m.content) {
            push_unique(&mut artifacts, cue, 5);
        }
    }

    let latest_user = req
        .messages
        .iter()
        .rev()
        .find(|m| m.role == "user")
        .map(|m| excerpt(&m.content));
    let latest_assistant = req
        .messages
        .iter()
        .rev()
        .find(|m| m.role != "user")
        .map(|m| excerpt(&m.content));

    let mut lines = vec![format!("# Session Handoff — {}", excerpt(title))];
    if let Some(focus) = req.focus.as_deref().map(str::trim).filter(|f| !f.is_empty()) {
        lines.push(format!("Focus: {}", excerpt(focus)));
    }
    lines.push(String::new());
    lines.push("## 1. Goal & Constraints".into());
    if goals.is_empty() {
        lines.push("- Continue from the latest workspace state.".into());
    } else {
        lines.extend(goals.iter().map(|g| format!("- {g}")));
    }

    lines.push(String::new());
    lines.push("## 2. Confirmed Decisions (Do Not Re-Litigate)".into());
    if decisions.is_empty() {
        lines.push("- None recorded yet.".into());
    } else {
        lines.extend(decisions.iter().map(|d| format!("- {d}")));
    }

    if !artifacts.is_empty() {
        lines.push(String::new());
        lines.push("## 3. Artifacts & Files".into());
        lines.extend(artifacts.iter().map(|a| format!("- {a}")));
    }

    lines.push(String::new());
    lines.push("## 4. Latest State & Next Step".into());
    if let Some(u) = latest_user {
        lines.push(format!("- Last user ask: {u}"));
    }
    if let Some(a) = latest_assistant {
        lines.push(format!("- Last assistant output: {a}"));
    }

    let mut markdown = lines.join("\n");
    let max_chars = max_tokens.saturating_mul(4);
    if markdown.chars().count() > max_chars {
        let mut truncated: String = markdown.chars().take(max_chars.saturating_sub(1)).collect();
        truncated.push('…');
        markdown = truncated;
    }

    let source_tokens: usize = req.messages.iter().map(|m| estimate_token_count(&m.content)).sum();
    let estimated_tokens = estimate_token_count(&markdown);
    let tokens_saved = source_tokens.saturating_sub(estimated_tokens);
    let reduction_percent = if source_tokens > 0 && estimated_tokens < source_tokens {
        round_tenth((tokens_saved as f64 / source_tokens as f64) * 100.0)
    } else {
        0.0
    };

    Ok(HandoffPackResult {
        within_budget: estimated_tokens <= max_tokens,
        markdown,
        estimated_tokens,
        source_tokens,
        tokens_saved,
        reduction_percent,
        turn_count: req.messages.len(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::skills::{normalize_skill_command, SkillError, RESERVED_SLASH_COMMANDS};

    fn turn(role: &str, content: impl Into<String>) -> ContextTurn {
        ContextTurn { role: role.into(), content: content.into() }
    }

    #[test]
    fn budget_separates_rules_user_and_assistant_tokens() {
        let budget = compute_context_budget(&ContextBudgetRequest {
            rules_text: "r".repeat(400),
            messages: vec![turn("user", "u".repeat(40)), turn("assistant", "a".repeat(80))],
            window_tokens: Some(1_000),
            auto_compact_threshold_percent: None,
        })
        .unwrap();
        assert_eq!(budget.rules_tokens, 100);
        assert_eq!(budget.user_tokens, 10);
        assert_eq!(budget.assistant_tokens, 20);
        assert_eq!(budget.total_tokens, 130);
        assert_eq!(budget.window_tokens, 1_000);
        assert_eq!(budget.usage_percent, 13.0);
        assert_eq!(budget.remaining_tokens, 870);
        assert_eq!(budget.auto_compact_threshold_percent, 75);
        assert_eq!(budget.auto_compact_threshold_tokens, 750);
        assert_eq!(budget.status, ContextBudgetStatus::Healthy);
        assert!(!budget.should_recommend_compact);
    }

    #[test]
    fn budget_status_follows_threshold_and_critical_ceiling() {
        let req = |chars: usize, threshold: Option<u8>| ContextBudgetRequest {
            rules_text: String::new(),
            messages: vec![turn("user", "x".repeat(chars))],
            window_tokens: Some(1_000),
            auto_compact_threshold_percent: threshold,
        };
        // 50% threshold: 499 tokens healthy, 500 warning, 900 critical.
        assert_eq!(compute_context_budget(&req(1_996, Some(50))).unwrap().status, ContextBudgetStatus::Healthy);
        let warn = compute_context_budget(&req(2_000, Some(50))).unwrap();
        assert_eq!(warn.status, ContextBudgetStatus::Warning);
        assert!(warn.should_recommend_compact);
        assert_eq!(compute_context_budget(&req(3_600, Some(50))).unwrap().status, ContextBudgetStatus::Critical);

        // Off (0): never recommends, but >= 90% is still critical.
        let off = compute_context_budget(&req(3_200, Some(0))).unwrap();
        assert_eq!(off.status, ContextBudgetStatus::Healthy);
        assert!(!off.should_recommend_compact);
        assert_eq!(off.auto_compact_threshold_tokens, 0);
        assert_eq!(compute_context_budget(&req(3_800, Some(0))).unwrap().status, ContextBudgetStatus::Critical);

        // Over-full windows clamp remaining tokens to zero.
        let over = compute_context_budget(&req(8_000, None)).unwrap();
        assert_eq!(over.remaining_tokens, 0);
        assert_eq!(over.status, ContextBudgetStatus::Critical);
    }

    #[test]
    fn budget_rejects_invalid_window_and_threshold() {
        let base = ContextBudgetRequest { window_tokens: Some(0), ..Default::default() };
        assert_eq!(compute_context_budget(&base), Err(ContextError::InvalidWindow));
        let bad = ContextBudgetRequest {
            window_tokens: Some(100),
            auto_compact_threshold_percent: Some(101),
            ..Default::default()
        };
        assert_eq!(compute_context_budget(&bad), Err(ContextError::InvalidThreshold(101)));
        let empty = compute_context_budget(&ContextBudgetRequest::default()).unwrap();
        assert_eq!(empty.total_tokens, 0);
        assert_eq!(empty.window_tokens, DEFAULT_CONTEXT_WINDOW_TOKENS);
    }

    fn long_conversation() -> Vec<ContextTurn> {
        vec![
            turn("user", format!("Migrate the auth middleware to sessions. {}", "Details about constraints. ".repeat(20))),
            turn("assistant", format!("Decision: use signed cookies.\n```rust\nfn sign_cookie() {{}}\n```\n{}", "Reasoning. ".repeat(20))),
            turn("user", "Add tests for `verify_session` and keep the old login route."),
            turn("assistant", "Added tests; see `tests/auth.rs`."),
            turn("user", "Now update the docs."),
            turn("assistant", "Docs updated."),
        ]
    }

    #[test]
    fn compaction_keeps_recent_messages_and_reports_savings() {
        let messages = long_conversation();
        let result = compact_context(&CompactionRequest {
            messages: messages.clone(),
            keep_recent: Some(2),
            focus: None,
        })
        .unwrap();
        assert_eq!(result.compacted_count, 4);
        assert_eq!(result.kept_count, 2);
        assert_eq!(result.kept_messages, messages[4..].to_vec());
        assert!(result.tokens_after < result.tokens_before);
        assert_eq!(result.tokens_saved, result.tokens_before - result.tokens_after);
        assert!(result.summary_markdown.contains("4 earlier messages summarized"));
        assert!(result.summary_markdown.contains("Migrate the auth middleware"));
        assert!(result.summary_markdown.contains("Decision: use signed cookies."));
        assert!(result.summary_markdown.contains("rust block (1 lines): fn sign_cookie() {}"));
        assert!(result.summary_markdown.contains("`verify_session`"));
        assert!(!result.summary_markdown.contains("Focus:"));

        // Deterministic.
        let again = compact_context(&CompactionRequest { messages, keep_recent: Some(2), focus: None }).unwrap();
        assert_eq!(again, result);
    }

    #[test]
    fn compaction_preserves_focus_instruction() {
        let result = compact_context(&CompactionRequest {
            messages: long_conversation(),
            keep_recent: Some(2),
            focus: Some("  focus on the auth migration  ".into()),
        })
        .unwrap();
        assert!(result.summary_markdown.contains("- Focus: focus on the auth migration"));
    }

    #[test]
    fn compaction_truncation_is_utf8_safe() {
        let emoji = "🦀🚀✨".repeat(200);
        let messages = vec![
            turn("user", emoji.clone()),
            turn("assistant", format!("結論: {}", "日本語テキスト".repeat(80))),
            turn("user", "ok"),
        ];
        let result = compact_context(&CompactionRequest {
            messages,
            keep_recent: Some(1),
            focus: Some("🦀".repeat(300)),
        })
        .unwrap();
        assert!(result.summary_markdown.contains("🦀🚀✨"));
        assert!(result.summary_markdown.contains('…'));
        assert!(result.summary_markdown.contains("結論"));
        assert_eq!(String::from_utf8(result.summary_markdown.clone().into_bytes()).unwrap(), result.summary_markdown);
    }

    #[test]
    fn compaction_rejects_invalid_params_and_short_conversations() {
        let messages = long_conversation();
        assert_eq!(
            compact_context(&CompactionRequest { messages: messages.clone(), keep_recent: Some(0), focus: None }),
            Err(ContextError::InvalidKeepRecent(0))
        );
        assert_eq!(
            compact_context(&CompactionRequest { messages: messages[..4].to_vec(), keep_recent: Some(4), focus: None }),
            Err(ContextError::NotEnoughMessages { message_count: 4, keep_recent: 4, needed: 5 })
        );
        assert_eq!(
            compact_context(&CompactionRequest { messages: vec![], keep_recent: None, focus: None }),
            Err(ContextError::NotEnoughMessages { message_count: 0, keep_recent: 4, needed: 5 })
        );
        // Exactly one older message is enough.
        let ok = compact_context(&CompactionRequest { messages: messages[..5].to_vec(), keep_recent: Some(4), focus: None }).unwrap();
        assert_eq!((ok.compacted_count, ok.kept_count), (1, 4));
    }

    #[test]
    fn handoff_pack_builds_structured_budgeted_markdown() {
        let messages = long_conversation();
        let pack = build_handoff_pack(&HandoffPackRequest {
            title: Some("Auth Migration".into()),
            messages: messages.clone(),
            focus: Some("Finish cookie signing".into()),
            max_tokens: Some(600),
        })
        .unwrap();
        assert!(pack.within_budget);
        assert!(pack.estimated_tokens <= 600);
        assert!(pack.tokens_saved > 0);
        assert!(pack.reduction_percent > 0.0);
        assert_eq!(pack.turn_count, messages.len());
        assert!(pack.markdown.contains("# Session Handoff — Auth Migration"));
        assert!(pack.markdown.contains("## 1. Goal & Constraints"));
        assert!(pack.markdown.contains("## 2. Confirmed Decisions"));
        assert!(pack.markdown.contains("## 3. Artifacts & Files"));
        assert!(pack.markdown.contains("## 4. Latest State & Next Step"));
        assert!(pack.markdown.contains("Focus: Finish cookie signing"));
    }

    #[test]
    fn handoff_pack_rejects_empty_and_zero_budget() {
        assert_eq!(
            build_handoff_pack(&HandoffPackRequest::default()),
            Err(ContextError::EmptyConversation)
        );
        assert_eq!(
            build_handoff_pack(&HandoffPackRequest {
                messages: vec![turn("user", "hello")],
                max_tokens: Some(0),
                ..Default::default()
            }),
            Err(ContextError::InvalidWindow)
        );
    }

    #[test]
    fn compact_is_a_reserved_builtin_slash_command() {
        assert!(RESERVED_SLASH_COMMANDS.contains(&"/compact"));
        assert_eq!(
            normalize_skill_command("compact"),
            Err(SkillError::ReservedCommand("/compact".into()))
        );
    }
}
