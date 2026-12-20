use serde::{Deserialize, Serialize};

use crate::slots::ModelSlotsConfig;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FeatureKind {
    Chat,
    AutoDelegate,
    AutoModeCommandReview,
    VoiceDictation,
    VoiceTts,
    LiveMultimodal,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SlotKind {
    DefaultChat,
    Decision,
    SttTts,
    Multimodal,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum GatingDecision {
    Allowed,
    Blocked {
        feature: FeatureKind,
        missing_slot: SlotKind,
        title: String,
        message: String,
        settings_section: String,
    },
}

impl GatingDecision {
    pub fn is_allowed(&self) -> bool {
        matches!(self, Self::Allowed)
    }
}

pub struct CapabilityGate;

impl CapabilityGate {
    pub fn check(config: &ModelSlotsConfig, feature: FeatureKind) -> GatingDecision {
        match feature {
            FeatureKind::Chat => {
                if config.has_chat() {
                    GatingDecision::Allowed
                } else {
                    GatingDecision::Blocked {
                        feature,
                        missing_slot: SlotKind::DefaultChat,
                        title: "Default Chat Model Required".into(),
                        message: "No Default Chat model is active yet. Open Settings -> Model Setup to download or connect a chat model.".into(),
                        settings_section: "models.default_chat".into(),
                    }
                }
            }
            FeatureKind::AutoDelegate => {
                if config.has_decision() {
                    GatingDecision::Allowed
                } else {
                    GatingDecision::Blocked {
                        feature,
                        missing_slot: SlotKind::Decision,
                        title: "Decision Model Required for Auto-Delegate".into(),
                        message: "Auto-Delegate uses the Decision Model to route tasks to the best model. Open Settings -> Model Setup to download and activate a Decision Model.".into(),
                        settings_section: "models.decision".into(),
                    }
                }
            }
            FeatureKind::AutoModeCommandReview => {
                if config.has_decision() {
                    GatingDecision::Allowed
                } else {
                    GatingDecision::Blocked {
                        feature,
                        missing_slot: SlotKind::Decision,
                        title: "Decision Model Required for Auto-Mode Review".into(),
                        message: "Auto-mode command safety review requires an active Decision Model. Open Settings -> Model Setup to download and activate one.".into(),
                        settings_section: "models.decision".into(),
                    }
                }
            }
            FeatureKind::VoiceDictation => {
                if config.has_stt() {
                    GatingDecision::Allowed
                } else {
                    GatingDecision::Blocked {
                        feature,
                        missing_slot: SlotKind::SttTts,
                        title: "Speech Model Required for Voice Dictation".into(),
                        message: "Voice Dictation is currently inactive because no STT & TTS model is configured. Open Settings -> Model Setup to download and activate a local speech model.".into(),
                        settings_section: "models.stt_tts".into(),
                    }
                }
            }
            FeatureKind::VoiceTts => {
                if config.has_tts() {
                    GatingDecision::Allowed
                } else {
                    GatingDecision::Blocked {
                        feature,
                        missing_slot: SlotKind::SttTts,
                        title: "TTS Model Required for Voice Output".into(),
                        message: "Voice output is currently inactive because no TTS model is configured. Open Settings -> Model Setup to download and activate a speech model.".into(),
                        settings_section: "models.stt_tts".into(),
                    }
                }
            }
            FeatureKind::LiveMultimodal => {
                if config.has_multimodal() {
                    GatingDecision::Allowed
                } else {
                    GatingDecision::Blocked {
                        feature,
                        missing_slot: SlotKind::Multimodal,
                        title: "Multimodal Model Required for Live Mode".into(),
                        message: "Live Multimodal Mode (audio, video, and image understanding) requires an active Multimodal model. Open Settings -> Model Setup to download and activate one.".into(),
                        settings_section: "models.multimodal".into(),
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::slots::{ModelRef, ProviderKind, SpeechModelRef};

    #[test]
    fn blocks_voice_and_multimodal_with_polite_settings_guidance() {
        let cfg = ModelSlotsConfig::default();

        let voice = CapabilityGate::check(&cfg, FeatureKind::VoiceDictation);
        match voice {
            GatingDecision::Blocked { missing_slot, message, settings_section, .. } => {
                assert_eq!(missing_slot, SlotKind::SttTts);
                assert!(message.contains("Settings"));
                assert_eq!(settings_section, "models.stt_tts");
            }
            GatingDecision::Allowed => panic!("expected VoiceDictation to be blocked"),
        }

        let live = CapabilityGate::check(&cfg, FeatureKind::LiveMultimodal);
        match live {
            GatingDecision::Blocked { missing_slot, message, settings_section, .. } => {
                assert_eq!(missing_slot, SlotKind::Multimodal);
                assert!(message.contains("Settings"));
                assert_eq!(settings_section, "models.multimodal");
            }
            GatingDecision::Allowed => panic!("expected LiveMultimodal to be blocked"),
        }
    }

    #[test]
    fn unlocks_features_once_slots_are_activated() {
        let cfg = ModelSlotsConfig {
            decision: Some(ModelRef::local("qwen2.5-1.5b", "Qwen2.5 1.5B", ProviderKind::Ollama)),
            stt_tts: Some(SpeechModelRef::Standalone {
                stt: Some(ModelRef::local("parakeet-tdt-0.6b", "Parakeet TDT 0.6B", ProviderKind::LocalOnnx)),
                tts: Some(ModelRef::local("kokoro-82m", "Kokoro 82M", ProviderKind::LocalOnnx)),
            }),
            multimodal: Some(ModelRef::local("qwen2.5-omni-7b", "Qwen2.5 Omni 7B", ProviderKind::LlamaCpp)),
            ..Default::default()
        };

        assert!(CapabilityGate::check(&cfg, FeatureKind::AutoDelegate).is_allowed());
        assert!(CapabilityGate::check(&cfg, FeatureKind::AutoModeCommandReview).is_allowed());
        assert!(CapabilityGate::check(&cfg, FeatureKind::VoiceDictation).is_allowed());
        assert!(CapabilityGate::check(&cfg, FeatureKind::VoiceTts).is_allowed());
        assert!(CapabilityGate::check(&cfg, FeatureKind::LiveMultimodal).is_allowed());
    }
}
