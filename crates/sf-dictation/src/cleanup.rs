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

/// Pass A with cleanup style: Verbatim preserves raw text (trimmed only),
/// while Polished/Casual/Formal run deterministic cleanup.
pub fn pass_a_with_style(
    raw: &str,
    custom_dictionary: &HashMap<String, String>,
    style: CleanupStyle,
) -> String {
    if style == CleanupStyle::Verbatim {
        return raw.trim().to_string();
    }
    pass_a_deterministic(raw, custom_dictionary)
}

/// Pass A: Fast deterministic cleanup (spoken commands, self-corrections, filler stripping, repeat collapse, custom dictionary).
pub fn pass_a_deterministic(raw: &str, custom_dictionary: &HashMap<String, String>) -> String {
    let mut text = replace_spoken_command(raw, "new paragraph", "\n\n", SpokenCommand::LineBreak);
    text = replace_spoken_command(&text, "new line", "\n", SpokenCommand::LineBreak);
    text = replace_spoken_command(&text, "question mark", "?", SpokenCommand::PunctuationMark);
    text = replace_spoken_command(
        &text,
        "exclamation point",
        "!",
        SpokenCommand::PunctuationMark,
    );
    text = replace_spoken_command(&text, "period", ".", SpokenCommand::Period);
    text = replace_spoken_command(&text, "comma", ",", SpokenCommand::Comma);
    text = tighten_punctuation_spacing(&text);
    text = apply_self_corrections(&text);

    let lines: Vec<String> = text
        .split('\n')
        .map(|line| clean_line(line, custom_dictionary))
        .collect();

    lines.join("\n").trim().to_string()
}

fn tighten_punctuation_spacing(input: &str) -> String {
    let mut out = input.to_string();
    for p in [" .", " ,", " ?", " !", " ;", " :"] {
        let tight = p.trim_start();
        while out.contains(p) {
            out = out.replace(p, tight);
        }
    }
    out
}

/// Deterministic spoken self-correction cleanup (Claude Quick Write style).
///
/// Handles:
/// - "scratch that" / "never mind": drops the preceding clause back to the previous sentence
///   boundary ('.', '?', '!', or '\n') while preserving whatever follows.
/// - "actually, make it <X>" / "actually make it <X>" / "no wait, <X>" / "wait no, <X>":
///   replaces the immediately preceding value/word before the cue with <X>.
fn apply_self_corrections(input: &str) -> String {
    let mut text = apply_clause_cancellation(input);
    text = apply_value_replacement(&text);
    text
}

fn find_phrase_ci_from(input: &str, phrase: &str, start_from: usize) -> Option<(usize, usize)> {
    let needle = phrase.as_bytes();
    if needle.is_empty() || start_from >= input.len() || input.len() - start_from < needle.len() {
        return None;
    }
    let bytes = input.as_bytes();
    let mut i = start_from;
    while i + needle.len() <= bytes.len() {
        if input.is_char_boundary(i)
            && input.is_char_boundary(i + needle.len())
            && bytes[i..i + needle.len()].eq_ignore_ascii_case(needle)
        {
            let left_ok = i == 0 || !input[..i].chars().next_back().is_some_and(char::is_alphanumeric);
            let right_ok = i + needle.len() == bytes.len()
                || !input[i + needle.len()..]
                    .chars()
                    .next()
                    .is_some_and(char::is_alphanumeric);
            if left_ok && right_ok {
                return Some((i, i + needle.len()));
            }
        }
        i += 1;
    }
    None
}

fn capitalize_first_char(s: &str) -> String {
    let mut chars = s.chars();
    match chars.next() {
        None => String::new(),
        Some(first) => {
            let mut out = String::with_capacity(s.len());
            for up in first.to_uppercase() {
                out.push(up);
            }
            out.push_str(chars.as_str());
            out
        }
    }
}

fn apply_clause_cancellation(input: &str) -> String {
    const CUES: &[&str] = &["scratch that", "never mind"];
    let mut text = input.to_string();

    loop {
        let mut earliest: Option<(usize, usize)> = None;
        for cue in CUES {
            if let Some(m) = find_phrase_ci_from(&text, cue, 0) {
                if earliest.is_none_or(|e| m.0 < e.0) {
                    earliest = Some(m);
                }
            }
        }
        let Some((start, end)) = earliest else {
            break;
        };

        let before = &text[..start];
        let after = &text[end..];

        // Find the previous sentence boundary in `before`. A sentence terminator
        // ('.', '?', '!', or a line break) that directly closes the clause right before
        // the cue belongs to the cancelled clause itself ("send it to bob. scratch that
        // send it to alice"), so skip it and keep searching further back.
        let mut search_end = before.trim_end().len();
        let trimmed_before = &before[..search_end];
        if let Some(last) = trimmed_before.chars().next_back() {
            if matches!(last, '.' | '?' | '!' | '\n') {
                search_end -= last.len_utf8();
            }
        }
        let boundary = before[..search_end]
            .char_indices()
            .rev()
            .find(|(_, c)| matches!(c, '.' | '?' | '!' | '\n'))
            .map(|(idx, c)| (idx + c.len_utf8(), c));

        // Trim leading punctuation/separators immediately after the cue
        let after_trimmed = after.trim_start_matches(|c: char| {
            c.is_whitespace() || matches!(c, ',' | ';' | ':' | '-' | '—')
        });

        let mut rebuilt = String::with_capacity(text.len());
        match boundary {
            Some((keep_end, boundary_char)) => {
                rebuilt.push_str(&before[..keep_end]);
                if !after_trimmed.is_empty() {
                    if boundary_char == '\n' {
                        rebuilt.push_str(after_trimmed);
                    } else {
                        rebuilt.push(' ');
                        rebuilt.push_str(&capitalize_first_char(after_trimmed));
                    }
                }
            }
            None => {
                rebuilt.push_str(after_trimmed);
            }
        }

        text = rebuilt;
    }

    text
}

fn apply_value_replacement(input: &str) -> String {
    const CUES: &[&str] = &[
        "actually, make it",
        "actually make it",
        "no, wait,",
        "no wait,",
        "wait, no,",
        "wait no,",
    ];
    let mut text = input.to_string();

    loop {
        let mut earliest: Option<(usize, usize)> = None;
        for cue in CUES {
            if let Some(m) = find_phrase_ci_from(&text, cue, 0) {
                if earliest.is_none_or(|e| m.0 < e.0) {
                    earliest = Some(m);
                }
            }
        }
        let Some((start, end)) = earliest else {
            break;
        };

        let before = &text[..start];
        let after = &text[end..];

        // Strip trailing separator punctuation/whitespace right before the cue
        let before_clean = before.trim_end_matches(|c: char| {
            c.is_whitespace() || matches!(c, ',' | ';' | ':' | '-' | '—')
        });

        // Drop the immediately preceding value/word before the cue
        let prefix = match before_clean.rfind(char::is_whitespace) {
            Some(ws_idx) => &before_clean[..=ws_idx],
            None => "",
        };

        let after_clean = after.trim_start_matches(|c: char| {
            c.is_whitespace() || matches!(c, ',' | ';' | ':' | '-' | '—')
        });

        let mut rebuilt = String::with_capacity(text.len());
        rebuilt.push_str(prefix);
        if !prefix.is_empty() && !prefix.ends_with(char::is_whitespace) && !after_clean.is_empty() {
            rebuilt.push(' ');
        }
        rebuilt.push_str(after_clean);
        text = rebuilt;
    }

    text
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

    for token in raw_tokens.iter() {
        let (leading_punct, core, trailing_punct) = split_token_affixes(token);
        let lower = core.to_lowercase();

        if matches!(lower.as_str(), "um" | "uh" | "er" | "ah" | "umm" | "uhh") {
            continue;
        }
        // "like" is a filler only when set off by a comma ("like, ...", "well, like, ...").
        // A bare sentence-initial "like" is usually meaningful ("Like the previous version, ...").
        if lower == "like" && (token.ends_with(',') || token.starts_with(',')) {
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

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SpokenCommand {
    Period,
    Comma,
    PunctuationMark,
    LineBreak,
}

const DETERMINERS_AND_POSSESSIVES: &[&str] = &[
    "a", "an", "the", "this", "that", "these", "those", "my", "your", "his", "her", "its", "our",
    "their", "any", "each", "every", "some", "another", "one", "no",
];

/// Words that commonly precede "period" when it is used as a noun ("grace period").
const PERIOD_NOUN_MODIFIERS: &[&str] = &[
    "grace", "trial", "waiting", "time", "cooling", "probation", "probationary", "accounting",
    "fiscal", "billing", "reporting", "recovery", "incubation", "latency", "notice", "rest",
    "transition", "adjustment", "observation", "warranty", "subscription", "pay", "sample",
    "hold", "quiet", "quarter", "rental", "lease", "contract", "vesting", "blackout", "peak",
    "holiday", "vacation", "summer", "winter", "fixed", "limited", "extended", "short", "long",
    "same", "entire", "whole", "given", "certain", "brief", "interim", "gestation", "refractory",
    "orbital", "rotation", "review", "evaluation", "introductory", "historical", "menstrual",
    "latent", "drying", "settling", "retention",
];

/// Words that commonly follow a noun "period".
const PERIOD_NOUN_FOLLOWERS: &[&str] = &["of", "piece", "drama", "costume", "film", "movie"];

fn neighbor_word_before(input: &str, start: usize) -> String {
    input[..start]
        .trim_end()
        .rsplit(char::is_whitespace)
        .next()
        .unwrap_or("")
        .trim_matches(|c: char| !c.is_alphanumeric())
        .to_lowercase()
}

fn neighbor_word_after(input: &str, end: usize) -> String {
    input[end..]
        .trim_start()
        .split(char::is_whitespace)
        .next()
        .unwrap_or("")
        .trim_matches(|c: char| !c.is_alphanumeric())
        .to_lowercase()
}

/// True when a spoken punctuation/layout phrase is being used as an ordinary word or noun phrase
/// ("the grace period", "a comma separated list", "start a new line of products") rather than as
/// a dictation command.
fn spoken_phrase_is_lexical(input: &str, start: usize, end: usize, kind: SpokenCommand) -> bool {
    let prev = neighbor_word_before(input, start);
    let next = neighbor_word_after(input, end);
    let prev_is_determiner = DETERMINERS_AND_POSSESSIVES.contains(&prev.as_str());

    match kind {
        SpokenCommand::Period => {
            prev_is_determiner
                || PERIOD_NOUN_MODIFIERS.contains(&prev.as_str())
                || PERIOD_NOUN_FOLLOWERS.contains(&next.as_str())
        }
        SpokenCommand::Comma => {
            prev_is_determiner
                || matches!(prev.as_str(), "oxford" | "serial")
                || matches!(next.as_str(), "separated" | "delimited" | "splice" | "splices")
        }
        SpokenCommand::PunctuationMark => prev_is_determiner,
        SpokenCommand::LineBreak => prev_is_determiner || next == "of",
    }
}

/// Case-insensitive whole-phrase replacement that leaves lexical (non-command) uses untouched.
fn replace_spoken_command(
    input: &str,
    phrase: &str,
    replacement: &str,
    kind: SpokenCommand,
) -> String {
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
            if left_ok
                && right_ok
                && !spoken_phrase_is_lexical(input, i, i + needle.len(), kind)
            {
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

    #[test]
    fn pass_a_with_style_verbatim_preserves_raw_while_polished_cleans() {
        let dict = HashMap::from([("superforge".into(), "Super Forge".into())]);
        let raw = "  um inspect the the superforge workspace build period  ";
        let verbatim = pass_a_with_style(raw, &dict, CleanupStyle::Verbatim);
        assert_eq!(verbatim, "um inspect the the superforge workspace build period");

        let polished = pass_a_with_style(raw, &dict, CleanupStyle::Polished);
        assert_eq!(polished, "inspect the Super Forge workspace build.");
    }

    #[test]
    fn pass_a_self_correction_scratch_that_and_never_mind() {
        let dict = HashMap::new();
        assert_eq!(
            pass_a_deterministic("deploy to staging, scratch that, deploy to prod", &dict),
            "deploy to prod"
        );
        assert_eq!(
            pass_a_deterministic(
                "Tests passed. Deploy to staging, scratch that, run benchmarks.",
                &dict
            ),
            "Tests passed. Run benchmarks."
        );
        assert_eq!(
            pass_a_deterministic("First line\nwrong idea never mind right idea", &dict),
            "First line\nright idea"
        );
        // Verbatim must NOT apply self-corrections
        assert_eq!(
            pass_a_with_style(
                "deploy to staging, scratch that, deploy to prod",
                &dict,
                CleanupStyle::Verbatim
            ),
            "deploy to staging, scratch that, deploy to prod"
        );
    }

    #[test]
    fn pass_a_self_correction_actually_make_it_and_no_wait() {
        let dict = HashMap::new();
        assert_eq!(
            pass_a_deterministic("Let's meet at 3, actually, make it 4", &dict),
            "Let's meet at 4"
        );
        assert_eq!(
            pass_a_deterministic("Let's meet at 3 actually make it 4:30.", &dict),
            "Let's meet at 4:30."
        );
        assert_eq!(
            pass_a_deterministic("Deploy to staging, no wait, production.", &dict),
            "Deploy to production."
        );
        assert_eq!(
            pass_a_deterministic("Use port 3000, wait no, 8080", &dict),
            "Use port 8080"
        );
    }

    #[test]
    fn pass_a_self_correction_is_unicode_safe_and_leaves_normal_text_untouched() {
        let dict = HashMap::new();
        let normal = "Café ☕ deploy ready — let's actually review the metrics.";
        assert_eq!(pass_a_deterministic(normal, &dict), normal);

        let unicode_fix = "Meet at café 3, actually, make it 4 🚀";
        assert_eq!(
            pass_a_deterministic(unicode_fix, &dict),
            "Meet at café 4 🚀"
        );
    }

    #[test]
    fn pass_a_keeps_lexical_period_comma_and_layout_phrases_but_applies_commands() {
        let dict = HashMap::new();
        // Noun uses must survive.
        assert_eq!(
            pass_a_deterministic("the grace period ends Friday", &dict),
            "the grace period ends Friday"
        );
        assert_eq!(
            pass_a_deterministic("the trial period is over period", &dict),
            "the trial period is over."
        );
        assert_eq!(
            pass_a_deterministic("that's a period drama", &dict),
            "that's a period drama"
        );
        assert_eq!(
            pass_a_deterministic("during the period of review", &dict),
            "during the period of review"
        );
        assert_eq!(
            pass_a_deterministic("add a comma separated list", &dict),
            "add a comma separated list"
        );
        assert_eq!(
            pass_a_deterministic("what is a question mark used for", &dict),
            "what is a question mark used for"
        );
        assert_eq!(
            pass_a_deterministic("use an exclamation point sparingly", &dict),
            "use an exclamation point sparingly"
        );
        assert_eq!(
            pass_a_deterministic("start a new line of products", &dict),
            "start a new line of products"
        );
        assert_eq!(
            pass_a_deterministic("the new paragraph is indented", &dict),
            "the new paragraph is indented"
        );

        // Genuine dictation commands still convert.
        assert_eq!(pass_a_deterministic("meet at 3 period", &dict), "meet at 3.");
        assert_eq!(
            pass_a_deterministic(
                "send the report to the team period the deadline is Friday period",
                &dict
            ),
            "send the report to the team. the deadline is Friday."
        );
        assert_eq!(
            pass_a_deterministic("it's 3 pm period new line thanks", &dict),
            "it's 3 pm.\nthanks"
        );
        assert_eq!(
            pass_a_deterministic("hello comma world comma period", &dict),
            "hello, world,."
        );
        assert_eq!(
            pass_a_deterministic("thanks exclamation point", &dict),
            "thanks!"
        );

        // Verbatim never converts anything.
        assert_eq!(
            pass_a_with_style("the grace period ends Friday", &dict, CleanupStyle::Verbatim),
            "the grace period ends Friday"
        );
    }

    #[test]
    fn pass_a_keeps_meaningful_sentence_initial_like_but_strips_comma_filler_like() {
        let dict = HashMap::new();
        assert_eq!(
            pass_a_deterministic("like the previous version, keep it", &dict),
            "like the previous version, keep it"
        );
        assert_eq!(pass_a_deterministic("like I said, it works", &dict), "like I said, it works");
        assert_eq!(pass_a_deterministic("well, like, it works", &dict), "well, it works");
        assert_eq!(pass_a_deterministic("like, open the repo", &dict), "open the repo");
    }

    #[test]
    fn pass_a_scratch_that_drops_clause_closed_by_sentence_terminator() {
        let dict = HashMap::new();
        // Spoken "period" closes the cancelled sentence before the cue.
        assert_eq!(
            pass_a_deterministic(
                "send it to bob period scratch that send it to alice period",
                &dict
            ),
            "send it to alice."
        );
        // Literal terminators ('.', '?', '!') directly before the cue close the cancelled clause.
        assert_eq!(
            pass_a_deterministic("send it to bob. scratch that send it to alice", &dict),
            "send it to alice"
        );
        assert_eq!(
            pass_a_deterministic("are you free? scratch that, are you available tomorrow?", &dict),
            "are you available tomorrow?"
        );
        assert_eq!(
            pass_a_deterministic("great work! never mind, thanks anyway", &dict),
            "thanks anyway"
        );
        // Earlier sentences are still preserved; only the terminated cancelled clause is dropped.
        assert_eq!(
            pass_a_deterministic("keep this. drop this. scratch that use this.", &dict),
            "keep this. Use this."
        );
        assert_eq!(
            pass_a_deterministic(
                "Intro done period keep this period drop this period scratch that use this",
                &dict
            ),
            "Intro done. Use this"
        );
        // Cue with nothing after it removes the cancelled sentence entirely.
        assert_eq!(pass_a_deterministic("hello period scratch that", &dict), "");
        // Existing comma-separated behaviour is unchanged.
        assert_eq!(
            pass_a_deterministic(
                "Tests passed. Deploy to staging, scratch that, run benchmarks.",
                &dict
            ),
            "Tests passed. Run benchmarks."
        );
    }
}
