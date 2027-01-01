//! In-app model downloads: one job per catalog model, with pause, resume, and
//! SHA-256 verification on top of [`ResumableDownloader`].
//!
//! Each job moves through a small state machine:
//!
//! ```text
//! start ──> Downloading ──(bytes done, hash matches)──> Completed
//!               │   └────(network error / hash mismatch)──> Failed ──start──> Downloading
//!               └─pause──> Paused ──start (resumes from .part)──> Downloading
//! ```

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard};

use serde::{Deserialize, Serialize};
use thiserror::Error;
use tokio::sync::oneshot;
use tokio::task::JoinHandle;

use crate::downloader::{compute_file_sha256, DownloadError, DownloadResult, ResumableDownloader};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DownloadState {
    Downloading,
    Paused,
    Completed,
    Failed,
}

/// What to fetch for one model and the SHA-256 the finished file must match.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DownloadRequest {
    pub model_id: String,
    pub url: String,
    pub file_name: String,
    pub expected_sha256: String,
}

/// A snapshot of one model's download, as shown in the app.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DownloadJob {
    pub model_id: String,
    pub file_name: String,
    pub state: DownloadState,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    /// Bytes already on disk when the current run started (0 for a fresh start).
    pub resumed_from_bytes: u64,
    /// Set only once the finished file's SHA-256 matched the catalog.
    pub verified_sha256: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Error, PartialEq, Eq)]
pub enum DownloadCommandError {
    #[error("{0} is already downloading")]
    AlreadyDownloading(String),
    #[error("{0} is already downloaded and verified")]
    AlreadyDownloaded(String),
    #[error("{0} is not downloading")]
    NotDownloading(String),
}

impl DownloadJob {
    fn finish(&mut self, result: Result<DownloadResult, DownloadError>) {
        match result {
            Ok(done) => {
                self.state = DownloadState::Completed;
                self.downloaded_bytes = done.total_bytes;
                self.total_bytes = Some(done.total_bytes);
                self.verified_sha256 = Some(done.sha256);
            }
            Err(DownloadError::Stopped { downloaded_bytes }) => {
                self.state = DownloadState::Paused;
                self.downloaded_bytes = downloaded_bytes;
            }
            Err(err) => {
                self.state = DownloadState::Failed;
                self.error = Some(err.to_string());
            }
        }
    }
}

struct Run {
    stop: oneshot::Sender<()>,
    handle: JoinHandle<()>,
}

struct Slot {
    job: DownloadJob,
    run: Option<Run>,
}

/// Runs model downloads in the background and keeps their latest snapshots.
/// Finished files land in `models_dir/<file_name>`.
#[derive(Clone)]
pub struct DownloadManager {
    models_dir: PathBuf,
    downloader: Arc<ResumableDownloader>,
    slots: Arc<Mutex<HashMap<String, Slot>>>,
}

impl DownloadManager {
    pub fn new(models_dir: impl Into<PathBuf>) -> Self {
        Self {
            models_dir: models_dir.into(),
            downloader: Arc::new(ResumableDownloader::new()),
            slots: Arc::default(),
        }
    }

    pub fn list(&self) -> Vec<DownloadJob> {
        let mut jobs: Vec<DownloadJob> = self.lock().values().map(|s| s.job.clone()).collect();
        jobs.sort_by(|a, b| a.model_id.cmp(&b.model_id));
        jobs
    }

    pub fn job(&self, model_id: &str) -> Option<DownloadJob> {
        self.lock().get(model_id).map(|s| s.job.clone())
    }

    /// Starts a new download, or resumes a paused or failed one. Must be called
    /// from within a Tokio runtime.
    pub fn start(&self, request: DownloadRequest) -> Result<DownloadJob, DownloadCommandError> {
        let mut slots = self.lock();
        let previous = slots.get(&request.model_id).map(|s| &s.job);
        match previous.map(|job| job.state) {
            Some(DownloadState::Downloading) => {
                return Err(DownloadCommandError::AlreadyDownloading(request.model_id))
            }
            Some(DownloadState::Completed) => {
                return Err(DownloadCommandError::AlreadyDownloaded(request.model_id))
            }
            Some(DownloadState::Paused | DownloadState::Failed) | None => {}
        }
        let job = DownloadJob {
            model_id: request.model_id.clone(),
            file_name: request.file_name.clone(),
            state: DownloadState::Downloading,
            downloaded_bytes: previous.map_or(0, |job| job.downloaded_bytes),
            total_bytes: previous.and_then(|job| job.total_bytes),
            resumed_from_bytes: 0,
            verified_sha256: None,
            error: None,
        };
        let (stop, stopped) = oneshot::channel();
        let handle = tokio::spawn(self.clone().run(request, stopped));
        slots.insert(
            job.model_id.clone(),
            Slot {
                job: job.clone(),
                run: Some(Run { stop, handle }),
            },
        );
        Ok(job)
    }

    /// Pauses a running download and waits until its partial file is safely
    /// flushed, so a later [`start`](Self::start) resumes from the right byte.
    pub async fn pause(&self, model_id: &str) -> Result<DownloadJob, DownloadCommandError> {
        let run = {
            let mut slots = self.lock();
            let slot = slots
                .get_mut(model_id)
                .filter(|slot| slot.job.state == DownloadState::Downloading)
                .ok_or_else(|| DownloadCommandError::NotDownloading(model_id.to_string()))?;
            slot.run.take()
        };
        if let Some(run) = run {
            let _ = run.stop.send(());
            let _ = run.handle.await;
        }
        Ok(self.job(model_id).expect("paused job stays listed"))
    }

    async fn run(self, request: DownloadRequest, stopped: oneshot::Receiver<()>) {
        let dest = self.models_dir.join(&request.file_name);
        let result = match compute_file_sha256(&dest).await {
            Ok(sha256) if sha256.eq_ignore_ascii_case(&request.expected_sha256) => {
                let total_bytes = tokio::fs::metadata(&dest).await.map_or(0, |m| m.len());
                Ok(DownloadResult {
                    path: dest,
                    total_bytes,
                    sha256,
                    resumed: false,
                })
            }
            _ => {
                // A dropped sender (the job was replaced) must not read as "stop".
                let stop = async move {
                    if stopped.await.is_err() {
                        std::future::pending::<()>().await;
                    }
                };
                self.downloader
                    .download(&request.url, &dest, Some(&request.expected_sha256), stop, |p| {
                        self.update(&request.model_id, |job| {
                            job.downloaded_bytes = p.downloaded_bytes;
                            job.total_bytes = p.total_bytes;
                            job.resumed_from_bytes = p.resumed_from_bytes;
                        })
                    })
                    .await
            }
        };
        self.update(&request.model_id, |job| job.finish(result));
    }

    fn update(&self, model_id: &str, apply: impl FnOnce(&mut DownloadJob)) {
        if let Some(slot) = self.lock().get_mut(model_id) {
            apply(&mut slot.job);
        }
    }

    fn lock(&self) -> MutexGuard<'_, HashMap<String, Slot>> {
        self.slots.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::convert::Infallible;
    use std::path::Path;
    use std::time::Duration;

    use axum::{
        body::Body,
        extract::State,
        http::{header, HeaderMap, StatusCode},
        response::Response,
        routing::get,
        Router,
    };
    use bytes::Bytes;
    use futures_util::stream;
    use sha2::{Digest, Sha256};
    use tokio::net::TcpListener;

    const CHUNK: usize = 4 * 1024;

    fn payload() -> Bytes {
        (0..64 * 1024).map(|i| (i % 251) as u8).collect::<Vec<u8>>().into()
    }

    fn sha_hex(bytes: &[u8]) -> String {
        Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
    }

    /// Serves the payload slowly (one 4 KiB chunk every 20 ms) with Range support.
    async fn slow_payload(State(payload): State<Bytes>, headers: HeaderMap) -> Response {
        let start = headers
            .get(header::RANGE)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.strip_prefix("bytes=")?.strip_suffix('-')?.parse::<usize>().ok())
            .unwrap_or(0);
        let rest = payload.slice(start..);
        let builder = if start > 0 {
            Response::builder().status(StatusCode::PARTIAL_CONTENT).header(
                header::CONTENT_RANGE,
                format!("bytes {start}-{}/{}", payload.len() - 1, payload.len()),
            )
        } else {
            Response::builder().status(StatusCode::OK)
        };
        let chunks = stream::unfold(rest, |mut rest| async move {
            if rest.is_empty() {
                return None;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
            let chunk = rest.split_to(rest.len().min(CHUNK));
            Some((Ok::<Bytes, Infallible>(chunk), rest))
        });
        builder
            .header(header::CONTENT_LENGTH, payload.len() - start)
            .body(Body::from_stream(chunks))
            .unwrap()
    }

    async fn spawn_server(payload: Bytes) -> String {
        let app = Router::new()
            .route("/model.gguf", get(slow_payload))
            .with_state(payload);
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        format!("http://{addr}/model.gguf")
    }

    fn temp_models_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("sf-manager-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir
    }

    fn request(url: &str, expected_sha256: &str) -> DownloadRequest {
        DownloadRequest {
            model_id: "tiny-model".into(),
            url: url.into(),
            file_name: "tiny-model.gguf".into(),
            expected_sha256: expected_sha256.into(),
        }
    }

    async fn wait_for(manager: &DownloadManager, done: impl Fn(&DownloadJob) -> bool) -> DownloadJob {
        for _ in 0..500 {
            let job = manager.job("tiny-model").unwrap();
            if done(&job) {
                return job;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        panic!("timed out: {:?}", manager.job("tiny-model"));
    }

    fn part_len(dir: &Path) -> u64 {
        std::fs::metadata(dir.join("tiny-model.gguf.part")).map_or(0, |m| m.len())
    }

    #[tokio::test]
    async fn completes_and_records_the_verified_checksum() {
        let payload = payload();
        let url = spawn_server(payload.clone()).await;
        let dir = temp_models_dir("complete");
        let manager = DownloadManager::new(&dir);

        let started = manager.start(request(&url, &sha_hex(&payload))).unwrap();
        assert_eq!(started.state, DownloadState::Downloading);

        let job = wait_for(&manager, |j| j.state != DownloadState::Downloading).await;
        assert_eq!(job.state, DownloadState::Completed);
        assert_eq!(job.downloaded_bytes, payload.len() as u64);
        assert_eq!(job.total_bytes, Some(payload.len() as u64));
        assert_eq!(job.verified_sha256.as_deref(), Some(sha_hex(&payload).as_str()));
        assert_eq!(std::fs::read(dir.join("tiny-model.gguf")).unwrap(), payload.as_ref());
        assert_eq!(manager.list(), vec![job]);
    }

    #[tokio::test]
    async fn pause_keeps_partial_bytes_and_start_resumes_from_them() {
        let payload = payload();
        let url = spawn_server(payload.clone()).await;
        let dir = temp_models_dir("pause");
        let manager = DownloadManager::new(&dir);
        let req = request(&url, &sha_hex(&payload));

        manager.start(req.clone()).unwrap();
        wait_for(&manager, |j| j.downloaded_bytes > 0).await;
        let paused = manager.pause("tiny-model").await.unwrap();

        assert_eq!(paused.state, DownloadState::Paused);
        assert!(paused.downloaded_bytes > 0 && paused.downloaded_bytes < payload.len() as u64);
        assert_eq!(part_len(&dir), paused.downloaded_bytes);
        tokio::time::sleep(Duration::from_millis(60)).await;
        assert_eq!(manager.job("tiny-model").unwrap(), paused, "nothing moves while paused");

        manager.start(req).unwrap();
        let job = wait_for(&manager, |j| j.state != DownloadState::Downloading).await;
        assert_eq!(job.state, DownloadState::Completed);
        assert_eq!(job.resumed_from_bytes, paused.downloaded_bytes);
        assert_eq!(std::fs::read(dir.join("tiny-model.gguf")).unwrap(), payload.as_ref());
    }

    #[tokio::test]
    async fn checksum_mismatch_fails_without_keeping_the_file_and_can_be_retried() {
        let payload = payload();
        let url = spawn_server(payload.clone()).await;
        let dir = temp_models_dir("mismatch");
        let manager = DownloadManager::new(&dir);

        manager.start(request(&url, &sha_hex(b"different bytes"))).unwrap();
        let failed = wait_for(&manager, |j| j.state != DownloadState::Downloading).await;
        assert_eq!(failed.state, DownloadState::Failed);
        assert!(failed.error.as_deref().unwrap().contains("SHA-256 mismatch"));
        assert_eq!(failed.verified_sha256, None);
        assert!(!dir.join("tiny-model.gguf").exists());
        assert_eq!(part_len(&dir), 0);

        manager.start(request(&url, &sha_hex(&payload))).unwrap();
        let retried = wait_for(&manager, |j| j.state != DownloadState::Downloading).await;
        assert_eq!(retried.state, DownloadState::Completed);
        assert_eq!(retried.error, None);
    }

    #[tokio::test]
    async fn a_verified_file_already_on_disk_completes_without_downloading() {
        let payload = payload();
        let dir = temp_models_dir("existing");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("tiny-model.gguf"), &payload).unwrap();
        let manager = DownloadManager::new(&dir);

        // Nothing listens on this port, so any network access would fail the job.
        manager.start(request("http://127.0.0.1:9/none", &sha_hex(&payload))).unwrap();
        let job = wait_for(&manager, |j| j.state != DownloadState::Downloading).await;
        assert_eq!(job.state, DownloadState::Completed);
        assert_eq!(job.downloaded_bytes, payload.len() as u64);
    }

    #[tokio::test]
    async fn rejects_commands_that_do_not_fit_the_current_state() {
        let payload = payload();
        let url = spawn_server(payload.clone()).await;
        let manager = DownloadManager::new(temp_models_dir("invalid"));
        let req = request(&url, &sha_hex(&payload));

        assert_eq!(
            manager.pause("tiny-model").await,
            Err(DownloadCommandError::NotDownloading("tiny-model".into()))
        );
        manager.start(req.clone()).unwrap();
        assert_eq!(
            manager.start(req.clone()),
            Err(DownloadCommandError::AlreadyDownloading("tiny-model".into()))
        );
        wait_for(&manager, |j| j.state == DownloadState::Completed).await;
        assert_eq!(
            manager.start(req),
            Err(DownloadCommandError::AlreadyDownloaded("tiny-model".into()))
        );
        assert_eq!(
            manager.pause("tiny-model").await,
            Err(DownloadCommandError::NotDownloading("tiny-model".into()))
        );
    }
}
