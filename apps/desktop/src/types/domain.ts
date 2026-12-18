export type ThemeMode = "dark" | "light";
export type CatalogSlot = "chat" | "decision" | "stt" | "tts" | "multimodal";
export type PreferencePriority = "balanced" | "speed" | "quality" | "low_memory";
export type DictationStyle = "Polished" | "Casual" | "Formal" | "Verbatim";
export type SettingsTab = "models" | "appearance" | "rules" | "mcp" | "dictation";

export type FeatureKind =
  | "chat"
  | "auto_delegate"
  | "auto_mode_command_review"
  | "voice_dictation"
  | "voice_tts"
  | "live_multimodal";

export interface ModelRef {
  id: string;
  displayName: string;
  provider: "open_ai_compat" | "ollama" | "llama_cpp" | "local_onnx" | "cloud_api";
}

export interface ModelSlotsConfig {
  defaultChatMode: "direct" | "auto_delegate";
  defaultChatModel: ModelRef | null;
  decisionModel: ModelRef | null;
  sttModel: ModelRef | null;
  ttsModel: ModelRef | null;
  multimodalModel: ModelRef | null;
}

export interface HardwareProfile {
  cpu_cores: number;
  total_ram_mb: number;
  available_ram_mb: number;
  gpus: { name: string; vendor: string; vram_mb: number }[];
}

export interface CatalogEntry {
  id: string;
  name: string;
  hf_repo: string;
  filename: string;
  slot: CatalogSlot;
  quantization: string;
  size_mb: number;
  min_ram_mb: number;
  min_vram_mb: number;
  quality_score: number;
  speed_score: number;
  tags: string[];
}

export interface Recommendation {
  entry: CatalogEntry;
  score: number;
  fits_vram: boolean;
  fits_ram: boolean;
  reason: string;
}

export interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  modelUsed?: string;
  routedVia?: string;
  artifactCode?: string;
  artifactTitle?: string;
  streaming?: boolean;
  timestamp: string;
}

export interface ChatCheckpoint {
  id: string;
  label: string;
  messageCount: number;
  timestamp: string;
}

export interface ChatSessionItem {
  id: string;
  title: string;
  branchName: string;
  parentBranchName?: string;
  updatedAt: string;
  messages: ChatMessageItem[];
  checkpoints: ChatCheckpoint[];
}

export interface McpPluginItem {
  id: string;
  name: string;
  description: string;
  transport: string;
  enabled: boolean;
}

export interface WorkspaceRulesItem {
  filename: string;
  content: string;
}

export type DictationState =
  | "idle"
  | "recording"
  | "transcribing"
  | "cleaning"
  | "injecting";
