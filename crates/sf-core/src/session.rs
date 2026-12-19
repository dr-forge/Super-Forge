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
}
