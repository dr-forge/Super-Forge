use serde::{Deserialize, Serialize};

/// Four-level reasoning effort tier (Low -> ExtraHigh).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReasoningEffort {
    Low,
    Medium,
    High,
    ExtraHigh,
}

impl ReasoningEffort {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Low => "low",
            Self::Medium => "medium",
            Self::High => "high",
            Self::ExtraHigh => "extra_high",
        }
    }

    pub fn display_label(&self) -> &'static str {
        match self {
            Self::Low => "Low",
            Self::Medium => "Medium",
            Self::High => "High",
            Self::ExtraHigh => "Extra High",
        }
    }
}

/// User-selected reasoning effort preference: explicit tier or Auto-Delegate routing.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReasoningEffortSetting {
    #[default]
    Auto,
    Low,
    Medium,
    High,
    ExtraHigh,
}

impl ReasoningEffortSetting {
    pub fn explicit(&self) -> Option<ReasoningEffort> {
        match self {
            Self::Auto => None,
            Self::Low => Some(ReasoningEffort::Low),
            Self::Medium => Some(ReasoningEffort::Medium),
            Self::High => Some(ReasoningEffort::High),
            Self::ExtraHigh => Some(ReasoningEffort::ExtraHigh),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProviderKind {
    OpenAiCompat,
    Ollama,
    LlamaCpp,
    LocalOnnx,
    CloudApi,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ModelRef {
    pub id: String,
    pub display_name: String,
    pub provider: ProviderKind,
    pub endpoint: Option<String>,
    pub local_path: Option<String>,
}

impl ModelRef {
    pub fn local(id: impl Into<String>, display_name: impl Into<String>, provider: ProviderKind) -> Self {
        Self {
            id: id.into(),
            display_name: display_name.into(),
            provider,
            endpoint: None,
            local_path: None,
        }
    }

    pub fn remote(
        id: impl Into<String>,
        display_name: impl Into<String>,
        provider: ProviderKind,
        endpoint: impl Into<String>,
    ) -> Self {
        Self {
            id: id.into(),
            display_name: display_name.into(),
            provider,
            endpoint: Some(endpoint.into()),
            local_path: None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "mode", rename_all = "snake_case")]
pub enum DefaultChatSlot {
    Direct { model: ModelRef },
    AutoDelegate { fallback: Option<ModelRef> },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum SpeechModelRef {
    Standalone {
        stt: Option<ModelRef>,
        tts: Option<ModelRef>,
    },
    NativeAudioMultimodal {
        model: ModelRef,
    },
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ModelSlotsConfig {
    /// Slot 1: Default chat model or Auto-Delegate via Decision Model.
    pub default_chat: Option<DefaultChatSlot>,
    /// Slot 2: Decision model for task routing, model recommendation, mid-level decisions, and command safety review.
    pub decision: Option<ModelRef>,
    /// Slot 3: Optional STT & TTS speech model(s) or native audio multimodal model.
    pub stt_tts: Option<SpeechModelRef>,
    /// Slot 4: Optional multimodal model (audio + video + images) for live mode.
    pub multimodal: Option<ModelRef>,
}

impl ModelSlotsConfig {
    pub fn has_chat(&self) -> bool {
        match &self.default_chat {
            Some(DefaultChatSlot::Direct { .. }) => true,
            Some(DefaultChatSlot::AutoDelegate { fallback }) => {
                self.decision.is_some() || fallback.is_some()
            }
            None => false,
        }
    }

    pub fn is_auto_delegate(&self) -> bool {
        matches!(self.default_chat, Some(DefaultChatSlot::AutoDelegate { .. }))
    }

    pub fn has_decision(&self) -> bool {
        self.decision.is_some()
    }

    pub fn has_stt(&self) -> bool {
        match &self.stt_tts {
            Some(SpeechModelRef::Standalone { stt, .. }) => stt.is_some(),
            Some(SpeechModelRef::NativeAudioMultimodal { .. }) => true,
            None => false,
        }
    }

    pub fn has_tts(&self) -> bool {
        match &self.stt_tts {
            Some(SpeechModelRef::Standalone { tts, .. }) => tts.is_some(),
            Some(SpeechModelRef::NativeAudioMultimodal { .. }) => true,
            None => false,
        }
    }

    pub fn has_multimodal(&self) -> bool {
        self.multimodal.is_some()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn empty_config_reports_no_active_slots() {
        let cfg = ModelSlotsConfig::default();
        assert!(!cfg.has_chat());
        assert!(!cfg.has_decision());
        assert!(!cfg.has_stt());
        assert!(!cfg.has_tts());
        assert!(!cfg.has_multimodal());
        assert!(!cfg.is_auto_delegate());
    }

    #[test]
    fn native_audio_multimodal_activates_both_stt_and_tts() {
        let mut cfg = ModelSlotsConfig::default();
        cfg.stt_tts = Some(SpeechModelRef::NativeAudioMultimodal {
            model: ModelRef::local("qwen2.5-omni-7b", "Qwen2.5 Omni 7B", ProviderKind::LlamaCpp),
        });
        assert!(cfg.has_stt());
        assert!(cfg.has_tts());
    }

    #[test]
    fn standalone_stt_only_does_not_activate_tts() {
        let mut cfg = ModelSlotsConfig::default();
        cfg.stt_tts = Some(SpeechModelRef::Standalone {
            stt: Some(ModelRef::local("parakeet-tdt-0.6b", "Parakeet TDT 0.6B", ProviderKind::LocalOnnx)),
            tts: None,
        });
        assert!(cfg.has_stt());
        assert!(!cfg.has_tts());
    }

    #[test]
    fn round_trips_json_cleanly() {
        let cfg = ModelSlotsConfig {
            default_chat: Some(DefaultChatSlot::AutoDelegate {
                fallback: Some(ModelRef::local("qwen2.5-coder-7b", "Qwen2.5 Coder 7B", ProviderKind::Ollama)),
            }),
            decision: Some(ModelRef::local("qwen2.5-1.5b", "Qwen2.5 1.5B", ProviderKind::Ollama)),
            stt_tts: None,
            multimodal: None,
        };
        let json = serde_json::to_string(&cfg).expect("serialize");
        let parsed: ModelSlotsConfig = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(cfg, parsed);
    }

    #[test]
    fn reasoning_effort_serializes_and_resolves_explicit_override() {
        assert_eq!(
            serde_json::to_string(&ReasoningEffort::ExtraHigh).unwrap(),
            "\"extra_high\""
        );
        let parsed: ReasoningEffort = serde_json::from_str("\"high\"").unwrap();
        assert_eq!(parsed, ReasoningEffort::High);
        assert_eq!(parsed.display_label(), "High");
        assert_eq!(ReasoningEffortSetting::Auto.explicit(), None);
        assert_eq!(
            ReasoningEffortSetting::ExtraHigh.explicit(),
            Some(ReasoningEffort::ExtraHigh)
        );
    }
}
