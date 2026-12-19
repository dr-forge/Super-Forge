use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::slots::ReasoningEffort;

/// Minimum number of unique models required for a side-by-side comparison.
pub const COMPARISON_MIN_MODELS: usize = 2;
/// Maximum number of unique models allowed in a side-by-side comparison.
pub const COMPARISON_MAX_MODELS: usize = 4;

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum ComparisonError {
    #[error("side-by-side comparison needs at least {min} models, got {got}")]
    TooFewModels { min: usize, got: usize },
    #[error("side-by-side comparison supports at most {max} models, got {got}")]
    TooManyModels { max: usize, got: usize },
    #[error("comparison prompt must not be empty")]
    EmptyPrompt,
}

/// One model's response within a side-by-side comparison.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ModelComparisonCandidate {
    pub model_id: String,
    pub content: String,
    pub latency_ms: u64,
    pub prompt_tokens: usize,
    pub completion_tokens: usize,
    pub tokens_per_sec: f32,
    pub error: Option<String>,
}

/// Aggregated side-by-side comparison across 2-4 models for the same prompt.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ModelComparisonReport {
    pub prompt: String,
    pub reasoning_effort: ReasoningEffort,
    pub candidates: Vec<ModelComparisonCandidate>,
    pub fastest_model_id: Option<String>,
    pub most_detailed_model_id: Option<String>,
}

/// Trims, drops blanks, and dedupes (preserving first-seen order) model ids,
/// requiring between 2 and 4 unique models.
pub fn validate_comparison_models(model_ids: &[String]) -> Result<Vec<String>, ComparisonError> {
    let mut unique: Vec<String> = Vec::new();
    for raw in model_ids {
        let id = raw.trim();
        if id.is_empty() {
            continue;
        }
        if !unique.iter().any(|u| u == id) {
            unique.push(id.to_string());
        }
    }
    if unique.len() < COMPARISON_MIN_MODELS {
        return Err(ComparisonError::TooFewModels {
            min: COMPARISON_MIN_MODELS,
            got: unique.len(),
        });
    }
    if unique.len() > COMPARISON_MAX_MODELS {
        return Err(ComparisonError::TooManyModels {
            max: COMPARISON_MAX_MODELS,
            got: unique.len(),
        });
    }
    Ok(unique)
}

/// Deterministic token estimate: ceil(chars / 4), with 0 for blank text.
pub fn estimate_token_count(text: &str) -> usize {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return 0;
    }
    trimmed.chars().count().div_ceil(4)
}

/// Builds a comparison report, picking the fastest successful candidate (min latency_ms)
/// and the most detailed successful candidate (max completion_tokens). Ties keep the
/// first candidate in input order.
pub fn build_comparison_report(
    prompt: &str,
    effort: ReasoningEffort,
    candidates: Vec<ModelComparisonCandidate>,
) -> ModelComparisonReport {
    let fastest_model_id = candidates
        .iter()
        .filter(|c| c.error.is_none())
        .min_by_key(|c| c.latency_ms)
        .map(|c| c.model_id.clone());
    let most_detailed_model_id = candidates
        .iter()
        .filter(|c| c.error.is_none())
        .fold(None::<&ModelComparisonCandidate>, |best, c| match best {
            Some(b) if b.completion_tokens >= c.completion_tokens => Some(b),
            _ => Some(c),
        })
        .map(|c| c.model_id.clone());
    ModelComparisonReport {
        prompt: prompt.trim().to_string(),
        reasoning_effort: effort,
        candidates,
        fastest_model_id,
        most_detailed_model_id,
    }
}

/// Options that shape deterministic simulated comparison responses.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct ComparisonSimOptions {
    pub persistent_mode: bool,
    pub plan_mode: bool,
}

fn fnv1a(text: &str) -> u64 {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for b in text.as_bytes() {
        hash ^= u64::from(*b);
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    hash
}

/// Produces a distinct, deterministic simulated response for one model, including
/// simulated latency and token telemetry. Shared by the local mock server and Tauri IPC
/// so both backends return identical reports for identical inputs.
pub fn simulate_comparison_candidate(
    prompt: &str,
    model_id: &str,
    effort: ReasoningEffort,
    options: ComparisonSimOptions,
) -> ModelComparisonCandidate {
    let prompt = prompt.trim();
    let short: String = prompt.chars().take(72).collect();
    let effort_label = effort.display_label();
    let depth = match effort {
        ReasoningEffort::Low => "brief direct answer",
        ReasoningEffort::Medium => "balanced step-by-step answer",
        ReasoningEffort::High => "deeper analysis with trade-offs",
        ReasoningEffort::ExtraHigh => "exhaustive analysis with verification passes",
    };
    let lower = model_id.to_lowercase();
    let style = if lower.contains("deepseek") || lower.contains("r1") {
        "Reasoning trace: restate the goal, enumerate constraints, then conclude."
    } else if lower.contains("coder") || lower.contains("qwen") {
        "Code-first approach: propose a minimal implementation, then list checks."
    } else if lower.contains("llama") {
        "Generalist approach: summarize the options in plain language with a recommendation."
    } else {
        "Balanced approach: outline the key points and a concrete next step."
    };
    let mut content = if options.plan_mode {
        format!(
            "## Implementation Plan ({model_id} - {effort_label})\nRead-only plan for: \"{short}\"\n\n1. Inspect the affected modules and lock data types\n2. Implement the minimal end-to-end change\n3. Add regression tests and run the workspace suite\n\n{style}"
        )
    } else {
        format!("[{model_id} - {effort_label}] {depth} for: \"{short}\"\n\n{style}")
    };
    if options.persistent_mode {
        content.push_str(
            "\n\nPersistent Mode: re-verified the answer across continuation passes (2x max output budget).",
        );
    }

    let seed = fnv1a(&format!("{model_id}|{prompt}|{}", effort.as_str()));
    let effort_ms = match effort {
        ReasoningEffort::Low => 0,
        ReasoningEffort::Medium => 180,
        ReasoningEffort::High => 420,
        ReasoningEffort::ExtraHigh => 760,
    };
    let latency_ms = 220 + (seed % 900) + effort_ms + if options.persistent_mode { 350 } else { 0 };
    let prompt_tokens = estimate_token_count(prompt);
    let completion_tokens = estimate_token_count(&content);
    let tokens_per_sec = if latency_ms == 0 {
        0.0
    } else {
        ((completion_tokens as f32) * 1000.0 / latency_ms as f32 * 10.0).round() / 10.0
    };
    ModelComparisonCandidate {
        model_id: model_id.to_string(),
        content,
        latency_ms,
        prompt_tokens,
        completion_tokens,
        tokens_per_sec,
        error: None,
    }
}

/// Validates the prompt and model list, then builds a deterministic comparison report.
pub fn run_simulated_comparison(
    prompt: &str,
    model_ids: &[String],
    effort: ReasoningEffort,
    options: ComparisonSimOptions,
) -> Result<ModelComparisonReport, ComparisonError> {
    if prompt.trim().is_empty() {
        return Err(ComparisonError::EmptyPrompt);
    }
    let models = validate_comparison_models(model_ids)?;
    let candidates = models
        .iter()
        .map(|m| simulate_comparison_candidate(prompt, m, effort, options))
        .collect();
    Ok(build_comparison_report(prompt, effort, candidates))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ids(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| s.to_string()).collect()
    }

    fn cand(
        model: &str,
        latency: u64,
        tokens: usize,
        error: Option<&str>,
    ) -> ModelComparisonCandidate {
        ModelComparisonCandidate {
            model_id: model.into(),
            content: "x".into(),
            latency_ms: latency,
            prompt_tokens: 4,
            completion_tokens: tokens,
            tokens_per_sec: 1.0,
            error: error.map(|e| e.to_string()),
        }
    }

    #[test]
    fn validate_trims_drops_blanks_and_dedupes_preserving_order() {
        let got = validate_comparison_models(&ids(&[" b ", "", "a", "b", "   ", "c"])).unwrap();
        assert_eq!(got, ids(&["b", "a", "c"]));
    }

    #[test]
    fn validate_rejects_fewer_than_two_unique_models() {
        assert_eq!(
            validate_comparison_models(&ids(&["a", " a ", ""])),
            Err(ComparisonError::TooFewModels { min: 2, got: 1 })
        );
        assert_eq!(
            validate_comparison_models(&[]),
            Err(ComparisonError::TooFewModels { min: 2, got: 0 })
        );
    }

    #[test]
    fn validate_rejects_more_than_four_unique_models() {
        assert_eq!(
            validate_comparison_models(&ids(&["a", "b", "c", "d", "e"])),
            Err(ComparisonError::TooManyModels { max: 4, got: 5 })
        );
        assert!(validate_comparison_models(&ids(&["a", "b", "c", "d"])).is_ok());
    }

    #[test]
    fn estimate_token_count_is_deterministic_and_zero_for_blank() {
        assert_eq!(estimate_token_count(""), 0);
        assert_eq!(estimate_token_count("   \n"), 0);
        assert_eq!(estimate_token_count("abcd"), 1);
        assert_eq!(estimate_token_count("abcde"), 2);
        assert_eq!(estimate_token_count("  abcdefgh  "), 2);
    }

    #[test]
    fn report_picks_fastest_and_most_detailed_ignoring_errors() {
        let report = build_comparison_report(
            "  compare me ",
            ReasoningEffort::High,
            vec![
                cand("a", 900, 50, None),
                cand("b", 300, 20, None),
                cand("c", 10, 999, Some("offline")),
            ],
        );
        assert_eq!(report.prompt, "compare me");
        assert_eq!(report.reasoning_effort, ReasoningEffort::High);
        assert_eq!(report.fastest_model_id.as_deref(), Some("b"));
        assert_eq!(report.most_detailed_model_id.as_deref(), Some("a"));
        assert_eq!(report.candidates.len(), 3);
    }

    #[test]
    fn report_ties_keep_first_candidate_and_all_errors_yield_none() {
        let tie = build_comparison_report(
            "p",
            ReasoningEffort::Low,
            vec![cand("first", 100, 10, None), cand("second", 100, 10, None)],
        );
        assert_eq!(tie.fastest_model_id.as_deref(), Some("first"));
        assert_eq!(tie.most_detailed_model_id.as_deref(), Some("first"));

        let none =
            build_comparison_report("p", ReasoningEffort::Low, vec![cand("a", 1, 1, Some("x"))]);
        assert!(none.fastest_model_id.is_none());
        assert!(none.most_detailed_model_id.is_none());
    }

    #[test]
    fn simulated_candidates_are_deterministic_and_distinct_per_model() {
        let opts = ComparisonSimOptions::default();
        let a = simulate_comparison_candidate(
            "hello",
            "qwen2.5-coder-7b-q4",
            ReasoningEffort::Medium,
            opts,
        );
        let a2 = simulate_comparison_candidate(
            "hello",
            "qwen2.5-coder-7b-q4",
            ReasoningEffort::Medium,
            opts,
        );
        let b = simulate_comparison_candidate(
            "hello",
            "deepseek-r1-distill-8b",
            ReasoningEffort::Medium,
            opts,
        );
        assert_eq!(a, a2);
        assert_ne!(a.content, b.content);
        assert!(a.latency_ms > 0 && a.completion_tokens > 0 && a.tokens_per_sec > 0.0);
        let high =
            simulate_comparison_candidate("hello", "qwen2.5-coder-7b-q4", ReasoningEffort::High, opts);
        assert!(high.content.contains("High"));
        let persistent = simulate_comparison_candidate(
            "hello",
            "qwen2.5-coder-7b-q4",
            ReasoningEffort::Medium,
            ComparisonSimOptions {
                persistent_mode: true,
                plan_mode: false,
            },
        );
        assert!(persistent.content.contains("Persistent Mode"));
        let plan = simulate_comparison_candidate(
            "hello",
            "qwen2.5-coder-7b-q4",
            ReasoningEffort::Medium,
            ComparisonSimOptions {
                persistent_mode: false,
                plan_mode: true,
            },
        );
        assert!(plan.content.contains("Implementation Plan"));
    }

    #[test]
    fn run_simulated_comparison_validates_prompt_and_models() {
        let opts = ComparisonSimOptions::default();
        assert_eq!(
            run_simulated_comparison("  ", &ids(&["a", "b"]), ReasoningEffort::Low, opts),
            Err(ComparisonError::EmptyPrompt)
        );
        assert!(matches!(
            run_simulated_comparison("p", &ids(&["a"]), ReasoningEffort::Low, opts),
            Err(ComparisonError::TooFewModels { .. })
        ));
        let report =
            run_simulated_comparison("p", &ids(&["a", "b", "a", "c"]), ReasoningEffort::Low, opts)
                .unwrap();
        assert_eq!(report.candidates.len(), 3);
        assert!(report.fastest_model_id.is_some());
        let json = serde_json::to_value(&report).unwrap();
        assert_eq!(json["reasoning_effort"], "low");
    }

    #[test]
    fn compare_is_a_reserved_slash_command() {
        assert!(crate::skills::RESERVED_SLASH_COMMANDS.contains(&"/compare"));
    }
}
