import { useCallback, useEffect, useState } from "react";
import { listModelDownloads, pauseModelDownload, startModelDownload } from "./api";
import type { DownloadJob } from "../types/domain";

const POLL_MS = 250;

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** Whole-number percent done, or null while the total size is unknown. */
export function downloadPercent(job: DownloadJob): number | null {
  if (!job.total_bytes) return null;
  return Math.floor((job.downloaded_bytes / job.total_bytes) * 100);
}

/** One plain-English line describing where a download stands. */
export function describeDownload(job: DownloadJob): string {
  const percent = downloadPercent(job);
  const resumed =
    job.resumed_from_bytes > 0 ? ` · resumed from ${formatBytes(job.resumed_from_bytes)}` : "";
  switch (job.state) {
    case "downloading": {
      const amount =
        job.total_bytes !== null
          ? `${percent}% · ${formatBytes(job.downloaded_bytes)} of ${formatBytes(job.total_bytes)}`
          : formatBytes(job.downloaded_bytes);
      return `Downloading ${amount}${resumed}`;
    }
    case "paused":
      return `Paused at ${percent ?? 0}% · ${formatBytes(job.downloaded_bytes)} saved`;
    case "completed":
      return `Verified${resumed} · SHA-256 ${(job.verified_sha256 ?? "").slice(0, 12)}…`;
    case "failed":
      return `Download failed: ${job.error ?? "unknown error"}`;
  }
}

/**
 * Tracks model downloads while `enabled`. Loads the current jobs once, then
 * polls only while something is downloading.
 */
export function useModelDownloads(enabled: boolean) {
  const [jobs, setJobs] = useState<Record<string, DownloadJob>>({});
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const list = await listModelDownloads();
      setJobs(Object.fromEntries(list.map((job) => [job.model_id, job])));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  const runCommand = useCallback(async (command: () => Promise<DownloadJob>) => {
    try {
      const job = await command();
      setError(null);
      setJobs((prev) => ({ ...prev, [job.model_id]: job }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    if (enabled) void refresh();
  }, [enabled, refresh]);

  const anyDownloading = Object.values(jobs).some((job) => job.state === "downloading");
  useEffect(() => {
    if (!enabled || !anyDownloading) return;
    const id = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(id);
  }, [enabled, anyDownloading, refresh]);

  return {
    jobs,
    error,
    start: (modelId: string) => runCommand(() => startModelDownload(modelId)),
    pause: (modelId: string) => runCommand(() => pauseModelDownload(modelId)),
  };
}
