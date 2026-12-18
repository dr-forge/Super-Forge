use serde::{Deserialize, Serialize};
use thiserror::Error;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DictationState {
    Idle,
    Recording,
    Transcribing,
    Cleaning,
    Injecting,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DictationMode {
    Standard,
    Command,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DictationEvent {
    HoldStart { command_mode: bool },
    TapSpaceLatch,
    HoldRelease,
    StopLatch,
    CancelEsc,
    TranscriptionReady,
    CleanupReady,
    InjectionComplete,
}

#[derive(Debug, Error, PartialEq, Eq)]
#[error("invalid transition from {state:?} on event {event:?}")]
pub struct TransitionError {
    pub state: DictationState,
    pub event: DictationEvent,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DictationStateMachine {
    state: DictationState,
    mode: DictationMode,
    latched: bool,
}

impl Default for DictationStateMachine {
    fn default() -> Self {
        Self::new()
    }
}

impl DictationStateMachine {
    pub fn new() -> Self {
        Self {
            state: DictationState::Idle,
            mode: DictationMode::Standard,
            latched: false,
        }
    }

    pub fn state(&self) -> DictationState {
        self.state
    }

    pub fn mode(&self) -> DictationMode {
        self.mode
    }

    pub fn is_latched(&self) -> bool {
        self.latched
    }

    pub fn handle(&mut self, event: DictationEvent) -> Result<DictationState, TransitionError> {
        if matches!(event, DictationEvent::CancelEsc) {
            self.state = DictationState::Idle;
            self.mode = DictationMode::Standard;
            self.latched = false;
            return Ok(self.state);
        }

        match (self.state, event) {
            (DictationState::Idle, DictationEvent::HoldStart { command_mode }) => {
                self.state = DictationState::Recording;
                self.mode = if command_mode {
                    DictationMode::Command
                } else {
                    DictationMode::Standard
                };
                self.latched = false;
                Ok(self.state)
            }
            (DictationState::Recording, DictationEvent::TapSpaceLatch) => {
                self.latched = true;
                Ok(self.state)
            }
            (DictationState::Recording, DictationEvent::HoldRelease) => {
                if !self.latched {
                    self.state = DictationState::Transcribing;
                }
                Ok(self.state)
            }
            (DictationState::Recording, DictationEvent::StopLatch) if self.latched => {
                self.latched = false;
                self.state = DictationState::Transcribing;
                Ok(self.state)
            }
            (DictationState::Transcribing, DictationEvent::TranscriptionReady) => {
                self.state = DictationState::Cleaning;
                Ok(self.state)
            }
            (DictationState::Cleaning, DictationEvent::CleanupReady) => {
                self.state = DictationState::Injecting;
                Ok(self.state)
            }
            (DictationState::Injecting, DictationEvent::InjectionComplete) => {
                self.state = DictationState::Idle;
                self.mode = DictationMode::Standard;
                self.latched = false;
                Ok(self.state)
            }
            _ => Err(TransitionError {
                state: self.state,
                event,
            }),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn push_to_talk_full_lifecycle() {
        let mut sm = DictationStateMachine::new();
        assert_eq!(sm.state(), DictationState::Idle);
        assert_eq!(sm.handle(DictationEvent::HoldStart { command_mode: false }).unwrap(), DictationState::Recording);
        assert_eq!(sm.mode(), DictationMode::Standard);
        assert_eq!(sm.handle(DictationEvent::HoldRelease).unwrap(), DictationState::Transcribing);
        assert_eq!(sm.handle(DictationEvent::TranscriptionReady).unwrap(), DictationState::Cleaning);
        assert_eq!(sm.handle(DictationEvent::CleanupReady).unwrap(), DictationState::Injecting);
        assert_eq!(sm.handle(DictationEvent::InjectionComplete).unwrap(), DictationState::Idle);
    }

    #[test]
    fn hands_free_latch_ignores_hold_release_until_stop_latch() {
        let mut sm = DictationStateMachine::new();
        sm.handle(DictationEvent::HoldStart { command_mode: true }).unwrap();
        assert_eq!(sm.mode(), DictationMode::Command);
        sm.handle(DictationEvent::TapSpaceLatch).unwrap();
        assert!(sm.is_latched());
        assert_eq!(sm.handle(DictationEvent::HoldRelease).unwrap(), DictationState::Recording);
        assert_eq!(sm.handle(DictationEvent::StopLatch).unwrap(), DictationState::Transcribing);
        assert!(!sm.is_latched());
    }

    #[test]
    fn esc_cancels_from_any_active_state() {
        let mut sm = DictationStateMachine::new();
        sm.handle(DictationEvent::HoldStart { command_mode: true }).unwrap();
        sm.handle(DictationEvent::HoldRelease).unwrap();
        assert_eq!(sm.state(), DictationState::Transcribing);
        assert_eq!(sm.handle(DictationEvent::CancelEsc).unwrap(), DictationState::Idle);
        assert_eq!(sm.mode(), DictationMode::Standard);
    }
}
