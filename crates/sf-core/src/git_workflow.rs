//! Local-first Git & PR Workflow Workbench ("/git").
//!
//! Inspects a real local git repository with read-only git commands
//! (`git rev-parse`, `git status --porcelain=v1 -b`, `git diff`, `git diff --cached`,
//! `git log -n 8 --oneline`), tags changed files with a deterministic reading order,
//! runs pre-commit safety checks on added lines, and drafts a Conventional Commit
//! message plus a PR description with a manual test checklist derived only from the
//! real changed files, diff stats, and recent commits. Nothing is written to the repo.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::process::Command;

use serde::{Deserialize, Serialize};

/// Files larger than this (bytes) raise a large-file warning.
pub const LARGE_FILE_WARN_BYTES: u64 = 1024 * 1024;
/// Maximum diff lines returned for one file in the diff viewer.
pub const MAX_DIFF_LINES_PER_FILE: usize = 4000;
/// Maximum untracked file bytes scanned for preflight findings.
const MAX_SCAN_BYTES: u64 = 2 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GitBranchInfo {
    pub name: String,
    pub upstream: Option<String>,
    pub ahead: usize,
    pub behind: usize,
    pub detached: bool,
    pub head_short: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GitReadingOrder {
    CoreLogic,
    UiSurface,
    Tests,
    DocsConfig,
}

impl GitReadingOrder {
    pub fn label(self) -> &'static str {
        match self {
            GitReadingOrder::CoreLogic => "Core Logic",
            GitReadingOrder::UiSurface => "UI / Surface",
            GitReadingOrder::Tests => "Tests",
            GitReadingOrder::DocsConfig => "Docs / Config",
        }
    }

    pub fn rank(self) -> u8 {
        match self {
            GitReadingOrder::CoreLogic => 1,
            GitReadingOrder::UiSurface => 2,
            GitReadingOrder::Tests => 3,
            GitReadingOrder::DocsConfig => 4,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GitChangedFile {
    pub path: String,
    /// Two-character porcelain XY status code (e.g. "M ", " M", "??", "A ").
    pub status_code: String,
    pub staged: bool,
    pub unstaged: bool,
    pub untracked: bool,
    pub additions: usize,
    pub deletions: usize,
    pub size_bytes: Option<u64>,
    pub binary: bool,
    pub reading_order: GitReadingOrder,
    pub reading_order_label: String,
    /// 1-based position in the suggested reading order.
    pub reading_position: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GitDiffLineKind {
    Context,
    Added,
    Removed,
    Meta,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GitDiffLine {
    pub kind: GitDiffLineKind,
    pub old_line: Option<usize>,
    pub new_line: Option<usize>,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GitDiffHunk {
    pub header: String,
    pub old_start: usize,
    pub old_count: usize,
    pub new_start: usize,
    pub new_count: usize,
    /// "staged", "unstaged", or "untracked".
    pub source: String,
    pub lines: Vec<GitDiffLine>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GitFileDiff {
    pub path: String,
    pub is_git_repo: bool,
    pub error: Option<String>,
    pub hunks: Vec<GitDiffHunk>,
    pub added_lines: usize,
    pub removed_lines: usize,
    pub truncated: bool,
    pub binary: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GitPreflightSeverity {
    Block,
    Warn,
    Info,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GitPreflightFinding {
    pub severity: GitPreflightSeverity,
    pub rule: String,
    pub file: String,
    pub line: Option<usize>,
    pub message: String,
    pub excerpt: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GitCommitDraft {
    pub commit_type: String,
    pub scope: Option<String>,
    pub subject: String,
    pub message: String,
    pub files_considered: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GitPrDraft {
    pub title: String,
    pub description: String,
    pub manual_test_checklist: Vec<String>,
    pub files_considered: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GitWorkflowSnapshot {
    pub requested_path: String,
    pub repo_root: Option<String>,
    pub is_git_repo: bool,
    pub error: Option<String>,
    pub branch: GitBranchInfo,
    pub files: Vec<GitChangedFile>,
    pub staged_count: usize,
    pub unstaged_count: usize,
    pub untracked_count: usize,
    pub total_additions: usize,
    pub total_deletions: usize,
    pub clean: bool,
    pub recent_commits: Vec<String>,
    pub preflight: Vec<GitPreflightFinding>,
    pub blocking_findings: usize,
    pub commit_draft: GitCommitDraft,
    pub pr_draft: GitPrDraft,
}

// ---------------------------------------------------------------------------
// git invocation (read-only)
// ---------------------------------------------------------------------------

fn run_git(dir: &Path, args: &[&str]) -> Result<String, String> {
    let output = Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(["-c", "core.quotepath=off"])
        .args(args)
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("LC_ALL", "C")
        .output()
        .map_err(|e| format!("failed to run git: {e}"))?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if err.is_empty() {
            format!("git {} failed", args.join(" "))
        } else {
            err
        });
    }
    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

fn resolve_repo_root(path: &Path) -> Result<PathBuf, String> {
    if !path.exists() {
        return Err(format!("Path does not exist: {}", path.display()));
    }
    let dir = if path.is_file() {
        path.parent().map(Path::to_path_buf).unwrap_or_else(|| path.to_path_buf())
    } else {
        path.to_path_buf()
    };
    let out = run_git(&dir, &["rev-parse", "--show-toplevel"]).map_err(|e| {
        format!(
            "Not a git repository: {} ({})",
            path.display(),
            e.lines().next().unwrap_or("")
        )
    })?;
    let root = out.trim();
    if root.is_empty() {
        return Err(format!("Not a git repository: {}", path.display()));
    }
    Ok(PathBuf::from(root))
}

/// Default repository path: the current working directory.
pub fn default_repo_path() -> PathBuf {
    std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
}

fn requested_path(path: Option<&str>) -> PathBuf {
    match path.map(str::trim) {
        Some(p) if !p.is_empty() => PathBuf::from(p),
        _ => default_repo_path(),
    }
}

// ---------------------------------------------------------------------------
// status parsing
// ---------------------------------------------------------------------------

#[derive(Debug, Clone)]
struct StatusEntry {
    code: String,
    path: String,
}

fn unquote_path(p: &str) -> String {
    let p = p.trim();
    if p.len() >= 2 && p.starts_with('"') && p.ends_with('"') {
        let inner = &p.as_bytes()[1..p.len() - 1];
        let mut out: Vec<u8> = Vec::with_capacity(inner.len());
        let mut i = 0;
        while i < inner.len() {
            if inner[i] == b'\\' && i + 1 < inner.len() {
                let next = inner[i + 1];
                if (b'0'..=b'7').contains(&next)
                    && i + 3 < inner.len()
                    && (b'0'..=b'7').contains(&inner[i + 2])
                    && (b'0'..=b'7').contains(&inner[i + 3])
                {
                    let val = ((next - b'0') as u16) * 64
                        + ((inner[i + 2] - b'0') as u16) * 8
                        + ((inner[i + 3] - b'0') as u16);
                    out.push((val & 0xff) as u8);
                    i += 4;
                    continue;
                }
                match next {
                    b'n' => out.push(b'\n'),
                    b'r' => out.push(b'\r'),
                    b't' => out.push(b'\t'),
                    b'a' => out.push(0x07),
                    b'b' => out.push(0x08),
                    b'f' => out.push(0x0c),
                    b'v' => out.push(0x0b),
                    other => out.push(other),
                }
                i += 2;
            } else {
                out.push(inner[i]);
                i += 1;
            }
        }
        String::from_utf8_lossy(&out).into_owned()
    } else {
        p.to_string()
    }
}

fn parse_branch_header(header: &str, branch: &mut GitBranchInfo) {
    // "## main...origin/main [ahead 1, behind 2]" | "## No commits yet on main" | "## HEAD (no branch)"
    let h = header.trim_start_matches('#').trim();
    if let Some(rest) = h.strip_prefix("No commits yet on ") {
        branch.name = rest.trim().to_string();
        return;
    }
    if h.starts_with("HEAD (no branch)") {
        branch.name = "HEAD (detached)".to_string();
        branch.detached = true;
        return;
    }
    let (names, tracking) = match h.find(" [") {
        Some(i) => (&h[..i], Some(&h[i + 2..])),
        None => (h, None),
    };
    if let Some((local, upstream)) = names.split_once("...") {
        branch.name = local.trim().to_string();
        branch.upstream = Some(upstream.trim().to_string());
    } else {
        branch.name = names.trim().to_string();
    }
    if let Some(t) = tracking {
        let t = t.trim_end_matches(']');
        for part in t.split(',') {
            let part = part.trim();
            if let Some(n) = part.strip_prefix("ahead ") {
                branch.ahead = n.trim().parse().unwrap_or(0);
            } else if let Some(n) = part.strip_prefix("behind ") {
                branch.behind = n.trim().parse().unwrap_or(0);
            } else if part == "gone" {
                branch.upstream = branch.upstream.clone();
            }
        }
    }
}

fn parse_status(porcelain: &str) -> (GitBranchInfo, Vec<StatusEntry>) {
    let mut branch = GitBranchInfo {
        name: String::new(),
        upstream: None,
        ahead: 0,
        behind: 0,
        detached: false,
        head_short: None,
    };
    let mut entries = Vec::new();
    for line in porcelain.lines() {
        if line.starts_with("## ") {
            parse_branch_header(line, &mut branch);
            continue;
        }
        if line.len() < 4 || !line.is_char_boundary(2) || !line.is_char_boundary(3) {
            continue;
        }
        let code = line[..2].to_string();
        let rest = &line[3..];
        let path = if code.contains('R') || code.contains('C') {
            rest.rsplit_once(" -> ").map(|(_, new)| new).unwrap_or(rest)
        } else {
            rest
        };
        entries.push(StatusEntry {
            code,
            path: unquote_path(path),
        });
    }
    (branch, entries)
}

fn parse_numstat(text: &str, into: &mut BTreeMap<String, (usize, usize, bool)>) {
    for line in text.lines() {
        let mut parts = line.splitn(3, '\t');
        let (Some(a), Some(d), Some(p)) = (parts.next(), parts.next(), parts.next()) else {
            continue;
        };
        let binary = a == "-" || d == "-";
        let adds = a.parse::<usize>().unwrap_or(0);
        let dels = d.parse::<usize>().unwrap_or(0);
        let path = normalize_numstat_path(p);
        let entry = into.entry(path).or_insert((0, 0, false));
        entry.0 += adds;
        entry.1 += dels;
        entry.2 |= binary;
    }
}

fn normalize_numstat_path(p: &str) -> String {
    let p = unquote_path(p);
    if let (Some(open), Some(close)) = (p.find('{'), p.find('}')) {
        if open < close {
            if let Some((_, new)) = p[open + 1..close].split_once(" => ") {
                return format!("{}{}{}", &p[..open], new, &p[close + 1..]);
            }
        }
    }
    if let Some((_, new)) = p.split_once(" => ") {
        return new.to_string();
    }
    p
}

fn entry_flags(code: &str) -> (bool, bool, bool) {
    let mut chars = code.chars();
    let x = chars.next().unwrap_or(' ');
    let y = chars.next().unwrap_or(' ');
    if x == '?' && y == '?' {
        return (false, false, true);
    }
    let staged = x != ' ' && x != '?';
    let unstaged = y != ' ' && y != '?';
    (staged, unstaged, false)
}

// ---------------------------------------------------------------------------
// reading order
// ---------------------------------------------------------------------------

/// Deterministic reading-order bucket for a changed file.
pub fn classify_reading_order(path: &str) -> GitReadingOrder {
    let lower = path.to_lowercase();
    let file = lower.rsplit('/').next().unwrap_or(&lower).to_string();
    let segments: Vec<&str> = lower.split('/').collect();
    let in_dir = |names: &[&str]| segments.iter().any(|s| names.contains(s));

    let is_test = in_dir(&["tests", "test", "__tests__", "e2e", "spec"])
        || file.contains(".spec.")
        || file.contains(".test.")
        || file.ends_with("_test.rs")
        || file.ends_with("_test.go")
        || file.ends_with("_test.py")
        || file.starts_with("test_");
    if is_test {
        return GitReadingOrder::Tests;
    }

    let ext = file.rsplit_once('.').map(|(_, e)| e.to_string()).unwrap_or_default();
    let is_docs_config = in_dir(&["docs", "doc"])
        || matches!(
            ext.as_str(),
            "md" | "mdx" | "txt" | "rst" | "toml" | "json" | "yaml" | "yml" | "lock" | "cfg" | "ini"
        )
        || file.starts_with('.')
        || matches!(file.as_str(), "license" | "makefile" | "dockerfile")
        || file.ends_with(".config.js")
        || file.ends_with(".config.ts");
    if is_docs_config {
        return GitReadingOrder::DocsConfig;
    }

    let is_ui = matches!(ext.as_str(), "tsx" | "jsx" | "css" | "scss" | "html" | "vue" | "svelte")
        || in_dir(&["components", "ui", "views", "pages", "styles"]);
    if is_ui {
        return GitReadingOrder::UiSurface;
    }

    GitReadingOrder::CoreLogic
}

// ---------------------------------------------------------------------------
// diff parsing
// ---------------------------------------------------------------------------

fn parse_hunk_header(header: &str) -> (usize, usize, usize, usize) {
    // "@@ -old_start[,old_count] +new_start[,new_count] @@ ..."
    let body = header.trim_start_matches('@').trim();
    let mut old = (0usize, 1usize);
    let mut new = (0usize, 1usize);
    for tok in body.split_whitespace() {
        if tok.starts_with("@@") {
            break;
        }
        let parse_pair = |s: &str| -> (usize, usize) {
            match s.split_once(',') {
                Some((a, b)) => (a.parse().unwrap_or(0), b.parse().unwrap_or(0)),
                None => (s.parse().unwrap_or(0), 1),
            }
        };
        if let Some(s) = tok.strip_prefix('-') {
            old = parse_pair(s);
        } else if let Some(s) = tok.strip_prefix('+') {
            new = parse_pair(s);
        }
    }
    (old.0, old.1, new.0, new.1)
}

/// Parses a unified diff into hunks tagged with `source`.
pub fn parse_unified_diff(diff: &str, source: &str) -> (Vec<GitDiffHunk>, bool) {
    let mut hunks: Vec<GitDiffHunk> = Vec::new();
    let mut binary = false;
    let mut old_no = 0usize;
    let mut new_no = 0usize;
    for line in diff.lines() {
        if line.starts_with("Binary files ") || line.starts_with("GIT binary patch") {
            binary = true;
            continue;
        }
        if line.starts_with("@@") {
            let (os, oc, ns, nc) = parse_hunk_header(line);
            old_no = os;
            new_no = ns;
            hunks.push(GitDiffHunk {
                header: line.to_string(),
                old_start: os,
                old_count: oc,
                new_start: ns,
                new_count: nc,
                source: source.to_string(),
                lines: Vec::new(),
            });
            continue;
        }
        let Some(hunk) = hunks.last_mut() else {
            continue;
        };
        if let Some(text) = line.strip_prefix('+') {
            hunk.lines.push(GitDiffLine {
                kind: GitDiffLineKind::Added,
                old_line: None,
                new_line: Some(new_no),
                text: text.to_string(),
            });
            new_no += 1;
        } else if let Some(text) = line.strip_prefix('-') {
            hunk.lines.push(GitDiffLine {
                kind: GitDiffLineKind::Removed,
                old_line: Some(old_no),
                new_line: None,
                text: text.to_string(),
            });
            old_no += 1;
        } else if let Some(text) = line.strip_prefix(' ') {
            hunk.lines.push(GitDiffLine {
                kind: GitDiffLineKind::Context,
                old_line: Some(old_no),
                new_line: Some(new_no),
                text: text.to_string(),
            });
            old_no += 1;
            new_no += 1;
        } else if line.starts_with('\\') {
            hunk.lines.push(GitDiffLine {
                kind: GitDiffLineKind::Meta,
                old_line: None,
                new_line: None,
                text: line.to_string(),
            });
        }
    }
    (hunks, binary)
}

fn untracked_file_diff(root: &Path, rel: &str) -> (Vec<GitDiffHunk>, bool) {
    let full = root.join(rel);
    let Ok(meta) = std::fs::metadata(&full) else {
        return (Vec::new(), false);
    };
    if !meta.is_file() {
        return (Vec::new(), false);
    }
    if meta.len() > MAX_SCAN_BYTES {
        return (Vec::new(), false);
    }
    let Ok(bytes) = std::fs::read(&full) else {
        return (Vec::new(), false);
    };
    if bytes.contains(&0) {
        return (Vec::new(), true);
    }
    let text = String::from_utf8_lossy(&bytes);
    let mut lines: Vec<&str> = text.split('\n').collect();
    if text.ends_with('\n') {
        lines.pop();
    }
    if text.is_empty() {
        lines.clear();
    }
    let count = lines.len();
    let hunk = GitDiffHunk {
        header: format!("@@ -0,0 +1,{count} @@ (untracked file)"),
        old_start: 0,
        old_count: 0,
        new_start: 1,
        new_count: count,
        source: "untracked".into(),
        lines: lines
            .iter()
            .enumerate()
            .map(|(i, l)| GitDiffLine {
                kind: GitDiffLineKind::Added,
                old_line: None,
                new_line: Some(i + 1),
                text: l.strip_suffix('\r').unwrap_or(l).to_string(),
            })
            .collect(),
    };
    if count == 0 {
        return (Vec::new(), false);
    }
    (vec![hunk], false)
}

fn collect_file_diff(root: &Path, rel: &str, code: &str) -> Result<(Vec<GitDiffHunk>, bool), String> {
    let (staged, unstaged, untracked) = entry_flags(code);
    if untracked {
        return Ok(untracked_file_diff(root, rel));
    }
    let mut hunks = Vec::new();
    let mut binary = false;
    if staged {
        let d = run_git(root, &["diff", "--cached", "--no-color", "--no-ext-diff", "--", rel])?;
        let (h, b) = parse_unified_diff(&d, "staged");
        hunks.extend(h);
        binary |= b;
    }
    if unstaged {
        let d = run_git(root, &["diff", "--no-color", "--no-ext-diff", "--", rel])?;
        let (h, b) = parse_unified_diff(&d, "unstaged");
        hunks.extend(h);
        binary |= b;
    }
    Ok((hunks, binary))
}

// ---------------------------------------------------------------------------
// preflight checks
// ---------------------------------------------------------------------------

fn is_placeholder_secret(value: &str) -> bool {
    let v = value.to_lowercase();
    v.contains("example")
        || v.contains("placeholder")
        || v.contains("your_")
        || v.contains("your-")
        || v.contains('<')
        || v.contains("${")
        || v.contains("xxxx")
        || v.contains("changeme")
        || v.contains("dummy")
        || v.contains("redacted")
}

fn looks_like_token(value: &str) -> bool {
    let v = value.trim_matches(|c: char| matches!(c, '"' | '\'' | '`' | ',' | ';' | ')' | '}'));
    v.len() >= 16
        && v.chars().any(|c| c.is_ascii_digit())
        && v.chars().any(|c| c.is_ascii_alphabetic())
        && !is_placeholder_secret(v)
}

fn find_assigned_secret(line: &str) -> Option<&'static str> {
    let lower = line.to_lowercase();
    const KEYS: &[(&str, &str)] = &[
        ("api_key", "API key assignment"),
        ("apikey", "API key assignment"),
        ("api-key", "API key assignment"),
        ("secret", "Secret assignment"),
        ("token", "Token assignment"),
        ("password", "Password assignment"),
        ("passwd", "Password assignment"),
    ];
    for (key, label) in KEYS {
        let mut from = 0;
        while let Some(pos) = lower[from..].find(key) {
            let idx = from + pos;
            let after = &line[idx + key.len()..];
            let after_trim = after.trim_start_matches(['"', '\'', '`', ' ']);
            if let Some(rest) = after_trim.strip_prefix('=').or_else(|| after_trim.strip_prefix(':')) {
                let value = rest.trim().trim_start_matches(['"', '\'', '`']);
                let value = value.split_whitespace().next().unwrap_or("");
                if looks_like_token(value) {
                    return Some(label);
                }
            }
            from = idx + key.len();
        }
    }
    None
}

/// Returns the secret rule matched by an added line, if any.
pub fn detect_secret(line: &str) -> Option<&'static str> {
    if line.contains("-----BEGIN") && line.contains("PRIVATE KEY-----") {
        return Some("Private key header");
    }
    let bytes = line.as_bytes();
    if let Some(i) = line.find("AKIA") {
        let tail = &bytes[i + 4..];
        if tail.len() >= 16 && tail[..16].iter().all(|b| b.is_ascii_uppercase() || b.is_ascii_digit()) {
            return Some("AWS access key id");
        }
    }
    for (prefix, label) in [
        ("ghp_", "GitHub personal access token"),
        ("gho_", "GitHub OAuth token"),
        ("github_pat_", "GitHub fine-grained token"),
        ("sk-", "API secret key"),
        ("xoxb-", "Slack token"),
        ("xoxp-", "Slack token"),
    ] {
        let mut from = 0;
        while let Some(pos) = line[from..].find(prefix) {
            let i = from + pos;
            let tail_len = line[i + prefix.len()..]
                .chars()
                .take_while(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
                .count();
            let boundary_ok =
                i == 0 || !line[..i].chars().next_back().is_some_and(|c| c.is_ascii_alphanumeric());
            let tail = &line[i + prefix.len()..i + prefix.len() + tail_len];
            if boundary_ok && tail_len >= 20 && !is_placeholder_secret(tail) {
                return Some(label);
            }
            from = i + prefix.len();
        }
    }
    find_assigned_secret(line)
}

/// Returns the leftover debug marker matched by an added line, if any.
pub fn detect_debug_marker(line: &str) -> Option<&'static str> {
    if line.contains("TODO:") {
        return Some("TODO: marker");
    }
    if line.contains("FIXME:") {
        return Some("FIXME: marker");
    }
    if line.contains("dbg!") {
        return Some("dbg! debug macro");
    }
    if line.contains("console.log") {
        return Some("console.log debug statement");
    }
    None
}

fn excerpt(line: &str) -> String {
    let t = line.trim();
    if t.chars().count() > 140 {
        let mut s: String = t.chars().take(137).collect();
        s.push_str("...");
        s
    } else {
        t.to_string()
    }
}

fn scan_added_lines(file: &str, hunks: &[GitDiffHunk], findings: &mut Vec<GitPreflightFinding>) {
    for hunk in hunks {
        for line in &hunk.lines {
            if line.kind != GitDiffLineKind::Added {
                continue;
            }
            if let Some(rule) = detect_secret(&line.text) {
                findings.push(GitPreflightFinding {
                    severity: GitPreflightSeverity::Block,
                    rule: rule.to_string(),
                    file: file.to_string(),
                    line: line.new_line,
                    message: format!(
                        "Possible secret ({rule}) in an added line. Remove it and rotate the credential before committing."
                    ),
                    excerpt: excerpt(&line.text),
                });
            }
            if let Some(rule) = detect_debug_marker(&line.text) {
                findings.push(GitPreflightFinding {
                    severity: GitPreflightSeverity::Warn,
                    rule: rule.to_string(),
                    file: file.to_string(),
                    line: line.new_line,
                    message: format!("Leftover debug marker ({rule}) in an added line."),
                    excerpt: excerpt(&line.text),
                });
            }
        }
    }
}

// ---------------------------------------------------------------------------
// drafts
// ---------------------------------------------------------------------------

fn common_scope(files: &[GitChangedFile]) -> Option<String> {
    let mut scopes: Vec<String> = files
        .iter()
        .map(|f| {
            let p = f.path.as_str();
            if let Some(rest) = p.strip_prefix("crates/") {
                rest.split('/').next().unwrap_or(rest).to_string()
            } else if p.starts_with("apps/desktop/src-tauri/") {
                "desktop-ipc".to_string()
            } else if p.starts_with("apps/desktop/") {
                "desktop".to_string()
            } else if p.starts_with("apps/") {
                p.split('/').nth(1).unwrap_or("apps").to_string()
            } else if let Some((dir, _)) = p.split_once('/') {
                dir.to_string()
            } else {
                String::new()
            }
        })
        .collect();
    scopes.sort();
    scopes.dedup();
    match scopes.len() {
        1 if !scopes[0].is_empty() => Some(scopes[0].clone()),
        _ => None,
    }
}

fn draft_commit_type(files: &[GitChangedFile]) -> &'static str {
    if files.is_empty() {
        return "chore";
    }
    if files.iter().all(|f| f.reading_order == GitReadingOrder::Tests) {
        return "test";
    }
    let all_docs = files.iter().all(|f| {
        let lower = f.path.to_lowercase();
        lower.ends_with(".md") || lower.ends_with(".txt") || lower.starts_with("docs/") || lower == "license"
    });
    if all_docs {
        return "docs";
    }
    if files.iter().all(|f| f.reading_order == GitReadingOrder::DocsConfig) {
        return "chore";
    }
    let fix_hint = files.iter().any(|f| {
        let l = f.path.to_lowercase();
        l.contains("bugfix") || l.contains("hotfix")
    });
    if fix_hint {
        "fix"
    } else {
        "feat"
    }
}

fn file_names(files: &[GitChangedFile], max: usize) -> String {
    let names: Vec<&str> = files
        .iter()
        .map(|f| f.path.rsplit('/').next().unwrap_or(&f.path))
        .collect();
    if names.len() <= max {
        names.join(", ")
    } else {
        format!("{} and {} more", names[..max].join(", "), names.len() - max)
    }
}

fn plural(n: usize) -> &'static str {
    if n == 1 {
        ""
    } else {
        "s"
    }
}

/// Builds a deterministic Conventional Commit draft from the changed files.
pub fn build_commit_draft(files: &[GitChangedFile], adds: usize, dels: usize) -> GitCommitDraft {
    if files.is_empty() {
        return GitCommitDraft {
            commit_type: "chore".into(),
            scope: None,
            subject: "no changes".into(),
            message: String::new(),
            files_considered: 0,
        };
    }
    let commit_type = draft_commit_type(files).to_string();
    let scope = common_scope(files);
    let subject = format!(
        "update {} ({} file{}, +{}/-{})",
        file_names(files, 3),
        files.len(),
        plural(files.len()),
        adds,
        dels
    );
    let head = match &scope {
        Some(s) => format!("{commit_type}({s}): {subject}"),
        None => format!("{commit_type}: {subject}"),
    };
    let mut body = String::new();
    for f in files {
        body.push_str(&format!(
            "- {} [{}; {}] +{} -{}\n",
            f.path,
            f.status_code.trim(),
            f.reading_order_label,
            f.additions,
            f.deletions
        ));
    }
    GitCommitDraft {
        commit_type,
        scope,
        subject,
        message: format!("{head}\n\n{}", body.trim_end()),
        files_considered: files.len(),
    }
}

fn build_manual_checklist(files: &[GitChangedFile], findings: &[GitPreflightFinding]) -> Vec<String> {
    let mut out = Vec::new();
    for f in files {
        match f.reading_order {
            GitReadingOrder::CoreLogic => out.push(format!(
                "Review core logic in `{}` and exercise its changed behaviour (+{} / -{}).",
                f.path, f.additions, f.deletions
            )),
            GitReadingOrder::UiSurface => out.push(format!(
                "Open the UI affected by `{}` in dark and light themes and check the changed surface.",
                f.path
            )),
            GitReadingOrder::Tests => {
                out.push(format!("Run the tests in `{}` and confirm they pass locally.", f.path))
            }
            GitReadingOrder::DocsConfig => out.push(format!(
                "Check `{}` for accuracy against the code changes.",
                f.path
            )),
        }
    }
    if !files.is_empty()
        && files.iter().any(|f| f.reading_order != GitReadingOrder::Tests)
        && !files.iter().any(|f| f.reading_order == GitReadingOrder::Tests)
    {
        out.push("No test files changed: decide whether the change needs new automated tests.".into());
    }
    if findings.iter().any(|f| f.severity == GitPreflightSeverity::Block) {
        out.push("Resolve blocking pre-commit findings (possible secrets) before pushing.".into());
    }
    if files.is_empty() {
        out.push("Working tree is clean; nothing to test.".into());
    }
    out
}

/// Builds a deterministic PR description draft from changed files, stats, findings, and recent commits.
pub fn build_pr_draft(
    branch: &GitBranchInfo,
    files: &[GitChangedFile],
    adds: usize,
    dels: usize,
    recent: &[String],
    findings: &[GitPreflightFinding],
) -> GitPrDraft {
    let commit = build_commit_draft(files, adds, dels);
    let title = if files.is_empty() {
        "No local changes".to_string()
    } else {
        commit.message.lines().next().unwrap_or("").to_string()
    };
    let mut md = String::new();
    md.push_str(&format!("## {title}\n\n"));
    md.push_str(&format!(
        "Branch `{}`{} · {} changed file{} · +{} / -{}\n\n",
        branch.name,
        branch
            .upstream
            .as_ref()
            .map(|u| format!(" (upstream `{u}`, ahead {}, behind {})", branch.ahead, branch.behind))
            .unwrap_or_default(),
        files.len(),
        plural(files.len()),
        adds,
        dels
    ));

    md.push_str("### Summary\n");
    if files.is_empty() {
        md.push_str("- Working tree is clean; there are no local changes to describe.\n");
    } else {
        md.push_str(&format!(
            "- {} changed file{} on `{}` (+{} / -{}).\n",
            files.len(),
            plural(files.len()),
            branch.name,
            adds,
            dels
        ));
        for order in [
            GitReadingOrder::CoreLogic,
            GitReadingOrder::UiSurface,
            GitReadingOrder::Tests,
            GitReadingOrder::DocsConfig,
        ] {
            let n = files.iter().filter(|f| f.reading_order == order).count();
            if n > 0 {
                md.push_str(&format!("- {}: {} file{}\n", order.label(), n, plural(n)));
            }
        }
    }
    md.push('\n');

    md.push_str("### Changed Files (suggested reading order)\n");
    for f in files {
        let mut states = Vec::new();
        if f.staged {
            states.push("staged");
        }
        if f.unstaged {
            states.push("unstaged");
        }
        if f.untracked {
            states.push("untracked");
        }
        md.push_str(&format!(
            "{}. `{}` — {} · {} · +{} / -{}\n",
            f.reading_position,
            f.path,
            f.reading_order_label,
            states.join(", "),
            f.additions,
            f.deletions
        ));
    }
    if files.is_empty() {
        md.push_str("- None\n");
    }
    md.push('\n');

    md.push_str("### Pre-Commit Safety Checks\n");
    if findings.is_empty() {
        md.push_str("- No secrets, debug markers, or large files detected in added lines.\n");
    } else {
        for f in findings {
            let sev = match f.severity {
                GitPreflightSeverity::Block => "Block",
                GitPreflightSeverity::Warn => "Warn",
                GitPreflightSeverity::Info => "Info",
            };
            let location = if f.file.is_empty() {
                "repository".to_string()
            } else {
                format!("{}{}", f.file, f.line.map(|l| format!(":{l}")).unwrap_or_default())
            };
            md.push_str(&format!("- [{sev}] `{location}` — {}\n", f.message));
        }
    }
    md.push('\n');

    md.push_str("### Recent Commits\n");
    if recent.is_empty() {
        md.push_str("- No commits yet.\n");
    } else {
        for c in recent {
            md.push_str(&format!("- `{c}`\n"));
        }
    }
    md.push('\n');

    let checklist = build_manual_checklist(files, findings);
    md.push_str("### Manual Test Checklist\n");
    for c in &checklist {
        md.push_str(&format!("- [ ] {c}\n"));
    }

    GitPrDraft {
        title,
        description: md.trim_end().to_string(),
        manual_test_checklist: checklist,
        files_considered: files.len(),
    }
}

// ---------------------------------------------------------------------------
// public API
// ---------------------------------------------------------------------------

fn empty_snapshot(requested: &Path, error: String) -> GitWorkflowSnapshot {
    let branch = GitBranchInfo {
        name: String::new(),
        upstream: None,
        ahead: 0,
        behind: 0,
        detached: false,
        head_short: None,
    };
    GitWorkflowSnapshot {
        requested_path: requested.display().to_string(),
        repo_root: None,
        is_git_repo: false,
        error: Some(error),
        branch: branch.clone(),
        files: Vec::new(),
        staged_count: 0,
        unstaged_count: 0,
        untracked_count: 0,
        total_additions: 0,
        total_deletions: 0,
        clean: true,
        recent_commits: Vec::new(),
        preflight: Vec::new(),
        blocking_findings: 0,
        commit_draft: build_commit_draft(&[], 0, 0),
        pr_draft: build_pr_draft(&branch, &[], 0, 0, &[], &[]),
    }
}

/// Inspects a local git repository (defaults to the current directory) using read-only git commands.
pub fn inspect_git_workflow(path: Option<&str>) -> GitWorkflowSnapshot {
    let requested = requested_path(path);
    let root = match resolve_repo_root(&requested) {
        Ok(r) => r,
        Err(e) => return empty_snapshot(&requested, e),
    };

    let porcelain = match run_git(&root, &["status", "--porcelain=v1", "-b", "--untracked-files=all"]) {
        Ok(p) => p,
        Err(e) => return empty_snapshot(&requested, format!("git status failed: {e}")),
    };
    let (mut branch, entries) = parse_status(&porcelain);
    branch.head_short = run_git(&root, &["rev-parse", "--short", "HEAD"])
        .ok()
        .map(|s| s.trim().to_string());
    if branch.detached {
        if let Some(h) = &branch.head_short {
            branch.name = format!("HEAD (detached at {h})");
        }
    }

    let recent_commits: Vec<String> = run_git(&root, &["log", "-n", "8", "--oneline"])
        .map(|s| s.lines().map(|l| l.to_string()).collect())
        .unwrap_or_default();

    let mut stats: BTreeMap<String, (usize, usize, bool)> = BTreeMap::new();
    if let Ok(s) = run_git(&root, &["diff", "--numstat", "--no-ext-diff"]) {
        parse_numstat(&s, &mut stats);
    }
    if let Ok(s) = run_git(&root, &["diff", "--cached", "--numstat", "--no-ext-diff"]) {
        parse_numstat(&s, &mut stats);
    }

    let mut files = Vec::new();
    let mut preflight = Vec::new();
    for entry in &entries {
        let (staged, unstaged, untracked) = entry_flags(&entry.code);
        let full = root.join(&entry.path);
        let size_bytes = std::fs::metadata(&full).ok().filter(|m| m.is_file()).map(|m| m.len());
        let (mut additions, deletions, mut binary) =
            stats.get(&entry.path).copied().unwrap_or((0, 0, false));
        if untracked && full.is_file() {
            if let Ok(bytes) = std::fs::read(&full) {
                if bytes.contains(&0) {
                    binary = true;
                } else if !bytes.is_empty() {
                    additions =
                        bytes.iter().filter(|b| **b == b'\n').count() + usize::from(!bytes.ends_with(b"\n"));
                }
            }
        }
        let (hunks, diff_binary) = collect_file_diff(&root, &entry.path, &entry.code).unwrap_or_default();
        binary |= diff_binary;
        scan_added_lines(&entry.path, &hunks, &mut preflight);
        if let Some(size) = size_bytes {
            if size > LARGE_FILE_WARN_BYTES {
                preflight.push(GitPreflightFinding {
                    severity: GitPreflightSeverity::Warn,
                    rule: "Large file".into(),
                    file: entry.path.clone(),
                    line: None,
                    message: format!(
                        "Large file ({:.1} MiB) exceeds the 1 MiB review threshold.",
                        size as f64 / 1_048_576.0
                    ),
                    excerpt: String::new(),
                });
            }
        }
        if binary {
            preflight.push(GitPreflightFinding {
                severity: GitPreflightSeverity::Info,
                rule: "Binary file".into(),
                file: entry.path.clone(),
                line: None,
                message: "Binary file changed; line-level diff and content scanning are skipped.".into(),
                excerpt: String::new(),
            });
        }
        let reading_order = classify_reading_order(&entry.path);
        files.push(GitChangedFile {
            path: entry.path.clone(),
            status_code: entry.code.clone(),
            staged,
            unstaged,
            untracked,
            additions,
            deletions,
            size_bytes,
            binary,
            reading_order,
            reading_order_label: reading_order.label().to_string(),
            reading_position: 0,
        });
    }

    files.sort_by(|a, b| {
        a.reading_order
            .rank()
            .cmp(&b.reading_order.rank())
            .then_with(|| a.path.cmp(&b.path))
    });
    for (i, f) in files.iter_mut().enumerate() {
        f.reading_position = i + 1;
    }

    let staged_count = files.iter().filter(|f| f.staged).count();
    let unstaged_count = files.iter().filter(|f| f.unstaged).count();
    let untracked_count = files.iter().filter(|f| f.untracked).count();
    if staged_count > 0 && (unstaged_count > 0 || untracked_count > 0) {
        preflight.push(GitPreflightFinding {
            severity: GitPreflightSeverity::Info,
            rule: "Partially staged".into(),
            file: String::new(),
            line: None,
            message: "Both staged and unstaged/untracked changes exist; confirm the index contains exactly what you intend to commit.".into(),
            excerpt: String::new(),
        });
    }
    preflight.sort_by(|a, b| {
        a.severity
            .cmp(&b.severity)
            .then_with(|| a.file.cmp(&b.file))
            .then_with(|| a.line.cmp(&b.line))
    });

    let total_additions = files.iter().map(|f| f.additions).sum();
    let total_deletions = files.iter().map(|f| f.deletions).sum();
    let blocking_findings = preflight
        .iter()
        .filter(|f| f.severity == GitPreflightSeverity::Block)
        .count();

    let commit_draft = build_commit_draft(&files, total_additions, total_deletions);
    let pr_draft = build_pr_draft(
        &branch,
        &files,
        total_additions,
        total_deletions,
        &recent_commits,
        &preflight,
    );

    GitWorkflowSnapshot {
        requested_path: requested.display().to_string(),
        repo_root: Some(root.display().to_string()),
        is_git_repo: true,
        error: None,
        branch,
        clean: files.is_empty(),
        files,
        staged_count,
        unstaged_count,
        untracked_count,
        total_additions,
        total_deletions,
        recent_commits,
        preflight,
        blocking_findings,
        commit_draft,
        pr_draft,
    }
}

fn is_safe_relative_repo_path(rel: &str) -> bool {
    if rel.is_empty() || rel.starts_with('/') || rel.starts_with('\\') {
        return false;
    }
    let bytes = rel.as_bytes();
    if bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
        return false;
    }
    if Path::new(rel).is_absolute() {
        return false;
    }
    !rel.split(['/', '\\']).any(|s| s == "..")
}

/// Returns the diff hunks for one changed file (staged, unstaged, and/or untracked content).
pub fn git_file_diff(path: Option<&str>, file: &str) -> GitFileDiff {
    let requested = requested_path(path);
    let fail = |is_repo: bool, msg: String| GitFileDiff {
        path: file.to_string(),
        is_git_repo: is_repo,
        error: Some(msg),
        hunks: Vec::new(),
        added_lines: 0,
        removed_lines: 0,
        truncated: false,
        binary: false,
    };
    let root = match resolve_repo_root(&requested) {
        Ok(r) => r,
        Err(e) => return fail(false, e),
    };
    let rel = file.trim();
    if !is_safe_relative_repo_path(rel) {
        return fail(true, "File path must be relative to the repository root.".into());
    }
    let porcelain = match run_git(&root, &["status", "--porcelain=v1", "-b", "--untracked-files=all"]) {
        Ok(p) => p,
        Err(e) => return fail(true, e),
    };
    let (_, entries) = parse_status(&porcelain);
    let Some(entry) = entries.iter().find(|e| e.path == rel) else {
        return fail(true, format!("'{rel}' has no local changes."));
    };
    let (mut hunks, binary) = match collect_file_diff(&root, rel, &entry.code) {
        Ok(v) => v,
        Err(e) => return fail(true, e),
    };
    let mut added = 0;
    let mut removed = 0;
    for h in &hunks {
        for l in &h.lines {
            match l.kind {
                GitDiffLineKind::Added => added += 1,
                GitDiffLineKind::Removed => removed += 1,
                _ => {}
            }
        }
    }
    let mut truncated = false;
    let mut budget = MAX_DIFF_LINES_PER_FILE;
    for h in hunks.iter_mut() {
        if h.lines.len() > budget {
            h.lines.truncate(budget);
            truncated = true;
        }
        budget -= h.lines.len();
    }
    hunks.retain(|h| !h.lines.is_empty());
    GitFileDiff {
        path: rel.to_string(),
        is_git_repo: true,
        error: None,
        hunks,
        added_lines: added,
        removed_lines: removed,
        truncated,
        binary,
    }
}

/// Drafts a Conventional Commit message for the repository's current local changes.
pub fn draft_git_commit(path: Option<&str>) -> GitCommitDraft {
    inspect_git_workflow(path).commit_draft
}

/// Drafts a PR description and manual test checklist for the repository's current local changes.
pub fn draft_git_pr(path: Option<&str>) -> GitPrDraft {
    inspect_git_workflow(path).pr_draft
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};

    static COUNTER: AtomicUsize = AtomicUsize::new(0);

    struct TempRepo {
        dir: PathBuf,
    }

    impl TempRepo {
        fn new(init: bool) -> Self {
            let n = COUNTER.fetch_add(1, Ordering::SeqCst);
            let dir = std::env::temp_dir().join(format!(
                "sf-git-workflow-{}-{}-{}",
                std::process::id(),
                n,
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_nanos())
                    .unwrap_or(0)
            ));
            std::fs::create_dir_all(&dir).unwrap();
            let repo = Self { dir };
            if init {
                repo.git(&["init", "-q", "-b", "main"]);
                repo.git(&["config", "user.name", "Super Forge"]);
                repo.git(&["config", "user.email", "super-forge@users.noreply.github.com"]);
                repo.git(&["config", "commit.gpgsign", "false"]);
                repo.git(&["config", "core.autocrlf", "false"]);
            }
            repo
        }

        fn git(&self, args: &[&str]) -> String {
            let out = Command::new("git")
                .arg("-C")
                .arg(&self.dir)
                .args(args)
                .output()
                .unwrap();
            assert!(out.status.success(), "git {:?}: {}", args, String::from_utf8_lossy(&out.stderr));
            String::from_utf8_lossy(&out.stdout).to_string()
        }

        fn write(&self, rel: &str, content: &str) {
            let p = self.dir.join(rel);
            std::fs::create_dir_all(p.parent().unwrap()).unwrap();
            std::fs::write(p, content).unwrap();
        }

        fn path(&self) -> String {
            self.dir.display().to_string()
        }

        fn commit_all(&self, msg: &str) {
            self.git(&["add", "-A"]);
            self.git(&["commit", "-q", "-m", msg]);
        }
    }

    impl Drop for TempRepo {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.dir);
        }
    }

    fn seeded() -> TempRepo {
        let repo = TempRepo::new(true);
        repo.write("crates/sf-core/src/lib.rs", "pub fn a() -> u8 {\n    1\n}\n");
        repo.write("apps/desktop/src/components/Panel.tsx", "export const Panel = () => null;\n");
        repo.write("README.md", "# Demo\n");
        repo.commit_all("chore: seed");
        repo
    }

    #[test]
    fn non_git_directory_returns_graceful_error() {
        let dir = TempRepo::new(false);
        let snap = inspect_git_workflow(Some(&dir.path()));
        assert!(!snap.is_git_repo);
        assert!(snap.error.as_deref().unwrap_or("").contains("Not a git repository"));
        assert!(snap.files.is_empty());
        let missing = inspect_git_workflow(Some("/definitely/not/here/sf-git"));
        assert!(!missing.is_git_repo);
        assert!(missing.error.as_deref().unwrap_or("").contains("does not exist"));
        let diff = git_file_diff(Some(&dir.path()), "x.rs");
        assert!(!diff.is_git_repo);
        assert!(diff.error.is_some());
    }

    #[test]
    fn clean_repo_reports_branch_and_recent_commits() {
        let repo = seeded();
        let snap = inspect_git_workflow(Some(&repo.path()));
        assert!(snap.is_git_repo, "{:?}", snap.error);
        assert_eq!(snap.branch.name, "main");
        assert!(snap.clean);
        assert_eq!(snap.recent_commits.len(), 1);
        assert!(snap.recent_commits[0].ends_with("chore: seed"));
        assert!(snap.branch.head_short.is_some());
        assert_eq!(snap.pr_draft.title, "No local changes");
    }

    #[test]
    fn staged_unstaged_and_untracked_files_are_classified_with_reading_order() {
        let repo = seeded();
        // staged new file
        repo.write("crates/sf-core/src/extra.rs", "pub fn b() {}\n");
        repo.git(&["add", "crates/sf-core/src/extra.rs"]);
        // unstaged modification
        repo.write("apps/desktop/src/components/Panel.tsx", "export const Panel = () => 'x';\n");
        // untracked files
        repo.write("apps/desktop/tests/panel.spec.ts", "test('a', () => {});\n");
        repo.write("docs/guide.md", "guide\n");

        let snap = inspect_git_workflow(Some(&repo.path()));
        assert_eq!(snap.files.len(), 4, "{:?}", snap.files);
        assert_eq!(snap.staged_count, 1);
        assert_eq!(snap.unstaged_count, 1);
        assert_eq!(snap.untracked_count, 2);

        let order: Vec<(&str, GitReadingOrder)> = snap
            .files
            .iter()
            .map(|f| (f.path.as_str(), f.reading_order))
            .collect();
        assert_eq!(
            order,
            vec![
                ("crates/sf-core/src/extra.rs", GitReadingOrder::CoreLogic),
                ("apps/desktop/src/components/Panel.tsx", GitReadingOrder::UiSurface),
                ("apps/desktop/tests/panel.spec.ts", GitReadingOrder::Tests),
                ("docs/guide.md", GitReadingOrder::DocsConfig),
            ]
        );
        assert_eq!(snap.files[0].reading_position, 1);
        assert_eq!(snap.files[3].reading_position, 4);
        assert!(snap.files[0].staged && !snap.files[0].untracked);
        assert!(snap.files[1].unstaged && !snap.files[1].staged);
        assert!(snap.files[2].untracked);
        assert_eq!(snap.files[2].additions, 1);
        assert_eq!(snap.files[1].reading_order_label, "UI / Surface");
        assert!(snap.preflight.iter().any(|f| f.rule == "Partially staged"));
    }

    #[test]
    fn reading_order_classifier_is_deterministic() {
        assert_eq!(classify_reading_order("crates/sf-core/src/git_workflow.rs"), GitReadingOrder::CoreLogic);
        assert_eq!(classify_reading_order("apps/desktop/src/App.tsx"), GitReadingOrder::UiSurface);
        assert_eq!(classify_reading_order("apps/desktop/src/styles.css"), GitReadingOrder::UiSurface);
        assert_eq!(classify_reading_order("apps/desktop/tests/app.spec.ts"), GitReadingOrder::Tests);
        assert_eq!(classify_reading_order("crates/sf-core/tests/git.rs"), GitReadingOrder::Tests);
        assert_eq!(classify_reading_order("docs/pre-v0.1-research.md"), GitReadingOrder::DocsConfig);
        assert_eq!(classify_reading_order("Cargo.toml"), GitReadingOrder::DocsConfig);
        assert_eq!(classify_reading_order("crates/sf-core/src/lib.rs"), classify_reading_order("crates/sf-core/src/lib.rs"));
    }

    #[test]
    fn file_diff_returns_colored_hunks_for_staged_unstaged_and_untracked() {
        let repo = seeded();
        repo.write("crates/sf-core/src/lib.rs", "pub fn a() -> u8 {\n    2\n}\n");
        let d = git_file_diff(Some(&repo.path()), "crates/sf-core/src/lib.rs");
        assert!(d.error.is_none(), "{:?}", d.error);
        assert_eq!(d.added_lines, 1);
        assert_eq!(d.removed_lines, 1);
        assert_eq!(d.hunks.len(), 1);
        assert_eq!(d.hunks[0].source, "unstaged");
        assert!(d.hunks[0].lines.iter().any(|l| l.kind == GitDiffLineKind::Added && l.text == "    2"));
        assert!(d.hunks[0].lines.iter().any(|l| l.kind == GitDiffLineKind::Removed && l.text == "    1"));

        repo.git(&["add", "crates/sf-core/src/lib.rs"]);
        let staged = git_file_diff(Some(&repo.path()), "crates/sf-core/src/lib.rs");
        assert_eq!(staged.hunks[0].source, "staged");

        repo.write("new.txt", "alpha\nbeta\n");
        let untracked = git_file_diff(Some(&repo.path()), "new.txt");
        assert_eq!(untracked.hunks[0].source, "untracked");
        assert_eq!(untracked.added_lines, 2);
        assert_eq!(untracked.hunks[0].lines[1].new_line, Some(2));

        let escape = git_file_diff(Some(&repo.path()), "../outside");
        assert!(escape.error.is_some());
        let unchanged = git_file_diff(Some(&repo.path()), "README.md");
        assert!(unchanged.error.unwrap().contains("no local changes"));
    }

    #[test]
    fn preflight_flags_secrets_debug_markers_and_large_files_with_exact_lines() {
        let repo = seeded();
        repo.write(
            "crates/sf-core/src/config.rs",
            "pub const A: u8 = 1;\nconst KEY: &str = \"AKIAABCDEFGHIJKLMNOP\";\n// TODO: remove\nfn x() { dbg!(A); }\n-----BEGIN RSA PRIVATE KEY-----\n",
        );
        repo.write("apps/desktop/src/debug.ts", "export const a = 1;\nconsole.log(a);\nconst api_key = \"abcd1234efgh5678ijkl\";\n");
        repo.write("assets/big.bin.txt", &"x".repeat(1_200_000));

        let snap = inspect_git_workflow(Some(&repo.path()));
        let find = |file: &str, rule: &str| {
            snap.preflight
                .iter()
                .find(|f| f.file == file && f.rule == rule)
                .unwrap_or_else(|| panic!("missing {rule} in {file}: {:#?}", snap.preflight))
        };
        let aws = find("crates/sf-core/src/config.rs", "AWS access key id");
        assert_eq!(aws.severity, GitPreflightSeverity::Block);
        assert_eq!(aws.line, Some(2));
        assert_eq!(find("crates/sf-core/src/config.rs", "TODO: marker").line, Some(3));
        assert_eq!(find("crates/sf-core/src/config.rs", "dbg! debug macro").line, Some(4));
        assert_eq!(find("crates/sf-core/src/config.rs", "Private key header").line, Some(5));
        assert_eq!(find("apps/desktop/src/debug.ts", "console.log debug statement").line, Some(2));
        assert_eq!(find("apps/desktop/src/debug.ts", "API key assignment").severity, GitPreflightSeverity::Block);
        let big = find("assets/big.bin.txt", "Large file");
        assert_eq!(big.severity, GitPreflightSeverity::Warn);
        assert!(snap.blocking_findings >= 3);
        // Block findings sort first.
        assert_eq!(snap.preflight[0].severity, GitPreflightSeverity::Block);
    }

    #[test]
    fn preflight_ignores_removed_lines_and_placeholders() {
        let repo = TempRepo::new(true);
        repo.write("src/a.rs", "// TODO: old\nconsole.log('x')\n");
        repo.commit_all("chore: seed");
        repo.write("src/a.rs", "let api_key = \"<your_api_key_here>\";\n");
        let snap = inspect_git_workflow(Some(&repo.path()));
        assert!(snap.preflight.is_empty(), "{:#?}", snap.preflight);
        assert!(detect_secret("let task_key = 1;").is_none());
        assert!(detect_debug_marker("let todo = 1;").is_none());
    }

    #[test]
    fn commit_and_pr_drafts_are_conventional_and_derived_from_real_changes() {
        let repo = seeded();
        repo.write("crates/sf-dictation/src/cleanup.rs", "pub fn c() {}\n");
        repo.write("docs/notes.md", "notes\n");
        let snap = inspect_git_workflow(Some(&repo.path()));
        let commit = draft_git_commit(Some(&repo.path()));
        assert_eq!(commit, snap.commit_draft);
        assert_eq!(commit.commit_type, "feat");
        assert!(commit.message.starts_with("feat: update "), "{}", commit.message);
        assert!(commit.message.contains("crates/sf-dictation/src/cleanup.rs"));
        assert!(commit.message.contains("docs/notes.md"));
        assert_eq!(commit.files_considered, 2);

        let pr = draft_git_pr(Some(&repo.path()));
        assert_eq!(pr, snap.pr_draft);
        assert!(pr.description.contains("`crates/sf-dictation/src/cleanup.rs`"));
        assert!(pr.description.contains("Core Logic"));
        assert!(pr.description.contains("chore: seed"));
        assert!(pr.description.contains("### Manual Test Checklist"));
        assert!(pr.manual_test_checklist.iter().any(|c| c.contains("cleanup.rs")));
        assert!(pr.description.contains("Branch `main`"));

        // Scoped when all changes share one crate.
        repo.write("docs/notes.md", "");
        std::fs::remove_file(repo.dir.join("docs/notes.md")).unwrap();
        let scoped = draft_git_commit(Some(&repo.path()));
        assert_eq!(scoped.scope.as_deref(), Some("sf-dictation"));
        assert!(scoped.message.starts_with("feat(sf-dictation): "));
    }

    #[test]
    fn docs_only_and_tests_only_changes_pick_docs_and_test_types() {
        let repo = seeded();
        repo.write("docs/a.md", "a\n");
        assert_eq!(draft_git_commit(Some(&repo.path())).commit_type, "docs");
        std::fs::remove_file(repo.dir.join("docs/a.md")).unwrap();
        repo.write("apps/desktop/tests/a.spec.ts", "a\n");
        assert_eq!(draft_git_commit(Some(&repo.path())).commit_type, "test");
        std::fs::remove_file(repo.dir.join("apps/desktop/tests/a.spec.ts")).unwrap();
        repo.write("Cargo.toml", "[workspace]\n");
        assert_eq!(draft_git_commit(Some(&repo.path())).commit_type, "chore");
    }

    #[test]
    fn unified_diff_parser_tracks_line_numbers() {
        let diff = "diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -3,2 +3,3 @@\n ctx\n-old\n+new\n+extra\n";
        let (hunks, binary) = parse_unified_diff(diff, "unstaged");
        assert!(!binary);
        assert_eq!(hunks.len(), 1);
        let lines = &hunks[0].lines;
        assert_eq!(lines[0].kind, GitDiffLineKind::Context);
        assert_eq!(lines[1].old_line, Some(4));
        assert_eq!(lines[2].new_line, Some(4));
        assert_eq!(lines[3].new_line, Some(5));
    }

    #[test]
    fn unquote_path_decodes_git_octal_utf8_escapes() {
        // Git quotes non-ASCII UTF-8 filenames using 3-digit octal byte escapes by default.
        assert_eq!(unquote_path(r#""docs/caf\303\251.md""#), "docs/café.md");
        assert_eq!(
            unquote_path(r#""notes/\346\227\245\346\234\254\350\252\236.txt""#),
            "notes/日本語.txt"
        );
        assert_eq!(
            unquote_path(r#""src/with \"quotes\" and \\slash.rs""#),
            r#"src/with "quotes" and \slash.rs"#
        );

        let porcelain = "## main...origin/main\n M \"docs/caf\\303\\251.md\"\n?? \"notes/\\346\\227\\245\\346\\234\\254\\350\\252\\236.txt\"\n";
        let (_branch, entries) = parse_status(porcelain);
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0].path, "docs/café.md");
        assert_eq!(entries[1].path, "notes/日本語.txt");
    }

    #[test]
    fn rejects_windows_absolute_and_backslash_traversal_paths() {
        let repo = seeded();
        for bad in [
            r"C:\Windows\win.ini",
            r"..\..\etc\passwd",
            r"\server\share\file.txt",
            r"crates\..\secret.txt",
        ] {
            let diff = git_file_diff(Some(&repo.path()), bad);
            assert!(diff.error.is_some(), "expected rejection for {bad}");
        }
    }
}
