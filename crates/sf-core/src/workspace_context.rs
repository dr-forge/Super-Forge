//! Workspace @-mention context picker with explicit token budgets.
//!
//! Users attach workspace files or folders to a turn by typing "@" in the composer or using the
//! "+" attach menu. Every entry carries a token estimate, and the resolved context block is capped
//! by a token budget: oversized files are truncated on a line boundary and reported, never silently
//! dropped. A path-only mode attaches just the path.

use serde::{Deserialize, Serialize};

/// Default token budget for all @-attached context in one turn.
pub const DEFAULT_WORKSPACE_CONTEXT_BUDGET: usize = 1_200;
/// Upper bound a caller may request for the per-turn context budget.
pub const MAX_WORKSPACE_CONTEXT_BUDGET: usize = 16_000;
/// Maximum number of picker results returned for one query.
pub const MAX_WORKSPACE_SEARCH_RESULTS: usize = 20;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WorkspaceEntryKind {
    File,
    Directory,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WorkspaceFileEntry {
    pub path: String,
    pub kind: WorkspaceEntryKind,
    pub language: String,
    pub content: String,
}

/// Picker row: metadata only, no file content.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WorkspaceFileSummary {
    pub path: String,
    pub kind: WorkspaceEntryKind,
    pub language: String,
    pub line_count: usize,
    pub token_estimate: usize,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ContextAttachMode {
    #[default]
    Inline,
    PathOnly,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ResolveContextRequest {
    #[serde(default)]
    pub paths: Vec<String>,
    #[serde(default)]
    pub mode: ContextAttachMode,
    #[serde(default)]
    pub token_budget: Option<usize>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ResolvedContextStatus {
    Included,
    Truncated,
    PathOnly,
    OmittedBudget,
    NotFound,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ResolvedContextItem {
    pub path: String,
    pub kind: WorkspaceEntryKind,
    pub status: ResolvedContextStatus,
    /// Token estimate of the full file or directory listing.
    pub full_tokens: usize,
    /// Tokens of content actually placed in the context block.
    pub included_tokens: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ResolvedContextBlock {
    pub markdown: String,
    pub items: Vec<ResolvedContextItem>,
    pub mode: ContextAttachMode,
    pub token_budget: usize,
    pub total_tokens: usize,
    pub truncated: bool,
}

#[derive(Debug, Clone)]
pub struct WorkspaceIndex {
    entries: Vec<WorkspaceFileEntry>,
}

pub fn estimate_context_tokens(text: &str) -> usize {
    let chars = text.chars().count();
    if chars == 0 {
        0
    } else {
        chars.div_ceil(4)
    }
}

fn language_for_path(path: &str) -> &'static str {
    match path.rsplit('.').next().unwrap_or("") {
        "rs" => "rust",
        "ts" | "tsx" => "typescript",
        "js" => "javascript",
        "json" => "json",
        "md" => "markdown",
        "toml" => "toml",
        "css" => "css",
        _ => "text",
    }
}

fn file(path: &str, content: &str) -> WorkspaceFileEntry {
    WorkspaceFileEntry {
        path: path.to_string(),
        kind: WorkspaceEntryKind::File,
        language: language_for_path(path).to_string(),
        content: content.to_string(),
    }
}

/// Normalizes a user-typed mention: strips a leading "@", "./" and trailing "/".
pub fn normalize_mention_path(raw: &str) -> String {
    let mut p = raw.trim();
    if let Some(rest) = p.strip_prefix('@') {
        p = rest;
    }
    if let Some(rest) = p.strip_prefix("./") {
        p = rest;
    }
    p.trim_end_matches('/').to_string()
}

fn subsequence_match(haystack: &str, needle: &str) -> bool {
    let mut chars = haystack.chars();
    needle.chars().all(|n| chars.any(|h| h == n))
}

/// Large synthetic design doc so truncation under a small budget is exercised deterministically.
fn architecture_doc() -> String {
    let mut out = String::from("# Super Forge Architecture Notes\n\n");
    for i in 1..=60 {
        out.push_str(&format!(
            "## Section {i}\nThe desktop shell talks to the Rust core through Tauri IPC commands, and the browser preview talks to the local mock server over HTTP. Section {i} records a design decision and its rationale.\n\n"
        ));
    }
    out
}

impl WorkspaceIndex {
    pub fn new(files: Vec<WorkspaceFileEntry>) -> Self {
        Self { entries: files }
    }

    /// Built-in local workspace snapshot used by the desktop app and mock server.
    pub fn with_defaults() -> Self {
        let arch = architecture_doc();
        Self::new(vec![
            file(
                "README.md",
                "# Super Forge\n\nLocal-first AI workspace with a Rust core, Tauri v2 desktop shell, and a local mock server.\n\n## Layout\n- crates/sf-core: sessions, skills, memory, RAG\n- crates/sf-dictation: dictation state machine and cleanup\n- apps/desktop: React UI and Tauri IPC\n",
            ),
            file(
                "SUPERFORGE.md",
                "# Workspace Rules\n\n- Prefer small, focused changes with regression tests.\n- Keep local data on this machine; never upload workspace files.\n- Run cargo test --workspace before merging.\n",
            ),
            file(
                "Cargo.toml",
                "[workspace]\nmembers = [\"crates/sf-core\", \"crates/sf-models\", \"crates/sf-decision\", \"crates/sf-dictation\", \"crates/sf-mock-server\"]\nresolver = \"2\"\n",
            ),
            file(
                "crates/sf-core/src/lib.rs",
                "pub mod context;\npub mod memory;\npub mod rag;\npub mod session;\npub mod skills;\n\npub use session::{ChatSession, MessageNode};\n",
            ),
            file(
                "crates/sf-core/src/routines.rs",
                "//! Local scheduled routines.\n\npub enum RoutineCadence {\n    Hourly,\n    Daily,\n    Weekly,\n}\n\npub struct RoutineRegistry {\n    routines: Vec<Routine>,\n}\n\nimpl RoutineRegistry {\n    pub fn run_now(&mut self, id: &str) -> Option<RoutineRun> {\n        // Decision-Model safety policy is checked before a run is recorded.\n        self.routines.iter().find(|r| r.id == id).map(Routine::simulate_run)\n    }\n}\n",
            ),
            file(
                "crates/sf-decision/src/engine.rs",
                "//! Decision Model routing and command safety assessment.\n\npub fn assess_command_safety(command: &str) -> CommandSafetyAssessment {\n    let destructive = [\"rm -rf\", \"mkfs\", \"dd if=\"];\n    let blocked = destructive.iter().any(|d| command.contains(d));\n    CommandSafetyAssessment { blocked, requires_approval: command.contains(\"sudo\") }\n}\n",
            ),
            file(
                "crates/sf-dictation/src/cleanup.rs",
                "//! Two-pass dictation cleanup.\n\n/// Pass A: deterministic cleanup of fillers, repeats, spoken punctuation, and self-corrections.\npub fn pass_a_deterministic(raw: &str) -> String {\n    raw.trim().to_string()\n}\n",
            ),
            file(
                "apps/desktop/src/App.tsx",
                "export function App() {\n  const [theme, setTheme] = useState<ThemeMode>(\"dark\");\n  // Composer, sidebar, Artifact Canvas, and drawers are composed here.\n  return <div className=\"app-shell\" data-theme={theme} />;\n}\n",
            ),
            file(
                "apps/desktop/src/components/Composer.tsx",
                "export function Composer(props: ComposerProps) {\n  // Rounded composer with + attach, slash commands, @ mentions, mic, and send/stop controls.\n  return <div className=\"composer-card\" />;\n}\n",
            ),
            file("docs/architecture.md", &arch),
        ])
    }

    fn directories(&self) -> Vec<String> {
        let mut dirs: Vec<String> = Vec::new();
        for entry in &self.entries {
            let parts: Vec<&str> = entry.path.split('/').collect();
            for i in 1..parts.len() {
                let dir = parts[..i].join("/");
                if !dirs.contains(&dir) {
                    dirs.push(dir);
                }
            }
        }
        dirs.sort();
        dirs
    }

    fn directory_listing(&self, dir: &str) -> Vec<String> {
        let prefix = format!("{dir}/");
        let mut children: Vec<String> = Vec::new();
        for entry in &self.entries {
            if let Some(rest) = entry.path.strip_prefix(&prefix) {
                let child = match rest.split_once('/') {
                    Some((sub, _)) => format!("{sub}/"),
                    None => rest.to_string(),
                };
                if !children.contains(&child) {
                    children.push(child);
                }
            }
        }
        children.sort();
        children
    }

    fn summary_for_file(entry: &WorkspaceFileEntry) -> WorkspaceFileSummary {
        WorkspaceFileSummary {
            path: entry.path.clone(),
            kind: entry.kind,
            language: entry.language.clone(),
            line_count: entry.content.lines().count(),
            token_estimate: estimate_context_tokens(&entry.content),
        }
    }

    fn summary_for_dir(&self, dir: &str) -> WorkspaceFileSummary {
        let listing = self.directory_listing(dir).join("\n");
        WorkspaceFileSummary {
            path: dir.to_string(),
            kind: WorkspaceEntryKind::Directory,
            language: "directory".to_string(),
            line_count: listing.lines().count(),
            token_estimate: estimate_context_tokens(&listing),
        }
    }

    pub fn list_entries(&self) -> Vec<WorkspaceFileSummary> {
        let mut out: Vec<WorkspaceFileSummary> =
            self.entries.iter().map(Self::summary_for_file).collect();
        for dir in self.directories() {
            out.push(self.summary_for_dir(&dir));
        }
        out.sort_by(|a, b| a.path.cmp(&b.path));
        out
    }

    /// Fuzzy search ranked by: exact path, basename prefix, path prefix, basename substring,
    /// path substring, then subsequence.
    pub fn search(&self, query: &str, limit: usize) -> Vec<WorkspaceFileSummary> {
        let q = normalize_mention_path(query).to_lowercase();
        let limit = if limit == 0 {
            MAX_WORKSPACE_SEARCH_RESULTS
        } else {
            limit.min(MAX_WORKSPACE_SEARCH_RESULTS)
        };
        let mut scored: Vec<(u8, WorkspaceFileSummary)> = Vec::new();
        for entry in self.list_entries() {
            let path = entry.path.to_lowercase();
            let base = path.rsplit('/').next().unwrap_or(&path).to_string();
            let score = if q.is_empty() {
                1
            } else if path == q {
                6
            } else if base.starts_with(&q) {
                5
            } else if path.starts_with(&q) {
                4
            } else if base.contains(&q) {
                3
            } else if path.contains(&q) {
                2
            } else if subsequence_match(&path, &q) {
                1
            } else {
                0
            };
            if score > 0 {
                scored.push((score, entry));
            }
        }
        scored.sort_by(|a, b| {
            b.0.cmp(&a.0)
                .then_with(|| a.1.path.len().cmp(&b.1.path.len()))
                .then_with(|| a.1.path.cmp(&b.1.path))
        });
        scored.into_iter().take(limit).map(|(_, e)| e).collect()
    }

    fn lookup(&self, path: &str) -> Option<(WorkspaceEntryKind, String, String)> {
        if let Some(entry) = self.entries.iter().find(|e| e.path == path) {
            return Some((entry.kind, entry.language.clone(), entry.content.clone()));
        }
        if self.directories().iter().any(|d| d == path) {
            return Some((
                WorkspaceEntryKind::Directory,
                "directory".to_string(),
                self.directory_listing(path).join("\n"),
            ));
        }
        None
    }


    /// Resolves attached mentions into one context block under a token budget.
    pub fn resolve(&self, req: &ResolveContextRequest) -> ResolvedContextBlock {
        let budget = req
            .token_budget
            .unwrap_or(DEFAULT_WORKSPACE_CONTEXT_BUDGET)
            .clamp(1, MAX_WORKSPACE_CONTEXT_BUDGET);

        let mut paths: Vec<String> = Vec::new();
        for raw in &req.paths {
            let p = normalize_mention_path(raw);
            if !p.is_empty() && !paths.contains(&p) {
                paths.push(p);
            }
        }

        let mut sections: Vec<String> = Vec::new();
        let mut items: Vec<ResolvedContextItem> = Vec::new();
        let mut used = 0usize;
        let mut truncated = false;

        for path in paths {
            let Some((kind, language, content)) = self.lookup(&path) else {
                truncated = true;
                items.push(ResolvedContextItem {
                    path: path.clone(),
                    kind: WorkspaceEntryKind::File,
                    status: ResolvedContextStatus::NotFound,
                    full_tokens: 0,
                    included_tokens: 0,
                });
                sections.push(format!("### @{path} (not found in workspace index)"));
                continue;
            };
            let full_tokens = estimate_context_tokens(&content);

            if req.mode == ContextAttachMode::PathOnly {
                let note = format!(
                    "### @{path} (path only, ~{full_tokens} tokens if read)\nAttached by path; contents not inlined."
                );
                let cost = estimate_context_tokens(&note);
                let status = if used + cost <= budget {
                    used += cost;
                    sections.push(note);
                    ResolvedContextStatus::PathOnly
                } else {
                    truncated = true;
                    ResolvedContextStatus::OmittedBudget
                };
                items.push(ResolvedContextItem {
                    path,
                    kind,
                    status,
                    full_tokens,
                    included_tokens: 0,
                });
                continue;
            }

            let remaining = budget.saturating_sub(used);
            if remaining == 0 {
                truncated = true;
                items.push(ResolvedContextItem {
                    path,
                    kind,
                    status: ResolvedContextStatus::OmittedBudget,
                    full_tokens,
                    included_tokens: 0,
                });
                continue;
            }

            let (body, status) = if full_tokens <= remaining {
                (content.clone(), ResolvedContextStatus::Included)
            } else {
                truncated = true;
                (
                    truncate_to_tokens(&content, remaining),
                    ResolvedContextStatus::Truncated,
                )
            };
            let included_tokens = estimate_context_tokens(&body);
            // A truncated file consumes the rest of the budget, so later mentions are reported as
            // omitted instead of squeezing into leftover tokens.
            used = if status == ResolvedContextStatus::Truncated {
                budget
            } else {
                used + included_tokens
            };
            let header = if status == ResolvedContextStatus::Truncated {
                format!(
                    "### @{path} (truncated: ~{included_tokens} of ~{full_tokens} tokens, budget {budget})"
                )
            } else {
                format!("### @{path} (~{full_tokens} tokens)")
            };
            let fence_lang = if kind == WorkspaceEntryKind::Directory {
                "text"
            } else {
                language.as_str()
            };
            sections.push(format!("{header}\n```{fence_lang}\n{}\n```", body.trim_end()));
            items.push(ResolvedContextItem {
                path,
                kind,
                status,
                full_tokens,
                included_tokens,
            });
        }

        let omitted: Vec<String> = items
            .iter()
            .filter(|i| i.status == ResolvedContextStatus::OmittedBudget)
            .map(|i| format!("@{}", i.path))
            .collect();
        if !omitted.is_empty() {
            sections.push(format!(
                "_Omitted because the {budget}-token context budget was exhausted: {}_",
                omitted.join(", ")
            ));
        }

        let markdown = if sections.is_empty() {
            String::new()
        } else {
            format!(
                "<workspace_context budget_tokens=\"{budget}\">\n{}\n</workspace_context>",
                sections.join("\n\n")
            )
        };
        let total_tokens = estimate_context_tokens(&markdown);

        ResolvedContextBlock {
            markdown,
            items,
            mode: req.mode,
            token_budget: budget,
            total_tokens,
            truncated,
        }
    }
}

/// Truncates text to roughly `max_tokens` tokens, preferring a line boundary and never splitting
/// a UTF-8 character.
fn truncate_to_tokens(text: &str, max_tokens: usize) -> String {
    let max_chars = max_tokens.saturating_mul(4);
    if text.chars().count() <= max_chars {
        return text.to_string();
    }
    let cut: String = text.chars().take(max_chars).collect();
    let body = match cut.rfind('\n') {
        Some(idx) if idx > 0 => &cut[..idx],
        _ => cut.as_str(),
    };
    format!("{}\n… [truncated]", body.trim_end())
}


#[cfg(test)]
mod tests {
    use super::*;

    fn req(paths: &[&str], mode: ContextAttachMode, budget: Option<usize>) -> ResolveContextRequest {
        ResolveContextRequest {
            paths: paths.iter().map(|p| p.to_string()).collect(),
            mode,
            token_budget: budget,
        }
    }

    #[test]
    fn search_ranks_basename_prefix_and_supports_fuzzy_subsequence() {
        let idx = WorkspaceIndex::with_defaults();
        let hits = idx.search("rout", 10);
        assert_eq!(hits[0].path, "crates/sf-core/src/routines.rs");

        let fuzzy = idx.search("sfcorelib", 10);
        assert!(fuzzy.iter().any(|h| h.path == "crates/sf-core/src/lib.rs"));

        let dirs = idx.search("crates/sf-core", 10);
        assert!(dirs
            .iter()
            .any(|h| h.path == "crates/sf-core" && h.kind == WorkspaceEntryKind::Directory));

        assert!(idx.search("zzz-no-such-file", 10).is_empty());
        assert!(idx.search("", 0).len() <= MAX_WORKSPACE_SEARCH_RESULTS);
        assert!(hits.iter().all(|h| h.token_estimate > 0));
    }

    #[test]
    fn resolve_inlines_file_contents_and_directory_listing() {
        let idx = WorkspaceIndex::with_defaults();
        let block = idx.resolve(&req(
            &["@SUPERFORGE.md", "crates/sf-core/src/"],
            ContextAttachMode::Inline,
            None,
        ));
        assert_eq!(block.items.len(), 2);
        assert_eq!(block.items[0].status, ResolvedContextStatus::Included);
        assert_eq!(block.items[1].kind, WorkspaceEntryKind::Directory);
        assert!(block.markdown.contains("Prefer small, focused changes"));
        assert!(block.markdown.contains("lib.rs"));
        assert!(block.markdown.starts_with("<workspace_context"));
        assert!(!block.truncated);
        assert_eq!(block.token_budget, DEFAULT_WORKSPACE_CONTEXT_BUDGET);
    }

    #[test]
    fn resolve_truncates_large_file_to_budget_and_reports_it() {
        let idx = WorkspaceIndex::with_defaults();
        let block = idx.resolve(&req(
            &["docs/architecture.md"],
            ContextAttachMode::Inline,
            Some(200),
        ));
        let item = &block.items[0];
        assert_eq!(item.status, ResolvedContextStatus::Truncated);
        assert!(item.full_tokens > 200);
        assert!(item.included_tokens <= 210);
        assert!(block.truncated);
        assert!(block.markdown.contains("truncated: ~"));
        assert!(block.markdown.contains("Section 1\n"));
        assert!(!block.markdown.contains("Section 60"));
    }

    #[test]
    fn resolve_marks_files_omitted_when_budget_exhausted_instead_of_dropping_silently() {
        let idx = WorkspaceIndex::with_defaults();
        let block = idx.resolve(&req(
            &["docs/architecture.md", "README.md", "missing/file.rs", "README.md"],
            ContextAttachMode::Inline,
            Some(120),
        ));
        assert_eq!(block.items.len(), 3, "duplicate mentions collapse");
        assert_eq!(block.items[0].status, ResolvedContextStatus::Truncated);
        assert_eq!(block.items[1].status, ResolvedContextStatus::OmittedBudget);
        assert_eq!(block.items[2].status, ResolvedContextStatus::NotFound);
        assert!(block.markdown.contains("budget was exhausted: @README.md"));
        assert!(block.markdown.contains("@missing/file.rs (not found"));
    }

    #[test]
    fn resolve_path_only_mode_attaches_paths_without_contents_and_is_cheaper() {
        let idx = WorkspaceIndex::with_defaults();
        let inline = idx.resolve(&req(&["docs/architecture.md"], ContextAttachMode::Inline, None));
        let path_only = idx.resolve(&req(
            &["docs/architecture.md"],
            ContextAttachMode::PathOnly,
            None,
        ));
        assert_eq!(path_only.items[0].status, ResolvedContextStatus::PathOnly);
        assert_eq!(path_only.items[0].included_tokens, 0);
        assert!(path_only.markdown.contains("path only"));
        assert!(!path_only.markdown.contains("Section 1"));
        assert!(path_only.total_tokens < inline.total_tokens);
    }

    #[test]
    fn resolve_with_no_paths_returns_empty_block_and_clamps_budget() {
        let idx = WorkspaceIndex::with_defaults();
        let empty = idx.resolve(&req(&[], ContextAttachMode::Inline, Some(0)));
        assert!(empty.markdown.is_empty());
        assert_eq!(empty.token_budget, 1);
        let huge = idx.resolve(&req(&[], ContextAttachMode::Inline, Some(999_999)));
        assert_eq!(huge.token_budget, MAX_WORKSPACE_CONTEXT_BUDGET);
    }

    #[test]
    fn truncation_is_utf8_safe() {
        let text = "éééé\n".repeat(50);
        let out = truncate_to_tokens(&text, 3);
        assert!(out.ends_with("… [truncated]"));
    }
}

