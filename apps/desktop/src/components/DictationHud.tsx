import React from "react";
import { DictationState, DictationStyle } from "../types/domain";

interface DictationHudProps {
  state: DictationState;
  style?: DictationStyle;
  commandInstruction?: string;
  onCancel: () => void;
}

const LABELS: Record<Exclude<DictationState, "idle">, string> = {
  recording: "Listening...",
  transcribing: "Transcribing 16 kHz audio...",
  cleaning: "Cleaning transcript (Pass A/B)...",
  injecting: "Injecting at cursor...",
};

export const DICTATION_PRIVACY_GUARD_TEXT =
  "Local-first · Mic active only while held/latched · Password/terminal fields excluded";

export const DictationHud: React.FC<DictationHudProps> = ({
  state,
  style = "Polished",
  commandInstruction = "",
  onCancel,
}) => {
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
      <span className="hud-style-badge" data-testid="dictation-hud-style">
        {style}
      </span>
      {commandInstruction && (
        <span className="hud-style-badge" data-testid="dictation-hud-command">
          Command: {commandInstruction}
        </span>
      )}
      <span
        className="dictation-privacy-badge"
        data-testid="dictation-privacy-badge"
        title="Dictation privacy & safety guard"
      >
        {DICTATION_PRIVACY_GUARD_TEXT}
      </span>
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
