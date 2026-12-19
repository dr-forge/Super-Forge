use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

#[derive(Debug, Error, PartialEq, Eq)]
pub enum SessionError {
    #[error("message node {0} not found")]
    NodeNotFound(Uuid),
    #[error("checkpoint {0} not found")]
    CheckpointNotFound(Uuid),
    #[error("cannot create checkpoint on empty session")]
    EmptySession,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    System,
    User,
    Assistant,
    Tool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MessageNode {
    pub id: Uuid,
    pub parent_id: Option<Uuid>,
    pub role: Role,
    pub content: String,
    pub model_used: Option<String>,
    pub created_at_ms: u64,
}

pub const REWIND_EXTERNAL_SCOPE_NOTE: &str =
    "Restores conversation state (and active artifact snapshot when selected). External shell commands and filesystem edits are not reverted.";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CheckpointKind {
    Manual,
    AutoBeforePrompt,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RestoreScope {
    ConversationOnly,
    ConversationAndArtifacts,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RewindReport {
    pub checkpoint_label: String,
    pub scope: RestoreScope,
    pub restored_message_count: usize,
    pub removed_message_count: usize,
    pub pruned_checkpoint_count: usize,
    pub restores_artifact: bool,
    pub external_scope_note: String,
}

pub fn plan_checkpoint_rewind(
    current_message_count: usize,
    target_message_count: usize,
    checkpoint_label: impl Into<String>,
    scope: RestoreScope,
    checkpoints_after_target: usize,
) -> RewindReport {
    let clamped_target = target_message_count.min(current_message_count);
    let removed = current_message_count.saturating_sub(clamped_target);
    RewindReport {
        checkpoint_label: checkpoint_label.into(),
        scope,
        restored_message_count: clamped_target,
        removed_message_count: removed,
        pruned_checkpoint_count: checkpoints_after_target,
        restores_artifact: scope == RestoreScope::ConversationAndArtifacts,
        external_scope_note: REWIND_EXTERNAL_SCOPE_NOTE.into(),
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Checkpoint {
    pub id: Uuid,
    pub label: String,
    pub node_id: Uuid,
    pub created_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatSession {
    pub id: Uuid,
    pub title: String,
    pub nodes: HashMap<Uuid, MessageNode>,
    pub active_head: Option<Uuid>,
    pub checkpoints: Vec<Checkpoint>,
}

impl ChatSession {
    pub fn new(title: impl Into<String>) -> Self {
        Self {
            id: Uuid::new_v4(),
            title: title.into(),
            nodes: HashMap::new(),
            active_head: None,
            checkpoints: Vec::new(),
        }
    }

    pub fn append_message(
        &mut self,
        role: Role,
        content: impl Into<String>,
        model_used: Option<String>,
        created_at_ms: u64,
    ) -> Uuid {
        let id = Uuid::new_v4();
        let node = MessageNode {
            id,
            parent_id: self.active_head,
            role,
            content: content.into(),
            model_used,
            created_at_ms,
        };
        self.nodes.insert(id, node);
        self.active_head = Some(id);
        id
    }

    pub fn branch_from(
        &mut self,
        parent_id: Uuid,
        role: Role,
        content: impl Into<String>,
        model_used: Option<String>,
        created_at_ms: u64,
    ) -> Result<Uuid, SessionError> {
        if !self.nodes.contains_key(&parent_id) {
            return Err(SessionError::NodeNotFound(parent_id));
        }
        let id = Uuid::new_v4();
        let node = MessageNode {
            id,
            parent_id: Some(parent_id),
            role,
            content: content.into(),
            model_used,
            created_at_ms,
        };
        self.nodes.insert(id, node);
        self.active_head = Some(id);
        Ok(id)
    }

    pub fn switch_head(&mut self, node_id: Uuid) -> Result<(), SessionError> {
        if !self.nodes.contains_key(&node_id) {
            return Err(SessionError::NodeNotFound(node_id));
        }
        self.active_head = Some(node_id);
        Ok(())
    }

    pub fn create_checkpoint(
        &mut self,
        label: impl Into<String>,
        created_at_ms: u64,
    ) -> Result<Checkpoint, SessionError> {
        let node_id = self.active_head.ok_or(SessionError::EmptySession)?;
        let cp = Checkpoint {
            id: Uuid::new_v4(),
            label: label.into(),
            node_id,
            created_at_ms,
        };
        self.checkpoints.push(cp.clone());
        Ok(cp)
    }

    pub fn rewind_to_checkpoint(&mut self, checkpoint_id: Uuid) -> Result<(), SessionError> {
        let node_id = self
            .checkpoints
            .iter()
            .find(|c| c.id == checkpoint_id)
            .map(|c| c.node_id)
            .ok_or(SessionError::CheckpointNotFound(checkpoint_id))?;
        self.switch_head(node_id)
    }

    /// Rewinds the active branch to `checkpoint_id`, prunes checkpoints recorded strictly
    /// after that checkpoint, and returns a transparent `RewindReport` describing what changed.
    pub fn rewind_to_checkpoint_with_scope(
        &mut self,
        checkpoint_id: Uuid,
        scope: RestoreScope,
    ) -> Result<RewindReport, SessionError> {
        let cp_idx = self
            .checkpoints
            .iter()
            .position(|c| c.id == checkpoint_id)
            .ok_or(SessionError::CheckpointNotFound(checkpoint_id))?;
        let cp = self.checkpoints[cp_idx].clone();
        let before_count = self.active_path().len();
        self.switch_head(cp.node_id)?;
        let after_count = self.active_path().len();
        let pruned = self.checkpoints.len().saturating_sub(cp_idx + 1);
        self.checkpoints.truncate(cp_idx + 1);
        Ok(plan_checkpoint_rewind(
            before_count,
            after_count,
            cp.label,
            scope,
            pruned,
        ))
    }

    /// Returns the ordered root-to-head message path for the active branch.
    pub fn active_path(&self) -> Vec<&MessageNode> {
        let mut path = Vec::new();
        let mut cursor = self.active_head;
        let mut seen = HashSet::new();
        while let Some(id) = cursor {
            if !seen.insert(id) {
                break;
            }
            if let Some(node) = self.nodes.get(&id) {
                path.push(node);
                cursor = node.parent_id;
            } else {
                break;
            }
        }
        path.reverse();
        path
    }

    pub fn leaf_nodes(&self) -> Vec<&MessageNode> {
        let parents: HashSet<Uuid> = self.nodes.values().filter_map(|n| n.parent_id).collect();
        let mut leaves: Vec<&MessageNode> = self
            .nodes
            .values()
            .filter(|n| !parents.contains(&n.id))
            .collect();
        leaves.sort_by_key(|n| n.created_at_ms);
        leaves
    }

    pub fn children_of(&self, parent_id: Uuid) -> Vec<&MessageNode> {
        let mut children: Vec<&MessageNode> = self
            .nodes
            .values()
            .filter(|n| n.parent_id == Some(parent_id))
            .collect();
        children.sort_by_key(|n| n.created_at_ms);
        children
    }
}

/// One sibling alternative at a fork point, with 1-based position among siblings.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SiblingBranch {
    /// First node of this sibling branch (direct child of the fork point).
    pub node_id: Uuid,
    /// Deepest descendant leaf reached by following the most recently created child.
    pub leaf_id: Uuid,
    pub index: usize,
    pub count: usize,
    pub is_active: bool,
    pub preview: String,
}

/// A message exchanged with the model, in OpenAI-compatible role/content shape.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ContextMessage {
    pub role: String,
    pub content: String,
}

const BRANCH_PREVIEW_CHARS: usize = 72;

impl ChatSession {
    /// Forks the conversation at `node_id`: moves the active head back to that message so the
    /// next appended message becomes a new sibling branch. All existing descendants are kept.
    pub fn fork_at(&mut self, node_id: Uuid) -> Result<(), SessionError> {
        self.switch_head(node_id)
    }

    fn ordered_children(&self, parent_id: Option<Uuid>) -> Vec<&MessageNode> {
        let mut children: Vec<&MessageNode> = self
            .nodes
            .values()
            .filter(|n| n.parent_id == parent_id)
            .collect();
        children.sort_by(|a, b| {
            a.created_at_ms
                .cmp(&b.created_at_ms)
                .then_with(|| a.id.cmp(&b.id))
        });
        children
    }

    /// Follows the most recently created child from `node_id` down to a leaf.
    pub fn latest_leaf_from(&self, node_id: Uuid) -> Result<Uuid, SessionError> {
        if !self.nodes.contains_key(&node_id) {
            return Err(SessionError::NodeNotFound(node_id));
        }
        let mut cursor = node_id;
        let mut seen = HashSet::new();
        while seen.insert(cursor) {
            match self.ordered_children(Some(cursor)).last() {
                Some(child) => cursor = child.id,
                None => break,
            }
        }
        Ok(cursor)
    }

    /// Lists the sibling branches that start at the children of `fork_point` (or the root
    /// messages when `fork_point` is `None`). A sibling is active when it lies on the active path.
    pub fn sibling_branches_at(
        &self,
        fork_point: Option<Uuid>,
    ) -> Result<Vec<SiblingBranch>, SessionError> {
        if let Some(id) = fork_point {
            if !self.nodes.contains_key(&id) {
                return Err(SessionError::NodeNotFound(id));
            }
        }
        let active: HashSet<Uuid> = self.active_path().iter().map(|n| n.id).collect();
        let children = self.ordered_children(fork_point);
        let count = children.len();
        children
            .into_iter()
            .enumerate()
            .map(|(i, child)| {
                let preview: String = child.content.chars().take(BRANCH_PREVIEW_CHARS).collect();
                Ok(SiblingBranch {
                    node_id: child.id,
                    leaf_id: self.latest_leaf_from(child.id)?,
                    index: i + 1,
                    count,
                    is_active: active.contains(&child.id),
                    preview,
                })
            })
            .collect()
    }

    /// Switches the active branch to the sibling `node_id`, restoring that branch's latest leaf.
    pub fn switch_to_branch(&mut self, node_id: Uuid) -> Result<Uuid, SessionError> {
        let leaf = self.latest_leaf_from(node_id)?;
        self.active_head = Some(leaf);
        Ok(leaf)
    }

    /// Strict ancestor-only context for the active branch: the root-to-head path, which never
    /// contains nodes from inactive sibling branches and always preserves every ancestor.
    pub fn active_context_path(&self) -> Vec<&MessageNode> {
        self.active_path()
    }
}

/// Maps a context path to role/content messages for the model request.
pub fn context_messages(path: &[&MessageNode]) -> Vec<ContextMessage> {
    path.iter()
        .map(|n| ContextMessage {
            role: match n.role {
                Role::System => "system",
                Role::User => "user",
                Role::Assistant => "assistant",
                Role::Tool => "tool",
            }
            .to_string(),
            content: n.content.clone(),
        })
        .collect()
}

/// Sibling branches grouped under one fork point (`None` = conversation roots).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BranchFork {
    pub fork_point: Option<Uuid>,
    pub siblings: Vec<SiblingBranch>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum BranchAction {
    #[default]
    Inspect,
    Fork,
    Switch,
}

/// Full branch view of a session: active head, ancestor-only active path, model context,
/// total branch (leaf) count, and every fork point relevant to the active branch.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BranchView {
    pub active_head: Option<Uuid>,
    pub active_path: Vec<Uuid>,
    pub context: Vec<ContextMessage>,
    pub branch_count: usize,
    pub forks: Vec<BranchFork>,
}

/// Rebuilds a session from a client-owned node list and active head.
pub fn session_from_nodes(
    nodes: Vec<MessageNode>,
    active_head: Option<Uuid>,
) -> Result<ChatSession, SessionError> {
    let mut session = ChatSession::new("branch-view");
    session.nodes = nodes.into_iter().map(|n| (n.id, n)).collect();
    if let Some(head) = active_head {
        if !session.nodes.contains_key(&head) {
            return Err(SessionError::NodeNotFound(head));
        }
    }
    session.active_head = active_head;
    Ok(session)
}

impl ChatSession {
    /// Applies a branch action: `Fork` moves the head to `node_id`, `Switch` restores the
    /// latest leaf of the sibling branch starting at `node_id`, `Inspect` changes nothing.
    pub fn apply_branch_action(
        &mut self,
        action: BranchAction,
        node_id: Option<Uuid>,
    ) -> Result<(), SessionError> {
        match (action, node_id) {
            (BranchAction::Inspect, _) => Ok(()),
            (BranchAction::Fork, Some(id)) => self.fork_at(id),
            (BranchAction::Switch, Some(id)) => self.switch_to_branch(id).map(|_| ()),
            (_, None) => Err(SessionError::EmptySession),
        }
    }

    pub fn branch_view(&self) -> BranchView {
        let path = self.active_context_path();
        let mut fork_points: Vec<Option<Uuid>> = Vec::new();
        for node in &path {
            if !fork_points.contains(&node.parent_id) {
                fork_points.push(node.parent_id);
            }
        }
        if let Some(head) = self.active_head {
            if !self.children_of(head).is_empty() && !fork_points.contains(&Some(head)) {
                fork_points.push(Some(head));
            }
        }
        let mut forks = Vec::new();
        for fork_point in fork_points {
            let siblings = self.sibling_branches_at(fork_point).unwrap_or_default();
            // Relevant when several siblings exist, or when the user just forked at this
            // point (head == fork point) and may want to switch back into an existing branch.
            let pending_fork = fork_point.is_some() && fork_point == self.active_head;
            if siblings.len() > 1 || (pending_fork && !siblings.is_empty()) {
                forks.push(BranchFork { fork_point, siblings });
            }
        }
        BranchView {
            active_head: self.active_head,
            active_path: path.iter().map(|n| n.id).collect(),
            context: context_messages(&path),
            branch_count: self.leaf_nodes().len(),
            forks,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn branching_and_checkpoint_rewind_preserve_all_history() {
        let mut session = ChatSession::new("Architecture Exploration");
        let m1 = session.append_message(Role::User, "Design a parser", None, 100);
        let m2 = session.append_message(Role::Assistant, "Option A: recursive descent", Some("qwen".into()), 200);
        let cp = session.create_checkpoint("After Option A", 250).expect("checkpoint");

        let m3 = session.append_message(Role::User, "Implement Option A", None, 300);
        assert_eq!(session.active_path().len(), 3);

        // Branch from m1 with an alternative path
        let b1 = session
            .branch_from(m1, Role::Assistant, "Option B: Pratt parser", Some("llama".into()), 400)
            .expect("branch");

        let branch_path: Vec<&str> = session.active_path().iter().map(|n| n.content.as_str()).collect();
        assert_eq!(branch_path, vec!["Design a parser", "Option B: Pratt parser"]);
        assert_eq!(session.leaf_nodes().len(), 2);
        assert_eq!(session.children_of(m1).len(), 2);

        // Rewind to checkpoint on Option A
        session.rewind_to_checkpoint(cp.id).expect("rewind");
        assert_eq!(session.active_head, Some(m2));
        let cp_path: Vec<&str> = session.active_path().iter().map(|n| n.content.as_str()).collect();
        assert_eq!(cp_path, vec!["Design a parser", "Option A: recursive descent"]);

        // Original leaf m3 and branch leaf b1 remain accessible
        session.switch_head(m3).expect("switch to m3");
        assert_eq!(session.active_path().len(), 3);
        session.switch_head(b1).expect("switch to b1");
        assert_eq!(session.active_path().len(), 2);
    }

    #[test]
    fn rejects_invalid_branch_parent_and_empty_checkpoint() {
        let mut session = ChatSession::new("Empty");
        assert_eq!(session.create_checkpoint("bad", 1), Err(SessionError::EmptySession));
        let bogus = Uuid::new_v4();
        assert_eq!(
            session.branch_from(bogus, Role::User, "hi", None, 2),
            Err(SessionError::NodeNotFound(bogus))
        );
    }

    #[test]
    fn rewind_with_scope_reports_removed_messages_and_prunes_later_checkpoints() {
        let mut session = ChatSession::new("Rewind Scope Test");
        session.append_message(Role::User, "Turn 1", None, 100);
        session.append_message(Role::Assistant, "Reply 1", Some("qwen".into()), 200);
        let cp1 = session.create_checkpoint("Before refactor", 250).expect("cp1");

        session.append_message(Role::User, "Turn 2", None, 300);
        session.append_message(Role::Assistant, "Reply 2", Some("qwen".into()), 400);
        let _cp2 = session.create_checkpoint("After bad edit", 450).expect("cp2");

        session.append_message(Role::User, "Turn 3", None, 500);
        assert_eq!(session.active_path().len(), 5);
        assert_eq!(session.checkpoints.len(), 2);

        let report = session
            .rewind_to_checkpoint_with_scope(cp1.id, RestoreScope::ConversationAndArtifacts)
            .expect("rewind with scope");
        assert_eq!(report.checkpoint_label, "Before refactor");
        assert_eq!(report.restored_message_count, 2);
        assert_eq!(report.removed_message_count, 3);
        assert_eq!(report.pruned_checkpoint_count, 1);
        assert!(report.restores_artifact);
        assert!(report.external_scope_note.contains("External shell commands"));
        assert_eq!(session.checkpoints.len(), 1);
        assert_eq!(session.active_path().len(), 2);
    }

    #[test]
    fn plan_checkpoint_rewind_clamps_out_of_bounds_target() {
        let report = plan_checkpoint_rewind(2, 99, "Stale CP", RestoreScope::ConversationOnly, 0);
        assert_eq!(report.restored_message_count, 2);
        assert_eq!(report.removed_message_count, 0);
        assert!(!report.restores_artifact);
    }

    fn forked_fixture() -> (ChatSession, [Uuid; 8]) {
        // u1 -> a1 -> u2 -> a2 (branch 1)
        //          \-> u2b -> a2b -> u3b -> a3b (branch 2)
        //   \-> u1c (root-level sibling branch 2)
        let mut s = ChatSession::new("Forks");
        let u1 = s.append_message(Role::User, "u1 root", None, 100);
        let a1 = s.append_message(Role::Assistant, "a1 reply", None, 200);
        let u2 = s.append_message(Role::User, "u2 branch one", None, 300);
        let a2 = s.append_message(Role::Assistant, "a2 branch one reply", None, 400);
        s.fork_at(a1).expect("fork at a1");
        let u2b = s.append_message(Role::User, "u2b branch two", None, 500);
        let a2b = s.append_message(Role::Assistant, "a2b branch two reply", None, 600);
        let u3b = s.append_message(Role::User, "u3b follow up", None, 700);
        let a3b = s.append_message(Role::Assistant, "a3b follow up reply", None, 800);
        (s, [u1, a1, u2, a2, u2b, a2b, u3b, a3b])
    }

    #[test]
    fn active_context_path_excludes_inactive_siblings_and_keeps_all_ancestors() {
        let (mut s, [u1, a1, u2, a2, u2b, a2b, u3b, a3b]) = forked_fixture();
        let texts = |s: &ChatSession| -> Vec<String> {
            s.active_context_path().iter().map(|n| n.content.clone()).collect()
        };
        assert_eq!(
            texts(&s),
            vec!["u1 root", "a1 reply", "u2b branch two", "a2b branch two reply", "u3b follow up", "a3b follow up reply"]
        );

        s.switch_to_branch(u2).expect("switch to branch one");
        assert_eq!(s.active_head, Some(a2));
        assert_eq!(
            texts(&s),
            vec!["u1 root", "a1 reply", "u2 branch one", "a2 branch one reply"]
        );
        let ids: Vec<Uuid> = s.active_context_path().iter().map(|n| n.id).collect();
        assert_eq!(ids, vec![u1, a1, u2, a2]);
        for inactive in [u2b, a2b, u3b, a3b] {
            assert!(!ids.contains(&inactive), "inactive sibling branch leaked");
        }

        // Forking back to an ancestor keeps the ancestor chain and drops every descendant branch.
        s.fork_at(a1).expect("fork");
        assert_eq!(texts(&s), vec!["u1 root", "a1 reply"]);
        assert_eq!(s.leaf_nodes().len(), 2);
    }

    #[test]
    fn sibling_branches_report_one_based_index_count_and_active_flag() {
        let (mut s, [_u1, a1, u2, a2, u2b, _a2b, _u3b, a3b]) = forked_fixture();
        let siblings = s.sibling_branches_at(Some(a1)).expect("siblings");
        assert_eq!(siblings.len(), 2);
        assert_eq!((siblings[0].node_id, siblings[0].index, siblings[0].count), (u2, 1, 2));
        assert_eq!((siblings[1].node_id, siblings[1].index, siblings[1].count), (u2b, 2, 2));
        assert_eq!(siblings[0].leaf_id, a2);
        assert_eq!(siblings[1].leaf_id, a3b);
        assert!(!siblings[0].is_active);
        assert!(siblings[1].is_active);

        let leaf = s.switch_to_branch(siblings[0].node_id).expect("switch");
        assert_eq!(leaf, a2);
        let after = s.sibling_branches_at(Some(a1)).expect("siblings");
        assert!(after[0].is_active && !after[1].is_active);

        let roots = s.sibling_branches_at(None).expect("roots");
        assert_eq!(roots.len(), 1);
        assert_eq!(roots[0].index, 1);

        let bogus = Uuid::new_v4();
        assert_eq!(s.sibling_branches_at(Some(bogus)), Err(SessionError::NodeNotFound(bogus)));
        assert_eq!(s.fork_at(bogus), Err(SessionError::NodeNotFound(bogus)));
    }

    #[test]
    fn context_messages_map_roles_in_path_order() {
        let (s, _) = forked_fixture();
        let msgs = context_messages(&s.active_context_path());
        assert_eq!(msgs[0].role, "user");
        assert_eq!(msgs[1].role, "assistant");
        assert_eq!(msgs.len(), 6);
    }
}
