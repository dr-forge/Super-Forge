use std::collections::{HashMap, HashSet};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use thiserror::Error;

pub const MAX_RAG_DOCUMENTS: usize = 200;
pub const MAX_RAG_TITLE_CHARS: usize = 160;
pub const MAX_RAG_CONTENT_CHARS: usize = 120_000;
pub const DEFAULT_RAG_TOP_K: usize = 5;
pub const DEFAULT_RAG_CONTEXT_MAX_TOKENS: usize = 800;
const MAX_CHUNK_WORDS: usize = 90;
const OVERLAP_WORDS: usize = 20;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RagScope {
    Global,
    Project,
}

impl RagScope {
    pub fn label(self) -> &'static str {
        match self {
            Self::Global => "global",
            Self::Project => "project",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RagChunk {
    pub citation_id: String,
    pub doc_id: String,
    pub doc_title: String,
    pub chunk_index: usize,
    pub text: String,
    pub token_estimate: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RagDocument {
    pub id: String,
    pub title: String,
    pub source_path: Option<String>,
    pub content: String,
    pub scope: RagScope,
    pub project_id: Option<String>,
    pub enabled: bool,
    pub tags: Vec<String>,
    pub chunk_count: usize,
    pub token_estimate: usize,
    pub created_at_ms: u64,
    pub updated_at_ms: u64,
}

fn default_true() -> bool {
    true
}

fn default_scope() -> RagScope {
    RagScope::Global
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AddRagDocumentInput {
    #[serde(default)]
    pub id: Option<String>,
    pub title: String,
    #[serde(default)]
    pub source_path: Option<String>,
    pub content: String,
    #[serde(default = "default_scope")]
    pub scope: RagScope,
    #[serde(default)]
    pub project_id: Option<String>,
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default)]
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct RagQueryRequest {
    pub query: String,
    #[serde(default)]
    pub project_id: Option<String>,
    #[serde(default)]
    pub top_k: Option<usize>,
    #[serde(default)]
    pub only_enabled: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RagCitationHit {
    pub citation_id: String,
    pub doc_id: String,
    pub doc_title: String,
    pub source_path: Option<String>,
    pub chunk_index: usize,
    pub score: f64,
    pub snippet: String,
    pub matched_terms: Vec<String>,
    pub token_estimate: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RagQueryResult {
    pub query: String,
    pub hits: Vec<RagCitationHit>,
    pub searched_docs: usize,
    pub searched_chunks: usize,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct RagContextRequest {
    pub query: String,
    #[serde(default)]
    pub project_id: Option<String>,
    #[serde(default)]
    pub max_tokens: Option<usize>,
    #[serde(default)]
    pub top_k: Option<usize>,
    #[serde(default)]
    pub temporary_chat: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RagContextBlock {
    pub markdown: String,
    pub citations: Vec<RagCitationHit>,
    pub token_estimate: usize,
    pub suppressed: bool,
    pub suppression_reason: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RagExport {
    pub format: String,
    pub content: String,
    pub doc_count: usize,
    pub chunk_count: usize,
}

#[derive(Debug, Error, PartialEq, Eq)]
pub enum RagError {
    #[error("document title must not be empty")]
    EmptyTitle,
    #[error("document title exceeds {MAX_RAG_TITLE_CHARS} characters")]
    TitleTooLong,
    #[error("document content must not be empty")]
    EmptyContent,
    #[error("document content exceeds {MAX_RAG_CONTENT_CHARS} characters")]
    ContentTooLong,
    #[error("project-scoped document requires a non-empty project_id")]
    MissingProjectId,
    #[error("knowledge base limit reached ({MAX_RAG_DOCUMENTS} documents)")]
    LimitReached,
    #[error("document not found: {0}")]
    NotFound(String),
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn estimate_rag_tokens(text: &str) -> usize {
    let chars = text.chars().count();
    if chars == 0 {
        0
    } else {
        chars.div_ceil(4)
    }
}

fn slugify_id(raw: &str) -> String {
    let mut out = String::new();
    let mut prev_dash = false;
    for ch in raw.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
            prev_dash = false;
        } else if !prev_dash && !out.is_empty() {
            out.push('-');
            prev_dash = true;
        }
        if out.len() >= 36 {
            break;
        }
    }
    let trimmed = out.trim_matches('-').to_string();
    if trimmed.is_empty() {
        "doc".to_string()
    } else {
        trimmed
    }
}

fn is_stopword(token: &str) -> bool {
    matches!(
        token,
        "the"
            | "and"
            | "for"
            | "with"
            | "that"
            | "this"
            | "from"
            | "are"
            | "was"
            | "were"
            | "have"
            | "has"
            | "into"
            | "your"
            | "about"
            | "not"
            | "but"
            | "can"
            | "will"
            | "all"
            | "any"
            | "our"
            | "you"
            | "how"
            | "what"
            | "when"
            | "where"
            | "which"
            | "does"
            | "its"
            | "they"
            | "them"
            | "their"
    )
}

pub fn tokenize_rag_text(text: &str) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut current = String::new();
    for ch in text.chars() {
        if ch.is_ascii_alphanumeric() || ch == '_' {
            current.push(ch.to_ascii_lowercase());
        } else if !current.is_empty() {
            if current.len() >= 2 && !is_stopword(&current) {
                tokens.push(std::mem::take(&mut current));
            } else {
                current.clear();
            }
        }
    }
    if current.len() >= 2 && !is_stopword(&current) {
        tokens.push(current);
    }
    tokens
}

/// Deterministically split a document into paragraph-aware sliding-window chunks
/// with exact [<doc_id>#c<1-based>] citation IDs.
pub fn chunk_document(doc_id: &str, doc_title: &str, content: &str) -> Vec<RagChunk> {
    let normalized = content.replace("\r\n", "\n");
    let paragraphs: Vec<&str> = normalized
        .split("\n\n")
        .map(str::trim)
        .filter(|p| !p.is_empty())
        .collect();

    let mut raw_chunks: Vec<String> = Vec::new();
    let mut buffer = String::new();
    let mut buffer_words = 0usize;

    for para in paragraphs {
        let words: Vec<&str> = para.split_whitespace().collect();
        if words.is_empty() {
            continue;
        }

        if words.len() > MAX_CHUNK_WORDS {
            if !buffer.is_empty() {
                raw_chunks.push(std::mem::take(&mut buffer));
                buffer_words = 0;
            }
            let step = MAX_CHUNK_WORDS.saturating_sub(OVERLAP_WORDS).max(1);
            let mut start = 0usize;
            while start < words.len() {
                let end = (start + MAX_CHUNK_WORDS).min(words.len());
                raw_chunks.push(words[start..end].join(" "));
                if end == words.len() {
                    break;
                }
                start += step;
            }
        } else if buffer_words + words.len() > MAX_CHUNK_WORDS && !buffer.is_empty() {
            raw_chunks.push(std::mem::take(&mut buffer));
            buffer.push_str(para);
            buffer_words = words.len();
        } else {
            if !buffer.is_empty() {
                buffer.push_str("\n\n");
            }
            buffer.push_str(para);
            buffer_words += words.len();
        }
    }

    if !buffer.is_empty() {
        raw_chunks.push(buffer);
    }

    if raw_chunks.is_empty() && !content.trim().is_empty() {
        raw_chunks.push(content.trim().to_string());
    }

    raw_chunks
        .into_iter()
        .enumerate()
        .map(|(idx, text)| {
            let chunk_index = idx + 1;
            let token_estimate = estimate_rag_tokens(&text);
            RagChunk {
                citation_id: format!("[{doc_id}#c{chunk_index}]"),
                doc_id: doc_id.to_string(),
                doc_title: doc_title.to_string(),
                chunk_index,
                text,
                token_estimate,
            }
        })
        .collect()
}

#[derive(Debug, Clone, Default)]
pub struct RagStore {
    documents: Vec<RagDocument>,
    chunks: HashMap<String, Vec<RagChunk>>,
}

impl RagStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn with_defaults() -> Self {
        let mut store = Self::new();
        let _ = store.add_document(AddRagDocumentInput {
            id: Some("sf-arch".to_string()),
            title: "Super Forge Local-First Architecture".to_string(),
            source_path: Some("docs/architecture.md".to_string()),
            content: "Super Forge is a local-first desktop AI harness built with a Rust core (sf-core, sf-models, sf-decision, sf-dictation) and a Tauri v2 desktop client.\n\nEvery capability runs locally without mandatory cloud telemetry or account lock-in. Hardware detection inspects VRAM, RAM, and CPU cores to recommend optimal GGUF quantizations across chat, coding, and dictation slots.\n\nMCP plugins connect local tools over stdio or local HTTP with explicit user toggles and deterministic lifecycle hooks."
                .to_string(),
            scope: RagScope::Global,
            project_id: None,
            enabled: true,
            tags: vec!["architecture".to_string(), "local-first".to_string()],
        });
        let _ = store.add_document(AddRagDocumentInput {
            id: Some("sf-rag-policy".to_string()),
            title: "Grounded Citation & Temporary Chat Policy".to_string(),
            source_path: Some("docs/grounding-policy.md".to_string()),
            content: "Super Forge's Local Knowledge Base indexes workspace notes into deterministic chunks with inline citation IDs like [doc-id#c1] so answers stay grounded in user-verified sources.\n\nTemporary (No-Memory) chats automatically suppress both Agent Memory and Local RAG context injection so sensitive ad-hoc prompts never pull in workspace files or persist transcripts."
                .to_string(),
            scope: RagScope::Global,
            project_id: None,
            enabled: true,
            tags: vec!["rag".to_string(), "privacy".to_string(), "citations".to_string()],
        });
        store
    }

    pub fn list_documents(&self, project_id: Option<&str>) -> Vec<RagDocument> {
        let mut docs: Vec<RagDocument> = self
            .documents
            .iter()
            .filter(|doc| match doc.scope {
                RagScope::Global => true,
                RagScope::Project => match project_id {
                    Some(pid) => doc.project_id.as_deref() == Some(pid),
                    None => true,
                },
            })
            .cloned()
            .collect();
        docs.sort_by(|a, b| a.id.cmp(&b.id));
        docs
    }

    pub fn get_chunks(&self, doc_id: &str) -> Vec<RagChunk> {
        self.chunks.get(doc_id).cloned().unwrap_or_default()
    }

    pub fn add_document(&mut self, input: AddRagDocumentInput) -> Result<RagDocument, RagError> {
        let title = input.title.trim().to_string();
        if title.is_empty() {
            return Err(RagError::EmptyTitle);
        }
        if title.chars().count() > MAX_RAG_TITLE_CHARS {
            return Err(RagError::TitleTooLong);
        }

        let content = input.content.trim().to_string();
        if content.is_empty() {
            return Err(RagError::EmptyContent);
        }
        if content.chars().count() > MAX_RAG_CONTENT_CHARS {
            return Err(RagError::ContentTooLong);
        }

        let project_id = match input.scope {
            RagScope::Global => None,
            RagScope::Project => {
                let pid = input
                    .project_id
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(ToString::to_string);
                match pid {
                    Some(p) => Some(p),
                    None => return Err(RagError::MissingProjectId),
                }
            }
        };

        let requested_id = input
            .id
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(slugify_id);

        let existing_idx = requested_id
            .as_deref()
            .and_then(|rid| self.documents.iter().position(|d| d.id == rid));

        if existing_idx.is_none() && self.documents.len() >= MAX_RAG_DOCUMENTS {
            return Err(RagError::LimitReached);
        }

        let id = match requested_id {
            Some(rid) => rid,
            None => {
                let base = slugify_id(&title);
                if !self.documents.iter().any(|d| d.id == base) {
                    base
                } else {
                    let mut n = 2usize;
                    loop {
                        let candidate = format!("{base}-{n}");
                        if !self.documents.iter().any(|d| d.id == candidate) {
                            break candidate;
                        }
                        n += 1;
                    }
                }
            }
        };

        let mut tags: Vec<String> = input
            .tags
            .into_iter()
            .map(|t| t.trim().to_lowercase())
            .filter(|t| !t.is_empty())
            .collect::<HashSet<_>>()
            .into_iter()
            .collect();
        tags.sort();

        let source_path = input
            .source_path
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string);

        let chunks = chunk_document(&id, &title, &content);
        let chunk_count = chunks.len();
        let token_estimate = estimate_rag_tokens(&content);
        let ts = now_ms();

        let doc = if let Some(idx) = existing_idx {
            let created_at_ms = self.documents[idx].created_at_ms;
            let updated = RagDocument {
                id: id.clone(),
                title,
                source_path,
                content,
                scope: input.scope,
                project_id,
                enabled: input.enabled,
                tags,
                chunk_count,
                token_estimate,
                created_at_ms,
                updated_at_ms: ts,
            };
            self.documents[idx] = updated.clone();
            updated
        } else {
            let created = RagDocument {
                id: id.clone(),
                title,
                source_path,
                content,
                scope: input.scope,
                project_id,
                enabled: input.enabled,
                tags,
                chunk_count,
                token_estimate,
                created_at_ms: ts,
                updated_at_ms: ts,
            };
            self.documents.push(created.clone());
            created
        };

        self.chunks.insert(id, chunks);
        Ok(doc)
    }

    pub fn delete_document(&mut self, id: &str) -> Result<RagDocument, RagError> {
        let idx = self
            .documents
            .iter()
            .position(|d| d.id == id)
            .ok_or_else(|| RagError::NotFound(id.to_string()))?;
        let removed = self.documents.remove(idx);
        self.chunks.remove(id);
        Ok(removed)
    }

    pub fn toggle_document(
        &mut self,
        id: &str,
        enabled: Option<bool>,
    ) -> Result<RagDocument, RagError> {
        let doc = self
            .documents
            .iter_mut()
            .find(|d| d.id == id)
            .ok_or_else(|| RagError::NotFound(id.to_string()))?;
        doc.enabled = enabled.unwrap_or(!doc.enabled);
        doc.updated_at_ms = now_ms();
        Ok(doc.clone())
    }

    /// Run BM25 lexical retrieval over all eligible chunks in scope.
    pub fn query(&self, req: &RagQueryRequest) -> RagQueryResult {
        let only_enabled = req.only_enabled.unwrap_or(true);
        let top_k = req.top_k.unwrap_or(DEFAULT_RAG_TOP_K).clamp(1, 25);

        let eligible_docs: Vec<&RagDocument> = self
            .documents
            .iter()
            .filter(|doc| {
                if only_enabled && !doc.enabled {
                    return false;
                }
                match doc.scope {
                    RagScope::Global => true,
                    RagScope::Project => match req.project_id.as_deref() {
                        Some(pid) => doc.project_id.as_deref() == Some(pid),
                        None => false,
                    },
                }
            })
            .collect();

        let searched_docs = eligible_docs.len();
        let mut eligible_chunks: Vec<(&RagDocument, &RagChunk, Vec<String>)> = Vec::new();

        for doc in &eligible_docs {
            if let Some(doc_chunks) = self.chunks.get(&doc.id) {
                for ch in doc_chunks {
                    let tokens = tokenize_rag_text(&ch.text);
                    eligible_chunks.push((doc, ch, tokens));
                }
            }
        }

        let searched_chunks = eligible_chunks.len();
        let query_terms: Vec<String> = {
            let mut seen = HashSet::new();
            tokenize_rag_text(&req.query)
                .into_iter()
                .filter(|t| seen.insert(t.clone()))
                .collect()
        };

        if query_terms.is_empty() || searched_chunks == 0 {
            return RagQueryResult {
                query: req.query.clone(),
                hits: Vec::new(),
                searched_docs,
                searched_chunks,
            };
        }

        let n_docs = searched_chunks as f64;
        let avg_dl = eligible_chunks
            .iter()
            .map(|(_, _, toks)| toks.len() as f64)
            .sum::<f64>()
            / n_docs.max(1.0);

        let mut df: HashMap<&str, usize> = HashMap::new();
        for term in &query_terms {
            let count = eligible_chunks
                .iter()
                .filter(|(_, _, toks)| toks.iter().any(|t| t == term))
                .count();
            df.insert(term.as_str(), count);
        }

        let k1 = 1.5_f64;
        let b = 0.75_f64;

        let mut hits: Vec<RagCitationHit> = Vec::new();

        for (doc, ch, toks) in &eligible_chunks {
            let dl = toks.len() as f64;
            let mut tf_map: HashMap<&str, usize> = HashMap::new();
            for t in toks {
                *tf_map.entry(t.as_str()).or_insert(0) += 1;
            }

            let title_tokens: HashSet<String> = tokenize_rag_text(&doc.title).into_iter().collect();
            let tag_tokens: HashSet<String> = doc
                .tags
                .iter()
                .flat_map(|tag| tokenize_rag_text(tag))
                .collect();

            let mut score = 0.0_f64;
            let mut matched_terms = Vec::new();

            for term in &query_terms {
                let tf = *tf_map.get(term.as_str()).unwrap_or(&0) as f64;
                let in_title = title_tokens.contains(term);
                let in_tags = tag_tokens.contains(term);

                if tf > 0.0 {
                    let df_t = *df.get(term.as_str()).unwrap_or(&0) as f64;
                    let idf = ((n_docs - df_t + 0.5) / (df_t + 0.5) + 1.0).ln();
                    let denom = tf + k1 * (1.0 - b + b * (dl / avg_dl.max(1.0)));
                    score += idf * ((tf * (k1 + 1.0)) / denom);
                    matched_terms.push(term.clone());
                } else if in_title || in_tags {
                    matched_terms.push(term.clone());
                }

                if in_title {
                    score += 0.35;
                }
                if in_tags {
                    score += 0.2;
                }
            }

            if score > 0.0 {
                hits.push(RagCitationHit {
                    citation_id: ch.citation_id.clone(),
                    doc_id: doc.id.clone(),
                    doc_title: doc.title.clone(),
                    source_path: doc.source_path.clone(),
                    chunk_index: ch.chunk_index,
                    score: (score * 1000.0).round() / 1000.0,
                    snippet: ch.text.clone(),
                    matched_terms,
                    token_estimate: ch.token_estimate,
                });
            }
        }

        hits.sort_by(|a, b| {
            b.score
                .partial_cmp(&a.score)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| a.doc_id.cmp(&b.doc_id))
                .then_with(|| a.chunk_index.cmp(&b.chunk_index))
        });
        hits.truncate(top_k);

        RagQueryResult {
            query: req.query.clone(),
            hits,
            searched_docs,
            searched_chunks,
        }
    }

    /// Build a token-budgeted grounded RAG system block for chat injection.
    /// Automatically suppressed in Temporary (No-Memory) chats.
    pub fn build_context(&self, req: &RagContextRequest) -> RagContextBlock {
        if req.temporary_chat.unwrap_or(false) {
            return RagContextBlock {
                markdown: String::new(),
                citations: Vec::new(),
                token_estimate: 0,
                suppressed: true,
                suppression_reason: Some(
                    "Temporary chat suppresses local knowledge base retrieval.".to_string(),
                ),
            };
        }

        let max_tokens = req
            .max_tokens
            .unwrap_or(DEFAULT_RAG_CONTEXT_MAX_TOKENS)
            .clamp(64, 8000);
        let top_k = req.top_k.unwrap_or(4).clamp(1, 12);

        let result = self.query(&RagQueryRequest {
            query: req.query.clone(),
            project_id: req.project_id.clone(),
            top_k: Some(top_k),
            only_enabled: Some(true),
        });

        if result.hits.is_empty() {
            return RagContextBlock {
                markdown: String::new(),
                citations: Vec::new(),
                token_estimate: 0,
                suppressed: false,
                suppression_reason: None,
            };
        }

        let header = "Local Knowledge Base (Grounded Citations — cite sources inline using [doc-id#cN]):\n";
        let mut markdown = String::from(header);
        let mut used_tokens = estimate_rag_tokens(header);
        let mut packed = Vec::new();

        for hit in result.hits {
            let source_label = hit
                .source_path
                .as_deref()
                .map(|p| format!(" ({p})"))
                .unwrap_or_default();
            let entry = format!(
                "\n{} {}{}\n{}\n",
                hit.citation_id, hit.doc_title, source_label, hit.snippet
            );
            let entry_tokens = estimate_rag_tokens(&entry);

            if used_tokens + entry_tokens > max_tokens {
                if packed.is_empty() {
                    let remaining_chars = max_tokens.saturating_sub(used_tokens).saturating_mul(4);
                    if remaining_chars > 32 {
                        let truncated: String = entry.chars().take(remaining_chars).collect();
                        markdown.push_str(&truncated);
                        used_tokens = estimate_rag_tokens(&markdown);
                        packed.push(hit);
                    }
                }
                break;
            }

            markdown.push_str(&entry);
            used_tokens += entry_tokens;
            packed.push(hit);
        }

        RagContextBlock {
            markdown,
            citations: packed,
            token_estimate: used_tokens,
            suppressed: false,
            suppression_reason: None,
        }
    }

    pub fn export_json(&self) -> RagExport {
        let docs = self.list_documents(None);
        let chunk_count: usize = docs.iter().map(|d| d.chunk_count).sum();
        let content = serde_json::to_string_pretty(&docs).unwrap_or_else(|_| "[]".to_string());
        RagExport {
            format: "json".to_string(),
            content,
            doc_count: docs.len(),
            chunk_count,
        }
    }

    pub fn export_markdown(&self) -> RagExport {
        let docs = self.list_documents(None);
        let chunk_count: usize = docs.iter().map(|d| d.chunk_count).sum();
        let mut out = String::from("# Super Forge Local Knowledge Base\n");

        for doc in &docs {
            out.push_str(&format!(
                "\n## {} (`{}`)\n- Scope: {}{}\n- Enabled: {}\n- Chunks: {}\n",
                doc.title,
                doc.id,
                doc.scope.label(),
                doc.project_id
                    .as_deref()
                    .map(|p| format!(" ({p})"))
                    .unwrap_or_default(),
                doc.enabled,
                doc.chunk_count
            ));
            if let Some(sp) = &doc.source_path {
                out.push_str(&format!("- Source: `{sp}`\n"));
            }
            if !doc.tags.is_empty() {
                out.push_str(&format!("- Tags: {}\n", doc.tags.join(", ")));
            }
            out.push('\n');
            for chunk in self.get_chunks(&doc.id) {
                out.push_str(&format!("### {}\n{}\n\n", chunk.citation_id, chunk.text));
            }
        }

        RagExport {
            format: "markdown".to_string(),
            content: out,
            doc_count: docs.len(),
            chunk_count,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deterministic_chunking_splits_long_paragraphs_with_overlap_and_citation_ids() {
        let long_para = (1..=140)
            .map(|i| format!("token{i}"))
            .collect::<Vec<_>>()
            .join(" ");
        let chunks = chunk_document("spec-doc", "Spec Doc", &long_para);
        assert_eq!(chunks.len(), 2);
        assert_eq!(chunks[0].citation_id, "[spec-doc#c1]");
        assert_eq!(chunks[1].citation_id, "[spec-doc#c2]");
        assert!(chunks[0].text.contains("token75"));
        assert!(chunks[1].text.contains("token75"));
    }

    #[test]
    fn bm25_query_ranks_exact_lexical_match_highest() {
        let mut store = RagStore::new();
        store
            .add_document(AddRagDocumentInput {
                id: Some("kv-cache".to_string()),
                title: "KV Cache Quantization".to_string(),
                source_path: Some("notes/kv.md".to_string()),
                content: "KV cache quantization reduces VRAM usage during long context inference with Q8_0 keys."
                    .to_string(),
                scope: RagScope::Global,
                project_id: None,
                enabled: true,
                tags: vec!["vram".to_string()],
            })
            .unwrap();
        store
            .add_document(AddRagDocumentInput {
                id: Some("ui-theme".to_string()),
                title: "Silkscreen Pixel Header".to_string(),
                source_path: None,
                content: "Super Forge renders its 16-bit header using the Silkscreen font in dark and light themes."
                    .to_string(),
                scope: RagScope::Global,
                project_id: None,
                enabled: true,
                tags: vec!["ui".to_string()],
            })
            .unwrap();

        let res = store.query(&RagQueryRequest {
            query: "How does KV cache quantization save VRAM?".to_string(),
            project_id: None,
            top_k: Some(3),
            only_enabled: Some(true),
        });

        assert_eq!(res.searched_docs, 2);
        assert!(!res.hits.is_empty());
        assert_eq!(res.hits[0].doc_id, "kv-cache");
        assert_eq!(res.hits[0].citation_id, "[kv-cache#c1]");
        assert!(res.hits[0].matched_terms.contains(&"vram".to_string()));
    }

    #[test]
    fn project_scope_and_enable_toggle_are_enforced() {
        let mut store = RagStore::new();
        store
            .add_document(AddRagDocumentInput {
                id: Some("proj-a-doc".to_string()),
                title: "Alpha Secret Spec".to_string(),
                source_path: None,
                content: "Alpha project uses custom protobuf framing over Unix sockets.".to_string(),
                scope: RagScope::Project,
                project_id: Some("proj-alpha".to_string()),
                enabled: true,
                tags: vec![],
            })
            .unwrap();
        store
            .add_document(AddRagDocumentInput {
                id: Some("proj-b-doc".to_string()),
                title: "Beta Spec".to_string(),
                source_path: None,
                content: "Beta project uses protobuf framing over TCP sockets.".to_string(),
                scope: RagScope::Project,
                project_id: Some("proj-beta".to_string()),
                enabled: true,
                tags: vec![],
            })
            .unwrap();

        let alpha_hits = store.query(&RagQueryRequest {
            query: "protobuf sockets".to_string(),
            project_id: Some("proj-alpha".to_string()),
            top_k: Some(5),
            only_enabled: Some(true),
        });
        assert_eq!(alpha_hits.hits.len(), 1);
        assert_eq!(alpha_hits.hits[0].doc_id, "proj-a-doc");

        let toggled = store.toggle_document("proj-a-doc", Some(false)).unwrap();
        assert!(!toggled.enabled);
        let after_disable = store.query(&RagQueryRequest {
            query: "protobuf sockets".to_string(),
            project_id: Some("proj-alpha".to_string()),
            top_k: Some(5),
            only_enabled: Some(true),
        });
        assert!(after_disable.hits.is_empty());
    }

    #[test]
    fn build_context_respects_temporary_chat_suppression_and_token_budget() {
        let store = RagStore::with_defaults();

        let suppressed = store.build_context(&RagContextRequest {
            query: "local-first hardware detection VRAM".to_string(),
            project_id: None,
            max_tokens: Some(400),
            top_k: Some(3),
            temporary_chat: Some(true),
        });
        assert!(suppressed.suppressed);
        assert!(suppressed.markdown.is_empty());
        assert!(suppressed.citations.is_empty());

        let normal = store.build_context(&RagContextRequest {
            query: "hardware detection VRAM GGUF".to_string(),
            project_id: None,
            max_tokens: Some(120),
            top_k: Some(4),
            temporary_chat: Some(false),
        });
        assert!(!normal.suppressed);
        assert!(!normal.citations.is_empty());
        assert!(normal.markdown.contains("[sf-arch#c"));
        assert!(normal.token_estimate <= 140);
    }

    #[test]
    fn export_json_and_markdown_include_documents_and_citations() {
        let store = RagStore::with_defaults();
        let json_export = store.export_json();
        assert_eq!(json_export.format, "json");
        assert_eq!(json_export.doc_count, 2);
        assert!(json_export.content.contains("sf-arch"));

        let md_export = store.export_markdown();
        assert_eq!(md_export.format, "markdown");
        assert!(md_export.content.contains("### [sf-arch#c1]"));
        assert!(md_export.content.contains("# Super Forge Local Knowledge Base"));
    }

    #[test]
    fn validation_rejects_empty_fields_and_missing_project_id() {
        let mut store = RagStore::new();
        assert_eq!(
            store.add_document(AddRagDocumentInput {
                id: None,
                title: "   ".to_string(),
                source_path: None,
                content: "Body".to_string(),
                scope: RagScope::Global,
                project_id: None,
                enabled: true,
                tags: vec![],
            }),
            Err(RagError::EmptyTitle)
        );
        assert_eq!(
            store.add_document(AddRagDocumentInput {
                id: None,
                title: "Project Doc".to_string(),
                source_path: None,
                content: "Body".to_string(),
                scope: RagScope::Project,
                project_id: None,
                enabled: true,
                tags: vec![],
            }),
            Err(RagError::MissingProjectId)
        );
    }
}
