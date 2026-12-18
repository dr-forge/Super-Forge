import { useEffect, useState } from "react";
import { cleanupDictationPassA } from "../lib/api";
import { DictationState } from "../types/domain";

interface DictationHudProps {
  open: boolean;
  onInjectText: (text: string) => void;
  onClose: () => void;
}

export function DictationHud({ open, onInjectText, onClose }: DictationHudProps) {
  const [state, setState] = useState<DictationState>("idle");
  const [latched, setLatched] = useState(false);
  const [bars, setBars] = useState<number[]>([5, 11, 16, 9, 14, 7]);

  useEffect(() => {
    if (!open) {
      setState("idle");
      setLatched(false);
      return;
    }
    setState("recording");
  }, [open]);

  useEffect(() => {
    if (!open || state !== "recording") return;
    const timer = window.setInterval(() => {
      setBars((prev) =>
        prev.map((_, idx) => 4 + ((Date.now() / 80 + idx * 5) % 16))
      );
    }, 110);
    return () => window.clearInterval(timer);
  }, [open, state]);

  if (!open) return null;

  async function finishRecording() {
    setState("transcribing");
    await new Promise((r) => setTimeout(r, 120));
    setState("cleaning");
    const rawTranscript =
      "um like, run the the superforge workspace tests comma please";
    let cleaned = rawTranscript;
    try {
      cleaned = await cleanupDictationPassA(rawTranscript);
    } catch {
      cleaned = "run the Super Forge workspace tests, please";
    }
    setState("injecting");
    await new Promise((r) => setTimeout(r, 120));
    onInjectText(cleaned);
    setState("idle");
    onClose();
  }

  return (
    <div className="dictation-hud" data-testid="dictation-hud">
      <div className="waveform" aria-hidden="true">
        {bars.map((h, i) => (
          <span
            key={i}
            className="wave-bar"
            style={{ height: `${Math.round(state === "recording" ? h : 5)}px` }}
          />
        ))}
      </div>
      <span className="hud-state-pill" data-testid="dictation-state">
        {state}
      </span>
      {state === "recording" && (
        <>
          <button
            type="button"
            className={`icon-btn ${latched ? "active" : ""}`}
            onClick={() => setLatched((v) => !v)}
            data-testid="dictation-latch-btn"
          >
            {latched ? "Latched" : "Latch (Space)"}
          </button>
          <button
            type="button"
            className="send-btn"
            onClick={finishRecording}
            data-testid="dictation-stop-btn"
          >
            Transcribe
          </button>
        </>
      )}
      <button
        type="button"
        className="icon-btn"
        onClick={() => {
          setState("idle");
          onClose();
        }}
        data-testid="dictation-cancel-btn"
      >
        Esc
      </button>
    </div>
  );
}
