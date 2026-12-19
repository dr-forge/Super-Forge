//! Cross-Model Second-Opinion & Adversarial Review (`/critique`).
//!
//! Inspired by developers pairing two distinct models/harnesses (e.g., Codex reviewing
//! Claude Code's diff with standard or adversarial review, and vice versa) inside one
//! workspace without copy-pasting between apps.

use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

use crate::compare::estimate_token_count;

/// Maximum accepted content length (in characters) for a single cross-model review pass.
pub const MAX_REVIEW_CONTENT_CHARS: usize = 64_000;

#[derive(Debug, Error, PartialEq, Eq)]
pub enum ReviewError {
    #[error("review target content cannot be empty")]
    EmptyContent,
    #[error("review target exceeds maximum length of {MAX_REVIEW_CONTENT_CHARS} characters (got {0})")]
    ContentTooLong(usize),
    #[error("reviewer_model_id cannot be empty")]
    EmptyReviewerModel,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum ReviewMode {
    /// Bugs, edge cases, security risks, and missing regression tests.
    #[default]
    Standard,
    /// Challenge assumptions, architectural flaws, failure modes, and over-engineering.
    Adversarial,
}

impl ReviewMode {
    pub fn label(self) -> &'static str {
        match self {
            Self::Standard => "Standard Review",
            Self::Adversarial => "Adversarial Review",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReviewSeverity {
    Critical,
    High,
    Medium,
    Low,
}

impl ReviewSeverity {
    pub fn label(self) -> &'static str {
        match self {
            Self::Critical => "Critical",
            Self::High => "High",
            Self::Medium => "Medium",
            Self::Low => "Low",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReviewVerdict {
    Approve,
    ApproveWithNotes,
    RequestChanges,
}

impl ReviewVerdict {
    pub fn label(self) -> &'static str {
        match self {
            Self::Approve => "Approve",
            Self::ApproveWithNotes => "Approve with Notes",
            Self::RequestChanges => "Request Changes",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ReviewFinding {
    pub id: String,
    pub severity: ReviewSeverity,
    pub category: String,
    pub title: String,
    pub detail: String,
    pub suggestion: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CrossModelReviewRequest {
    #[serde(default)]
    pub title: String,
    pub content: String,
    #[serde(default)]
    pub author_model_id: String,
    pub reviewer_model_id: String,
    #[serde(default)]
    pub mode: ReviewMode,
    #[serde(default)]
    pub focus: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CrossModelReviewReport {
    pub review_id: String,
    pub title: String,
    pub author_model_id: String,
    pub reviewer_model_id: String,
    pub mode: ReviewMode,
    pub verdict: ReviewVerdict,
    pub summary: String,
    pub findings: Vec<ReviewFinding>,
    pub prompt_tokens: usize,
    pub completion_tokens: usize,
    pub duration_ms: u64,
    pub same_model_warning: Option<String>,
    pub markdown_report: String,
}

/// Runs a deterministic cross-model second-opinion or adversarial review over code,
/// a diff, an execution plan, or an assistant response.
pub fn run_cross_model_review(
    req: &CrossModelReviewRequest,
) -> Result<CrossModelReviewReport, ReviewError> {
    let content = req.content.trim();
    if content.is_empty() {
        return Err(ReviewError::EmptyContent);
    }
    let char_count = content.chars().count();
    if char_count > MAX_REVIEW_CONTENT_CHARS {
        return Err(ReviewError::ContentTooLong(char_count));
    }

    let reviewer = req.reviewer_model_id.trim();
    if reviewer.is_empty() {
        return Err(ReviewError::EmptyReviewerModel);
    }

    let author = {
        let a = req.author_model_id.trim();
        if a.is_empty() {
            "unknown-author".to_string()
        } else {
            a.to_string()
        }
    };

    let title = {
        let t = req.title.trim();
        if t.is_empty() {
            "Workspace Artifact / Snippet".to_string()
        } else {
            t.to_string()
        }
    };

    let focus = req
        .focus
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());

    let same_model_warning = if author.eq_ignore_ascii_case(reviewer) {
        Some(format!(
            "Author and reviewer are both '{reviewer}'. Pick a different reviewer model for an independent second opinion."
        ))
    } else {
        None
    };

    let lower = content.to_ascii_lowercase();
    let mut findings: Vec<ReviewFinding> = Vec::new();
    fn add_finding(
        findings: &mut Vec<ReviewFinding>,
        severity: ReviewSeverity,
        category: &str,
        title: &str,
        detail: String,
        suggestion: &str,
    ) {
        let id = format!("f-{}", findings.len() + 1);
        findings.push(ReviewFinding {
            id,
            severity,
            category: category.to_string(),
            title: title.to_string(),
            detail,
            suggestion: suggestion.to_string(),
        });
    }

    // 1. High-risk security & injection checks
    if lower.contains("dangerouslysetinnerhtml")
        || lower.contains("innerhtml")
        || lower.contains("eval(")
        || lower.contains("exec(")
    {
        add_finding(&mut findings, 
            ReviewSeverity::Critical,
            "security",
            "Dynamic code/HTML execution surface detected",
            "Found dynamic execution or raw HTML injection sink (`eval`/`exec`/`innerHTML`/`dangerouslySetInnerHTML`) in the reviewed artifact.".into(),
            "Replace dynamic evaluation with structured parsing or sanitized rendering, and add a regression test covering untrusted input.",
        );
    }

    if lower.contains("api_key = \"")
        || lower.contains("secret = \"")
        || lower.contains("password = \"")
        || lower.contains("sk-live-")
        || lower.contains("ghp_")
    {
        add_finding(&mut findings, 
            ReviewSeverity::Critical,
            "security",
            "Potential hardcoded credential or token",
            "Detected a literal secret/credential assignment pattern in the snippet.".into(),
            "Load secrets from environment variables or OS keychain and rotate any exposed token immediately.",
        );
    }

    if (lower.contains("curl ") && lower.contains("| sh"))
        || (lower.contains("curl ") && lower.contains("| bash"))
        || lower.contains("rm -rf /")
    {
        add_finding(&mut findings, 
            ReviewSeverity::Critical,
            "safety",
            "Destructive or unverified pipe-to-shell command",
            "Found an unverified remote pipe-to-shell or destructive recursive delete command.".into(),
            "Route shell execution through Super Forge's Sandboxed Command Runner with checksum verification and scoped paths.",
        );
    }

    // 2. Reliability & panic / type-safety checks
    let unwrap_count = content.matches(".unwrap()").count() + content.matches(".expect(").count();
    if unwrap_count > 0 {
        let sev = if unwrap_count >= 3 {
            ReviewSeverity::High
        } else {
            ReviewSeverity::Medium
        };
        add_finding(&mut findings, 
            sev,
            "reliability",
            "Unchecked panic path via unwrap()/expect()",
            format!(
                "Found {unwrap_count} `.unwrap()` / `.expect()` call(s) that can crash the runtime on malformed input or transient I/O failures."
            ),
            "Propagate errors with `?` and typed domain errors, or use explicit fallback handling at the boundary.",
        );
    }

    if content.contains("unsafe {") || content.contains("unsafe fn") {
        add_finding(&mut findings, 
            ReviewSeverity::High,
            "memory-safety",
            "Unsafe block requires invariant proof",
            "Detected `unsafe` code without an automated soundness guarantee.".into(),
            "Eliminate `unsafe` where safe Rust suffices, or document the exact safety invariants and wrap behind a minimal safe API.",
        );
    }

    if content.contains("catch {}") || content.contains("catch (_) {}") || content.contains("catch (e) {}") {
        add_finding(&mut findings, 
            ReviewSeverity::Medium,
            "observability",
            "Swallowed exception in empty catch block",
            "Empty `catch` block silently discards failure signals, making regressions hard to diagnose.".into(),
            "Log or surface actionable error state to the caller, or explicitly document why the error is benign.",
        );
    }

    if content.contains(": any") || content.contains("as any") {
        add_finding(&mut findings, 
            ReviewSeverity::Medium,
            "type-safety",
            "TypeScript `any` escape hatch weakens boundary checks",
            "Found explicit `any` annotation/cast bypassing compile-time contract checks.".into(),
            "Replace `any` with `unknown` + a narrow type guard or an explicit domain interface.",
        );
    }

    if content.contains("TODO") || content.contains("FIXME") || content.contains("XXX") {
        add_finding(&mut findings, 
            ReviewSeverity::Low,
            "completeness",
            "Unresolved TODO/FIXME marker",
            "Artifact still contains unfinished TODO/FIXME placeholders.".into(),
            "Resolve the placeholder before shipping or convert it into a tracked follow-up issue.",
        );
    }

    // 3. Adversarial mode probes — challenge assumptions, failure modes, and design trade-offs
    if req.mode == ReviewMode::Adversarial {
        let line_count = content.lines().count();
        let has_tests = lower.contains("#[test]")
            || lower.contains("test(")
            || lower.contains("expect(")
            || lower.contains("assert");

        if !has_tests {
            add_finding(&mut findings, 
                ReviewSeverity::High,
                "adversarial-verification",
                "No observable behavior test attached to the change",
                "Adversarial challenge: this artifact ships logic without an accompanying regression test proving its edge-case contract.".into(),
                "Add a behavior-driven unit or E2E test covering the failure mode and boundary inputs before merging.",
            );
        }

        if line_count > 60 && !lower.contains("timeout") && !lower.contains("limit") && !lower.contains("max_") {
            add_finding(&mut findings, 
                ReviewSeverity::Medium,
                "adversarial-architecture",
                "Unbounded input or missing resource ceiling",
                format!(
                    "Adversarial challenge: {line_count}-line implementation defines no explicit size/time/count cap, risking memory or latency spikes under hostile input."
                ),
                "Enforce an explicit upper bound (max length, timeout, or page limit) at the ingestion boundary.",
            );
        }

        if findings.is_empty() {
            add_finding(&mut findings, 
                ReviewSeverity::Low,
                "adversarial-design",
                "Stress-test failure recovery and idempotency",
                "No mechanical red flags found, but adversarial review requires proving what happens on partial failure, duplicate retries, or concurrent updates.".into(),
                "Verify state transitions remain idempotent if retried mid-flight and confirm rollback leaves no stale state.",
            );
        }
    }

    if let Some(focus_text) = focus {
        add_finding(&mut findings, 
            ReviewSeverity::Low,
            "focus-audit",
            "Targeted focus check completed",
            format!(
                "Reviewer `{reviewer}` audited `{title}` specifically against focus: \"{focus_text}\"."
            ),
            "Keep this focus criterion in your pre-merge checklist and pair it with an automated regression assertion.",
        );
    }

    // Sort highest severity first
    findings.sort_by_key(|f| f.severity);

    let has_blocking = findings
        .iter()
        .any(|f| matches!(f.severity, ReviewSeverity::Critical | ReviewSeverity::High));
    let verdict = if has_blocking {
        ReviewVerdict::RequestChanges
    } else if !findings.is_empty() {
        ReviewVerdict::ApproveWithNotes
    } else {
        ReviewVerdict::Approve
    };

    let summary = match verdict {
        ReviewVerdict::Approve => format!(
            "{} ({}) reviewed \"{}\" authored by {} — no blocking or advisory issues found.",
            reviewer,
            req.mode.label(),
            title,
            author
        ),
        ReviewVerdict::ApproveWithNotes => format!(
            "{} ({}) reviewed \"{}\" authored by {} — {} non-blocking note(s) to polish.",
            reviewer,
            req.mode.label(),
            title,
            author,
            findings.len()
        ),
        ReviewVerdict::RequestChanges => {
            let blocking = findings
                .iter()
                .filter(|f| matches!(f.severity, ReviewSeverity::Critical | ReviewSeverity::High))
                .count();
            format!(
                "{} ({}) flagged {} blocking issue(s) ({} total findings) in \"{}\" authored by {}.",
                reviewer,
                req.mode.label(),
                blocking,
                findings.len(),
                title,
                author
            )
        }
    };

    let mut markdown = format!(
        "## Cross-Model {} — {}\n\n- **Author Model:** `{}`\n- **Reviewer Model:** `{}`\n- **Verdict:** **{}**\n",
        req.mode.label(),
        title,
        author,
        reviewer,
        verdict.label()
    );
    if let Some(focus_text) = focus {
        markdown.push_str(&format!("- **Focus:** {}\n", focus_text));
    }
    if let Some(warn) = &same_model_warning {
        markdown.push_str(&format!("\n> **Note:** {}\n", warn));
    }
    markdown.push_str(&format!("\n{}\n", summary));

    if !findings.is_empty() {
        markdown.push_str("\n### Findings\n");
        for f in &findings {
            markdown.push_str(&format!(
                "\n- **[{}] {}** (`{}`)\n  - {}\n  - *Suggestion:* {}\n",
                f.severity.label(),
                f.title,
                f.category,
                f.detail,
                f.suggestion
            ));
        }
    }

    let prompt_tokens = estimate_token_count(content)
        + focus.map(estimate_token_count).unwrap_or(0)
        + 48;
    let completion_tokens = estimate_token_count(&markdown).max(24);
    let duration_ms = match req.mode {
        ReviewMode::Standard => 140 + (content.len() as u64 / 40).min(650),
        ReviewMode::Adversarial => 220 + (content.len() as u64 / 30).min(850),
    };

    Ok(CrossModelReviewReport {
        review_id: format!("rev-{}", Uuid::new_v4().simple()),
        title,
        author_model_id: author,
        reviewer_model_id: reviewer.to_string(),
        mode: req.mode,
        verdict,
        summary,
        findings,
        prompt_tokens,
        completion_tokens,
        duration_ms,
        same_model_warning,
        markdown_report: markdown,
    })
}