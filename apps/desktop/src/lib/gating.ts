import { FeatureKind, ModelSlotsConfig } from "../types/domain";

export type GatingResult =
  | { allowed: true }
  | {
      allowed: false;
      feature: FeatureKind;
      targetSlot: "chat" | "decision" | "stt" | "multimodal";
      title: string;
      message: string;
    };

export function checkCapability(
  config: ModelSlotsConfig,
  feature: FeatureKind
): GatingResult {
  switch (feature) {
    case "chat":
      if (config.defaultChatModel || (config.defaultChatMode === "auto_delegate" && config.decisionModel)) {
        return { allowed: true };
      }
      return {
        allowed: false,
        feature,
        targetSlot: "chat",
        title: "Default Chat Model Inactive",
        message:
          "No Default Chat model is active yet. Open Settings -> Model Setup to download and activate one.",
      };
    case "auto_delegate":
    case "auto_mode_command_review":
      if (config.decisionModel) {
        return { allowed: true };
      }
      return {
        allowed: false,
        feature,
        targetSlot: "decision",
        title: "Decision Model Inactive",
        message:
          "This feature requires an active Decision Model. Open Settings -> Model Setup to download and activate one.",
      };
    case "voice_dictation":
      if (config.sttModel) {
        return { allowed: true };
      }
      return {
        allowed: false,
        feature,
        targetSlot: "stt",
        title: "Speech Model Required for Voice Dictation",
        message:
          "Voice Dictation is inactive because no STT & TTS model is configured. Open Settings -> Model Setup to download and activate a local speech model.",
      };
    case "voice_tts":
      if (config.ttsModel) {
        return { allowed: true };
      }
      return {
        allowed: false,
        feature,
        targetSlot: "stt",
        title: "TTS Model Required",
        message:
          "Voice output requires an active TTS model. Open Settings -> Model Setup to download and activate one.",
      };
    case "live_multimodal":
      if (config.multimodalModel) {
        return { allowed: true };
      }
      return {
        allowed: false,
        feature,
        targetSlot: "multimodal",
        title: "Multimodal Model Required for Live Mode",
        message:
          "Live Multimodal Mode (audio, video, and images) requires an active Multimodal model. Open Settings -> Model Setup to download and activate one.",
      };
  }
}
