use std::future::Future;
use std::path::{Path, PathBuf};

use futures_util::StreamExt;
use reqwest::header::{CONTENT_LENGTH, CONTENT_RANGE, RANGE};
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
    /// The caller's stop signal fired. The `.part` file is kept so the next
    /// call resumes from `downloaded_bytes`.
    #[error("download stopped at {downloaded_bytes} bytes")]
    Stopped { downloaded_bytes: u64 },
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

/// Parses the complete-length from a Content-Range header such as
/// `bytes */1024` or `bytes 0-511/1024`.
fn parse_content_range_total(header_val: &str) -> Option<u64> {
    let (_, total_str) = header_val.trim().rsplit_once('/')?;
    if total_str == "*" {
        return None;
    }
    total_str.trim().parse::<u64>().ok()
}

/// Parses the start byte offset from a Content-Range header such as
/// `bytes 16-50/51`.
fn parse_content_range_start(header_val: &str) -> Option<u64> {
    let rest = header_val.trim().strip_prefix("bytes ")?;
    let (range_part, _) = rest.split_once('/')?;
    let (start_str, _) = range_part.split_once('-')?;
    start_str.trim().parse::<u64>().ok()
}

impl ResumableDownloader {
    pub fn new() -> Self {
        Self {
            client: reqwest::Client::new(),
        }
    }

    /// Downloads `url` to `dest_path`, resuming from `<dest_path>.part` when it exists.
    /// When `stop` completes, the partial file is flushed and kept, and the call
    /// returns [`DownloadError::Stopped`].
    pub async fn download<S, F>(
        &self,
        url: &str,
        dest_path: &Path,
        expected_sha256: Option<&str>,
        stop: S,
        mut on_progress: F,
    ) -> Result<DownloadResult, DownloadError>
    where
        S: Future<Output = ()>,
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

        let mut resp = req.send().await?;
        let status = resp.status();

        let (mut downloaded_bytes, resumed_from_bytes, append_mode, total_bytes) = match status {
            StatusCode::PARTIAL_CONTENT => {
                let range_start_mismatch = resp
                    .headers()
                    .get(CONTENT_RANGE)
                    .and_then(|v| v.to_str().ok())
                    .and_then(parse_content_range_start)
                    .is_some_and(|start| start != existing_bytes);

                if range_start_mismatch {
                    let _ = fs::remove_file(&part_path).await;
                    resp = self.client.get(url).send().await?;
                    if resp.status() != StatusCode::OK {
                        return Err(DownloadError::UnexpectedStatus(resp.status()));
                    }
                    let total = resp
                        .headers()
                        .get(CONTENT_LENGTH)
                        .and_then(|v| v.to_str().ok())
                        .and_then(|s| s.parse::<u64>().ok());
                    (0, 0, false, total)
                } else {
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
                let remote_total = resp
                    .headers()
                    .get(CONTENT_RANGE)
                    .and_then(|v| v.to_str().ok())
                    .and_then(parse_content_range_total);

                // Only accept the existing .part file as already complete when the server's
                // Content-Range confirms the exact length (or an expected SHA-256 matches).
                let can_reuse_part = match remote_total {
                    Some(total) => total == existing_bytes,
                    None => expected_sha256.is_some(),
                };

                if can_reuse_part {
                    let sha256 = compute_file_sha256(&part_path).await?;
                    let checksum_ok = expected_sha256
                        .map(|expected| sha256.eq_ignore_ascii_case(expected))
                        .unwrap_or(true);
                    if checksum_ok {
                        fs::rename(&part_path, dest_path).await?;
                        return Ok(DownloadResult {
                            path: dest_path.to_path_buf(),
                            total_bytes: existing_bytes,
                            sha256,
                            resumed: true,
                        });
                    }
                }

                // Stale, oversized, or corrupted .part file: discard and restart from byte 0.
                let _ = fs::remove_file(&part_path).await;
                resp = self.client.get(url).send().await?;
                if resp.status() != StatusCode::OK {
                    return Err(DownloadError::UnexpectedStatus(resp.status()));
                }
                let total = resp
                    .headers()
                    .get(CONTENT_LENGTH)
                    .and_then(|v| v.to_str().ok())
                    .and_then(|s| s.parse::<u64>().ok());
                (0, 0, false, total)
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
        tokio::pin!(stop);
        loop {
            let chunk = tokio::select! {
                biased;
                () = &mut stop => {
                    file.flush().await?;
                    return Err(DownloadError::Stopped { downloaded_bytes });
                }
                next = stream.next() => match next {
                    Some(chunk) => chunk?,
                    None => break,
                },
            };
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
                            .header(header::CONTENT_RANGE, format!("bytes */{}", payload.len()))
                            .body(Body::empty())
                            .unwrap();
                    }
                    let slice = payload.slice(start..);
                    return Response::builder()
                        .status(StatusCode::PARTIAL_CONTENT)
                        .header(header::CONTENT_LENGTH, slice.len())
                        .header(
                            header::CONTENT_RANGE,
                            format!(
                                "bytes {}-{}/{}",
                                start,
                                payload.len().saturating_sub(1),
                                payload.len()
                            ),
                        )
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
            .download(&url, &dest, Some(&expected_sha), std::future::pending(), |p| progress_events.push(p))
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
            .download(&url, &bad_dest, Some("0000000000000000"), std::future::pending(), |_| {})
            .await
            .expect_err("expected checksum mismatch");
        assert!(matches!(err, DownloadError::ChecksumMismatch { .. }));
        assert!(!bad_dest.exists());

        let _ = fs::remove_dir_all(&tmp_dir).await;
    }

    #[tokio::test]
    async fn recovers_from_416_stale_oversized_part_file_without_corrupting_output() {
        let payload = Bytes::from_static(b"super-forge-model-weights-0123456789abcdef-verified");
        let expected_sha = {
            let mut h = Sha256::new();
            h.update(&payload);
            h.finalize().iter().map(|b| format!("{:02x}", b)).collect::<String>()
        };
        let url = spawn_test_server(payload.clone()).await;

        let tmp_dir = std::env::temp_dir().join(format!("sf-dl-416-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp_dir).await;
        fs::create_dir_all(&tmp_dir).await.unwrap();

        let downloader = ResumableDownloader::new();

        // Case 1: Stale oversized .part file with NO expected_sha256.
        // Previously, 416 blindly renamed the stale oversized .part file to dest.
        let dest_no_sha = tmp_dir.join("stale-no-sha.gguf");
        let part_no_sha = PathBuf::from(format!("{}.part", dest_no_sha.display()));
        let stale_bytes = vec![b'X'; payload.len() + 64];
        fs::write(&part_no_sha, &stale_bytes).await.unwrap();

        let res1 = downloader
            .download(&url, &dest_no_sha, None, std::future::pending(), |_| {})
            .await
            .expect("should discard stale oversized .part and download fresh");
        assert!(!res1.resumed, "fresh restart after 416 must not report resumed");
        assert_eq!(res1.total_bytes, payload.len() as u64);
        assert_eq!(fs::read(&dest_no_sha).await.unwrap(), payload.as_ref());
        assert!(!part_no_sha.exists());

        // Case 2: Stale oversized .part file WITH expected_sha256.
        // Previously, 416 immediately failed with ChecksumMismatch instead of restarting fresh.
        let dest_with_sha = tmp_dir.join("stale-with-sha.gguf");
        let part_with_sha = PathBuf::from(format!("{}.part", dest_with_sha.display()));
        fs::write(&part_with_sha, &stale_bytes).await.unwrap();

        let res2 = downloader
            .download(&url, &dest_with_sha, Some(&expected_sha), std::future::pending(), |_| {})
            .await
            .expect("should discard stale .part and succeed with matching sha256");
        assert!(!res2.resumed);
        assert_eq!(res2.sha256, expected_sha);
        assert_eq!(fs::read(&dest_with_sha).await.unwrap(), payload.as_ref());

        // Case 3: Legitimate already-complete .part file (exact length + valid Content-Range).
        let dest_complete = tmp_dir.join("already-complete.gguf");
        let part_complete = PathBuf::from(format!("{}.part", dest_complete.display()));
        fs::write(&part_complete, &payload).await.unwrap();

        let res3 = downloader
            .download(&url, &dest_complete, Some(&expected_sha), std::future::pending(), |_| {})
            .await
            .expect("exact-length complete .part should finalize cleanly");
        assert!(res3.resumed);
        assert_eq!(res3.total_bytes, payload.len() as u64);
        assert_eq!(fs::read(&dest_complete).await.unwrap(), payload.as_ref());

        let _ = fs::remove_dir_all(&tmp_dir).await;
    }
}
