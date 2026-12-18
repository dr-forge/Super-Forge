use async_trait::async_trait;
use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::audio::TARGET_SAMPLE_RATE;

#[derive(Debug, Error)]
pub enum SttError {
    #[error("audio buffer contains no speech")]
    NoSpeech,
    #[error("engine failure: {0}")]
    Engine(String),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SttResult {
    pub text: String,
    pub confidence: f32,
    pub duration_ms: u64,
}

#[async_trait]
pub trait SttEngine: Send + Sync {
    async fn transcribe(&self, samples_16khz: &[f32]) -> Result<SttResult, SttError>;
}

pub struct MockSttEngine {
    pub canned_text: String,
}

impl MockSttEngine {
    pub fn new(canned_text: impl Into<String>) -> Self {
        Self {
            canned_text: canned_text.into(),
        }
    }
}

#[async_trait]
impl SttEngine for MockSttEngine {
    async fn transcribe(&self, samples_16khz: &[f32]) -> Result<SttResult, SttError> {
        let duration_ms = ((samples_16khz.len() as u64) * 1000) / (TARGET_SAMPLE_RATE as u64);
        Ok(SttResult {
            text: self.canned_text.clone(),
            confidence: 0.98,
            duration_ms,
        })
    }
}
