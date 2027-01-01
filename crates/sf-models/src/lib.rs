pub mod catalog;
pub mod downloader;
pub mod hardware;
pub mod manager;
pub mod recommender;
pub mod runtime;

pub use catalog::{curated_catalog, CatalogEntry, CatalogSlot};
pub use downloader::{DownloadError, DownloadProgress, DownloadResult, ResumableDownloader};
pub use hardware::{detect_hardware, GpuInfo, GpuVendor, HardwareProfile};
pub use manager::{DownloadCommandError, DownloadJob, DownloadManager, DownloadRequest, DownloadState};
pub use recommender::{recommend_for_slot, PreferencePriority, Recommendation, UserPreferences};
pub use runtime::{
    LocalModelInfo, LocalRuntimeKind, LocalRuntimeManager, OllamaModelDetails, RuntimeError,
    RuntimeStatus,
};
