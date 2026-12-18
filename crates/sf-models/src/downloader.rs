use std::path::{Path, PathBuf};

use futures_util::StreamExt;
use reqwest::header::{CONTENT_LENGTH, RANGE};
use reqwest::StatusCode;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use thiserror::Error;
use tokio::fs::{self, OpenOptions};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

#[derive(Debug, Error)]
pub enum DownloadError {
    #[error("HTTP error: {0}")]
    Http(#[from] reqwest::Error),
    #[error("unexpected HTTP status {0}")]
    UnexpectedStatus(StatusCode),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("SHA-256 mismatch: expected {expected}, got {actual}")]
    ChecksumMismatch { expected: String, actual: String },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DownloadProgress {
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub resumed_from_bytes: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DownloadResult {
    pub path: PathBuf,
    pub total_bytes: u64,
    pub sha256: String,
    pub resumed: bool,
}

pub struct ResumableDownloader {
    client: reqwest::Client,
}

impl Default for ResumableDownloader {
    fn default() -> Self {
        Self::new()
    }
}

impl ResumableDownloader {
    pub fn new() -> Self {
        Self {
            client: reqwest::Client::new(),
        }
    }

    pub async fn download<F>(
        &self,
        url: &str,
        dest_path: &Path,
        expected_sha256: Option<&str>,
        mut on_progress: F,
    ) -> Result<DownloadResult, DownloadError>
    where
        F: FnMut(DownloadProgress),
    {
        if let Some(parent) = dest_path.parent() {
            fs::create_dir_all(parent).await?;
        }

        let part_path = PathBuf::from(format!("{}.part", dest_path.display()));
        let existing_bytes = match fs::metadata(&part_path).await {
            Ok(meta) => meta.len(),
            Err(_) => 0,
        };

        let mut req = self.client.get(url);
        if existing_bytes > 0 {
            req = req.header(RANGE, format!("bytes={}-", existing_bytes));
        }

        let resp = req.send().await?;
        let status = resp.status();

        let (mut downloaded_bytes, resumed_from_bytes, append_mode, total_bytes) = match status {
            StatusCode::PARTIAL_CONTENT => {
                let remaining = resp
                    .headers()
                    .get(CONTENT_LENGTH)
                    .and_then(|v| v.to_str().ok())
                    .and_then(|s| s.parse::<u64>().ok());
                (
                    existing_bytes,
                    existing_bytes,
                    true,
                    remaining.map(|r| existing_bytes + r),
                )
            }
            StatusCode::OK => {
                let total = resp
                    .headers()
                    .get(CONTENT_LENGTH)
                    .and_then(|v| v.to_str().ok())
                    .and_then(|s| s.parse::<u64>().ok());
                (0, 0, false, total)
            }
            StatusCode::RANGE_NOT_SATISFIABLE if existing_bytes > 0 => {
                // Assume part file already contains all bytes; proceed to verify checksum.
                let sha256 = compute_file_sha256(&part_path).await?;
                if let Some(expected) = expected_sha256 {
                    if !sha256.eq_ignore_ascii_case(expected) {
                        let _ = fs::remove_file(&part_path).await;
                        return Err(DownloadError::ChecksumMismatch {
                            expected: expected.to_string(),
                            actual: sha256,
                        });
                    }
                }
                fs::rename(&part_path, dest_path).await?;
                return Ok(DownloadResult {
                    path: dest_path.to_path_buf(),
                    total_bytes: existing_bytes,
                    sha256,
                    resumed: true,
                });
            }
            other => return Err(DownloadError::UnexpectedStatus(other)),
        };

        let mut file = if append_mode {
            OpenOptions::new()
                .create(true)
                .append(true)
                .open(&part_path)
                .await?
        } else {
            OpenOptions::new()
                .create(true)
                .write(true)
                .truncate(true)
                .open(&part_path)
                .await?
        };

        let mut stream = resp.bytes_stream();
        while let Some(chunk) = stream.next().await {
            let chunk = chunk?;
            file.write_all(&chunk).await?;
            downloaded_bytes += chunk.len() as u64;
            on_progress(DownloadProgress {
                downloaded_bytes,
                total_bytes,
                resumed_from_bytes,
            });
        }
        file.flush().await?;
        drop(file);

        let sha256 = compute_file_sha256(&part_path).await?;
        if let Some(expected) = expected_sha256 {
            if !sha256.eq_ignore_ascii_case(expected) {
                let _ = fs::remove_file(&part_path).await;
                return Err(DownloadError::ChecksumMismatch {
                    expected: expected.to_string(),
                    actual: sha256,
                });
            }
        }

        fs::rename(&part_path, dest_path).await?;

        Ok(DownloadResult {
            path: dest_path.to_path_buf(),
            total_bytes: downloaded_bytes,
            sha256,
            resumed: resumed_from_bytes > 0,
        })
    }
}

pub async fn compute_file_sha256(path: &Path) -> Result<String, std::io::Error> {
    let mut file = fs::File::open(path).await?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 8192];
    loop {
        let n = file.read(&mut buf).await?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    let digest = hasher.finalize();
    Ok(digest.iter().map(|b| format!("{:02x}", b)).collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        body::Body,
        extract::State,
        http::{header, HeaderMap, StatusCode},
        response::Response,
        routing::get,
        Router,
    };
    use bytes::Bytes;
    use tokio::net::TcpListener;

    async fn serve_payload(
        State(payload): State<Bytes>,
        headers: HeaderMap,
    ) -> Response {
        if let Some(range_val) = headers.get(header::RANGE).and_then(|v| v.to_str().ok()) {
            if let Some(start_str) = range_val
                .strip_prefix("bytes=")
                .and_then(|r| r.strip_suffix('-'))
            {
                if let Ok(start) = start_str.parse::<usize>() {
                    if start >= payload.len() {
                        return Response::builder()
                            .status(StatusCode::RANGE_NOT_SATISFIABLE)
                            .body(Body::empty())
                            .unwrap();
                    }
                    let slice = payload.slice(start..);
                    return Response::builder()
                        .status(StatusCode::PARTIAL_CONTENT)
                        .header(header::CONTENT_LENGTH, slice.len())
                        .body(Body::from(slice))
                        .unwrap();
                }
            }
        }
        Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_LENGTH, payload.len())
            .body(Body::from(payload))
            .unwrap()
    }

    async fn spawn_test_server(payload: Bytes) -> String {
        let app = Router::new()
            .route("/model.bin", get(serve_payload))
            .with_state(payload);
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            axum::serve(listener, app).await.unwrap();
        });
        format!("http://{}/model.bin", addr)
    }

    #[tokio::test]
    async fn downloads_resumes_from_part_file_and_verifies_sha256() {
        let payload = Bytes::from_static(b"super-forge-model-weights-0123456789abcdef-verified");
        let expected_sha = {
            let mut h = Sha256::new();
            h.update(&payload);
            h.finalize().iter().map(|b| format!("{:02x}", b)).collect::<String>()
        };
        let url = spawn_test_server(payload.clone()).await;

        let tmp_dir = std::env::temp_dir().join(format!("sf-dl-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp_dir).await;
        fs::create_dir_all(&tmp_dir).await.unwrap();

        let dest = tmp_dir.join("weights.gguf");
        let part = PathBuf::from(format!("{}.part", dest.display()));
        // Pre-seed first 16 bytes to simulate an interrupted download
        fs::write(&part, &payload[..16]).await.unwrap();

        let downloader = ResumableDownloader::new();
        let mut progress_events = Vec::new();
        let res = downloader
            .download(&url, &dest, Some(&expected_sha), |p| progress_events.push(p))
            .await
            .expect("resumed download should succeed");

        assert!(res.resumed);
        assert_eq!(res.total_bytes, payload.len() as u64);
        assert_eq!(res.sha256, expected_sha);
        assert!(!progress_events.is_empty());
        assert_eq!(progress_events[0].resumed_from_bytes, 16);
        assert_eq!(fs::read(&dest).await.unwrap(), payload.as_ref());
        assert!(!part.exists());

        // Test checksum mismatch rejection
        let bad_dest = tmp_dir.join("bad.gguf");
        let err = downloader
            .download(&url, &bad_dest, Some("0000000000000000"), |_| {})
            .await
            .expect_err("expected checksum mismatch");
        assert!(matches!(err, DownloadError::ChecksumMismatch { .. }));
        assert!(!bad_dest.exists());

        let _ = fs::remove_dir_all(&tmp_dir).await;
    }
}
