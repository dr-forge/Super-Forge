import React from "react";
import { describeDownload, downloadPercent } from "../lib/modelDownloads";
import type { DownloadJob } from "../types/domain";

/** Progress bar and status line for one catalog model's download. */
export const ModelDownloadStatus: React.FC<{ modelId: string; job: DownloadJob | undefined }> = ({
  modelId,
  job,
}) => {
  if (!job) return null;
  const percent = downloadPercent(job) ?? 0;
  return (
    <div className="download-progress">
      {job.state !== "completed" && (
        <div
          className="download-bar"
          role="progressbar"
          aria-label="Download progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          data-testid={`download-bar-${modelId}`}
        >
          <div className={`download-bar-fill ${job.state}`} style={{ width: `${percent}%` }} />
        </div>
      )}
      <div
        className={`download-status ${job.state}`}
        data-testid={`download-status-${modelId}`}
        data-state={job.state}
        data-sha256={job.verified_sha256 ?? undefined}
      >
        {describeDownload(job)}
      </div>
    </div>
  );
};

/** Download / Pause / Resume / Retry, depending on where the download stands. */
export const ModelDownloadButton: React.FC<{
  modelId: string;
  job: DownloadJob | undefined;
  onStart: (modelId: string) => void;
  onPause: (modelId: string) => void;
}> = ({ modelId, job, onStart, onPause }) => {
  switch (job?.state) {
    case "completed":
      return null;
    case "downloading":
      return (
        <button
          type="button"
          className="subtle-btn"
          data-testid={`pause-download-${modelId}`}
          onClick={() => onPause(modelId)}
        >
          Pause
        </button>
      );
    case "paused":
      return (
        <button
          type="button"
          className="subtle-btn"
          data-testid={`resume-download-${modelId}`}
          onClick={() => onStart(modelId)}
        >
          Resume
        </button>
      );
    case "failed":
      return (
        <button
          type="button"
          className="subtle-btn"
          data-testid={`retry-download-${modelId}`}
          onClick={() => onStart(modelId)}
        >
          Retry
        </button>
      );
    default:
      return (
        <button
          type="button"
          className="subtle-btn"
          data-testid={`download-model-${modelId}`}
          onClick={() => onStart(modelId)}
        >
          Download
        </button>
      );
  }
};
