pub mod gating;
pub mod rules;
pub mod session;
pub mod slots;

pub use gating::{CapabilityGate, FeatureKind, GatingDecision, SlotKind};
pub use rules::{default_mcp_plugins, McpPlugin, WorkspaceRules};
pub use session::{ChatSession, Checkpoint, MessageNode, Role, SessionError};
pub use slots::{DefaultChatSlot, ModelRef, ModelSlotsConfig, ProviderKind, SpeechModelRef};
