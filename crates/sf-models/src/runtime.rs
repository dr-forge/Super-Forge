use std::time::Duration;

use serde::{Deserialize, Serialize};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum RuntimeError {
    #[error("http request failed: {0}")]
    Http(#[from] reqwest::Error),
    #[error("runtime returned non-success status {status}: {body}")]
    HttpStatus { status: u16, body: String },
    #[error("failed to parse runtime response: {0}")]
    Parse(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LocalRuntimeKind {
    Ollama,
    LlamaCpp,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LocalModelInfo {
    pub name: String,
    pub size_bytes: Option<u64>,
    pub parameter_size: Option<String>,
    pub quantization: Option<String>,
    pub family: Option<String>,
    pub runtime: LocalRuntimeKind,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct OllamaModelDetails {
    pub family: Option<String>,
    pub parameter_size: Option<String>,
    pub quantization_level: Option<String>,
    pub format: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RuntimeStatus {
    pub kind: LocalRuntimeKind,
    pub base_url: String,
    pub healthy: bool,
    pub models: Vec<LocalModelInfo>,
    pub error: Option<String>,
}

#[derive(Debug, Clone)]
pub struct LocalRuntimeManager {
    ollama_url: String,
    llama_cpp_url: String,
    client: reqwest::Client,
}

impl LocalRuntimeManager {
    pub fn new(ollama_url: impl Into<String>, llama_cpp_url: impl Into<String>) -> Self {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(3))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Self {
            ollama_url: ollama_url.into().trim_end_matches('/').to_string(),
            llama_cpp_url: llama_cpp_url.into().trim_end_matches('/').to_string(),
            client,
        }
    }

    pub fn default_local() -> Self {
        Self::new("http://127.0.0.1:11434", "http://127.0.0.1:8080")
    }

    pub async fn check_ollama(&self) -> RuntimeStatus {
        let url = format!("{}/api/tags", self.ollama_url);
        let resp = match self.client.get(&url).send().await {
            Ok(r) => r,
            Err(e) => {
                return RuntimeStatus {
                    kind: LocalRuntimeKind::Ollama,
                    base_url: self.ollama_url.clone(),
                    healthy: false,
                    models: Vec::new(),
                    error: Some(e.to_string()),
                };
            }
        };

        if !resp.status().is_success() {
            return RuntimeStatus {
                kind: LocalRuntimeKind::Ollama,
                base_url: self.ollama_url.clone(),
                healthy: false,
                models: Vec::new(),
                error: Some(format!("HTTP {}", resp.status().as_u16())),
            };
        }

        let parsed: OllamaTagsResponse = match resp.json().await {
            Ok(p) => p,
            Err(e) => {
                return RuntimeStatus {
                    kind: LocalRuntimeKind::Ollama,
                    base_url: self.ollama_url.clone(),
                    healthy: false,
                    models: Vec::new(),
                    error: Some(format!("invalid tags response: {e}")),
                };
            }
        };

        let models = parsed
            .models
            .into_iter()
            .map(|m| LocalModelInfo {
                name: m.name,
                size_bytes: m.size,
                parameter_size: m.details.as_ref().and_then(|d| d.parameter_size.clone()),
                quantization: m
                    .details
                    .as_ref()
                    .and_then(|d| d.quantization_level.clone()),
                family: m.details.as_ref().and_then(|d| d.family.clone()),
                runtime: LocalRuntimeKind::Ollama,
            })
            .collect();

        RuntimeStatus {
            kind: LocalRuntimeKind::Ollama,
            base_url: self.ollama_url.clone(),
            healthy: true,
            models,
            error: None,
        }
    }

    pub async fn inspect_ollama_model(
        &self,
        model_name: &str,
    ) -> Result<OllamaModelDetails, RuntimeError> {
        let url = format!("{}/api/show", self.ollama_url);
        let resp = self
            .client
            .post(&url)
            .json(&serde_json::json!({ "name": model_name }))
            .send()
            .await?;

        if !resp.status().is_success() {
            let status = resp.status().as_u16();
            let body = resp.text().await.unwrap_or_default();
            return Err(RuntimeError::HttpStatus { status, body });
        }

        let parsed: OllamaShowResponse = resp
            .json()
            .await
            .map_err(|e| RuntimeError::Parse(e.to_string()))?;

        Ok(parsed.details.unwrap_or(OllamaModelDetails {
            family: None,
            parameter_size: None,
            quantization_level: None,
            format: None,
        }))
    }

    pub async fn check_llama_cpp(&self) -> RuntimeStatus {
        let health_url = format!("{}/health", self.llama_cpp_url);
        let health_resp = match self.client.get(&health_url).send().await {
            Ok(r) => r,
            Err(e) => {
                return RuntimeStatus {
                    kind: LocalRuntimeKind::LlamaCpp,
                    base_url: self.llama_cpp_url.clone(),
                    healthy: false,
                    models: Vec::new(),
                    error: Some(e.to_string()),
                };
            }
        };

        if !health_resp.status().is_success() {
            return RuntimeStatus {
                kind: LocalRuntimeKind::LlamaCpp,
                base_url: self.llama_cpp_url.clone(),
                healthy: false,
                models: Vec::new(),
                error: Some(format!("health HTTP {}", health_resp.status().as_u16())),
            };
        }

        let models_url = format!("{}/v1/models", self.llama_cpp_url);
        let models = match self.client.get(&models_url).send().await {
            Ok(resp) if resp.status().is_success() => match resp.json::<OpenAiModelsResponse>().await
            {
                Ok(parsed) => parsed
                    .data
                    .into_iter()
                    .map(|m| LocalModelInfo {
                        name: m.id,
                        size_bytes: None,
                        parameter_size: None,
                        quantization: None,
                        family: m.owned_by,
                        runtime: LocalRuntimeKind::LlamaCpp,
                    })
                    .collect(),
                Err(_) => Vec::new(),
            },
            _ => Vec::new(),
        };

        RuntimeStatus {
            kind: LocalRuntimeKind::LlamaCpp,
            base_url: self.llama_cpp_url.clone(),
            healthy: true,
            models,
            error: None,
        }
    }

    pub async fn discover_all(&self) -> Vec<RuntimeStatus> {
        let (ollama, llama_cpp) = tokio::join!(self.check_ollama(), self.check_llama_cpp());
        vec![ollama, llama_cpp]
    }
}

#[derive(Deserialize)]
struct OllamaTagsResponse {
    #[serde(default)]
    models: Vec<OllamaTagEntry>,
}

#[derive(Deserialize)]
struct OllamaTagEntry {
    name: String,
    size: Option<u64>,
    details: Option<OllamaModelDetails>,
}

#[derive(Deserialize)]
struct OllamaShowResponse {
    details: Option<OllamaModelDetails>,
}

#[derive(Deserialize)]
struct OpenAiModelsResponse {
    #[serde(default)]
    data: Vec<OpenAiModelEntry>,
}

#[derive(Deserialize)]
struct OpenAiModelEntry {
    id: String,
    owned_by: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        routing::{get, post},
        Json, Router,
    };
    use tokio::net::TcpListener;

    async fn spawn_mock_ollama() -> String {
        let app = Router::new()
            .route(
                "/api/tags",
                get(|| async {
                    Json(serde_json::json!({
                        "models": [
                            {
                                "name": "qwen2.5-coder:7b",
                                "size": 4683087332u64,
                                "details": {
                                    "family": "qwen2",
                                    "parameter_size": "7.6B",
                                    "quantization_level": "Q4_K_M",
                                    "format": "gguf"
                                }
                            }
                        ]
                    }))
                }),
            )
            .route(
                "/api/show",
                post(|Json(body): Json<serde_json::Value>| async move {
                    let name = body.get("name").and_then(|v| v.as_str()).unwrap_or("");
                    Json(serde_json::json!({
                        "modelfile": format!("FROM {name}"),
                        "details": {
                            "family": "qwen2",
                            "parameter_size": "7.6B",
                            "quantization_level": "Q4_K_M",
                            "format": "gguf"
                        }
                    }))
                }),
            );
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            axum::serve(listener, app).await.unwrap();
        });
        format!("http://{addr}")
    }

    async fn spawn_mock_llama_cpp() -> String {
        let app = Router::new()
            .route(
                "/health",
                get(|| async { Json(serde_json::json!({ "status": "ok" })) }),
            )
            .route(
                "/v1/models",
                get(|| async {
                    Json(serde_json::json!({
                        "object": "list",
                        "data": [
                            { "id": "qwen2.5-coder-7b-instruct-q4_k_m.gguf", "owned_by": "llamacpp" }
                        ]
                    }))
                }),
            );
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            axum::serve(listener, app).await.unwrap();
        });
        format!("http://{addr}")
    }

    #[tokio::test]
    async fn discovers_ollama_and_llama_cpp_and_inspects_ollama_model() {
        let ollama_url = spawn_mock_ollama().await;
        let llama_url = spawn_mock_llama_cpp().await;
        let mgr = LocalRuntimeManager::new(&ollama_url, &llama_url);

        let statuses = mgr.discover_all().await;
        assert_eq!(statuses.len(), 2);

        let ollama = &statuses[0];
        assert_eq!(ollama.kind, LocalRuntimeKind::Ollama);
        assert!(ollama.healthy);
        assert_eq!(ollama.models.len(), 1);
        assert_eq!(ollama.models[0].name, "qwen2.5-coder:7b");
        assert_eq!(ollama.models[0].quantization.as_deref(), Some("Q4_K_M"));

        let details = mgr.inspect_ollama_model("qwen2.5-coder:7b").await.unwrap();
        assert_eq!(details.family.as_deref(), Some("qwen2"));
        assert_eq!(details.parameter_size.as_deref(), Some("7.6B"));

        let llama = &statuses[1];
        assert_eq!(llama.kind, LocalRuntimeKind::LlamaCpp);
        assert!(llama.healthy);
        assert_eq!(llama.models.len(), 1);
        assert_eq!(llama.models[0].name, "qwen2.5-coder-7b-instruct-q4_k_m.gguf");
    }

    #[tokio::test]
    async fn unreachable_runtimes_report_unhealthy_without_panicking() {
        // Bind and immediately drop listeners to guarantee closed local ports
        let l1 = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let p1 = l1.local_addr().unwrap().port();
        drop(l1);
        let l2 = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let p2 = l2.local_addr().unwrap().port();
        drop(l2);

        let mgr = LocalRuntimeManager::new(
            format!("http://127.0.0.1:{p1}"),
            format!("http://127.0.0.1:{p2}"),
        );
        let statuses = mgr.discover_all().await;
        assert!(statuses.iter().all(|s| !s.healthy && s.error.is_some()));
    }
}
