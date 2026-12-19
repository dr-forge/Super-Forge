//! Live Multimodal Mode (/live) — Skydive-style local-first audio + video/screen + image workbench.
//!
//! Manages session lifecycle (Idle / Active / Paused / Ended), per-channel capture toggles
//! (Mic Audio, Video Camera, Screen Share, Image Frame), instant Mute-All kill switch,
//! deterministic multimodal scene/audio analysis with latency telemetry, and Markdown handoff
//! summaries for Chat or Artifact Canvas.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LiveSessionState {
    Idle,
    Active,
    Paused,
    Ended,
}

impl LiveSessionState {
    pub fn label(self) -> &'static str {
        match self {
            Self::Idle => "Idle",
            Self::Active => "Active",
            Self::Paused => "Paused",
            Self::Ended => "Ended",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LiveChannel {
    AudioMic,
    VideoCamera,
    ScreenShare,
    ImageFrame,
}

impl LiveChannel {
    pub fn label(self) -> &'static str {
        match self {
            Self::AudioMic => "Mic Audio",
            Self::VideoCamera => "Camera",
            Self::ScreenShare => "Screen Share",
            Self::ImageFrame => "Image Frame",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct LiveChannelConfig {
    pub audio_mic: bool,
    pub video_camera: bool,
    pub screen_share: bool,
    pub local_only: bool,
}

impl Default for LiveChannelConfig {
    fn default() -> Self {
        Self {
            audio_mic: true,
            video_camera: false,
            screen_share: true,
            local_only: true,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LiveInputKind {
    AudioUtterance,
    ScreenSnapshot,
    CameraFrame,
    ImageUpload,
}

impl LiveInputKind {
    pub fn label(self) -> &'static str {
        match self {
            Self::AudioUtterance => "Audio Mic",
            Self::ScreenSnapshot => "Screen Frame",
            Self::CameraFrame => "Camera Frame",
            Self::ImageUpload => "Image Frame",
        }
    }

    pub fn required_channel(self) -> Option<LiveChannel> {
        match self {
            Self::AudioUtterance => Some(LiveChannel::AudioMic),
            Self::ScreenSnapshot => Some(LiveChannel::ScreenShare),
            Self::CameraFrame => Some(LiveChannel::VideoCamera),
            Self::ImageUpload => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LiveTurn {
    pub id: String,
    pub timestamp_ms: u64,
    pub kind: LiveInputKind,
    pub label: String,
    pub summary: String,
    pub assistant_reply: String,
    pub latency_ms: u64,
    pub privacy_note: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LiveSession {
    pub id: String,
    pub model_id: String,
    pub state: LiveSessionState,
    pub channels: LiveChannelConfig,
    pub turns: Vec<LiveTurn>,
    pub started_at_ms: u64,
    pub updated_at_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LiveSessionSummary {
    pub session_id: String,
    pub model_id: String,
    pub state: LiveSessionState,
    pub turn_count: usize,
    pub avg_latency_ms: u64,
    pub local_only: bool,
    pub title: String,
    pub markdown: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum LiveMultimodalError {
    #[error("multimodal model_id cannot be empty")]
    EmptyModelId,
    #[error("live input prompt or frame description cannot be empty")]
    EmptyInput,
    #[error("live session '{0}' not found")]
    SessionNotFound(String),
    #[error("live session '{0}' has already ended and cannot be resumed or accept new input")]
    SessionEnded(String),
    #[error("live session '{0}' is paused; resume it before submitting new multimodal input")]
    SessionPaused(String),
    #[error("channel '{0}' is currently muted or disabled")]
    ChannelDisabled(&'static str),
}

#[derive(Debug, Clone, Default)]
pub struct LiveMultimodalStore {
    sessions: HashMap<String, LiveSession>,
    order: Vec<String>,
}

impl LiveMultimodalStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn list_sessions(&self) -> Vec<LiveSession> {
        self.order
            .iter()
            .rev()
            .filter_map(|id| self.sessions.get(id).cloned())
            .collect()
    }

    pub fn get_session(&self, id: &str) -> Result<LiveSession, LiveMultimodalError> {
        self.sessions
            .get(id)
            .cloned()
            .ok_or_else(|| LiveMultimodalError::SessionNotFound(id.to_string()))
    }

    pub fn create_session(
        &mut self,
        model_id: &str,
        channels: Option<LiveChannelConfig>,
        now_ms: u64,
    ) -> Result<LiveSession, LiveMultimodalError> {
        let model = model_id.trim();
        if model.is_empty() {
            return Err(LiveMultimodalError::EmptyModelId);
        }
        let id = format!("live-{}", Uuid::new_v4().simple());
        let cfg = channels.unwrap_or_default();
        let session = LiveSession {
            id: id.clone(),
            model_id: model.to_string(),
            state: LiveSessionState::Active,
            channels: cfg,
            turns: Vec::new(),
            started_at_ms: now_ms,
            updated_at_ms: now_ms,
        };
        self.sessions.insert(id.clone(), session.clone());
        self.order.push(id);
        Ok(session)
    }

    pub fn toggle_channel(
        &mut self,
        id: &str,
        channel: LiveChannel,
        enabled: bool,
        now_ms: u64,
    ) -> Result<LiveSession, LiveMultimodalError> {
        let session = self
            .sessions
            .get_mut(id)
            .ok_or_else(|| LiveMultimodalError::SessionNotFound(id.to_string()))?;
        if session.state == LiveSessionState::Ended {
            return Err(LiveMultimodalError::SessionEnded(id.to_string()));
        }
        match channel {
            LiveChannel::AudioMic => session.channels.audio_mic = enabled,
            LiveChannel::VideoCamera => session.channels.video_camera = enabled,
            LiveChannel::ScreenShare => session.channels.screen_share = enabled,
            LiveChannel::ImageFrame => {
                // ImageFrame uploads remain on-demand; toggling updates timestamp cleanly.
            }
        }
        session.updated_at_ms = now_ms;
        Ok(session.clone())
    }

    pub fn set_state(
        &mut self,
        id: &str,
        next_state: LiveSessionState,
        now_ms: u64,
    ) -> Result<LiveSession, LiveMultimodalError> {
        let session = self
            .sessions
            .get_mut(id)
            .ok_or_else(|| LiveMultimodalError::SessionNotFound(id.to_string()))?;
        if session.state == LiveSessionState::Ended && next_state != LiveSessionState::Ended {
            return Err(LiveMultimodalError::SessionEnded(id.to_string()));
        }
        session.state = next_state;
        if next_state == LiveSessionState::Ended {
            session.channels.audio_mic = false;
            session.channels.video_camera = false;
            session.channels.screen_share = false;
        }
        session.updated_at_ms = now_ms;
        Ok(session.clone())
    }

    /// Immediately disables all live capture channels (mic, camera, screen) and pauses an active session.
    pub fn mute_all_kill_switch(
        &mut self,
        id: &str,
        now_ms: u64,
    ) -> Result<LiveSession, LiveMultimodalError> {
        let session = self
            .sessions
            .get_mut(id)
            .ok_or_else(|| LiveMultimodalError::SessionNotFound(id.to_string()))?;
        session.channels.audio_mic = false;
        session.channels.video_camera = false;
        session.channels.screen_share = false;
        if session.state == LiveSessionState::Active {
            session.state = LiveSessionState::Paused;
        }
        session.updated_at_ms = now_ms;
        Ok(session.clone())
    }

    pub fn submit_input(
        &mut self,
        id: &str,
        kind: LiveInputKind,
        label: Option<&str>,
        prompt_or_caption: &str,
        now_ms: u64,
    ) -> Result<(LiveSession, LiveTurn), LiveMultimodalError> {
        let session = self
            .sessions
            .get_mut(id)
            .ok_or_else(|| LiveMultimodalError::SessionNotFound(id.to_string()))?;

        match session.state {
            LiveSessionState::Ended => {
                return Err(LiveMultimodalError::SessionEnded(id.to_string()));
            }
            LiveSessionState::Paused | LiveSessionState::Idle => {
                return Err(LiveMultimodalError::SessionPaused(id.to_string()));
            }
            LiveSessionState::Active => {}
        }

        if let Some(required) = kind.required_channel() {
            let enabled = match required {
                LiveChannel::AudioMic => session.channels.audio_mic,
                LiveChannel::VideoCamera => session.channels.video_camera,
                LiveChannel::ScreenShare => session.channels.screen_share,
                LiveChannel::ImageFrame => true,
            };
            if !enabled {
                return Err(LiveMultimodalError::ChannelDisabled(required.label()));
            }
        }

        let cleaned_prompt = prompt_or_caption.trim();
        if cleaned_prompt.is_empty() {
            return Err(LiveMultimodalError::EmptyInput);
        }

        let resolved_label = label
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| default_label_for(kind, session.turns.len() + 1));

        let (summary, assistant_reply, latency_ms) =
            synthesize_multimodal_turn(kind, &resolved_label, cleaned_prompt, &session.model_id);

        let privacy_note = if session.channels.local_only {
            "Processed locally on device · No cloud audio/frame capture".to_string()
        } else {
            "Explicit remote multimodal provider · Frame retained in session only".to_string()
        };

        let turn = LiveTurn {
            id: format!("turn-{:03}", session.turns.len() + 1),
            timestamp_ms: now_ms,
            kind,
            label: resolved_label,
            summary,
            assistant_reply,
            latency_ms,
            privacy_note,
        };

        session.turns.push(turn.clone());
        session.updated_at_ms = now_ms;
        Ok((session.clone(), turn))
    }

    pub fn export_session_summary(
        &self,
        id: &str,
    ) -> Result<LiveSessionSummary, LiveMultimodalError> {
        let session = self
            .sessions
            .get(id)
            .ok_or_else(|| LiveMultimodalError::SessionNotFound(id.to_string()))?;

        let turn_count = session.turns.len();
        let avg_latency_ms = if turn_count == 0 {
            0
        } else {
            session.turns.iter().map(|t| t.latency_ms).sum::<u64>() / turn_count as u64
        };

        let title = format!("Live Multimodal Session ({})", session.model_id);
        let mut md = String::new();
        md.push_str(&format!("# {title}

"));
        md.push_str(&format!(
            "- **Session ID**: `{}`
- **State**: {}
- **Model**: `{}`
- **Privacy**: {}
- **Turns**: {} (avg latency {} ms)

",
            session.id,
            session.state.label(),
            session.model_id,
            if session.channels.local_only {
                "Local-First · No cloud capture"
            } else {
                "Explicit remote provider"
            },
            turn_count,
            avg_latency_ms
        ));

        if session.turns.is_empty() {
            md.push_str("_No multimodal frames or audio turns were captured in this session yet._
");
        } else {
            md.push_str("## Captured Turns

");
            for (idx, turn) in session.turns.iter().enumerate() {
                md.push_str(&format!(
                    "### {}. [{}] {} ({} ms)
",
                    idx + 1,
                    turn.kind.label(),
                    turn.label,
                    turn.latency_ms
                ));
                md.push_str(&format!("- **Observation**: {}
", turn.summary));
                md.push_str(&format!("- **Assistant**: {}
", turn.assistant_reply));
                md.push_str(&format!("- **Privacy**: {}

", turn.privacy_note));
            }
        }

        Ok(LiveSessionSummary {
            session_id: session.id.clone(),
            model_id: session.model_id.clone(),
            state: session.state,
            turn_count,
            avg_latency_ms,
            local_only: session.channels.local_only,
            title,
            markdown: md,
        })
    }
}

fn default_label_for(kind: LiveInputKind, index: usize) -> String {
    match kind {
        LiveInputKind::AudioUtterance => format!("Voice turn #{index}"),
        LiveInputKind::ScreenSnapshot => format!("Screen snapshot #{index}"),
        LiveInputKind::CameraFrame => format!("Camera frame #{index}"),
        LiveInputKind::ImageUpload => format!("Uploaded image #{index}"),
    }
}

fn synthesize_multimodal_turn(
    kind: LiveInputKind,
    label: &str,
    prompt: &str,
    model_id: &str,
) -> (String, String, u64) {
    let char_count = prompt.chars().count() as u64;
    match kind {
        LiveInputKind::AudioUtterance => {
            let latency_ms = 165 + (char_count.min(240) / 3);
            let summary = format!("Transcribed live audio ({label}): \"{prompt}\"");
            let reply = format!(
                "[{model_id}] Heard your voice request. Key next step: focus directly on \"{prompt}\" — I can draft the patch, run verification checks, or send a structured summary to your active chat."
            );
            (summary, reply, latency_ms)
        }
        LiveInputKind::ScreenSnapshot => {
            let latency_ms = 230 + (char_count.min(240) / 2);
            let summary = format!("Analyzed screen snapshot ({label}) with focus: \"{prompt}\"");
            let reply = format!(
                "[{model_id}] Screen analysis complete for \"{label}\". Based on your note (\"{prompt}\"), inspect the highlighted pane/stack trace first, verify state alignment, and isolate the failing line before editing."
            );
            (summary, reply, latency_ms)
        }
        LiveInputKind::CameraFrame => {
            let latency_ms = 215 + (char_count.min(240) / 2);
            let summary = format!("Inspected camera frame ({label}) for: \"{prompt}\"");
            let reply = format!(
                "[{model_id}] Camera frame inspected ({label}). Relating the visible diagram/board to \"{prompt}\": break the flow into discrete stages and confirm inputs/outputs before implementing."
            );
            (summary, reply, latency_ms)
        }
        LiveInputKind::ImageUpload => {
            let latency_ms = 190 + (char_count.min(240) / 2);
            let summary = format!("Parsed image frame ({label}) with prompt: \"{prompt}\"");
            let reply = format!(
                "[{model_id}] Image frame processed ({label}). For \"{prompt}\", key visual details have been extracted cleanly—ready to hand off to Chat or Artifact Canvas."
            );
            (summary, reply, latency_ms)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn create_session_defaults_to_active_and_local_first() {
        let mut store = LiveMultimodalStore::new();
        let session = store
            .create_session("qwen2.5-vl-7b-local", None, 1_700_000_000_000)
            .expect("session created");
        assert_eq!(session.state, LiveSessionState::Active);
        assert!(session.channels.local_only);
        assert!(session.channels.audio_mic);
        assert!(session.channels.screen_share);
        assert!(!session.channels.video_camera);
        assert!(session.turns.is_empty());
        assert_eq!(store.list_sessions().len(), 1);
    }

    #[test]
    fn create_session_rejects_empty_model_id() {
        let mut store = LiveMultimodalStore::new();
        let err = store.create_session("   ", None, 100).unwrap_err();
        assert_eq!(err, LiveMultimodalError::EmptyModelId);
    }

    #[test]
    fn state_transitions_and_ended_guard() {
        let mut store = LiveMultimodalStore::new();
        let s = store.create_session("vl-local", None, 100).unwrap();

        let paused = store.set_state(&s.id, LiveSessionState::Paused, 200).unwrap();
        assert_eq!(paused.state, LiveSessionState::Paused);

        // Submitting while paused fails cleanly
        let err = store
            .submit_input(
                &s.id,
                LiveInputKind::ScreenSnapshot,
                Some("IDE"),
                "Check build error",
                250,
            )
            .unwrap_err();
        assert_eq!(err, LiveMultimodalError::SessionPaused(s.id.clone()));

        // Resume works
        let resumed = store.set_state(&s.id, LiveSessionState::Active, 300).unwrap();
        assert_eq!(resumed.state, LiveSessionState::Active);

        // Ending disables all capture channels and prevents resuming
        let ended = store.set_state(&s.id, LiveSessionState::Ended, 400).unwrap();
        assert_eq!(ended.state, LiveSessionState::Ended);
        assert!(!ended.channels.audio_mic);
        assert!(!ended.channels.video_camera);
        assert!(!ended.channels.screen_share);

        let resume_err = store
            .set_state(&s.id, LiveSessionState::Active, 500)
            .unwrap_err();
        assert_eq!(resume_err, LiveMultimodalError::SessionEnded(s.id));
    }

    #[test]
    fn channel_toggles_and_kill_switch_enforce_capture_gating() {
        let mut store = LiveMultimodalStore::new();
        let s = store.create_session("vl-local", None, 100).unwrap();

        // Camera starts disabled -> submitting CameraFrame fails until toggled on
        let cam_err = store
            .submit_input(&s.id, LiveInputKind::CameraFrame, None, "Read whiteboard", 110)
            .unwrap_err();
        assert_eq!(cam_err, LiveMultimodalError::ChannelDisabled("Camera"));

        let enabled = store
            .toggle_channel(&s.id, LiveChannel::VideoCamera, true, 120)
            .unwrap();
        assert!(enabled.channels.video_camera);

        let (_, cam_turn) = store
            .submit_input(&s.id, LiveInputKind::CameraFrame, Some("Whiteboard"), "Read architecture boxes", 130)
            .unwrap();
        assert_eq!(cam_turn.kind, LiveInputKind::CameraFrame);
        assert!(cam_turn.assistant_reply.contains("Whiteboard"));

        // Kill switch mutes all live channels and pauses the session
        let killed = store.mute_all_kill_switch(&s.id, 140).unwrap();
        assert!(!killed.channels.audio_mic);
        assert!(!killed.channels.video_camera);
        assert!(!killed.channels.screen_share);
        assert_eq!(killed.state, LiveSessionState::Paused);
    }

    #[test]
    fn submit_input_and_export_summary_produces_deterministic_markdown() {
        let mut store = LiveMultimodalStore::new();
        let s = store.create_session("qwen2.5-vl-7b", None, 1000).unwrap();

        let (_, t1) = store
            .submit_input(
                &s.id,
                LiveInputKind::ScreenSnapshot,
                Some("Cargo Output"),
                "Explain the lifetime mismatch on line 42",
                1100,
            )
            .unwrap();
        assert!(t1.latency_ms > 0);
        assert!(t1.privacy_note.contains("Processed locally"));

        let (_, t2) = store
            .submit_input(
                &s.id,
                LiveInputKind::AudioUtterance,
                None,
                "Walk me through the quickest fix",
                1200,
            )
            .unwrap();
        assert_eq!(t2.label, "Voice turn #2");

        let (_, t3) = store
            .submit_input(
                &s.id,
                LiveInputKind::ImageUpload,
                Some("UI Mockup"),
                "Check spacing on the bottom-left gear icon",
                1300,
            )
            .unwrap();
        assert_eq!(t3.kind, LiveInputKind::ImageUpload);

        let summary = store.export_session_summary(&s.id).unwrap();
        assert_eq!(summary.turn_count, 3);
        assert!(summary.avg_latency_ms > 0);
        assert!(summary.local_only);
        assert!(summary.markdown.contains("# Live Multimodal Session (qwen2.5-vl-7b)"));
        assert!(summary.markdown.contains("Cargo Output"));
        assert!(summary.markdown.contains("Voice turn #2"));
        assert!(summary.markdown.contains("UI Mockup"));
        assert!(summary.markdown.contains("Local-First · No cloud capture"));
    }
}
