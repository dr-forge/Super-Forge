import React, { useState } from "react";

interface ArtifactCanvasProps {
  title: string;
  code: string;
  onClose: () => void;
}

export const ArtifactCanvas: React.FC<ArtifactCanvasProps> = ({
  title,
  code,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API may be unavailable in headless mode
    }
  };

  return (
    <aside className="artifact-pane" data-testid="artifact-canvas" aria-label="Artifact Canvas">
      <div className="artifact-header">
        <div className="artifact-title-group">
          <span className="artifact-badge">Artifact</span>
          <span className="artifact-title">{title}</span>
        </div>
        <div className="artifact-actions">
          <button type="button" className="subtle-btn" onClick={handleCopy}>
            {copied ? "Copied" : "Copy"}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close artifact"
            data-testid="close-artifact-btn"
          >
            ×
          </button>
        </div>
      </div>
      <pre className="artifact-code">
        <code>{code}</code>
      </pre>
    </aside>
  );
};
