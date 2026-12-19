//! Transcript search & export: find-in-conversation across chats and portable
//! Markdown / JSON transcript exports of the active branch (or every branch).

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use thiserror::Error;

/// Longest accepted search query (in characters).
pub const MAX_TRANSCRIPT_QUERY_CHARS: usize = 200;
/// Characters of context kept on each side of a match inside a snippet.
const SNIPPET_CONTEXT_CHARS: usize = 48;
/// Default cap on cross-chat search hits.
const DEFAULT_SEARCH_LIMIT: usize = 50;

#[derive(Debug, Error, PartialEq, Eq)]
pub enum TranscriptError {
    #[error("search query must not be empty")]
    EmptyQuery,
    #[error("search query must be at most {MAX_TRANSCRIPT_QUERY_CHARS} characters, got {0}")]
    QueryTooLong(usize),
    #[error("transcript has no messages to export")]
    EmptyTranscript,
}

/// One message node of a conversation tree, as owned by the desktop client.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TranscriptMessage {
    pub id: String,
    #[serde(default)]
    pub parent_id: Option<String>,
    pub role: String,
    pub content: String,
    #[serde(default)]
    pub model_used: Option<String>,
    #[serde(default)]
    pub timestamp: Option<String>,
    #[serde(default)]
    pub created_at_ms: Option<u64>,
}

/// A conversation to search, with its active branch head.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TranscriptSession {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub messages: Vec<TranscriptMessage>,
    #[serde(default)]
    pub active_head_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TranscriptSearchRequest {
    pub query: String,
    #[serde(default)]
    pub case_sensitive: bool,
    /// Search every branch instead of only each chat's active branch.
    #[serde(default)]
    pub include_inactive_branches: bool,
    #[serde(default)]
    pub limit: Option<usize>,
    #[serde(default)]
    pub sessions: Vec<TranscriptSession>,
}

/// One matching message. `message_index` is the 0-based position on the searched path.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TranscriptSearchHit {
    pub session_id: String,
    pub session_title: String,
    pub message_id: String,
    pub message_index: usize,
    pub role: String,
    /// False when the hit lives on an inactive sibling branch.
    pub on_active_branch: bool,
    pub occurrences: usize,
    pub snippet: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TranscriptSearchResult {
    pub query: String,
    pub total_hits: usize,
    pub total_occurrences: usize,
    pub sessions_matched: usize,
    pub truncated: bool,
    pub hits: Vec<TranscriptSearchHit>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum TranscriptExportFormat {
    #[default]
    Markdown,
    Json,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum TranscriptExportScope {
    #[default]
    ActiveBranch,
    AllBranches,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TranscriptExportRequest {
    pub title: String,
    #[serde(default)]
    pub format: TranscriptExportFormat,
    #[serde(default)]
    pub scope: TranscriptExportScope,
    #[serde(default)]
    pub messages: Vec<TranscriptMessage>,
    #[serde(default)]
    pub active_head_id: Option<String>,
    /// Optional ISO-8601 timestamp recorded in the export header.
    #[serde(default)]
    pub exported_at: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TranscriptExport {
    pub filename: String,
    pub mime_type: String,
    pub format: TranscriptExportFormat,
    pub scope: TranscriptExportScope,
    pub content: String,
    pub byte_size: usize,
    pub message_count: usize,
    pub user_message_count: usize,
    pub assistant_message_count: usize,
    pub estimated_tokens: usize,
}

fn normalize_query(query: &str) -> Result<String, TranscriptError> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Err(TranscriptError::EmptyQuery);
    }
    let len = trimmed.chars().count();
    if len > MAX_TRANSCRIPT_QUERY_CHARS {
        return Err(TranscriptError::QueryTooLong(len));
    }
    Ok(trimmed.to_string())
}

fn fold(s: &str, case_sensitive: bool) -> Vec<char> {
    if case_sensitive {
        s.chars().collect()
    } else {
        s.chars().flat_map(char::to_lowercase).collect()
    }
}

/// Non-overlapping occurrence count of `query` in `content`.
pub fn count_occurrences(content: &str, query: &str, case_sensitive: bool) -> usize {
    let hay = fold(content, case_sensitive);
    let needle = fold(query, case_sensitive);
    if needle.is_empty() || needle.len() > hay.len() {
        return 0;
    }
    let mut count = 0;
    let mut i = 0;
    while i + needle.len() <= hay.len() {
        if hay[i..i + needle.len()] == needle[..] {
            count += 1;
            i += needle.len();
        } else {
            i += 1;
        }
    }
    count
}

/// Character span `(start, end)` of the first occurrence of `query` in `content`.
/// Handles Unicode characters whose `to_lowercase()` expands to multiple chars
/// (e.g. Turkish `'İ'` -> `"i\u{307}"`) consistently with `count_occurrences`.
fn char_span_of(content: &str, query: &str, case_sensitive: bool) -> Option<(usize, usize)> {
    let chars: Vec<char> = content.chars().collect();
    let needle = fold(query, case_sensitive);
    if needle.is_empty() {
        return None;
    }
    for start in 0..chars.len() {
        let mut folded: Vec<char> = Vec::new();
        let mut end = start;
        while end < chars.len() && folded.len() < needle.len() {
            if case_sensitive {
                folded.push(chars[end]);
            } else {
                folded.extend(chars[end].to_lowercase());
            }
            end += 1;
        }
        if folded.starts_with(&needle) {
            return Some((start, end));
        }
    }
    None
}

/// Single-line snippet around the first occurrence, with ellipses when truncated.
pub fn build_snippet(content: &str, query: &str, case_sensitive: bool) -> String {
    let flat: Vec<char> = content
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .collect();
    let flat_str: String = flat.iter().collect();
    let flat_query = query.split_whitespace().collect::<Vec<_>>().join(" ");
    let (at, match_end) = char_span_of(&flat_str, &flat_query, case_sensitive)
        .unwrap_or((0, flat_query.chars().count().min(flat.len())));
    let start = at.saturating_sub(SNIPPET_CONTEXT_CHARS);
    let end = (match_end + SNIPPET_CONTEXT_CHARS).min(flat.len());
    let mut out = String::new();
    if start > 0 {
        out.push('…');
    }
    out.extend(&flat[start..end]);
    if end < flat.len() {
        out.push('…');
    }
    out
}

/// Root-to-head path of the branch ending at `head` (cycle-safe). When `head` is
/// `None` or unknown, falls back to the most recently created leaf.
fn branch_path<'a>(
    messages: &'a [TranscriptMessage],
    head: Option<&str>,
) -> Vec<&'a TranscriptMessage> {
    let by_id: HashMap<&str, &TranscriptMessage> =
        messages.iter().map(|m| (m.id.as_str(), m)).collect();
    let mut cursor: Option<&TranscriptMessage> = head.and_then(|h| by_id.get(h).copied());
    if cursor.is_none() {
        let parents: HashSet<&str> =
            messages.iter().filter_map(|m| m.parent_id.as_deref()).collect();
        cursor = messages
            .iter()
            .enumerate()
            .filter(|(_, m)| !parents.contains(m.id.as_str()))
            .max_by_key(|(i, m)| (m.created_at_ms.unwrap_or(0), *i))
            .map(|(_, m)| m);
    }
    let mut path = Vec::new();
    let mut seen = HashSet::new();
    while let Some(node) = cursor {
        if !seen.insert(node.id.as_str()) {
            break;
        }
        path.push(node);
        cursor = node.parent_id.as_deref().and_then(|p| by_id.get(p).copied());
    }
    path.reverse();
    path
}

fn has_tree_links(messages: &[TranscriptMessage]) -> bool {
    messages.iter().any(|m| m.parent_id.is_some())
}

/// Messages of the active branch in order. Flat lists without parent links or a head are returned as-is.
pub fn active_branch_messages(
    messages: &[TranscriptMessage],
    head: Option<&str>,
) -> Vec<TranscriptMessage> {
    if !has_tree_links(messages) && head.is_none() {
        return messages.to_vec();
    }
    branch_path(messages, head).into_iter().cloned().collect()
}

/// Searches chat transcripts for `query`, returning per-message hits with snippets.
pub fn search_transcripts(
    req: &TranscriptSearchRequest,
) -> Result<TranscriptSearchResult, TranscriptError> {
    let query = normalize_query(&req.query)?;
    let limit = req.limit.unwrap_or(DEFAULT_SEARCH_LIMIT).max(1);
    let mut hits = Vec::new();
    let mut total_occurrences = 0;
    let mut matched_sessions = HashSet::new();

    for session in &req.sessions {
        let tree = has_tree_links(&session.messages) || session.active_head_id.is_some();
        let active: HashSet<&str> = if tree {
            branch_path(&session.messages, session.active_head_id.as_deref())
                .iter()
                .map(|m| m.id.as_str())
                .collect()
        } else {
            session.messages.iter().map(|m| m.id.as_str()).collect()
        };
        let candidates: Vec<&TranscriptMessage> = if req.include_inactive_branches || !tree {
            session.messages.iter().collect()
        } else {
            branch_path(&session.messages, session.active_head_id.as_deref())
        };
        for (index, msg) in candidates.iter().enumerate() {
            if msg.content.trim().is_empty() {
                continue;
            }
            let occurrences = count_occurrences(&msg.content, &query, req.case_sensitive);
            if occurrences == 0 {
                continue;
            }
            total_occurrences += occurrences;
            matched_sessions.insert(session.id.clone());
            hits.push(TranscriptSearchHit {
                session_id: session.id.clone(),
                session_title: session.title.clone(),
                message_id: msg.id.clone(),
                message_index: index,
                role: msg.role.clone(),
                on_active_branch: active.contains(msg.id.as_str()),
                occurrences,
                snippet: build_snippet(&msg.content, &query, req.case_sensitive),
            });
        }
    }

    let total_hits = hits.len();
    let truncated = total_hits > limit;
    hits.truncate(limit);
    Ok(TranscriptSearchResult {
        query,
        total_hits,
        total_occurrences,
        sessions_matched: matched_sessions.len(),
        truncated,
        hits,
    })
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
        "chat".to_string()
    } else {
        slug
    }
}

fn role_label(role: &str) -> &str {
    match role {
        "user" => "You",
        "assistant" => "Super Forge",
        "system" => "System",
        "tool" => "Tool",
        other => other,
    }
}

fn estimate_tokens(text: &str) -> usize {
    text.chars().count().div_ceil(4)
}

fn scope_label(scope: TranscriptExportScope) -> &'static str {
    match scope {
        TranscriptExportScope::ActiveBranch => "active branch",
        TranscriptExportScope::AllBranches => "all branches",
    }
}

fn render_markdown(
    title: &str,
    exported_at: Option<&str>,
    msgs: &[TranscriptMessage],
    scope: TranscriptExportScope,
) -> String {
    let mut out = String::new();
    out.push_str(&format!("# {title}\n\n"));
    out.push_str(&format!(
        "_Exported from Super Forge · {} · {} message{}_\n",
        scope_label(scope),
        msgs.len(),
        if msgs.len() == 1 { "" } else { "s" }
    ));
    if let Some(at) = exported_at.map(str::trim).filter(|s| !s.is_empty()) {
        out.push_str(&format!("_Exported at {at}_\n"));
    }
    for m in msgs {
        out.push_str("\n---\n\n");
        let mut meta = vec![format!("## {}", role_label(&m.role))];
        if let Some(model) = m.model_used.as_deref().filter(|s| !s.is_empty()) {
            if m.role != "user" {
                meta.push(format!("`{model}`"));
            }
        }
        if let Some(ts) = m.timestamp.as_deref().filter(|s| !s.is_empty()) {
            meta.push(ts.to_string());
        }
        out.push_str(&meta.join(" · "));
        out.push('\n');
        if scope == TranscriptExportScope::AllBranches {
            if let Some(parent) = m.parent_id.as_deref() {
                out.push_str(&format!("\n_parent: {parent}_\n"));
            }
        }
        out.push('\n');
        out.push_str(m.content.trim_end());
        out.push('\n');
    }
    out
}

#[derive(Serialize)]
struct JsonExport<'a> {
    format: &'static str,
    title: &'a str,
    scope: TranscriptExportScope,
    exported_at: Option<&'a str>,
    message_count: usize,
    active_head_id: Option<&'a str>,
    messages: &'a [TranscriptMessage],
}

/// Exports a conversation transcript as Markdown or JSON with exact byte size.
pub fn export_transcript(
    req: &TranscriptExportRequest,
) -> Result<TranscriptExport, TranscriptError> {
    let selected: Vec<TranscriptMessage> = match req.scope {
        TranscriptExportScope::ActiveBranch => {
            active_branch_messages(&req.messages, req.active_head_id.as_deref())
        }
        TranscriptExportScope::AllBranches => req.messages.clone(),
    }
    .into_iter()
    .filter(|m| !m.content.trim().is_empty())
    .collect();
    if selected.is_empty() {
        return Err(TranscriptError::EmptyTranscript);
    }
    let title = if req.title.trim().is_empty() {
        "Untitled chat"
    } else {
        req.title.trim()
    };
    let exported_at = req.exported_at.as_deref();
    let (content, ext, mime) = match req.format {
        TranscriptExportFormat::Markdown => (
            render_markdown(title, exported_at, &selected, req.scope),
            "md",
            "text/markdown",
        ),
        TranscriptExportFormat::Json => {
            let doc = JsonExport {
                format: "super-forge-transcript",
                title,
                scope: req.scope,
                exported_at,
                message_count: selected.len(),
                active_head_id: req.active_head_id.as_deref(),
                messages: &selected,
            };
            (
                serde_json::to_string_pretty(&doc).unwrap_or_default() + "\n",
                "json",
                "application/json",
            )
        }
    };
    let scope_suffix = match req.scope {
        TranscriptExportScope::ActiveBranch => "",
        TranscriptExportScope::AllBranches => "-all-branches",
    };
    Ok(TranscriptExport {
        filename: format!("super-forge-{}{}.{}", slugify(title), scope_suffix, ext),
        mime_type: mime.to_string(),
        format: req.format,
        scope: req.scope,
        byte_size: content.len(),
        message_count: selected.len(),
        user_message_count: selected.iter().filter(|m| m.role == "user").count(),
        assistant_message_count: selected.iter().filter(|m| m.role == "assistant").count(),
        estimated_tokens: selected.iter().map(|m| estimate_tokens(&m.content)).sum(),
        content,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn msg(id: &str, parent: Option<&str>, role: &str, content: &str, t: u64) -> TranscriptMessage {
        TranscriptMessage {
            id: id.into(),
            parent_id: parent.map(str::to_string),
            role: role.into(),
            content: content.into(),
            model_used: Some("qwen-local".into()),
            timestamp: Some("04:00 AM".into()),
            created_at_ms: Some(t),
        }
    }

    /// root u1 -> a1 -> u2 -> a2 (active) and sibling u2b -> a2b (inactive)
    fn branched() -> Vec<TranscriptMessage> {
        vec![
            msg("u1", None, "user", "Debug the Zephyr kernel boot", 1),
            msg("a1", Some("u1"), "assistant", "Zephyr boots via the MCUBoot chain.", 2),
            msg("u2", Some("a1"), "user", "Now explain zephyr devicetree overlays", 3),
            msg("a2", Some("u2"), "assistant", "Overlays patch the base devicetree.", 4),
            msg("u2b", Some("a1"), "user", "Instead, explain zephyr power management", 5),
            msg("a2b", Some("u2b"), "assistant", "Power management uses PM states.", 6),
        ]
    }

    fn search(query: &str, case_sensitive: bool, all: bool, limit: Option<usize>) -> TranscriptSearchResult {
        search_transcripts(&TranscriptSearchRequest {
            query: query.into(),
            case_sensitive,
            include_inactive_branches: all,
            limit,
            sessions: vec![TranscriptSession {
                id: "s1".into(),
                title: "Zephyr chat".into(),
                messages: branched(),
                active_head_id: Some("a2".into()),
            }],
        })
        .unwrap()
    }

    #[test]
    fn search_is_case_insensitive_and_scoped_to_active_branch_by_default() {
        let r = search("ZEPHYR", false, false, None);
        assert_eq!(r.total_hits, 3);
        assert_eq!(r.sessions_matched, 1);
        assert!(r.hits.iter().all(|h| h.on_active_branch));
        assert_eq!(r.hits[2].message_id, "u2");
        assert_eq!(r.hits[2].message_index, 2);

        let all = search("zephyr", false, true, None);
        assert_eq!(all.total_hits, 4);
        let inactive = all.hits.iter().find(|h| h.message_id == "u2b").unwrap();
        assert!(!inactive.on_active_branch);
    }

    #[test]
    fn search_counts_occurrences_and_builds_unicode_safe_snippets() {
        let content = format!("{} needle Needle needle {}", "é".repeat(80), "ü".repeat(80));
        let r = search_transcripts(&TranscriptSearchRequest {
            query: "needle".into(),
            case_sensitive: false,
            include_inactive_branches: false,
            limit: None,
            sessions: vec![TranscriptSession {
                id: "s".into(),
                title: "t".into(),
                messages: vec![msg("m", None, "assistant", &content, 1)],
                active_head_id: None,
            }],
        })
        .unwrap();
        assert_eq!(r.total_occurrences, 3);
        assert_eq!(r.hits[0].occurrences, 3);
        let snip = &r.hits[0].snippet;
        assert!(snip.starts_with('…') && snip.ends_with('…'));
        assert!(snip.contains("needle Needle needle"));
        assert_eq!(count_occurrences("aaaa", "aa", true), 2);
    }

    #[test]
    fn search_rejects_empty_and_overlong_queries() {
        let req = |q: String| TranscriptSearchRequest {
            query: q,
            case_sensitive: false,
            include_inactive_branches: false,
            limit: None,
            sessions: vec![],
        };
        assert_eq!(search_transcripts(&req("   ".into())), Err(TranscriptError::EmptyQuery));
        assert_eq!(
            search_transcripts(&req("x".repeat(201))),
            Err(TranscriptError::QueryTooLong(201))
        );
    }

    #[test]
    fn search_case_sensitive_and_limit_report_truncation() {
        let insensitive = search("zephyr", false, false, Some(1));
        assert_eq!(insensitive.total_hits, 3);
        assert_eq!(insensitive.hits.len(), 1);
        assert!(insensitive.truncated);

        let sensitive = search("Zephyr", true, false, None);
        assert_eq!(sensitive.total_hits, 2);
        assert!(!sensitive.truncated);
        assert_eq!(sensitive.hits[0].message_id, "u1");
    }

    fn export_req(
        format: TranscriptExportFormat,
        scope: TranscriptExportScope,
    ) -> TranscriptExportRequest {
        TranscriptExportRequest {
            title: "Zephyr: Boot & Debug!".into(),
            format,
            scope,
            messages: branched(),
            active_head_id: Some("a2".into()),
            exported_at: Some("2026-12-19T12:00:00Z".into()),
        }
    }

    #[test]
    fn markdown_export_follows_active_branch_and_excludes_inactive_siblings() {
        let e = export_transcript(&export_req(
            TranscriptExportFormat::Markdown,
            TranscriptExportScope::ActiveBranch,
        ))
        .unwrap();
        assert_eq!(e.filename, "super-forge-zephyr-boot-debug.md");
        assert_eq!(e.message_count, 4);
        assert_eq!(e.user_message_count, 2);
        assert_eq!(e.assistant_message_count, 2);
        assert!(e.content.starts_with("# Zephyr: Boot & Debug!\n"));
        assert!(e.content.contains("## You · 04:00 AM\n\nDebug the Zephyr kernel boot"));
        assert!(e.content.contains("## Super Forge · `qwen-local` · 04:00 AM"));
        assert!(e.content.contains("devicetree overlays"));
        assert!(!e.content.contains("power management"));
        assert_eq!(e.byte_size, e.content.len());

        let all = export_transcript(&export_req(
            TranscriptExportFormat::Markdown,
            TranscriptExportScope::AllBranches,
        ))
        .unwrap();
        assert_eq!(all.message_count, 6);
        assert_eq!(all.filename, "super-forge-zephyr-boot-debug-all-branches.md");
        assert!(all.content.contains("power management"));
        assert!(all.content.contains("_parent: a1_"));
    }

    #[test]
    fn json_export_round_trips_messages_and_rejects_empty_transcripts() {
        let e = export_transcript(&export_req(
            TranscriptExportFormat::Json,
            TranscriptExportScope::ActiveBranch,
        ))
        .unwrap();
        assert_eq!(e.filename, "super-forge-zephyr-boot-debug.json");
        assert_eq!(e.mime_type, "application/json");
        let v: serde_json::Value = serde_json::from_str(&e.content).unwrap();
        assert_eq!(v["format"], "super-forge-transcript");
        assert_eq!(v["message_count"], 4);
        assert_eq!(v["messages"][3]["id"], "a2");

        let empty = TranscriptExportRequest {
            messages: vec![],
            ..export_req(TranscriptExportFormat::Json, TranscriptExportScope::ActiveBranch)
        };
        assert_eq!(export_transcript(&empty), Err(TranscriptError::EmptyTranscript));
    }

    #[test]
    fn build_snippet_centers_on_multiline_and_multi_space_query_matches() {
        let prefix = "introductory filler text ".repeat(12);
        let content = format!("{prefix}error:\n  connection   refused on port 8080");
        let query = "error:\n  connection   refused";
        assert_eq!(count_occurrences(&content, query, false), 1);
        let snippet = build_snippet(&content, query, false);
        assert!(
            snippet.contains("error: connection refused"),
            "expected snippet to center on flattened multi-space/newline match, got: {snippet}"
        );
        assert!(
            snippet.starts_with('…'),
            "expected leading ellipsis when match is deep in message, got: {snippet}"
        );
    }

    #[test]
    fn build_snippet_centers_on_unicode_case_expanding_match() {
        // Turkish capital dotted I ('İ', U+0130) expands to two chars ("i\u{307}") under to_lowercase().
        // Before the fix, count_occurrences matched "i" against 'İ' but char_index_of returned None
        // (because ['i', '\u{307}'] != ['i']) and build_snippet fell back to offset 0.
        let no_i_prefix = "alpha beta gamma ".repeat(15);
        let content = format!("{no_i_prefix}İstanbul hub");
        assert_eq!(count_occurrences(&content, "i", false), 1);
        let snippet = build_snippet(&content, "i", false);
        assert!(
            snippet.contains("İstanbul"),
            "expected snippet to center on case-expanding İ for query 'i', got: {snippet}"
        );
        assert!(
            snippet.starts_with('…'),
            "expected leading ellipsis when match is deep in message, got: {snippet}"
        );
    }
}
