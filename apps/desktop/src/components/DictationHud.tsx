import React from "react";
import { DictationState } from "../types/domain";

interface DictationHudProps {
  state: DictationState;
  onCancel: () => void;
}

const LABELS: Record<Exclude<DictationState, "idle">, string> = {
  recording: "Listening...",
  transcribing: "Transcribing 16 kHz audio...",
  cleaning: "Cleaning transcript (Pass A/B)...",
  injecting: "Injecting at cursor...",
};

export const DictationHud: React.FC<DictationHudProps> = ({ state, onCancel }) => {
  if (state === "idle") return null;

  return (
    <div className="dictation-hud" data-testid="dictation-hud" role="status" aria-live="polite">
      <span className={`hud-dot state-${state}`} />
      <div className="hud-bars" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
        <span />
      </div>
      <span className="hud-label">{LABELS[state]}</span>
      <button
        type="button"
        className="hud-cancel"
        onClick={onCancel}
        aria-label="Cancel dictation"
      >
        Esc
      </button>
    </div>
  );
};
