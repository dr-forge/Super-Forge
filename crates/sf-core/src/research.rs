//! Local-first Deep Research Studio (`/research`).
//!
//! Inspired by Gemini Deep Research's editable plan and ChatGPT Deep Research's source scoping
//! and downloadable cited reports. Planning is pure and deterministic; execution scores passages
//! from the selected local sources (workspace files, knowledge base chunks, agent memory, active
//! session messages) with BM25 lexical relevance, deduplicates citations (`R1`, `R2`, ...), and
//! renders a Markdown report with an executive summary, findings by step, and a citations table.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};

/// Maximum number of citations attached to one research step.
pub const MAX_CITATIONS_PER_STEP: usize = 3;
/// Maximum characters kept in a citation excerpt.
pub const MAX_EXCERPT_CHARS: usize = 320;
/// Upper bound on plan steps accepted for execution.
pub const MAX_RESEARCH_STEPS: usize = 12;
/// Upper bound on topic length.
pub const MAX_RESEARCH_TOPIC_CHARS: usize = 400;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ResearchSourceKind {
    WorkspaceFiles,
    KnowledgeBase,
    AgentMemory,
    ActiveSession,
}

impl ResearchSourceKind {
    pub const ALL: [ResearchSourceKind; 4] = [
        ResearchSourceKind::WorkspaceFiles,
        ResearchSourceKind::KnowledgeBase,
        ResearchSourceKind::AgentMemory,
        ResearchSourceKind::ActiveSession,
    ];

    pub fn label(self) -> &'static str {
        match self {
            ResearchSourceKind::WorkspaceFiles => "Workspace Files",
            ResearchSourceKind::KnowledgeBase => "Knowledge Base",
            ResearchSourceKind::AgentMemory => "Agent Memory",
            ResearchSourceKind::ActiveSession => "Active Session",
        }
    }

    /// Sources that persist user data and are suppressed in Temporary (No-Memory) chats.
    pub fn is_persistent(self) -> bool {
        matches!(
            self,
            ResearchSourceKind::KnowledgeBase | ResearchSourceKind::AgentMemory
        )
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ResearchStep {
    pub id: String,
    pub title: String,
    pub query: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ResearchPlan {
    pub topic: String,
    pub sources: Vec<ResearchSourceKind>,
    pub steps: Vec<ResearchStep>,
    pub estimated_tokens: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ResearchCitation {
    pub id: String,
    pub source_kind: ResearchSourceKind,
    pub source_label: String,
    pub excerpt: String,
    pub score: f32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ResearchSection {
    pub step_id: String,
    pub heading: String,
    pub findings: String,
    pub citation_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ResearchReport {
    pub id: String,
    pub topic: String,
    pub created_at: u64,
    pub sources_scanned: usize,
    pub citations: Vec<ResearchCitation>,
    pub sections: Vec<ResearchSection>,
    pub markdown: String,
    pub token_estimate: usize,
}

/// One searchable local passage.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ResearchPassage {
    pub source_kind: ResearchSourceKind,
    pub source_label: String,
    pub text: String,
}

/// Local corpus assembled by the backend from live stores.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ResearchCorpus {
    pub passages: Vec<ResearchPassage>,
}

impl ResearchCorpus {
    pub fn push(&mut self, source_kind: ResearchSourceKind, source_label: impl Into<String>, text: impl Into<String>) {
        let text = text.into();
        if text.trim().is_empty() {
            return;
        }
        self.passages.push(ResearchPassage {
            source_kind,
            source_label: source_label.into(),
            text,
        });
    }
}

/// Request body for `POST /api/research/plan`.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ResearchPlanRequest {
    #[serde(default)]
    pub topic: String,
    #[serde(default)]
    pub sources: Vec<ResearchSourceKind>,
    #[serde(default)]
    pub temporary_chat: bool,
}

/// Request body for `POST /api/research/run`.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ResearchRunRequest {
    pub plan: Option<ResearchPlan>,
    #[serde(default)]
    pub session_messages: Vec<ResearchSessionMessage>,
    #[serde(default)]
    pub temporary_chat: bool,
    /// Agent Memory snapshot supplied by clients whose memory lives outside the backend
    /// process (Tauri desktop). When absent, the backend's live memory store is used.
    #[serde(default)]
    pub memory_entries: Option<Vec<crate::memory::MemoryEntry>>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ResearchSessionMessage {
    #[serde(default)]
    pub role: String,
    #[serde(default)]
    pub content: String,
}

pub fn estimate_research_tokens(text: &str) -> usize {
    let chars = text.chars().count();
    if chars == 0 {
        0
    } else {
        chars.div_ceil(4)
    }
}

fn is_stopword(token: &str) -> bool {
    matches!(
        token,
        "the" | "and" | "for" | "with" | "that" | "this" | "from" | "are" | "was" | "were"
            | "have" | "has" | "into" | "your" | "about" | "not" | "but" | "can" | "will"
            | "all" | "any" | "our" | "you" | "how" | "what" | "when" | "where" | "which"
            | "does" | "its" | "they" | "them" | "their" | "should" | "would" | "could"
            | "research" | "find" | "findings" | "identify" | "summarize" | "step"
    )
}

fn tokenize(text: &str) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut current = String::new();
    for ch in text.chars().chain(std::iter::once(' ')) {
        if ch.is_alphanumeric() || ch == '_' {
            current.extend(ch.to_lowercase());
        } else if !current.is_empty() {
            if current.chars().count() >= 2 && !is_stopword(&current) {
                tokens.push(current.clone());
            }
            current.clear();
        }
    }
    tokens
}

fn validate_topic(topic: &str) -> Result<String, String> {
    let topic = topic.split_whitespace().collect::<Vec<_>>().join(" ");
    if topic.is_empty() {
        return Err("Research topic must not be empty".to_string());
    }
    if topic.chars().count() > MAX_RESEARCH_TOPIC_CHARS {
        return Err(format!(
            "Research topic must be at most {MAX_RESEARCH_TOPIC_CHARS} characters"
        ));
    }
    Ok(topic)
}

fn dedupe_sources(sources: &[ResearchSourceKind]) -> Vec<ResearchSourceKind> {
    let mut out: Vec<ResearchSourceKind> = Vec::new();
    for s in sources {
        if !out.contains(s) {
            out.push(*s);
        }
    }
    out
}

/// Builds an editable 4-step research plan tailored to the topic and selected sources.
/// An empty source list means "all local sources".
pub fn plan_research(topic: &str, sources: &[ResearchSourceKind]) -> Result<ResearchPlan, String> {
    let topic = validate_topic(topic)?;
    let mut selected = dedupe_sources(sources);
    if selected.is_empty() {
        selected = ResearchSourceKind::ALL.to_vec();
    }
    let source_names = selected
        .iter()
        .map(|s| s.label())
        .collect::<Vec<_>>()
        .join(", ");

    let templates: [(&str, String); 4] = [
        (
            "Scope & background",
            format!("{topic} overview background purpose"),
        ),
        (
            "Key evidence & details",
            format!("{topic} details implementation evidence"),
        ),
        (
            "Risks, gaps & constraints",
            format!("{topic} risks constraints limitations gaps policy"),
        ),
        (
            "Recommendations & next steps",
            format!("{topic} recommendations decisions next steps"),
        ),
    ];

    let steps: Vec<ResearchStep> = templates
        .into_iter()
        .enumerate()
        .map(|(i, (title, query))| ResearchStep {
            id: format!("step-{}", i + 1),
            title: title.to_string(),
            query,
            enabled: true,
        })
        .collect();

    // Rough cost model: per enabled step, scanning the selected sources plus cited excerpts.
    let estimated_tokens = steps.len() * (180 + selected.len() * 120)
        + estimate_research_tokens(&topic) * steps.len()
        + estimate_research_tokens(&source_names);

    Ok(ResearchPlan {
        topic,
        sources: selected,
        steps,
        estimated_tokens,
    })
}

struct ScoredHit {
    passage_idx: usize,
    score: f64,
}

fn bm25_rank(query: &str, docs: &[(usize, Vec<String>)]) -> Vec<ScoredHit> {
    let mut seen = HashSet::new();
    let terms: Vec<String> = tokenize(query)
        .into_iter()
        .filter(|t| seen.insert(t.clone()))
        .collect();
    if terms.is_empty() || docs.is_empty() {
        return Vec::new();
    }
    let n = docs.len() as f64;
    let avg_dl = docs.iter().map(|(_, t)| t.len() as f64).sum::<f64>() / n.max(1.0);
    let (k1, b) = (1.5_f64, 0.75_f64);
    let mut hits = Vec::new();
    for (idx, tokens) in docs {
        let dl = tokens.len() as f64;
        let mut score = 0.0;
        for term in &terms {
            let tf = tokens.iter().filter(|t| *t == term).count() as f64;
            if tf == 0.0 {
                continue;
            }
            let df = docs
                .iter()
                .filter(|(_, toks)| toks.iter().any(|t| t == term))
                .count() as f64;
            let idf = ((n - df + 0.5) / (df + 0.5) + 1.0).ln();
            score += idf * (tf * (k1 + 1.0)) / (tf + k1 * (1.0 - b + b * dl / avg_dl.max(1.0)));
        }
        if score > 0.0 {
            hits.push(ScoredHit {
                passage_idx: *idx,
                score,
            });
        }
    }
    hits.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.passage_idx.cmp(&b.passage_idx))
    });
    hits
}

fn excerpt_of(text: &str) -> String {
    let flat = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if flat.chars().count() <= MAX_EXCERPT_CHARS {
        flat
    } else {
        let cut: String = flat.chars().take(MAX_EXCERPT_CHARS).collect();
        let cut = match cut.rfind(' ') {
            Some(i) if i > MAX_EXCERPT_CHARS / 2 => cut[..i].to_string(),
            _ => cut,
        };
        format!("{}…", cut.trim_end())
    }
}

fn md_cell(text: &str) -> String {
    text.replace('|', "\\|").replace('\n', " ")
}

fn round3(v: f64) -> f32 {
    ((v * 1000.0).round() / 1000.0) as f32
}

/// Executes the enabled steps of an edited plan over the local corpus.
pub fn execute_research(
    plan: &ResearchPlan,
    corpus: &ResearchCorpus,
    created_at: u64,
) -> Result<ResearchReport, String> {
    let topic = validate_topic(&plan.topic)?;
    if plan.sources.is_empty() {
        return Err("Select at least one research source".to_string());
    }
    if plan.steps.len() > MAX_RESEARCH_STEPS {
        return Err(format!("A research plan can have at most {MAX_RESEARCH_STEPS} steps"));
    }
    let enabled: Vec<&ResearchStep> = plan.steps.iter().filter(|s| s.enabled).collect();
    if enabled.is_empty() {
        return Err("Enable at least one research step before running".to_string());
    }
    for step in &enabled {
        if step.title.trim().is_empty() && step.query.trim().is_empty() {
            return Err(format!("Step {} needs a title or a query", step.id));
        }
    }

    let sources = dedupe_sources(&plan.sources);
    let eligible: Vec<usize> = corpus
        .passages
        .iter()
        .enumerate()
        .filter(|(_, p)| sources.contains(&p.source_kind))
        .map(|(i, _)| i)
        .collect();
    let tokenized: Vec<(usize, Vec<String>)> = eligible
        .iter()
        .map(|&i| {
            let p = &corpus.passages[i];
            let mut toks = tokenize(&p.text);
            toks.extend(tokenize(&p.source_label));
            (i, toks)
        })
        .collect();

    let mut citations: Vec<ResearchCitation> = Vec::new();
    let mut citation_by_passage: HashMap<usize, String> = HashMap::new();
    let mut sections: Vec<ResearchSection> = Vec::new();

    for (step_no, step) in enabled.iter().enumerate() {
        let query = if step.query.trim().is_empty() {
            format!("{topic} {}", step.title)
        } else {
            format!("{topic} {}", step.query)
        };
        let hits = bm25_rank(&query, &tokenized);
        let mut citation_ids = Vec::new();
        let mut findings_lines = Vec::new();
        for hit in hits.into_iter().take(MAX_CITATIONS_PER_STEP) {
            let passage = &corpus.passages[hit.passage_idx];
            let cid = match citation_by_passage.get(&hit.passage_idx) {
                Some(existing) => existing.clone(),
                None => {
                    let id = format!("R{}", citations.len() + 1);
                    citations.push(ResearchCitation {
                        id: id.clone(),
                        source_kind: passage.source_kind,
                        source_label: passage.source_label.clone(),
                        excerpt: excerpt_of(&passage.text),
                        score: round3(hit.score),
                    });
                    citation_by_passage.insert(hit.passage_idx, id.clone());
                    id
                }
            };
            if let Some(c) = citations.iter().find(|c| c.id == cid) {
                findings_lines.push(format!(
                    "- {} — {} [{cid}]",
                    c.excerpt,
                    c.source_label
                ));
            }
            citation_ids.push(cid);
        }

        let heading = if step.title.trim().is_empty() {
            format!("Step {}", step_no + 1)
        } else {
            step.title.trim().to_string()
        };
        let findings = if findings_lines.is_empty() {
            "No local passages matched this step's query in the selected sources.".to_string()
        } else {
            findings_lines.join("\n")
        };
        sections.push(ResearchSection {
            step_id: step.id.clone(),
            heading,
            findings,
            citation_ids,
        });
    }

    let source_names = sources
        .iter()
        .map(|s| s.label())
        .collect::<Vec<_>>()
        .join(", ");
    let steps_with_hits = sections.iter().filter(|s| !s.citation_ids.is_empty()).count();

    let mut md = String::new();
    md.push_str(&format!("# Deep Research Report: {topic}\n\n"));
    md.push_str(&format!(
        "_Local-first research over {source_names}. {} passage{} scanned · {} step{} run · {} citation{}_\n\n",
        eligible.len(),
        if eligible.len() == 1 { "" } else { "s" },
        sections.len(),
        if sections.len() == 1 { "" } else { "s" },
        citations.len(),
        if citations.len() == 1 { "" } else { "s" },
    ));
    md.push_str("## Executive Summary\n\n");
    if citations.is_empty() {
        md.push_str(&format!(
            "No local evidence matched **{topic}** in the selected sources. Try broader step queries or enable more sources.\n\n"
        ));
    } else {
        md.push_str(&format!(
            "Research on **{topic}** ran {} step{} and grounded {steps_with_hits} of them in local evidence, citing {} distinct passage{}. ",
            sections.len(),
            if sections.len() == 1 { "" } else { "s" },
            citations.len(),
            if citations.len() == 1 { "" } else { "s" },
        ));
        let top: Vec<String> = citations
            .iter()
            .take(3)
            .map(|c| format!("{} [{}]", c.source_label, c.id))
            .collect();
        md.push_str(&format!("Strongest sources: {}.\n\n", top.join(", ")));
    }
    md.push_str("## Findings by Step\n\n");
    for (i, section) in sections.iter().enumerate() {
        md.push_str(&format!("### {}. {}\n\n", i + 1, section.heading));
        md.push_str(&section.findings);
        md.push_str("\n\n");
    }
    md.push_str("## Sources & Citations\n\n");
    if citations.is_empty() {
        md.push_str("_No citations._\n");
    } else {
        md.push_str("| ID | Source | Origin | Excerpt | Score |\n| --- | --- | --- | --- | --- |\n");
        for c in &citations {
            md.push_str(&format!(
                "| [{}] | {} | {} | {} | {:.3} |\n",
                c.id,
                md_cell(&c.source_label),
                c.source_kind.label(),
                md_cell(&c.excerpt),
                c.score
            ));
        }
    }

    let token_estimate = estimate_research_tokens(&md);
    let id = format!("research-{created_at}-{}", stable_hash(&topic));

    Ok(ResearchReport {
        id,
        topic,
        created_at,
        sources_scanned: eligible.len(),
        citations,
        sections,
        markdown: md,
        token_estimate,
    })
}

fn stable_hash(text: &str) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in text.as_bytes() {
        h ^= *b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    format!("{:08x}", (h & 0xffff_ffff) as u32)
}


#[cfg(test)]
mod tests {
    use super::*;

    fn corpus() -> ResearchCorpus {
        let mut c = ResearchCorpus::default();
        c.push(
            ResearchSourceKind::WorkspaceFiles,
            "docs/architecture.md",
            "The desktop shell talks to the Rust core through Tauri IPC commands. Local runtime discovery checks Ollama and llama.cpp health.",
        );
        c.push(
            ResearchSourceKind::WorkspaceFiles,
            "SUPERFORGE.md",
            "Workspace rules: keep local data on this machine; never upload workspace files. Prefer small focused changes.",
        );
        c.push(
            ResearchSourceKind::KnowledgeBase,
            "Grounded Citation Policy [sf-rag-policy#c1]",
            "Temporary chats suppress Agent Memory and Local RAG context injection so sensitive prompts never pull in workspace files.",
        );
        c.push(
            ResearchSourceKind::AgentMemory,
            "Memory: Release checklist",
            "Always run cargo test --workspace and playwright e2e before tagging a release.",
        );
        c.push(
            ResearchSourceKind::ActiveSession,
            "Active session · user #1",
            "How does the desktop shell reach the Rust core?",
        );
        c
    }

    #[test]
    fn plan_rejects_empty_topic_and_defaults_to_all_sources() {
        assert!(plan_research("   ", &[]).is_err());
        assert!(plan_research(&"x".repeat(MAX_RESEARCH_TOPIC_CHARS + 1), &[]).is_err());
        let plan = plan_research("  Tauri   IPC  ", &[]).unwrap();
        assert_eq!(plan.topic, "Tauri IPC");
        assert_eq!(plan.sources, ResearchSourceKind::ALL.to_vec());
        assert_eq!(plan.steps.len(), 4);
        assert!(plan.steps.iter().all(|s| s.enabled && s.query.contains("Tauri IPC")));
        assert!(plan.estimated_tokens > 0);
    }

    #[test]
    fn plan_dedupes_selected_sources_and_tailors_queries() {
        let plan = plan_research(
            "workspace privacy",
            &[
                ResearchSourceKind::AgentMemory,
                ResearchSourceKind::AgentMemory,
                ResearchSourceKind::KnowledgeBase,
            ],
        )
        .unwrap();
        assert_eq!(
            plan.sources,
            vec![ResearchSourceKind::AgentMemory, ResearchSourceKind::KnowledgeBase]
        );
        let ids: HashSet<&str> = plan.steps.iter().map(|s| s.id.as_str()).collect();
        assert_eq!(ids.len(), plan.steps.len());
    }

    #[test]
    fn execute_builds_cited_sections_and_markdown_report() {
        let plan = plan_research("Rust core Tauri IPC desktop shell", &[]).unwrap();
        let report = execute_research(&plan, &corpus(), 1_000).unwrap();
        assert_eq!(report.sections.len(), 4);
        assert_eq!(report.sources_scanned, 5);
        assert!(!report.citations.is_empty());
        assert_eq!(report.citations[0].id, "R1");
        for (i, c) in report.citations.iter().enumerate() {
            assert_eq!(c.id, format!("R{}", i + 1));
        }
        // Citations are deduplicated by passage.
        let mut keys: Vec<(ResearchSourceKind, String, String)> = report
            .citations
            .iter()
            .map(|c| (c.source_kind, c.source_label.clone(), c.excerpt.clone()))
            .collect();
        let before = keys.len();
        keys.dedup();
        keys.sort_by(|a, b| a.1.cmp(&b.1));
        keys.dedup();
        assert_eq!(keys.len(), before);
        assert!(report.markdown.starts_with("# Deep Research Report: Rust core Tauri IPC desktop shell"));
        assert!(report.markdown.contains("## Executive Summary"));
        assert!(report.markdown.contains("## Findings by Step"));
        assert!(report.markdown.contains("## Sources & Citations"));
        assert!(report.markdown.contains("[R1]"));
        assert!(report.markdown.contains("| [R1] |"));
        assert!(report
            .citations
            .iter()
            .any(|c| c.source_label == "docs/architecture.md"));
        assert_eq!(report.token_estimate, estimate_research_tokens(&report.markdown));
        assert_eq!(report.created_at, 1_000);
    }

    #[test]
    fn execute_respects_disabled_steps_edited_queries_and_source_scope() {
        let mut plan = plan_research("workspace files privacy", &[]).unwrap();
        plan.steps[1].enabled = false;
        plan.steps[2].enabled = false;
        plan.steps[3].enabled = false;
        plan.steps[0].title = "Custom scope".into();
        plan.steps[0].query = "never upload workspace files".into();
        plan.sources = vec![ResearchSourceKind::KnowledgeBase];
        let report = execute_research(&plan, &corpus(), 5).unwrap();
        assert_eq!(report.sections.len(), 1);
        assert_eq!(report.sections[0].heading, "Custom scope");
        assert_eq!(report.sources_scanned, 1);
        assert!(report
            .citations
            .iter()
            .all(|c| c.source_kind == ResearchSourceKind::KnowledgeBase));

        // Added step with blank query falls back to topic + title.
        plan.steps.push(ResearchStep {
            id: "step-custom".into(),
            title: "Temporary chats".into(),
            query: "".into(),
            enabled: true,
        });
        let report2 = execute_research(&plan, &corpus(), 6).unwrap();
        assert_eq!(report2.sections.len(), 2);
    }

    #[test]
    fn execute_reports_no_evidence_without_fabricating_citations() {
        let plan = plan_research("quantum chromodynamics lattice", &[]).unwrap();
        let mut unrelated = ResearchCorpus::default();
        unrelated.push(
            ResearchSourceKind::WorkspaceFiles,
            "recipes.txt",
            "Simmer tomatoes with basil and garlic for twenty minutes.",
        );
        let report = execute_research(&plan, &unrelated, 7).unwrap();
        assert_eq!(report.sources_scanned, 1);
        assert!(report.citations.is_empty());
        assert!(report.sections.iter().all(|s| s.citation_ids.is_empty()));
        assert!(report.markdown.contains("No local evidence matched"));
        assert!(report.markdown.contains("_No citations._"));
    }

    #[test]
    fn execute_validates_plan() {
        let mut plan = plan_research("topic", &[]).unwrap();
        for s in &mut plan.steps {
            s.enabled = false;
        }
        assert!(execute_research(&plan, &corpus(), 1).unwrap_err().contains("at least one"));
        let mut plan = plan_research("topic", &[]).unwrap();
        plan.sources.clear();
        assert!(execute_research(&plan, &corpus(), 1).is_err());
        let mut plan = plan_research("topic", &[]).unwrap();
        plan.topic = " ".into();
        assert!(execute_research(&plan, &corpus(), 1).is_err());
    }

    #[test]
    fn excerpts_are_bounded_and_unicode_safe() {
        let long = "é workspace ".repeat(200);
        let ex = excerpt_of(&long);
        assert!(ex.chars().count() <= MAX_EXCERPT_CHARS + 1);
        assert!(ex.ends_with('…'));
    }

    #[test]
    fn serde_uses_snake_case_source_kinds() {
        let json = serde_json::to_string(&ResearchSourceKind::WorkspaceFiles).unwrap();
        assert_eq!(json, "\"workspace_files\"");
        let kind: ResearchSourceKind = serde_json::from_str("\"active_session\"").unwrap();
        assert_eq!(kind, ResearchSourceKind::ActiveSession);
    }
}
