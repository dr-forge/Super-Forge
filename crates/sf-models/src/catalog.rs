use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CatalogSlot {
    Chat,
    Decision,
    Stt,
    Tts,
    Multimodal,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CatalogEntry {
    pub id: String,
    pub name: String,
    pub hf_repo: String,
    pub filename: String,
    pub slot: CatalogSlot,
    pub quantization: String,
    pub size_mb: u64,
    pub min_ram_mb: u64,
    pub min_vram_mb: u64,
    pub sha256: String,
    pub download_url: String,
    pub quality_score: u8,
    pub speed_score: u8,
    pub tags: Vec<String>,
}

pub fn curated_catalog() -> Vec<CatalogEntry> {
    vec![
        // Chat models
        CatalogEntry {
            id: "qwen2.5-coder-7b-q4".into(),
            name: "Qwen2.5-Coder 7B Instruct (Q4_K_M)".into(),
            hf_repo: "Qwen/Qwen2.5-Coder-7B-Instruct-GGUF".into(),
            filename: "qwen2.5-coder-7b-instruct-q4_k_m.gguf".into(),
            slot: CatalogSlot::Chat,
            quantization: "Q4_K_M".into(),
            size_mb: 4680,
            min_ram_mb: 8192,
            min_vram_mb: 6144,
            sha256: "509287f78cb4d4cf6b3843734733b914b2c158e43e22a7f4bf5e963800894d3c".into(),
            download_url: "https://huggingface.co/Qwen/Qwen2.5-Coder-7B-Instruct-GGUF/resolve/main/qwen2.5-coder-7b-instruct-q4_k_m.gguf".into(),
            quality_score: 88,
            speed_score: 78,
            tags: vec!["coding".into(), "local".into(), "popular".into()],
        },
        CatalogEntry {
            id: "llama-3.2-3b-q4".into(),
            name: "Llama 3.2 3B Instruct (Q4_K_M)".into(),
            hf_repo: "bartowski/Llama-3.2-3B-Instruct-GGUF".into(),
            filename: "Llama-3.2-3B-Instruct-Q4_K_M.gguf".into(),
            slot: CatalogSlot::Chat,
            quantization: "Q4_K_M".into(),
            size_mb: 2020,
            min_ram_mb: 4096,
            min_vram_mb: 3072,
            sha256: "6c1a2b41161032677be168d354123594c0e6e67d2b9227c84f296ad037c728ff".into(),
            download_url: "https://huggingface.co/bartowski/Llama-3.2-3B-Instruct-GGUF/resolve/main/Llama-3.2-3B-Instruct-Q4_K_M.gguf".into(),
            quality_score: 76,
            speed_score: 92,
            tags: vec!["fast".into(), "cpu-friendly".into(), "local".into()],
        },
        CatalogEntry {
            id: "qwen2.5-coder-14b-q4".into(),
            name: "Qwen2.5-Coder 14B Instruct (Q4_K_M)".into(),
            hf_repo: "Qwen/Qwen2.5-Coder-14B-Instruct-GGUF".into(),
            filename: "qwen2.5-coder-14b-instruct-q4_k_m.gguf".into(),
            slot: CatalogSlot::Chat,
            quantization: "Q4_K_M".into(),
            size_mb: 8980,
            min_ram_mb: 16384,
            min_vram_mb: 12288,
            sha256: "c1e659736d89ac1065fb495330fb824d94001974a4bfa78e7270e43476a8d940".into(),
            download_url: "https://huggingface.co/Qwen/Qwen2.5-Coder-14B-Instruct-GGUF/resolve/main/qwen2.5-coder-14b-instruct-q4_k_m.gguf".into(),
            quality_score: 94,
            speed_score: 62,
            tags: vec!["coding".into(), "high-quality".into()],
        },
        // Decision models
        CatalogEntry {
            id: "qwen2.5-1.5b-decision-q4".into(),
            name: "Qwen2.5 1.5B Instruct (Q4_K_M)".into(),
            hf_repo: "Qwen/Qwen2.5-1.5B-Instruct-GGUF".into(),
            filename: "qwen2.5-1.5b-instruct-q4_k_m.gguf".into(),
            slot: CatalogSlot::Decision,
            quantization: "Q4_K_M".into(),
            size_mb: 1120,
            min_ram_mb: 2048,
            min_vram_mb: 2048,
            sha256: "6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e".into(),
            download_url: "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf".into(),
            quality_score: 82,
            speed_score: 96,
            tags: vec!["router".into(), "low-latency".into(), "cpu-friendly".into()],
        },
        CatalogEntry {
            id: "phi-4-mini-decision-q4".into(),
            name: "Phi-4 Mini Instruct (Q4_K_M)".into(),
            hf_repo: "unsloth/Phi-4-mini-instruct-GGUF".into(),
            filename: "Phi-4-mini-instruct-Q4_K_M.gguf".into(),
            slot: CatalogSlot::Decision,
            quantization: "Q4_K_M".into(),
            size_mb: 2490,
            min_ram_mb: 6144,
            min_vram_mb: 4096,
            sha256: "88c00229914083cd112853aab84ed51b87bdf6b9ce42f532d8c85c7c63b1730a".into(),
            download_url: "https://huggingface.co/unsloth/Phi-4-mini-instruct-GGUF/resolve/main/Phi-4-mini-instruct-Q4_K_M.gguf".into(),
            quality_score: 90,
            speed_score: 84,
            tags: vec!["router".into(), "reasoning".into()],
        },
        // STT & TTS models
        CatalogEntry {
            id: "parakeet-tdt-0.6b-onnx".into(),
            name: "NVIDIA Parakeet TDT 0.6B v2 (ONNX)".into(),
            hf_repo: "istupakov/parakeet-tdt-0.6b-v2-onnx".into(),
            filename: "encoder-model.int8.onnx".into(),
            slot: CatalogSlot::Stt,
            quantization: "INT8".into(),
            size_mb: 650,
            min_ram_mb: 2048,
            min_vram_mb: 0,
            sha256: "4aa078000b297e76b2620d1d07becfb1fd612971845fd3e27fcca35e9114d89d".into(),
            download_url: "https://huggingface.co/istupakov/parakeet-tdt-0.6b-v2-onnx/resolve/main/encoder-model.int8.onnx".into(),
            quality_score: 93,
            speed_score: 95,
            tags: vec!["stt".into(), "onnx".into(), "cpu-friendly".into()],
        },
        CatalogEntry {
            id: "whisper-large-v3-turbo-q5".into(),
            name: "Whisper Large v3 Turbo (GGML Q5_0)".into(),
            hf_repo: "ggerganov/whisper.cpp".into(),
            filename: "ggml-large-v3-turbo-q5_0.bin".into(),
            slot: CatalogSlot::Stt,
            quantization: "Q5_0".into(),
            size_mb: 574,
            min_ram_mb: 2048,
            min_vram_mb: 0,
            sha256: "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2".into(),
            download_url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin".into(),
            quality_score: 90,
            speed_score: 88,
            tags: vec!["stt".into(), "multilingual".into()],
        },
        CatalogEntry {
            id: "kokoro-82m-onnx".into(),
            name: "Kokoro 82M v1.0 (ONNX)".into(),
            hf_repo: "onnx-community/Kokoro-82M-v1.0-ONNX".into(),
            filename: "kokoro-v1.0.onnx".into(),
            slot: CatalogSlot::Tts,
            quantization: "FP16".into(),
            size_mb: 326,
            min_ram_mb: 1024,
            min_vram_mb: 0,
            sha256: "8fbea51ea711f2af382e88c833d9e288c6dc82ce5e98421ea61c058ce21a34cb".into(),
            download_url: "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/onnx/model.onnx".into(),
            quality_score: 91,
            speed_score: 97,
            tags: vec!["tts".into(), "onnx".into(), "fast".into()],
        },
        // Multimodal models
        CatalogEntry {
            id: "qwen2.5-omni-7b-q4".into(),
            name: "Qwen2.5-Omni 7B (Audio+Video+Image Q4_K_M)".into(),
            hf_repo: "ggml-org/Qwen2.5-Omni-7B-GGUF".into(),
            filename: "Qwen2.5-Omni-7B-Q4_K_M.gguf".into(),
            slot: CatalogSlot::Multimodal,
            quantization: "Q4_K_M".into(),
            size_mb: 4683,
            min_ram_mb: 10240,
            min_vram_mb: 8192,
            sha256: "09883dff531dc56923a041c9c99c7c779e26ffde32caa83adeeb7502ec3b50fe".into(),
            download_url: "https://huggingface.co/ggml-org/Qwen2.5-Omni-7B-GGUF/resolve/main/Qwen2.5-Omni-7B-Q4_K_M.gguf".into(),
            quality_score: 92,
            speed_score: 76,
            tags: vec!["multimodal".into(), "live-mode".into(), "native-audio".into()],
        },
        CatalogEntry {
            id: "minicpm-o-2.6-q4".into(),
            name: "MiniCPM-o 2.6 (Audio+Vision Q4_K_M)".into(),
            hf_repo: "openbmb/MiniCPM-o-2_6-gguf".into(),
            filename: "Model-7.6B-Q4_K_M.gguf".into(),
            slot: CatalogSlot::Multimodal,
            quantization: "Q4_K_M".into(),
            size_mb: 4681,
            min_ram_mb: 8192,
            min_vram_mb: 6144,
            sha256: "4f635fc0c0bb88d50ccd9cf1f1e5892b5cb085ff88fe0d8e1148fd9a8a836bc2".into(),
            download_url: "https://huggingface.co/openbmb/MiniCPM-o-2_6-gguf/resolve/main/Model-7.6B-Q4_K_M.gguf".into(),
            quality_score: 86,
            speed_score: 82,
            tags: vec!["multimodal".into(), "live-mode".into()],
        },
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    const EMPTY_FILE_SHA256: &str =
        "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

    #[test]
    fn every_entry_has_a_real_unique_checksum_and_a_matching_hugging_face_url() {
        let catalog = curated_catalog();
        let mut seen = std::collections::HashSet::new();
        for entry in &catalog {
            assert_eq!(entry.sha256.len(), 64, "{}", entry.id);
            assert!(entry.sha256.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()));
            assert_ne!(entry.sha256, EMPTY_FILE_SHA256, "{} has a placeholder checksum", entry.id);
            assert!(seen.insert(entry.sha256.clone()), "{} reuses a checksum", entry.id);
            let repo_prefix = format!("https://huggingface.co/{}/resolve/main/", entry.hf_repo);
            assert!(entry.download_url.starts_with(&repo_prefix), "{}", entry.id);
        }
    }
}
