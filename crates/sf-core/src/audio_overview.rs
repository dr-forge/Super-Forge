//! Local-First Audio Overview Studio: transforms local notes, workspace docs,
//! and chat transcripts into structured multi-speaker spoken briefings
//! (Brief, Deep Dive, Panel) with Interactive Q&A and Markdown / WebVTT export.

use std::collections::HashSet;

use serde::{Deserialize, Serialize};
use thiserror::Error;

pub const MAX_AUDIO_SOURCES: usize = 12;
pub const MAX_SOURCE_CONTENT_CHARS: usize = 16_000;
pub const MAX_QUESTION_CHARS: usize = 500;
const WORDS_PER_MINUTE: usize = 150;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum AudioOverviewFormat {
    /// Single-speaker concise executive briefing (< 2 min target).
    Brief,
    /// Two-host conversational deep dive supporting Interactive Q&A.
    #[default]
    DeepDive,
    /// Four-speaker roundtable (Host, Analyst, Engineer, Critic).
    Panel,
}

impl AudioOverviewFormat {
    pub fn label(&self) -> &'static str {
        match self {
            AudioOverviewFormat::Brief => "Brief (1 speaker)",
            AudioOverviewFormat::DeepDive => "Deep Dive (2 hosts + Q&A)",
            AudioOverviewFormat::Panel => "Panel (4 speakers)",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum AudioOverviewStyle {
    #[default]
    Conversational,
    Documentary,
    Debate,
    StudyGuide,
}

impl AudioOverviewStyle {
    pub fn label(&self) -> &'static str {
        match self {
            AudioOverviewStyle::Conversational => "Conversational",
            AudioOverviewStyle::Documentary => "Documentary",
            AudioOverviewStyle::Debate => "Debate",
            AudioOverviewStyle::StudyGuide => "Study Guide",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum AudioExportFormat {
    #[default]
    Markdown,
    WebVtt,
}

#[derive(Debug, Error, PartialEq, Eq)]
pub enum AudioOverviewError {
    #[error("at least one non-empty local source is required")]
    NoSources,
    #[error("at most {MAX_AUDIO_SOURCES} sources are supported, got {0}")]
    TooManySources(usize),
    #[error("source '{0}' exceeds maximum length of {MAX_SOURCE_CONTENT_CHARS} characters")]
    SourceTooLong(String),
    #[error("question must not be empty")]
    EmptyQuestion,
    #[error("question must be at most {MAX_QUESTION_CHARS} characters, got {0}")]
    QuestionTooLong(usize),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AudioSourceInput {
    pub id: String,
    pub title: String,
    pub content: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AudioSpeaker {
    pub id: String,
    pub name: String,
    pub role: String,
    pub voice_hint: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AudioTurn {
    pub id: String,
    pub speaker_id: String,
    pub speaker_name: String,
    pub role: String,
    pub text: String,
    pub start_sec: u32,
    pub duration_secs: u32,
    #[serde(default)]
    pub citations: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AudioQaExchange {
    pub id: String,
    pub question: String,
    pub grounded: bool,
    pub answer_turns: Vec<AudioTurn>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AudioOverviewRequest {
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub format: AudioOverviewFormat,
    #[serde(default)]
    pub style: AudioOverviewStyle,
    pub sources: Vec<AudioSourceInput>,
    #[serde(default)]
    pub focus_prompt: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AudioOverview {
    pub id: String,
    pub title: String,
    pub format: AudioOverviewFormat,
    pub style: AudioOverviewStyle,
    pub speakers: Vec<AudioSpeaker>,
    pub turns: Vec<AudioTurn>,
    pub total_duration_secs: u32,
    pub source_titles: Vec<String>,
    #[serde(default)]
    pub qa_exchanges: Vec<AudioQaExchange>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AudioQaRequest {
    pub overview: AudioOverview,
    pub sources: Vec<AudioSourceInput>,
    pub question: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AudioExportResult {
    pub filename: String,
    pub mime_type: String,
    pub format: AudioExportFormat,
    pub content: String,
    pub byte_size: usize,
}

fn speakers_for_format(format: AudioOverviewFormat) -> Vec<AudioSpeaker> {
    match format {
        AudioOverviewFormat::Brief => vec![AudioSpeaker {
            id: "brief-host".into(),
            name: "Elena".into(),
            role: "Briefing Narrator".into(),
            voice_hint: "clear, brisk, executive".into(),
        }],
        AudioOverviewFormat::DeepDive => vec![
            AudioSpeaker {
                id: "host-a".into(),
                name: "Maya".into(),
                role: "Lead Host".into(),
                voice_hint: "warm, curious, structured".into(),
            },
            AudioSpeaker {
                id: "host-b".into(),
                name: "Leo".into(),
                role: "Technical Co-Host".into(),
                voice_hint: "analytical, grounded, crisp".into(),
            },
        ],
        AudioOverviewFormat::Panel => vec![
            AudioSpeaker {
                id: "panel-mod".into(),
                name: "Maya".into(),
                role: "Moderator".into(),
                voice_hint: "steady, synthesizing".into(),
            },
            AudioSpeaker {
                id: "panel-analyst".into(),
                name: "Leo".into(),
                role: "Research Analyst".into(),
                voice_hint: "data-driven, thorough".into(),
            },
            AudioSpeaker {
                id: "panel-eng".into(),
                name: "Priya".into(),
                role: "Systems Engineer".into(),
                voice_hint: "pragmatic, architectural".into(),
            },
            AudioSpeaker {
                id: "panel-critic".into(),
                name: "Marcus".into(),
                role: "Critical Reviewer".into(),
                voice_hint: "skeptical, risk-focused".into(),
            },
        ],
    }
}

fn estimate_duration_secs(text: &str) -> u32 {
    let words = text.split_whitespace().count();
    let raw = (words * 60).div_ceil(WORDS_PER_MINUTE);
    (raw as u32).max(3)
}

fn clean_sources(sources: &[AudioSourceInput]) -> Result<Vec<AudioSourceInput>, AudioOverviewError> {
    if sources.len() > MAX_AUDIO_SOURCES {
        return Err(AudioOverviewError::TooManySources(sources.len()));
    }
    let mut cleaned = Vec::new();
    for (idx, src) in sources.iter().enumerate() {
        let content = src.content.trim();
        if content.is_empty() {
            continue;
        }
        let title = if src.title.trim().is_empty() {
            format!("Source {}", idx + 1)
        } else {
            src.title.trim().to_string()
        };
        if content.chars().count() > MAX_SOURCE_CONTENT_CHARS {
            return Err(AudioOverviewError::SourceTooLong(title));
        }
        let id = if src.id.trim().is_empty() {
            format!("src-{}", idx + 1)
        } else {
            src.id.trim().to_string()
        };
        cleaned.push(AudioSourceInput {
            id,
            title,
            content: content.to_string(),
        });
    }
    if cleaned.is_empty() {
        return Err(AudioOverviewError::NoSources);
    }
    Ok(cleaned)
}

fn extract_key_sentences(content: &str, max_sentences: usize) -> Vec<String> {
    let mut sentences = Vec::new();
    for line in content.lines() {
        let trimmed = line
            .trim()
            .trim_start_matches('#')
            .trim_start_matches('-')
            .trim_start_matches('*')
            .trim();
        if trimmed.len() < 12 {
            continue;
        }
        for part in trimmed.split_inclusive(['.', '!', '?']) {
            let s = part.split_whitespace().collect::<Vec<_>>().join(" ");
            if s.len() >= 14 {
                sentences.push(truncate_chars(&s, 220));
                if sentences.len() >= max_sentences {
                    return sentences;
                }
            }
        }
        if sentences.is_empty() && !trimmed.is_empty() {
            sentences.push(truncate_chars(
                &trimmed.split_whitespace().collect::<Vec<_>>().join(" "),
                220,
            ));
            if sentences.len() >= max_sentences {
                return sentences;
            }
        }
    }
    if sentences.is_empty() {
        let flat = content.split_whitespace().collect::<Vec<_>>().join(" ");
        if !flat.is_empty() {
            sentences.push(truncate_chars(&flat, 220));
        }
    }
    sentences
}

fn truncate_chars(s: &str, max_chars: usize) -> String {
    if s.chars().count() <= max_chars {
        s.to_string()
    } else {
        let mut out: String = s.chars().take(max_chars.saturating_sub(1)).collect();
        out.push('…');
        out
    }
}

fn style_opener(style: AudioOverviewStyle, title: &str, count: usize) -> String {
    let plural = if count == 1 { "source" } else { "sources" };
    match style {
        AudioOverviewStyle::Conversational => format!(
            "Welcome to your local Super Forge audio overview of \"{title}\". We are unpacking {count} local {plural} with zero cloud upload."
        ),
        AudioOverviewStyle::Documentary => format!(
            "Episode brief: \"{title}\". Drawing strictly from {count} verified local {plural}, here is the full narrative arc."
        ),
        AudioOverviewStyle::Debate => format!(
            "Today on the Super Forge roundtable: \"{title}\". We have {count} local {plural} on the table—let's stress-test the claims and trade-offs."
        ),
        AudioOverviewStyle::StudyGuide => format!(
            "Study session: \"{title}\". Let's break down {count} local {plural} into clear takeaways you can review and quiz yourself on."
        ),
    }
}

fn style_followup(style: AudioOverviewStyle, source_title: &str, excerpt: &str) -> String {
    match style {
        AudioOverviewStyle::Conversational => format!(
            "What stands out in {source_title} is this: {excerpt} That connects directly to the core goal here."
        ),
        AudioOverviewStyle::Documentary => format!(
            "The record in {source_title} underscores the point: {excerpt}"
        ),
        AudioOverviewStyle::Debate => format!(
            "Hold on—let's examine the trade-off from {source_title}: {excerpt} We should weigh what happens if that assumption breaks."
        ),
        AudioOverviewStyle::StudyGuide => format!(
            "Key concept to remember from {source_title}: {excerpt} Notice how this anchors the rest of the material."
        ),
    }
}

/// Generates a deterministic, citation-grounded local Audio Overview.
pub fn generate_audio_overview(
    req: &AudioOverviewRequest,
) -> Result<AudioOverview, AudioOverviewError> {
    let sources = clean_sources(&req.sources)?;
    let speakers = speakers_for_format(req.format);
    let source_titles: Vec<String> = sources.iter().map(|s| s.title.clone()).collect();
    let title = req
        .title
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .unwrap_or_else(|| {
            if source_titles.len() == 1 {
                format!("Audio Overview: {}", source_titles[0])
            } else {
                format!(
                    "Audio Overview: {} (+{} more)",
                    source_titles[0],
                    source_titles.len() - 1
                )
            }
        });

    let focus_clause = req
        .focus_prompt
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|f| format!(" Focus lens: {}.", truncate_chars(f, 140)))
        .unwrap_or_default();

    let mut turns: Vec<AudioTurn> = Vec::new();
    let mut cursor_sec: u32 = 0;

    let mut push_turn = |speaker_idx: usize, text: String, citations: Vec<String>| {
        let sp = &speakers[speaker_idx % speakers.len()];
        let duration_secs = estimate_duration_secs(&text);
        let id = format!("turn-{}", turns.len() + 1);
        turns.push(AudioTurn {
            id,
            speaker_id: sp.id.clone(),
            speaker_name: sp.name.clone(),
            role: sp.role.clone(),
            text,
            start_sec: cursor_sec,
            duration_secs,
            citations,
        });
        cursor_sec += duration_secs;
    };

    // Opening turn
    let opener = format!(
        "{}{focus_clause}",
        style_opener(req.style, &title, sources.len())
    );
    push_turn(0, opener, source_titles.clone());

    // Source walkthrough turns
    let max_per_source = match req.format {
        AudioOverviewFormat::Brief => 1,
        AudioOverviewFormat::DeepDive => 2,
        AudioOverviewFormat::Panel => 2,
    };

    let mut turn_speaker = 1usize;
    for src in &sources {
        let highlights = extract_key_sentences(&src.content, max_per_source);
        if let Some(first) = highlights.first() {
            let line = match req.format {
                AudioOverviewFormat::Brief => {
                    format!("From {}: {first}", src.title)
                }
                AudioOverviewFormat::DeepDive => {
                    format!("Let's look at {}. The primary point is: {first}", src.title)
                }
                AudioOverviewFormat::Panel => {
                    format!(
                        "Looking at {} from a practical angle: {first}",
                        src.title
                    )
                }
            };
            push_turn(turn_speaker, line, vec![src.title.clone()]);
            turn_speaker += 1;
        }
        if req.format != AudioOverviewFormat::Brief {
            if let Some(second) = highlights.get(1) {
                let line = style_followup(req.style, &src.title, second);
                push_turn(turn_speaker, line, vec![src.title.clone()]);
                turn_speaker += 1;
            }
        }
    }

    // Panel critic synthesis turn for 4-speaker Panel format
    if req.format == AudioOverviewFormat::Panel {
        let critic_text = format!(
            "Before we wrap, the main risk to watch across {} is relying on unverified assumptions—keep every decision tied back to the cited local notes.",
            source_titles.join(", ")
        );
        push_turn(3, critic_text, source_titles.clone());
    }

    // Closing turn
    let closing = match req.format {
        AudioOverviewFormat::Brief => format!(
            "That wraps your concise local brief on \"{title}\". All {} sources remain strictly on your device.",
            sources.len()
        ),
        AudioOverviewFormat::DeepDive => format!(
            "That is our deep dive on \"{title}\". Jump into Interactive Q&A below anytime to ask us a follow-up question grounded in your local sources."
        ),
        AudioOverviewFormat::Panel => format!(
            "Great discussion from the whole panel on \"{title}\". Use Interactive Q&A below or export the timestamped script and WebVTT captions."
        ),
    };
    push_turn(0, closing, source_titles.clone());

    Ok(AudioOverview {
        id: format!("audio-{}", slugify(&title)),
        title,
        format: req.format,
        style: req.style,
        speakers,
        turns,
        total_duration_secs: cursor_sec,
        source_titles,
        qa_exchanges: Vec::new(),
    })
}

fn tokenize(s: &str) -> HashSet<String> {
    s.to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|tok| tok.len() >= 3)
        .map(ToString::to_string)
        .collect()
}

/// Interactive Q&A: lets the user ask the hosts a follow-up question grounded strictly
/// in the provided local sources without fabricating facts.
pub fn ask_audio_hosts(req: &AudioQaRequest) -> Result<AudioOverview, AudioOverviewError> {
    let question = req.question.trim();
    if question.is_empty() {
        return Err(AudioOverviewError::EmptyQuestion);
    }
    let q_len = question.chars().count();
    if q_len > MAX_QUESTION_CHARS {
        return Err(AudioOverviewError::QuestionTooLong(q_len));
    }
    let sources = clean_sources(&req.sources)?;

    let q_tokens = tokenize(question);
    let mut best_matches: Vec<(usize, &AudioSourceInput, String)> = Vec::new();

    for src in &sources {
        let mut best_sentence = String::new();
        let mut best_score = 0usize;
        for sentence in extract_key_sentences(&src.content, 12) {
            let s_tokens = tokenize(&sentence);
            let overlap = q_tokens.intersection(&s_tokens).count();
            if overlap > best_score {
                best_score = overlap;
                best_sentence = sentence;
            }
        }
        // Also check title overlap
        let title_overlap = q_tokens.intersection(&tokenize(&src.title)).count();
        let total_score = best_score + title_overlap;
        if total_score > 0 {
            if best_sentence.is_empty() {
                best_sentence = extract_key_sentences(&src.content, 1)
                    .into_iter()
                    .next()
                    .unwrap_or_default();
            }
            best_matches.push((total_score, src, best_sentence));
        }
    }

    best_matches.sort_by_key(|a| std::cmp::Reverse(a.0));
    best_matches.truncate(2);

    let mut updated = req.overview.clone();
    let speakers = if updated.speakers.is_empty() {
        speakers_for_format(updated.format)
    } else {
        updated.speakers.clone()
    };

    let mut cursor_sec = updated.total_duration_secs;
    let qa_index = updated.qa_exchanges.len() + 1;
    let mut answer_turns = Vec::new();
    let grounded = !best_matches.is_empty();

    if grounded {
        let (_, primary_src, primary_excerpt) = &best_matches[0];
        let sp0 = &speakers[0];
        let t1_text = format!(
            "Great listener question: \"{}\". According to {}, {}",
            truncate_chars(question, 120),
            primary_src.title,
            primary_excerpt
        );
        let d1 = estimate_duration_secs(&t1_text);
        answer_turns.push(AudioTurn {
            id: format!("qa-{qa_index}-1"),
            speaker_id: sp0.id.clone(),
            speaker_name: sp0.name.clone(),
            role: sp0.role.clone(),
            text: t1_text,
            start_sec: cursor_sec,
            duration_secs: d1,
            citations: vec![primary_src.title.clone()],
        });
        cursor_sec += d1;

        if speakers.len() > 1 {
            let sp1 = &speakers[1];
            let (t2_text, c2) = if let Some((_, sec_src, sec_excerpt)) = best_matches.get(1) {
                (
                    format!(
                        "To build on that from {}: {}",
                        sec_src.title, sec_excerpt
                    ),
                    vec![sec_src.title.clone()],
                )
            } else {
                (
                    format!(
                        "That is the clearest evidence we have in {}—add another local note if you want us to cross-check additional angles.",
                        primary_src.title
                    ),
                    vec![primary_src.title.clone()],
                )
            };
            let d2 = estimate_duration_secs(&t2_text);
            answer_turns.push(AudioTurn {
                id: format!("qa-{qa_index}-2"),
                speaker_id: sp1.id.clone(),
                speaker_name: sp1.name.clone(),
                role: sp1.role.clone(),
                text: t2_text,
                start_sec: cursor_sec,
                duration_secs: d2,
                citations: c2,
            });
            cursor_sec += d2;
        }
    } else {
        let sp0 = &speakers[0];
        let t1_text = format!(
            "We checked all {} local source{} for \"{}\", and none of the provided notes directly cover that topic. Add a local document or paste notes on it so we can answer without guessing.",
            sources.len(),
            if sources.len() == 1 { "" } else { "s" },
            truncate_chars(question, 120),
        );
        let d1 = estimate_duration_secs(&t1_text);
        answer_turns.push(AudioTurn {
            id: format!("qa-{qa_index}-1"),
            speaker_id: sp0.id.clone(),
            speaker_name: sp0.name.clone(),
            role: sp0.role.clone(),
            text: t1_text,
            start_sec: cursor_sec,
            duration_secs: d1,
            citations: Vec::new(),
        });
        cursor_sec += d1;
    }

    updated.qa_exchanges.push(AudioQaExchange {
        id: format!("qa-{qa_index}"),
        question: question.to_string(),
        grounded,
        answer_turns,
    });
    updated.total_duration_secs = cursor_sec;
    Ok(updated)
}

fn format_mm_ss(sec: u32) -> String {
    let m = sec / 60;
    let s = sec % 60;
    format!("{m:02}:{s:02}")
}

fn format_vtt_ts(sec: u32) -> String {
    let h = sec / 3600;
    let m = (sec % 3600) / 60;
    let s = sec % 60;
    format!("{h:02}:{m:02}:{s:02}.000")
}

fn slugify(title: &str) -> String {
    let mut slug = String::new();
    let mut last_dash = true;
    for c in title.chars() {
        if c.is_ascii_alphanumeric() {
            slug.push(c.to_ascii_lowercase());
            last_dash = false;
        } else if !last_dash {
            slug.push('-');
            last_dash = true;
        }
        if slug.len() >= 48 {
            break;
        }
    }
    let slug = slug.trim_matches('-').to_string();
    if slug.is_empty() {
        "audio-overview".to_string()
    } else {
        slug
    }
}

/// Exports the audio overview (including any Interactive Q&A turns) as Markdown or WebVTT.
pub fn export_audio_overview(
    overview: &AudioOverview,
    format: AudioExportFormat,
) -> AudioExportResult {
    let slug = slugify(&overview.title);
    match format {
        AudioExportFormat::Markdown => {
            let mut out = String::new();
            out.push_str(&format!("# {}

", overview.title));
            out.push_str(&format!(
                "_Local-First Audio Overview · {} · {} · Est. duration {}_

",
                overview.format.label(),
                overview.style.label(),
                format_mm_ss(overview.total_duration_secs)
            ));
            out.push_str("## Cast
");
            for sp in &overview.speakers {
                out.push_str(&format!(
                    "- **{}** ({}) — _{}_
",
                    sp.name, sp.role, sp.voice_hint
                ));
            }
            out.push_str("
## Sources
");
            for title in &overview.source_titles {
                out.push_str(&format!("- {title}
"));
            }
            out.push_str("
## Script

");
            for turn in &overview.turns {
                let cite = if turn.citations.is_empty() {
                    String::new()
                } else {
                    format!(" _[Sources: {}]_", turn.citations.join(", "))
                };
                out.push_str(&format!(
                    "**[{}] {} ({})**: {}{}

",
                    format_mm_ss(turn.start_sec),
                    turn.speaker_name,
                    turn.role,
                    turn.text,
                    cite
                ));
            }
            if !overview.qa_exchanges.is_empty() {
                out.push_str("## Interactive Q&A

");
                for qa in &overview.qa_exchanges {
                    out.push_str(&format!("### Q: {}

", qa.question));
                    for turn in &qa.answer_turns {
                        let cite = if turn.citations.is_empty() {
                            String::new()
                        } else {
                            format!(" _[Sources: {}]_", turn.citations.join(", "))
                        };
                        out.push_str(&format!(
                            "**[{}] {}**: {}{}

",
                            format_mm_ss(turn.start_sec),
                            turn.speaker_name,
                            turn.text,
                            cite
                        ));
                    }
                }
            }
            let byte_size = out.len();
            AudioExportResult {
                filename: format!("{slug}.md"),
                mime_type: "text/markdown;charset=utf-8".into(),
                format,
                content: out,
                byte_size,
            }
        }
        AudioExportFormat::WebVtt => {
            let mut out = String::from("WEBVTT

");
            let mut all_turns: Vec<&AudioTurn> = overview.turns.iter().collect();
            for qa in &overview.qa_exchanges {
                all_turns.extend(qa.answer_turns.iter());
            }
            for (idx, turn) in all_turns.iter().enumerate() {
                let start = format_vtt_ts(turn.start_sec);
                let end = format_vtt_ts(turn.start_sec + turn.duration_secs);
                out.push_str(&format!(
                    "{}
{} --> {}
<v {}>{}

",
                    idx + 1,
                    start,
                    end,
                    turn.speaker_name,
                    turn.text
                ));
            }
            let byte_size = out.len();
            AudioExportResult {
                filename: format!("{slug}.vtt"),
                mime_type: "text/vtt;charset=utf-8".into(),
                format,
                content: out,
                byte_size,
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_sources() -> Vec<AudioSourceInput> {
        vec![
            AudioSourceInput {
                id: "s1".into(),
                title: "Architecture Notes".into(),
                content: "Super Forge runs a Rust workspace with local-first inference. Every model slot supports Ollama and llama.cpp with zero cloud telemetry.".into(),
            },
            AudioSourceInput {
                id: "s2".into(),
                title: "Latency Benchmarks".into(),
                content: "Local Q4 models achieve 45 tokens per second on consumer GPUs. Cold start completes under 900 milliseconds.".into(),
            },
        ]
    }

    #[test]
    fn generates_brief_deep_dive_and_panel_with_exact_speakers_and_timestamps() {
        for (format, expected_speakers) in [
            (AudioOverviewFormat::Brief, 1usize),
            (AudioOverviewFormat::DeepDive, 2usize),
            (AudioOverviewFormat::Panel, 4usize),
        ] {
            let overview = generate_audio_overview(&AudioOverviewRequest {
                title: Some("Sprint Review".into()),
                format,
                style: AudioOverviewStyle::Conversational,
                sources: sample_sources(),
                focus_prompt: Some("Highlight local speed".into()),
            })
            .unwrap();

            assert_eq!(overview.speakers.len(), expected_speakers);
            assert!(overview.turns.len() >= 3);
            assert!(overview.total_duration_secs > 0);
            // Verify monotonic non-overlapping cue timestamps
            let mut expected_start = 0;
            for turn in &overview.turns {
                assert_eq!(turn.start_sec, expected_start);
                assert!(turn.duration_secs >= 3);
                expected_start += turn.duration_secs;
            }
            assert_eq!(expected_start, overview.total_duration_secs);
        }
    }

    #[test]
    fn interactive_qa_grounds_answers_in_sources_and_refuses_to_hallucinate() {
        let sources = sample_sources();
        let overview = generate_audio_overview(&AudioOverviewRequest {
            title: None,
            format: AudioOverviewFormat::DeepDive,
            style: AudioOverviewStyle::StudyGuide,
            sources: sources.clone(),
            focus_prompt: None,
        })
        .unwrap();

        let with_grounded_qa = ask_audio_hosts(&AudioQaRequest {
            overview: overview.clone(),
            sources: sources.clone(),
            question: "What throughput do local Q4 models achieve in latency benchmarks?".into(),
        })
        .unwrap();
        assert_eq!(with_grounded_qa.qa_exchanges.len(), 1);
        assert!(with_grounded_qa.qa_exchanges[0].grounded);
        assert!(with_grounded_qa.qa_exchanges[0].answer_turns[0]
            .citations
            .contains(&"Latency Benchmarks".to_string()));
        assert!(with_grounded_qa.total_duration_secs > overview.total_duration_secs);

        let with_ungrounded_qa = ask_audio_hosts(&AudioQaRequest {
            overview: with_grounded_qa,
            sources,
            question: "What is the recipe for sourdough focaccia?".into(),
        })
        .unwrap();
        assert_eq!(with_ungrounded_qa.qa_exchanges.len(), 2);
        assert!(!with_ungrounded_qa.qa_exchanges[1].grounded);
        assert!(with_ungrounded_qa.qa_exchanges[1].answer_turns[0]
            .citations
            .is_empty());
    }

    #[test]
    fn exports_valid_markdown_and_webvtt() {
        let overview = generate_audio_overview(&AudioOverviewRequest {
            title: Some("Local Audio Test".into()),
            format: AudioOverviewFormat::DeepDive,
            style: AudioOverviewStyle::Documentary,
            sources: sample_sources(),
            focus_prompt: None,
        })
        .unwrap();

        let md = export_audio_overview(&overview, AudioExportFormat::Markdown);
        assert!(md.filename.ends_with(".md"));
        assert!(md.content.contains("# Local Audio Test"));
        assert!(md.content.contains("## Script"));
        assert!(md.content.contains("Architecture Notes"));

        let vtt = export_audio_overview(&overview, AudioExportFormat::WebVtt);
        assert!(vtt.filename.ends_with(".vtt"));
        assert!(vtt.content.starts_with("WEBVTT

"));
        assert!(vtt.content.contains("00:00:00.000 --> "));
        assert!(vtt.content.contains("<v Maya>"));
    }

    #[test]
    fn rejects_empty_sources_and_empty_questions() {
        let err = generate_audio_overview(&AudioOverviewRequest {
            title: None,
            format: AudioOverviewFormat::Brief,
            style: AudioOverviewStyle::Conversational,
            sources: vec![],
            focus_prompt: None,
        })
        .unwrap_err();
        assert_eq!(err, AudioOverviewError::NoSources);

        let overview = generate_audio_overview(&AudioOverviewRequest {
            title: None,
            format: AudioOverviewFormat::Brief,
            style: AudioOverviewStyle::Conversational,
            sources: sample_sources(),
            focus_prompt: None,
        })
        .unwrap();
        let q_err = ask_audio_hosts(&AudioQaRequest {
            overview,
            sources: sample_sources(),
            question: "   ".into(),
        })
        .unwrap_err();
        assert_eq!(q_err, AudioOverviewError::EmptyQuestion);
    }
}
