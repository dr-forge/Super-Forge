use std::collections::HashMap;

use serde::{Deserialize, Serialize};

const CONTEXT_LINES: usize = 2;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DiffLineKind {
    Context,
    Removed,
    Added,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DiffLine {
    pub kind: DiffLineKind,
    pub old_line: Option<usize>,
    pub new_line: Option<usize>,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DiffHunk {
    pub id: usize,
    pub old_start: usize,
    pub old_count: usize,
    pub new_start: usize,
    pub new_count: usize,
    pub lines: Vec<DiffLine>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ArtifactDiff {
    pub hunks: Vec<DiffHunk>,
    pub added_lines: usize,
    pub removed_lines: usize,
    pub has_changes: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct HunkDecision {
    pub hunk_id: usize,
    pub accept: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum RawOp {
    Equal(usize, usize),
    Delete(usize),
    Insert(usize),
}

fn split_lines(text: &str) -> Vec<&str> {
    if text.is_empty() {
        Vec::new()
    } else {
        text.split('\n')
            .map(|line| line.strip_suffix('\r').unwrap_or(line))
            .collect()
    }
}

/// Computes a deterministic Longest Common Subsequence (LCS) edit script
/// over two line slices.
fn compute_lcs_ops(old_lines: &[&str], new_lines: &[&str]) -> Vec<RawOp> {
    let m = old_lines.len();
    let n = new_lines.len();

    // dp[i][j] = length of LCS of old_lines[i..] and new_lines[j..]
    let mut dp = vec![vec![0usize; n + 1]; m + 1];
    for i in (0..m).rev() {
        for j in (0..n).rev() {
            if old_lines[i] == new_lines[j] {
                dp[i][j] = dp[i + 1][j + 1] + 1;
            } else {
                dp[i][j] = dp[i + 1][j].max(dp[i][j + 1]);
            }
        }
    }

    let mut ops = Vec::with_capacity(m + n);
    let mut i = 0;
    let mut j = 0;
    while i < m && j < n {
        if old_lines[i] == new_lines[j] {
            ops.push(RawOp::Equal(i, j));
            i += 1;
            j += 1;
        } else if dp[i + 1][j] >= dp[i][j + 1] {
            ops.push(RawOp::Delete(i));
            i += 1;
        } else {
            ops.push(RawOp::Insert(j));
            j += 1;
        }
    }
    while i < m {
        ops.push(RawOp::Delete(i));
        i += 1;
    }
    while j < n {
        ops.push(RawOp::Insert(j));
        j += 1;
    }
    ops
}

/// Groups non-Equal operations into contiguous hunk index ranges `(start_op, end_op_exclusive)`
/// including up to `CONTEXT_LINES` surrounding context operations, merging touching/overlapping windows.
fn group_hunk_ranges(ops: &[RawOp]) -> Vec<(usize, usize)> {
    let mut raw_ranges: Vec<(usize, usize)> = Vec::new();
    let mut idx = 0;
    while idx < ops.len() {
        if !matches!(ops[idx], RawOp::Equal(_, _)) {
            let change_start = idx;
            while idx < ops.len() && !matches!(ops[idx], RawOp::Equal(_, _)) {
                idx += 1;
            }
            let change_end = idx;
            let win_start = change_start.saturating_sub(CONTEXT_LINES);
            let win_end = (change_end + CONTEXT_LINES).min(ops.len());
            if let Some(last) = raw_ranges.last_mut() {
                if win_start <= last.1 {
                    last.1 = last.1.max(win_end);
                    continue;
                }
            }
            raw_ranges.push((win_start, win_end));
        } else {
            idx += 1;
        }
    }
    raw_ranges
}

/// Computes a deterministic line-level diff grouped into contiguous hunks with context lines.
pub fn compute_line_diff(original: &str, proposed: &str) -> ArtifactDiff {
    let old_lines = split_lines(original);
    let new_lines = split_lines(proposed);
    let ops = compute_lcs_ops(&old_lines, &new_lines);
    let ranges = group_hunk_ranges(&ops);

    let mut hunks = Vec::with_capacity(ranges.len());
    let mut total_added = 0usize;
    let mut total_removed = 0usize;

    for (hunk_id, (start, end)) in ranges.into_iter().enumerate() {
        let mut lines = Vec::with_capacity(end - start);
        let mut old_start: Option<usize> = None;
        let mut new_start: Option<usize> = None;
        let mut old_count = 0usize;
        let mut new_count = 0usize;

        for &op in &ops[start..end] {
            match op {
                RawOp::Equal(oi, ni) => {
                    if old_start.is_none() {
                        old_start = Some(oi + 1);
                    }
                    if new_start.is_none() {
                        new_start = Some(ni + 1);
                    }
                    old_count += 1;
                    new_count += 1;
                    lines.push(DiffLine {
                        kind: DiffLineKind::Context,
                        old_line: Some(oi + 1),
                        new_line: Some(ni + 1),
                        text: old_lines[oi].to_string(),
                    });
                }
                RawOp::Delete(oi) => {
                    if old_start.is_none() {
                        old_start = Some(oi + 1);
                    }
                    old_count += 1;
                    total_removed += 1;
                    lines.push(DiffLine {
                        kind: DiffLineKind::Removed,
                        old_line: Some(oi + 1),
                        new_line: None,
                        text: old_lines[oi].to_string(),
                    });
                }
                RawOp::Insert(ni) => {
                    if new_start.is_none() {
                        new_start = Some(ni + 1);
                    }
                    new_count += 1;
                    total_added += 1;
                    lines.push(DiffLine {
                        kind: DiffLineKind::Added,
                        old_line: None,
                        new_line: Some(ni + 1),
                        text: new_lines[ni].to_string(),
                    });
                }
            }
        }

        hunks.push(DiffHunk {
            id: hunk_id,
            old_start: old_start.unwrap_or(0),
            old_count,
            new_start: new_start.unwrap_or(0),
            new_count,
            lines,
        });
    }

    let has_changes = !hunks.is_empty();
    ArtifactDiff {
        hunks,
        added_lines: total_added,
        removed_lines: total_removed,
        has_changes,
    }
}

/// Applies per-hunk accept/reject decisions to produce the resulting text.
/// Any hunk not explicitly present in `decisions` defaults to rejected (`accept = false`).
pub fn apply_hunk_decisions(original: &str, proposed: &str, decisions: &[HunkDecision]) -> String {
    let old_lines = split_lines(original);
    let new_lines = split_lines(proposed);
    let ops = compute_lcs_ops(&old_lines, &new_lines);
    let ranges = group_hunk_ranges(&ops);

    if ranges.is_empty() {
        return original.to_string();
    }

    let decision_map: HashMap<usize, bool> =
        decisions.iter().map(|d| (d.hunk_id, d.accept)).collect();

    let mut out_lines: Vec<&str> = Vec::with_capacity(old_lines.len().max(new_lines.len()));
    let mut cursor = 0usize;

    for (hunk_id, (start, end)) in ranges.into_iter().enumerate() {
        // Emit unchanged ops before this hunk
        for &op in &ops[cursor..start] {
            if let RawOp::Equal(oi, _) = op {
                out_lines.push(old_lines[oi]);
            }
        }

        let accept = decision_map.get(&hunk_id).copied().unwrap_or(false);
        for &op in &ops[start..end] {
            match op {
                RawOp::Equal(oi, _) => out_lines.push(old_lines[oi]),
                RawOp::Delete(oi) => {
                    if !accept {
                        out_lines.push(old_lines[oi]);
                    }
                }
                RawOp::Insert(ni) => {
                    if accept {
                        out_lines.push(new_lines[ni]);
                    }
                }
            }
        }
        cursor = end;
    }

    // Emit any remaining unchanged ops after the last hunk
    for &op in &ops[cursor..] {
        if let RawOp::Equal(oi, _) = op {
            out_lines.push(old_lines[oi]);
        }
    }

    out_lines.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identical_text_produces_empty_diff() {
        let text = "line 1\nline 2\nline 3";
        let diff = compute_line_diff(text, text);
        assert!(!diff.has_changes);
        assert!(diff.hunks.is_empty());
        assert_eq!(diff.added_lines, 0);
        assert_eq!(diff.removed_lines, 0);
        assert_eq!(apply_hunk_decisions(text, text, &[]), text);
    }

    #[test]
    fn pure_additions_and_deletions() {
        let orig = "alpha\nbeta";
        let added = "alpha\nbeta\ngamma\ndelta";
        let diff = compute_line_diff(orig, added);
        assert!(diff.has_changes);
        assert_eq!(diff.hunks.len(), 1);
        assert_eq!(diff.added_lines, 2);
        assert_eq!(diff.removed_lines, 0);
        assert_eq!(
            apply_hunk_decisions(orig, added, &[HunkDecision { hunk_id: 0, accept: true }]),
            added
        );
        assert_eq!(
            apply_hunk_decisions(orig, added, &[HunkDecision { hunk_id: 0, accept: false }]),
            orig
        );

        let deleted_diff = compute_line_diff(added, orig);
        assert!(deleted_diff.has_changes);
        assert_eq!(deleted_diff.added_lines, 0);
        assert_eq!(deleted_diff.removed_lines, 2);
        assert_eq!(
            apply_hunk_decisions(added, orig, &[HunkDecision { hunk_id: 0, accept: true }]),
            orig
        );
        assert_eq!(
            apply_hunk_decisions(added, orig, &[HunkDecision { hunk_id: 0, accept: false }]),
            added
        );
    }

    #[test]
    fn single_hunk_replacement() {
        let orig = "fn greet() {\n    println!(\"hello\");\n}";
        let prop = "fn greet() {\n    println!(\"hello, super forge!\");\n}";
        let diff = compute_line_diff(orig, prop);
        assert!(diff.has_changes);
        assert_eq!(diff.hunks.len(), 1);
        assert_eq!(diff.added_lines, 1);
        assert_eq!(diff.removed_lines, 1);
        assert!(diff.hunks[0]
            .lines
            .iter()
            .any(|l| l.kind == DiffLineKind::Removed && l.text.contains("hello")));
        assert!(diff.hunks[0]
            .lines
            .iter()
            .any(|l| l.kind == DiffLineKind::Added && l.text.contains("super forge")));
        assert_eq!(
            apply_hunk_decisions(orig, prop, &[HunkDecision { hunk_id: 0, accept: true }]),
            prop
        );
    }

    #[test]
    fn multi_hunk_selective_accept_and_reject() {
        let orig = [
            "header = v1",
            "ctx 1",
            "ctx 2",
            "ctx 3",
            "ctx 4",
            "ctx 5",
            "ctx 6",
            "footer = old",
        ]
        .join("\n");
        let prop = [
            "header = v2",
            "ctx 1",
            "ctx 2",
            "ctx 3",
            "ctx 4",
            "ctx 5",
            "ctx 6",
            "footer = new",
        ]
        .join("\n");

        let diff = compute_line_diff(&orig, &prop);
        assert_eq!(diff.hunks.len(), 2);
        assert_eq!(diff.hunks[0].id, 0);
        assert_eq!(diff.hunks[1].id, 1);
        assert_eq!(diff.added_lines, 2);
        assert_eq!(diff.removed_lines, 2);

        // Accept hunk 0, reject hunk 1
        let accept_first = apply_hunk_decisions(
            &orig,
            &prop,
            &[
                HunkDecision { hunk_id: 0, accept: true },
                HunkDecision { hunk_id: 1, accept: false },
            ],
        );
        assert!(accept_first.starts_with("header = v2"));
        assert!(accept_first.ends_with("footer = old"));

        // Reject hunk 0, accept hunk 1
        let accept_second = apply_hunk_decisions(
            &orig,
            &prop,
            &[
                HunkDecision { hunk_id: 0, accept: false },
                HunkDecision { hunk_id: 1, accept: true },
            ],
        );
        assert!(accept_second.starts_with("header = v1"));
        assert!(accept_second.ends_with("footer = new"));

        // Accept all
        let accept_all = apply_hunk_decisions(
            &orig,
            &prop,
            &[
                HunkDecision { hunk_id: 0, accept: true },
                HunkDecision { hunk_id: 1, accept: true },
            ],
        );
        assert_eq!(accept_all, prop);

        // Reject all
        let reject_all = apply_hunk_decisions(
            &orig,
            &prop,
            &[
                HunkDecision { hunk_id: 0, accept: false },
                HunkDecision { hunk_id: 1, accept: false },
            ],
        );
        assert_eq!(reject_all, orig);
    }

    #[test]
    fn empty_inputs_handled_cleanly() {
        let empty_diff = compute_line_diff("", "");
        assert!(!empty_diff.has_changes);
        assert!(empty_diff.hunks.is_empty());
        assert_eq!(apply_hunk_decisions("", "", &[]), "");

        let from_empty = compute_line_diff("", "first\nsecond");
        assert!(from_empty.has_changes);
        assert_eq!(from_empty.added_lines, 2);
        assert_eq!(from_empty.removed_lines, 0);
        assert_eq!(
            apply_hunk_decisions("", "first\nsecond", &[HunkDecision { hunk_id: 0, accept: true }]),
            "first\nsecond"
        );
        assert_eq!(
            apply_hunk_decisions("", "first\nsecond", &[HunkDecision { hunk_id: 0, accept: false }]),
            ""
        );

        let to_empty = compute_line_diff("only", "");
        assert!(to_empty.has_changes);
        assert_eq!(to_empty.removed_lines, 1);
        assert_eq!(
            apply_hunk_decisions("only", "", &[HunkDecision { hunk_id: 0, accept: true }]),
            ""
        );
        assert_eq!(
            apply_hunk_decisions("only", "", &[HunkDecision { hunk_id: 0, accept: false }]),
            "only"
        );
    }
}
