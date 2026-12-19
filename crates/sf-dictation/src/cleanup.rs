use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use sf_decision::{ChatMessage, CompletionRequest, ModelProvider};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CleanupStyle {
    Polished,
    Casual,
    Formal,
    Verbatim,
}

impl Default for CleanupStyle {
    fn default() -> Self {
        Self::Polished
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct CleanupConfig {
    pub default_style: CleanupStyle,
    pub per_app_overrides: HashMap<String, CleanupStyle>,
    pub custom_dictionary: HashMap<String, String>,
}

impl CleanupConfig {
    pub fn style_for_app(&self, app_name: Option<&str>) -> CleanupStyle {
        if let Some(app) = app_name {
            if let Some(&style) = self.per_app_overrides.get(app) {
                return style;
            }
        }
        self.default_style
    }
}

/// Pass A: Fast deterministic cleanup (spoken commands, filler stripping, repeat collapse, custom dictionary).
pub fn pass_a_deterministic(raw: &str, custom_dictionary: &HashMap<String, String>) -> String {
    let mut text = replace_phrase_ci(raw, "new paragraph", "\n\n");
    text = replace_phrase_ci(&text, "new line", "\n");
    text = replace_phrase_ci(&text, "question mark", "?");
    text = replace_phrase_ci(&text, "exclamation point", "!");
    text = replace_phrase_ci(&text, "period", ".");
    text = replace_phrase_ci(&text, "comma", ",");

    let lines: Vec<String> = text
        .split('\n')
        .map(|line| clean_line(line, custom_dictionary))
        .collect();

    lines.join("\n").trim().to_string()
}

fn is_token_affix_punct(c: char) -> bool {
    matches!(
        c,
        ',' | '.' | '?' | '!' | ';' | ':' | '"' | '\'' | '(' | ')' | '[' | ']' | '{' | '}'
    )
}

fn split_token_affixes(token: &str) -> (&str, &str, &str) {
    let start = token
        .char_indices()
        .find(|(_, c)| !is_token_affix_punct(*c))
        .map(|(i, _)| i)
        .unwrap_or(token.len());
    let rest = &token[start..];
    let end_in_rest = rest
        .char_indices()
        .rev()
        .find(|(_, c)| !is_token_affix_punct(*c))
        .map(|(i, c)| i + c.len_utf8())
        .unwrap_or(0);
    let end = start + end_in_rest;
    (&token[..start], &token[start..end], &token[end..])
}

fn clean_line(line: &str, custom_dictionary: &HashMap<String, String>) -> String {
    let raw_tokens: Vec<&str> = line.split_whitespace().collect();
    let mut kept: Vec<String> = Vec::with_capacity(raw_tokens.len());

    let dict_lower: HashMap<String, &String> = custom_dictionary
        .iter()
        .map(|(k, v)| (k.to_lowercase(), v))
        .collect();

    for (idx, token) in raw_tokens.iter().enumerate() {
        let (leading_punct, core, trailing_punct) = split_token_affixes(token);
        let lower = core.to_lowercase();

        if matches!(lower.as_str(), "um" | "uh" | "er" | "ah" | "umm" | "uhh") {
            continue;
        }
        if lower == "like" && (idx == 0 || token.ends_with(',') || token.starts_with(',')) {
            continue;
        }

        let word = if let Some(replacement) = dict_lower.get(&lower) {
            format!("{}{}{}", leading_punct, replacement, trailing_punct)
        } else {
            (*token).to_string()
        };

        if let Some(prev) = kept.last_mut() {
            let prev_core = prev.trim_matches(|c: char| !c.is_alphanumeric()).to_lowercase();
            let curr_core = word.trim_matches(|c: char| !c.is_alphanumeric()).to_lowercase();
            if !curr_core.is_empty() && prev_core == curr_core {
                let (_, _, curr_trail) = split_token_affixes(&word);
                if !curr_trail.is_empty() {
                    let prev_has_terminal = prev.ends_with('.') || prev.ends_with('?') || prev.ends_with('!');
                    let curr_has_terminal = curr_trail.contains('.') || curr_trail.contains('?') || curr_trail.contains('!');
                    if !prev_has_terminal && curr_has_terminal {
                        let trimmed_prev = prev.trim_end_matches(|c: char| matches!(c, ',' | ';' | ':'));
                        *prev = format!("{}{}", trimmed_prev, curr_trail);
                    } else if !prev.ends_with(|c: char| is_token_affix_punct(c)) {
                        prev.push_str(curr_trail);
                    }
                }
                continue;
            }
        }

        kept.push(word);
    }

    let mut joined = kept.join(" ");
    for p in [" .", " ,", " ?", " !", " ;", " :"] {
        let tight = p.trim_start();
        while joined.contains(p) {
            joined = joined.replace(p, tight);
        }
    }
    joined.trim().to_string()
}

fn replace_phrase_ci(input: &str, phrase: &str, replacement: &str) -> String {
    let needle = phrase.as_bytes();
    if needle.is_empty() || input.len() < needle.len() {
        return input.to_string();
    }
    let bytes = input.as_bytes();
    let mut result = String::with_capacity(input.len());
    let mut cursor = 0;
    let mut i = 0;

    while i + needle.len() <= bytes.len() {
        if input.is_char_boundary(i)
            && input.is_char_boundary(i + needle.len())
            && bytes[i..i + needle.len()].eq_ignore_ascii_case(needle)
        {
            let left_ok = i == 0 || !bytes[i - 1].is_ascii_alphanumeric();
            let right_ok =
                i + needle.len() == bytes.len() || !bytes[i + needle.len()].is_ascii_alphanumeric();
            if left_ok && right_ok {
                result.push_str(&input[cursor..i]);
                result.push_str(replacement);
                i += needle.len();
                cursor = i;
                continue;
            }
        }
        i += 1;
    }
    result.push_str(&input[cursor..]);
    result
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PassBResult {
    pub text: String,
    pub style_used: CleanupStyle,
    pub fell_back_to_pass_a: bool,
    pub fallback_reason: Option<String>,
}

/// Pass B: Optional LLM polish with per-app style overrides and anti-hallucination guardrails.
pub async fn pass_b_llm_polish(
    pass_a_text: &str,
    app_name: Option<&str>,
    config: &CleanupConfig,
    provider: &dyn ModelProvider,
    model_id: &str,
) -> PassBResult {
    let style = config.style_for_app(app_name);
    if style == CleanupStyle::Verbatim || pass_a_text.trim().is_empty() {
        return PassBResult {
            text: pass_a_text.to_string(),
            style_used: style,
            fell_back_to_pass_a: false,
            fallback_reason: None,
        };
    }

    let req = CompletionRequest {
        model: model_id.to_string(),
        messages: vec![
            ChatMessage::system(format!(
                "DICTATION_POLISH: Clean this transcript in {:?} style. Return ONLY the cleaned text with no preamble. Preserve meaning and question marks.",
                style
            )),
            ChatMessage::user(pass_a_text.to_string()),
        ],
        temperature: Some(0.1),
        max_tokens: Some(256),
        reasoning_effort: None,
        persistent_mode: false,
        plan_mode: false,
    };

    let Ok(resp) = provider.complete(req).await else {
        return PassBResult {
            text: pass_a_text.to_string(),
            style_used: style,
            fell_back_to_pass_a: true,
            fallback_reason: Some("LLM provider unavailable".into()),
        };
    };

    let candidate = resp.content.trim();
    if let Some(reason) = check_pass_b_guardrails(pass_a_text, candidate) {
        return PassBResult {
            text: pass_a_text.to_string(),
            style_used: style,
            fell_back_to_pass_a: true,
            fallback_reason: Some(reason),
        };
    }

    PassBResult {
        text: candidate.to_string(),
        style_used: style,
        fell_back_to_pass_a: false,
        fallback_reason: None,
    }
}

pub fn check_pass_b_guardrails(input: &str, output: &str) -> Option<String> {
    if output.is_empty() {
        return Some("empty output".into());
    }

    let lower = output.to_lowercase();
    for bad_prefix in ["sure,", "here is", "here's", "cleaned text:"] {
        if lower.starts_with(bad_prefix) {
            return Some("assistant preamble detected".into());
        }
    }

    let in_len = input.trim().chars().count().max(1) as f32;
    let out_len = output.chars().count() as f32;
    let ratio = out_len / in_len;
    if !(0.45..=1.65).contains(&ratio) {
        return Some(format!("length ratio {:.2} outside [0.45, 1.65]", ratio));
    }

    if input.trim().ends_with('?') && !output.ends_with('?') {
        return Some("question mark was dropped".into());
    }

    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use async_trait::async_trait;
    use sf_decision::{CompletionResponse, ProviderError};

    struct FixedProvider(String);

    #[async_trait]
    impl ModelProvider for FixedProvider {
        async fn complete(&self, req: CompletionRequest) -> Result<CompletionResponse, ProviderError> {
            Ok(CompletionResponse {
                model: req.model,
                content: self.0.clone(),
                prompt_tokens: 5,
                completion_tokens: 5,
                reasoning_effort: req.reasoning_effort,
                persistent_mode: req.persistent_mode,
                max_tokens_budget: req.max_tokens,
            })
        }
    }

    #[test]
    fn pass_a_strips_fillers_collapses_repeats_applies_commands_and_dictionary() {
        let mut dict = HashMap::new();
        dict.insert("superforge".into(), "Super Forge".into());

        let raw = "um like, open the the superforge repo comma please new line did tests pass question mark";
        let cleaned = pass_a_deterministic(raw, &dict);
        assert_eq!(cleaned, "open the Super Forge repo, please\ndid tests pass?");
    }

    #[tokio::test]
    async fn pass_b_respects_per_app_verbatim_override() {
        let mut cfg = CleanupConfig::default();
        cfg.per_app_overrides.insert("terminal".into(), CleanupStyle::Verbatim);

        let provider = FixedProvider("SHOULD NOT BE CALLED".into());
        let res = pass_b_llm_polish("cargo test", Some("terminal"), &cfg, &provider, "mock").await;
        assert_eq!(res.text, "cargo test");
        assert_eq!(res.style_used, CleanupStyle::Verbatim);
        assert!(!res.fell_back_to_pass_a);
    }

    #[tokio::test]
    async fn pass_b_guardrails_reject_dropped_question_mark_and_preamble() {
        let cfg = CleanupConfig::default();

        let dropped_q = FixedProvider("Did the build pass.".into());
        let r1 = pass_b_llm_polish("did the build pass?", None, &cfg, &dropped_q, "mock").await;
        assert!(r1.fell_back_to_pass_a);
        assert_eq!(r1.text, "did the build pass?");

        let preamble = FixedProvider("Sure, here is the cleaned text: Hello world.".into());
        let r2 = pass_b_llm_polish("hello world", None, &cfg, &preamble, "mock").await;
        assert!(r2.fell_back_to_pass_a);
        assert_eq!(r2.text, "hello world");

        let good = FixedProvider("Did the build pass?".into());
        let r3 = pass_b_llm_polish("did the build pass?", None, &cfg, &good, "mock").await;
        assert!(!r3.fell_back_to_pass_a);
        assert_eq!(r3.text, "Did the build pass?");
    }

    #[test]
    fn pass_a_handles_unicode_case_expansion_without_panic() {
        let dict = HashMap::new();
        // Turkish capital dotted I ('İ', 2 UTF-8 bytes) expands to 3 bytes under to_lowercase()
        let raw = "İSTANBUL report comma check status period";
        let cleaned = pass_a_deterministic(raw, &dict);
        assert_eq!(cleaned, "İSTANBUL report, check status.");
    }

    #[test]
    fn pass_a_handles_question_and_exclamation_on_dictionary_and_fillers() {
        let mut dict = HashMap::new();
        dict.insert("superforge".into(), "Super Forge".into());

        let raw = "um? is superforge? ready for superforge! uh! yes";
        let cleaned = pass_a_deterministic(raw, &dict);
        assert_eq!(cleaned, "is Super Forge? ready for Super Forge! yes");
    }

    #[test]
    fn pass_a_dictionary_preserves_quotes_parens_and_leading_punctuation() {
        let mut dict = HashMap::new();
        dict.insert("superforge".into(), "Super Forge".into());

        let raw = r#"Check "(superforge)" and "superforge", plus [superforge]."#;
        let cleaned = pass_a_deterministic(raw, &dict);
        assert_eq!(
            cleaned,
            r#"Check "(Super Forge)" and "Super Forge", plus [Super Forge]."#
        );
    }

    #[test]
    fn pass_a_repeat_collapse_preserves_terminal_punctuation_after_filler() {
        let dict = HashMap::new();
        let raw = "Ship it, um, it. Did it pass, uh, pass?";
        let cleaned = pass_a_deterministic(raw, &dict);
        assert_eq!(cleaned, "Ship it. Did it pass?");
    }
}
