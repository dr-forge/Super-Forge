use std::collections::HashSet;

use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

pub const MAX_MEMORY_ENTRIES: usize = 200;
pub const MAX_MEMORY_TITLE_CHARS: usize = 120;
pub const MAX_MEMORY_CONTENT_CHARS: usize = 2000;
pub const DEFAULT_CONTEXT_MAX_CHARS: usize = 4000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MemoryKind {
    Preference,
    ProjectFact,
    Architecture,
    Convention,
    Decision,
}

impl MemoryKind {
    pub fn label(self) -> &'static str {
        match self {
            Self::Preference => "preference",
            Self::ProjectFact => "project_fact",
            Self::Architecture => "architecture",
            Self::Convention => "convention",
            Self::Decision => "decision",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MemoryScope {
    Global,
    Project,
}

impl MemoryScope {
    pub fn label(self) -> &'static str {
        match self {
            Self::Global => "global",
            Self::Project => "project",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MemoryEntry {
    pub id: String,
    pub title: String,
    pub content: String,
    pub kind: MemoryKind,
    pub scope: MemoryScope,
    pub project_id: Option<String>,
    pub tags: Vec<String>,
    pub pinned: bool,
    pub enabled: bool,
    pub created_at_ms: u64,
    pub updated_at_ms: u64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct MemoryFilter {
    #[serde(default)]
    pub query: Option<String>,
    #[serde(default)]
    pub scope: Option<MemoryScope>,
    #[serde(default)]
    pub kind: Option<MemoryKind>,
    #[serde(default)]
    pub project_id: Option<String>,
    #[serde(default)]
    pub enabled_only: bool,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateMemoryInput {
    pub title: String,
    pub content: String,
    pub kind: MemoryKind,
    pub scope: MemoryScope,
    #[serde(default)]
    pub project_id: Option<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub pinned: bool,
    #[serde(default = "default_true")]
    pub enabled: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct UpdateMemoryInput {
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub content: Option<String>,
    #[serde(default)]
    pub kind: Option<MemoryKind>,
    #[serde(default)]
    pub scope: Option<MemoryScope>,
    #[serde(default)]
    pub project_id: Option<String>,
    #[serde(default)]
    pub tags: Option<Vec<String>>,
    #[serde(default)]
    pub pinned: Option<bool>,
    #[serde(default)]
    pub enabled: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MemoryContextBlock {
    pub markdown: String,
    pub included_count: usize,
    pub excluded_count: usize,
    pub byte_len: usize,
    pub estimated_tokens: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MemoryExport {
    pub filename: String,
    pub markdown: String,
    pub entry_count: usize,
    pub byte_len: usize,
}

#[derive(Debug, Error, PartialEq, Eq)]
pub enum MemoryError {
    #[error("memory title must not be empty")]
    EmptyTitle,
    #[error("memory title exceeds maximum length of {0} characters")]
    TitleTooLong(usize),
    #[error("memory content must not be empty")]
    EmptyContent,
    #[error("memory content exceeds maximum length of {0} characters")]
    ContentTooLong(usize),
    #[error("project-scoped memory requires a non-empty project_id")]
    MissingProjectId,
    #[error("memory store limit of {0} entries reached")]
    StoreLimitReached(usize),
    #[error("memory entry '{0}' not found")]
    NotFound(String),
}

fn validate_title(raw: &str) -> Result<String, MemoryError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(MemoryError::EmptyTitle);
    }
    if trimmed.chars().count() > MAX_MEMORY_TITLE_CHARS {
        return Err(MemoryError::TitleTooLong(MAX_MEMORY_TITLE_CHARS));
    }
    Ok(trimmed.to_string())
}

fn validate_content(raw: &str) -> Result<String, MemoryError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(MemoryError::EmptyContent);
    }
    if trimmed.chars().count() > MAX_MEMORY_CONTENT_CHARS {
        return Err(MemoryError::ContentTooLong(MAX_MEMORY_CONTENT_CHARS));
    }
    Ok(trimmed.to_string())
}

fn normalize_tags(tags: Vec<String>) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for raw in tags {
        let norm = raw.trim().to_lowercase();
        if !norm.is_empty() && seen.insert(norm.clone()) {
            out.push(norm);
        }
    }
    out
}

fn normalize_project_id(scope: MemoryScope, project_id: Option<String>) -> Result<Option<String>, MemoryError> {
    match scope {
        MemoryScope::Global => Ok(None),
        MemoryScope::Project => {
            let trimmed = project_id
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_string);
            match trimmed {
                Some(pid) => Ok(Some(pid)),
                None => Ok(Some("default".to_string())),
            }
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct MemoryStore {
    entries: Vec<MemoryEntry>,
}

impl MemoryStore {
    pub fn new() -> Self {
        Self {
            entries: Vec::new(),
        }
    }

    pub fn from_entries(entries: Vec<MemoryEntry>) -> Self {
        Self { entries }
    }

    pub fn with_defaults() -> Self {
        let base_ts = 1_766_000_000_000u64;
        Self {
            entries: vec![
                MemoryEntry {
                    id: "mem-rust-workspace".into(),
                    title: "Rust workspace discipline".into(),
                    content: "Keep all core logic in workspace crates (sf-core, sf-decision, sf-dictation, sf-models) and verify every change with RUSTFLAGS=\"-D warnings\" cargo test --workspace.".into(),
                    kind: MemoryKind::Convention,
                    scope: MemoryScope::Project,
                    project_id: Some("proj-sf".into()),
                    tags: vec!["rust".into(), "testing".into(), "workspace".into()],
                    pinned: true,
                    enabled: true,
                    created_at_ms: base_ts,
                    updated_at_ms: base_ts + 3000,
                },
                MemoryEntry {
                    id: "mem-tauri-local-first".into(),
                    title: "Tauri v2 local-first architecture".into(),
                    content: "Prefer local Tauri v2 IPC commands with clean HTTP mock-server parity for Playwright E2E tests; never require cloud connectivity for core desktop workflows.".into(),
                    kind: MemoryKind::Architecture,
                    scope: MemoryScope::Project,
                    project_id: Some("proj-sf".into()),
                    tags: vec!["tauri".into(), "local-first".into(), "architecture".into()],
                    pinned: true,
                    enabled: true,
                    created_at_ms: base_ts + 1000,
                    updated_at_ms: base_ts + 2000,
                },
                MemoryEntry {
                    id: "mem-ui-ergonomics".into(),
                    title: "UI ergonomics & visual identity".into(),
                    content: "Preserve the Claude Desktop ergonomic layout, bottom-left gear Settings trigger, dual dark/light themes, and the 16-bit Silkscreen Super Forge header.".into(),
                    kind: MemoryKind::Preference,
                    scope: MemoryScope::Global,
                    project_id: None,
                    tags: vec!["ui".into(), "ergonomics".into(), "design".into()],
                    pinned: false,
                    enabled: true,
                    created_at_ms: base_ts + 2000,
                    updated_at_ms: base_ts + 1000,
                },
            ],
        }
    }

    pub fn entries(&self) -> &[MemoryEntry] {
        &self.entries
    }

    pub fn list(&self, filter: &MemoryFilter) -> Vec<MemoryEntry> {
        let query_lower = filter
            .query
            .as_deref()
            .map(str::trim)
            .filter(|q| !q.is_empty())
            .map(str::to_lowercase);
        let project_filter = filter
            .project_id
            .as_deref()
            .map(str::trim)
            .filter(|p| !p.is_empty());

        let mut results: Vec<MemoryEntry> = self
            .entries
            .iter()
            .filter(|entry| {
                if filter.enabled_only && !entry.enabled {
                    return false;
                }
                if let Some(scope) = filter.scope {
                    if entry.scope != scope {
                        return false;
                    }
                }
                if let Some(kind) = filter.kind {
                    if entry.kind != kind {
                        return false;
                    }
                }
                if let Some(pid) = project_filter {
                    if entry.scope == MemoryScope::Project
                        && entry.project_id.as_deref() != Some(pid)
                    {
                        return false;
                    }
                }
                if let Some(ref q) = query_lower {
                    let in_title = entry.title.to_lowercase().contains(q);
                    let in_content = entry.content.to_lowercase().contains(q);
                    let in_tags = entry.tags.iter().any(|t| t.to_lowercase().contains(q));
                    if !(in_title || in_content || in_tags) {
                        return false;
                    }
                }
                true
            })
            .cloned()
            .collect();

        results.sort_by(|a, b| {
            b.pinned
                .cmp(&a.pinned)
                .then_with(|| b.updated_at_ms.cmp(&a.updated_at_ms))
                .then_with(|| a.id.cmp(&b.id))
        });

        results
    }

    pub fn add(&mut self, input: CreateMemoryInput, now_ms: u64) -> Result<MemoryEntry, MemoryError> {
        if self.entries.len() >= MAX_MEMORY_ENTRIES {
            return Err(MemoryError::StoreLimitReached(MAX_MEMORY_ENTRIES));
        }
        let title = validate_title(&input.title)?;
        let content = validate_content(&input.content)?;
        let project_id = normalize_project_id(input.scope, input.project_id)?;
        let tags = normalize_tags(input.tags);

        let entry = MemoryEntry {
            id: format!("mem-{}", Uuid::new_v4().simple()),
            title,
            content,
            kind: input.kind,
            scope: input.scope,
            project_id,
            tags,
            pinned: input.pinned,
            enabled: input.enabled,
            created_at_ms: now_ms,
            updated_at_ms: now_ms,
        };
        self.entries.push(entry.clone());
        Ok(entry)
    }

    pub fn update(
        &mut self,
        id: &str,
        input: UpdateMemoryInput,
        now_ms: u64,
    ) -> Result<MemoryEntry, MemoryError> {
        let Some(entry) = self.entries.iter_mut().find(|e| e.id == id) else {
            return Err(MemoryError::NotFound(id.to_string()));
        };

        if let Some(ref raw_title) = input.title {
            entry.title = validate_title(raw_title)?;
        }
        if let Some(ref raw_content) = input.content {
            entry.content = validate_content(raw_content)?;
        }
        if let Some(kind) = input.kind {
            entry.kind = kind;
        }
        if let Some(scope) = input.scope {
            entry.scope = scope;
            let pid = input.project_id.clone().or_else(|| entry.project_id.clone());
            entry.project_id = normalize_project_id(scope, pid)?;
        } else if let Some(pid) = input.project_id {
            entry.project_id = normalize_project_id(entry.scope, Some(pid))?;
        }
        if let Some(tags) = input.tags {
            entry.tags = normalize_tags(tags);
        }
        if let Some(pinned) = input.pinned {
            entry.pinned = pinned;
        }
        if let Some(enabled) = input.enabled {
            entry.enabled = enabled;
        }
        entry.updated_at_ms = now_ms;

        Ok(entry.clone())
    }

    pub fn delete(&mut self, id: &str) -> Result<MemoryEntry, MemoryError> {
        let Some(pos) = self.entries.iter().position(|e| e.id == id) else {
            return Err(MemoryError::NotFound(id.to_string()));
        };
        Ok(self.entries.remove(pos))
    }

    pub fn build_context_block(
        &self,
        project_id: Option<&str>,
        max_chars: usize,
    ) -> MemoryContextBlock {
        let active_pid = project_id.map(str::trim).filter(|s| !s.is_empty());

        let mut eligible: Vec<&MemoryEntry> = self
            .entries
            .iter()
            .filter(|e| {
                if !e.enabled {
                    return false;
                }
                match e.scope {
                    MemoryScope::Global => true,
                    MemoryScope::Project => match active_pid {
                        Some(pid) => e.project_id.as_deref() == Some(pid),
                        None => false,
                    },
                }
            })
            .collect();

        // Sort: pinned first, then Project before Global, then updated_at_ms desc, then id asc
        eligible.sort_by(|a, b| {
            let scope_rank = |s: MemoryScope| match s {
                MemoryScope::Project => 0u8,
                MemoryScope::Global => 1u8,
            };
            b.pinned
                .cmp(&a.pinned)
                .then_with(|| scope_rank(a.scope).cmp(&scope_rank(b.scope)))
                .then_with(|| b.updated_at_ms.cmp(&a.updated_at_ms))
                .then_with(|| a.id.cmp(&b.id))
        });

        let total_eligible = eligible.len();
        if total_eligible == 0 || max_chars == 0 {
            return MemoryContextBlock {
                markdown: String::new(),
                included_count: 0,
                excluded_count: total_eligible,
                byte_len: 0,
                estimated_tokens: 0,
            };
        }

        let header = "## Agent Memory
";
        let mut markdown = String::from(header);
        let mut current_chars = header.chars().count();
        let mut included_count = 0usize;

        for entry in &eligible {
            let pin_tag = if entry.pinned { " [pinned]" } else { "" };
            let line = format!(
                "- **{}** ({}, {}){}: {}
",
                entry.title,
                entry.kind.label(),
                entry.scope.label(),
                pin_tag,
                entry.content
            );
            let line_chars = line.chars().count();
            if current_chars + line_chars > max_chars {
                continue;
            }
            markdown.push_str(&line);
            current_chars += line_chars;
            included_count += 1;
        }

        if included_count == 0 {
            markdown.clear();
        } else {
            markdown = markdown.trim_end().to_string();
        }

        let byte_len = markdown.len();
        let estimated_tokens = if markdown.is_empty() {
            0
        } else {
            markdown.chars().count().div_ceil(4)
        };

        MemoryContextBlock {
            markdown,
            included_count,
            excluded_count: total_eligible.saturating_sub(included_count),
            byte_len,
            estimated_tokens,
        }
    }

    pub fn export_markdown(&self, project_id: Option<&str>) -> MemoryExport {
        let active_pid = project_id.map(str::trim).filter(|s| !s.is_empty());

        let mut matching: Vec<&MemoryEntry> = self
            .entries
            .iter()
            .filter(|e| match (e.scope, active_pid) {
                (MemoryScope::Global, _) => true,
                (MemoryScope::Project, Some(pid)) => e.project_id.as_deref() == Some(pid),
                (MemoryScope::Project, None) => true,
            })
            .collect();

        matching.sort_by(|a, b| {
            b.pinned
                .cmp(&a.pinned)
                .then_with(|| b.updated_at_ms.cmp(&a.updated_at_ms))
                .then_with(|| a.id.cmp(&b.id))
        });

        let mut md = String::from("# MEMORY.md — Super Forge Agent Memory

");
        if matching.is_empty() {
            md.push_str("_No memories recorded yet._
");
        } else {
            let project_entries: Vec<&&MemoryEntry> = matching
                .iter()
                .filter(|e| e.scope == MemoryScope::Project)
                .collect();
            let global_entries: Vec<&&MemoryEntry> = matching
                .iter()
                .filter(|e| e.scope == MemoryScope::Global)
                .collect();

            if !project_entries.is_empty() {
                md.push_str("## Project Memories

");
                for entry in project_entries {
                    push_export_entry(&mut md, entry);
                }
            }
            if !global_entries.is_empty() {
                md.push_str("## Global Memories

");
                for entry in global_entries {
                    push_export_entry(&mut md, entry);
                }
            }
        }

        let byte_len = md.len();
        MemoryExport {
            filename: "MEMORY.md".into(),
            markdown: md,
            entry_count: matching.len(),
            byte_len,
        }
    }
}

fn push_export_entry(out: &mut String, entry: &MemoryEntry) {
    let status = if entry.enabled { "enabled" } else { "disabled" };
    let pin = if entry.pinned { ", pinned" } else { "" };
    out.push_str(&format!(
        "### {} ({}{}{})
",
        entry.title,
        entry.kind.label(),
        pin,
        if !entry.enabled {
            format!(", {}", status)
        } else {
            String::new()
        }
    ));
    if !entry.tags.is_empty() {
        out.push_str(&format!("- Tags: {}
", entry.tags.join(", ")));
    }
    if let Some(ref pid) = entry.project_id {
        out.push_str(&format!("- Project: {}
", pid));
    }
    out.push_str(&format!("
{}

", entry.content));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn with_defaults_seeds_three_memories() {
        let store = MemoryStore::with_defaults();
        assert_eq!(store.entries().len(), 3);
        let list = store.list(&MemoryFilter::default());
        assert_eq!(list.len(), 3);
        assert!(list[0].pinned);
    }

    #[test]
    fn add_update_delete_and_tag_normalization() {
        let mut store = MemoryStore::new();
        let created = store
            .add(
                CreateMemoryInput {
                    title: "  Prefer Bun? No, Cargo  ".into(),
                    content: "  Use cargo test --workspace for Rust checks.  ".into(),
                    kind: MemoryKind::Decision,
                    scope: MemoryScope::Project,
                    project_id: Some("proj-alpha".into()),
                    tags: vec!["Rust".into(), "  rust ".into(), "CI".into(), "".into()],
                    pinned: false,
                    enabled: true,
                },
                1000,
            )
            .expect("should add memory");

        assert_eq!(created.title, "Prefer Bun? No, Cargo");
        assert_eq!(created.tags, vec!["rust", "ci"]);
        assert_eq!(created.project_id.as_deref(), Some("proj-alpha"));

        let updated = store
            .update(
                &created.id,
                UpdateMemoryInput {
                    pinned: Some(true),
                    enabled: Some(false),
                    title: Some("Cargo workspace checks".into()),
                    ..Default::default()
                },
                2000,
            )
            .expect("should update");
        assert!(updated.pinned);
        assert!(!updated.enabled);
        assert_eq!(updated.title, "Cargo workspace checks");
        assert_eq!(updated.updated_at_ms, 2000);

        let removed = store.delete(&created.id).expect("should delete");
        assert_eq!(removed.id, created.id);
        assert!(store.entries().is_empty());
        assert_eq!(
            store.delete("missing-id"),
            Err(MemoryError::NotFound("missing-id".into()))
        );
    }

    #[test]
    fn validation_rejects_empty_and_oversized_fields_and_limit() {
        let mut store = MemoryStore::new();
        assert_eq!(
            store.add(
                CreateMemoryInput {
                    title: "   ".into(),
                    content: "valid".into(),
                    kind: MemoryKind::Preference,
                    scope: MemoryScope::Global,
                    project_id: None,
                    tags: vec![],
                    pinned: false,
                    enabled: true,
                },
                1,
            ),
            Err(MemoryError::EmptyTitle)
        );
        assert_eq!(
            store.add(
                CreateMemoryInput {
                    title: "x".repeat(MAX_MEMORY_TITLE_CHARS + 1),
                    content: "valid".into(),
                    kind: MemoryKind::Preference,
                    scope: MemoryScope::Global,
                    project_id: None,
                    tags: vec![],
                    pinned: false,
                    enabled: true,
                },
                1,
            ),
            Err(MemoryError::TitleTooLong(MAX_MEMORY_TITLE_CHARS))
        );
        assert_eq!(
            store.add(
                CreateMemoryInput {
                    title: "valid".into(),
                    content: "   ".into(),
                    kind: MemoryKind::Preference,
                    scope: MemoryScope::Global,
                    project_id: None,
                    tags: vec![],
                    pinned: false,
                    enabled: true,
                },
                1,
            ),
            Err(MemoryError::EmptyContent)
        );
        assert_eq!(
            store.add(
                CreateMemoryInput {
                    title: "valid".into(),
                    content: "y".repeat(MAX_MEMORY_CONTENT_CHARS + 1),
                    kind: MemoryKind::Preference,
                    scope: MemoryScope::Global,
                    project_id: None,
                    tags: vec![],
                    pinned: false,
                    enabled: true,
                },
                1,
            ),
            Err(MemoryError::ContentTooLong(MAX_MEMORY_CONTENT_CHARS))
        );

        for i in 0..MAX_MEMORY_ENTRIES {
            store
                .add(
                    CreateMemoryInput {
                        title: format!("Item {}", i),
                        content: "Body".into(),
                        kind: MemoryKind::ProjectFact,
                        scope: MemoryScope::Global,
                        project_id: None,
                        tags: vec![],
                        pinned: false,
                        enabled: true,
                    },
                    i as u64,
                )
                .unwrap();
        }
        assert_eq!(
            store.add(
                CreateMemoryInput {
                    title: "Overflow".into(),
                    content: "Body".into(),
                    kind: MemoryKind::ProjectFact,
                    scope: MemoryScope::Global,
                    project_id: None,
                    tags: vec![],
                    pinned: false,
                    enabled: true,
                },
                999,
            ),
            Err(MemoryError::StoreLimitReached(MAX_MEMORY_ENTRIES))
        );
    }

    #[test]
    fn context_block_respects_scope_priority_enabled_and_char_budget() {
        let mut store = MemoryStore::with_defaults();
        // Add a disabled memory and another project's memory
        store
            .add(
                CreateMemoryInput {
                    title: "Disabled pref".into(),
                    content: "Should never appear.".into(),
                    kind: MemoryKind::Preference,
                    scope: MemoryScope::Global,
                    project_id: None,
                    tags: vec![],
                    pinned: true,
                    enabled: false,
                },
                9999,
            )
            .unwrap();
        store
            .add(
                CreateMemoryInput {
                    title: "Other project fact".into(),
                    content: "Only for proj-other.".into(),
                    kind: MemoryKind::ProjectFact,
                    scope: MemoryScope::Project,
                    project_id: Some("proj-other".into()),
                    tags: vec![],
                    pinned: true,
                    enabled: true,
                },
                9999,
            )
            .unwrap();

        let block = store.build_context_block(Some("proj-sf"), 4000);
        assert_eq!(block.included_count, 3);
        assert_eq!(block.excluded_count, 0);
        assert_eq!(block.byte_len, block.markdown.len());
        assert!(block.estimated_tokens > 0);
        assert!(block.markdown.contains("Rust workspace discipline"));
        assert!(block.markdown.contains("UI ergonomics & visual identity"));
        assert!(!block.markdown.contains("Disabled pref"));
        assert!(!block.markdown.contains("Other project fact"));

        // Tight budget excludes some entries
        let tight = store.build_context_block(Some("proj-sf"), 260);
        assert_eq!(tight.included_count, 1);
        assert_eq!(tight.excluded_count, 2);
        assert!(tight.markdown.contains("Rust workspace discipline"));
    }

    #[test]
    fn export_markdown_reports_exact_utf8_byte_len() {
        let mut store = MemoryStore::with_defaults();
        store
            .add(
                CreateMemoryInput {
                    title: "Unicode note ☕".into(),
                    content: "Supports café & 日本語 cleanly.".into(),
                    kind: MemoryKind::Preference,
                    scope: MemoryScope::Global,
                    project_id: None,
                    tags: vec!["unicode".into()],
                    pinned: false,
                    enabled: true,
                },
                5000,
            )
            .unwrap();

        let export = store.export_markdown(Some("proj-sf"));
        assert_eq!(export.filename, "MEMORY.md");
        assert_eq!(export.entry_count, 4);
        assert_eq!(export.byte_len, export.markdown.len());
        assert!(export.markdown.contains("# MEMORY.md"));
        assert!(export.markdown.contains("## Project Memories"));
        assert!(export.markdown.contains("## Global Memories"));
        assert!(export.markdown.contains("Unicode note ☕"));
    }
}
