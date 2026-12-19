//! Per-session follow-up prompt queue (inspired by Claude Code's message queue).
//! Allows users to queue, edit, reorder, recall, pause/resume, or force-dispatch
//! follow-up prompts while an active assistant turn is streaming.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

/// Maximum number of queued follow-up prompts allowed per session.
pub const MAX_QUEUED_PROMPTS: usize = 12;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct QueuedPrompt {
    pub id: String,
    pub session_id: String,
    pub content: String,
    #[serde(default)]
    pub attached_files: Vec<String>,
    #[serde(default)]
    pub plan_mode: bool,
    pub created_at_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PromptQueueSnapshot {
    pub session_id: String,
    pub items: Vec<QueuedPrompt>,
    pub count: usize,
    pub paused: bool,
}

#[derive(Debug, Error, PartialEq, Eq)]
pub enum QueueError {
    #[error("queued prompt cannot be empty")]
    EmptyPrompt,
    #[error("session_id cannot be empty")]
    EmptySessionId,
    #[error("prompt queue is full (maximum {max} queued follow-ups per session)")]
    QueueFull { max: usize },
    #[error("queued prompt '{0}' not found")]
    ItemNotFound(String),
}

#[derive(Debug, Clone, Default)]
pub struct PromptQueue {
    queues: HashMap<String, Vec<QueuedPrompt>>,
    paused_sessions: HashSet<String>,
}

impl PromptQueue {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn list(&self, session_id: &str) -> PromptQueueSnapshot {
        let items = self.queues.get(session_id).cloned().unwrap_or_default();
        let count = items.len();
        PromptQueueSnapshot {
            session_id: session_id.to_string(),
            items,
            count,
            paused: self.paused_sessions.contains(session_id),
        }
    }

    pub fn enqueue(
        &mut self,
        session_id: &str,
        content: &str,
        attached_files: Vec<String>,
        plan_mode: bool,
        created_at_ms: u64,
    ) -> Result<QueuedPrompt, QueueError> {
        let sid = session_id.trim();
        if sid.is_empty() {
            return Err(QueueError::EmptySessionId);
        }
        let trimmed = content.trim();
        if trimmed.is_empty() {
            return Err(QueueError::EmptyPrompt);
        }

        let entry = self.queues.entry(sid.to_string()).or_default();
        if entry.len() >= MAX_QUEUED_PROMPTS {
            return Err(QueueError::QueueFull {
                max: MAX_QUEUED_PROMPTS,
            });
        }

        let item = QueuedPrompt {
            id: format!("q-{}", Uuid::new_v4().simple()),
            session_id: sid.to_string(),
            content: trimmed.to_string(),
            attached_files,
            plan_mode,
            created_at_ms,
        };
        entry.push(item.clone());
        Ok(item)
    }

    /// Pops the next FIFO item for automatic draining. Returns `None` when paused or empty.
    pub fn dequeue_next(&mut self, session_id: &str) -> Option<QueuedPrompt> {
        if self.paused_sessions.contains(session_id) {
            return None;
        }
        let items = self.queues.get_mut(session_id)?;
        if items.is_empty() {
            return None;
        }
        Some(items.remove(0))
    }

    /// Removes and returns a specific item immediately (for "Send Now", even if paused).
    pub fn take_item(&mut self, session_id: &str, id: &str) -> Result<QueuedPrompt, QueueError> {
        let items = self
            .queues
            .get_mut(session_id)
            .ok_or_else(|| QueueError::ItemNotFound(id.to_string()))?;
        let pos = items
            .iter()
            .position(|i| i.id == id)
            .ok_or_else(|| QueueError::ItemNotFound(id.to_string()))?;
        Ok(items.remove(pos))
    }

    /// Pops the most recently queued item (for Claude-Code-style Up-arrow recall into the composer).
    pub fn pop_latest(&mut self, session_id: &str) -> Option<QueuedPrompt> {
        let items = self.queues.get_mut(session_id)?;
        items.pop()
    }

    pub fn update(
        &mut self,
        session_id: &str,
        id: &str,
        new_content: &str,
    ) -> Result<QueuedPrompt, QueueError> {
        let trimmed = new_content.trim();
        if trimmed.is_empty() {
            return Err(QueueError::EmptyPrompt);
        }
        let items = self
            .queues
            .get_mut(session_id)
            .ok_or_else(|| QueueError::ItemNotFound(id.to_string()))?;
        let item = items
            .iter_mut()
            .find(|i| i.id == id)
            .ok_or_else(|| QueueError::ItemNotFound(id.to_string()))?;
        item.content = trimmed.to_string();
        Ok(item.clone())
    }

    /// Moves a queued item by `delta` (negative = earlier in queue, positive = later), clamped to bounds.
    pub fn move_item(
        &mut self,
        session_id: &str,
        id: &str,
        delta: isize,
    ) -> Result<PromptQueueSnapshot, QueueError> {
        let items = self
            .queues
            .get_mut(session_id)
            .ok_or_else(|| QueueError::ItemNotFound(id.to_string()))?;
        let pos = items
            .iter()
            .position(|i| i.id == id)
            .ok_or_else(|| QueueError::ItemNotFound(id.to_string()))?;
        if delta != 0 && items.len() > 1 {
            let max_idx = (items.len() - 1) as isize;
            let target = (pos as isize + delta).clamp(0, max_idx) as usize;
            if target != pos {
                let item = items.remove(pos);
                items.insert(target, item);
            }
        }
        Ok(self.list(session_id))
    }

    pub fn remove(&mut self, session_id: &str, id: &str) -> Result<QueuedPrompt, QueueError> {
        self.take_item(session_id, id)
    }

    pub fn set_paused(&mut self, session_id: &str, paused: bool) -> PromptQueueSnapshot {
        if paused {
            self.paused_sessions.insert(session_id.to_string());
        } else {
            self.paused_sessions.remove(session_id);
        }
        self.list(session_id)
    }

    pub fn clear(&mut self, session_id: &str) -> usize {
        self.queues
            .remove(session_id)
            .map(|v| v.len())
            .unwrap_or(0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enqueue_and_fifo_dequeue_preserve_order() {
        let mut q = PromptQueue::new();
        let a = q.enqueue("s1", "First follow-up", vec![], false, 100).unwrap();
        let b = q
            .enqueue("s1", "Second follow-up", vec!["README.md".into()], true, 200)
            .unwrap();

        let snap = q.list("s1");
        assert_eq!(snap.count, 2);
        assert!(!snap.paused);
        assert_eq!(snap.items[0].id, a.id);
        assert_eq!(snap.items[1].id, b.id);

        let first = q.dequeue_next("s1").unwrap();
        assert_eq!(first.content, "First follow-up");
        let second = q.dequeue_next("s1").unwrap();
        assert_eq!(second.content, "Second follow-up");
        assert!(second.plan_mode);
        assert_eq!(second.attached_files, vec!["README.md"]);
        assert!(q.dequeue_next("s1").is_none());
    }

    #[test]
    fn rejects_empty_prompt_and_empty_session() {
        let mut q = PromptQueue::new();
        assert_eq!(
            q.enqueue("s1", "   \n\t  ", vec![], false, 1),
            Err(QueueError::EmptyPrompt)
        );
        assert_eq!(
            q.enqueue("  ", "hello", vec![], false, 1),
            Err(QueueError::EmptySessionId)
        );
    }

    #[test]
    fn enforces_max_queue_capacity_per_session() {
        let mut q = PromptQueue::new();
        for i in 0..MAX_QUEUED_PROMPTS {
            q.enqueue("s1", &format!("Prompt {i}"), vec![], false, i as u64)
                .unwrap();
        }
        assert_eq!(
            q.enqueue("s1", "Overflow", vec![], false, 999),
            Err(QueueError::QueueFull {
                max: MAX_QUEUED_PROMPTS
            })
        );
        // Other sessions remain independent
        assert!(q.enqueue("s2", "Independent", vec![], false, 1000).is_ok());
    }

    #[test]
    fn pause_blocks_auto_dequeue_but_allows_explicit_take_item() {
        let mut q = PromptQueue::new();
        let a = q.enqueue("s1", "One", vec![], false, 1).unwrap();
        let b = q.enqueue("s1", "Two", vec![], false, 2).unwrap();

        let snap = q.set_paused("s1", true);
        assert!(snap.paused);
        assert!(q.dequeue_next("s1").is_none());

        // "Send Now" can still explicitly take an item while paused
        let taken = q.take_item("s1", &b.id).unwrap();
        assert_eq!(taken.content, "Two");

        let resumed = q.set_paused("s1", false);
        assert!(!resumed.paused);
        let next = q.dequeue_next("s1").unwrap();
        assert_eq!(next.id, a.id);
    }

    #[test]
    fn update_move_pop_latest_and_clear_work_cleanly() {
        let mut q = PromptQueue::new();
        let a = q.enqueue("s1", "Alpha", vec![], false, 1).unwrap();
        let b = q.enqueue("s1", "Beta", vec![], false, 2).unwrap();
        let c = q.enqueue("s1", "Gamma", vec![], false, 3).unwrap();

        let updated = q.update("s1", &b.id, "  Beta edited  ").unwrap();
        assert_eq!(updated.content, "Beta edited");
        assert_eq!(q.update("s1", &b.id, "   "), Err(QueueError::EmptyPrompt));

        // Move Gamma up by 2 -> becomes first
        let moved = q.move_item("s1", &c.id, -2).unwrap();
        let order: Vec<&str> = moved.items.iter().map(|i| i.content.as_str()).collect();
        assert_eq!(order, vec!["Gamma", "Alpha", "Beta edited"]);

        // Up-arrow recall pops latest ("Beta edited")
        let recalled = q.pop_latest("s1").unwrap();
        assert_eq!(recalled.content, "Beta edited");

        // Remove Alpha
        q.remove("s1", &a.id).unwrap();
        assert_eq!(q.list("s1").count, 1);

        // Clear remaining
        assert_eq!(q.clear("s1"), 1);
        assert_eq!(q.list("s1").count, 0);
    }
}
