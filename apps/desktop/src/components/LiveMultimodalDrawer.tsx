import React, { useEffect, useState } from "react";
import {
  LiveChannel,
  LiveInputKind,
  LiveSession,
  ModelSlotsConfig,
} from "../types/domain";
import { checkCapability } from "../lib/gating";
import {
  createLiveSession,
  fetchLiveSessionSummary,
  listLiveSessions,
  submitLiveInput,
  updateLiveSessionState,
} from "../lib/api";

interface LiveMultimodalDrawerProps {
  open: boolean;
  modelSlots: ModelSlotsConfig;
  onClose: () => void;
  onOpenModelSetup: () => void;
  onSessionActiveChange?: (active: boolean) => void;
  onSendSummaryToChat: (markdown: string) => void;
  onOpenInCanvas: (title: string, markdown: string) => void;
}

function kindBadgeLabel(kind: LiveInputKind): string {
  switch (kind) {
    case "audio_utterance":
      return "Mic Audio";
    case "screen_snapshot":
      return "Screen Frame";
    case "camera_frame":
      return "Camera";
    case "image_upload":
      return "Image Frame";
  }
}

export const LiveMultimodalDrawer: React.FC<LiveMultimodalDrawerProps> = ({
  open,
  modelSlots,
  onClose,
  onOpenModelSetup,
  onSessionActiveChange,
  onSendSummaryToChat,
  onOpenInCanvas,
}) => {
  const [session, setSession] = useState<LiveSession | null>(null);
  const [prompt, setPrompt] = useState("");
  const [frameLabel, setFrameLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const gating = checkCapability(modelSlots, "live_multimodal");

  useEffect(() => {
    if (!open || !gating.allowed) return;
    let cancelled = false;
    (async () => {
      try {
        const existing = await listLiveSessions();
        if (cancelled) return;
        const activeOrPaused = existing.find((s) => s.state === "active" || s.state === "paused");
        if (activeOrPaused) {
          setSession(activeOrPaused);
          onSessionActiveChange?.(activeOrPaused.state === "active");
        }
      } catch {
        // Ignore initial load error; user can start a fresh session.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, gating.allowed, onSessionActiveChange]);

  if (!open) return null;

  const handleStartSession = async () => {
    if (!modelSlots.multimodalModel) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const created = await createLiveSession(modelSlots.multimodalModel.id);
      setSession(created);
      onSessionActiveChange?.(created.state === "active");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to start live session.");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleChannel = async (channel: LiveChannel, current: boolean) => {
    if (!session) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const updated = await updateLiveSessionState(session.id, {
        toggleChannel: channel,
        channelEnabled: !current,
      });
      setSession(updated);
      onSessionActiveChange?.(updated.state === "active");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to toggle channel.");
    } finally {
      setBusy(false);
    }
  };

  const handlePauseResume = async () => {
    if (!session) return;
    const nextState = session.state === "active" ? "paused" : "active";
    setBusy(true);
    setErrorMsg(null);
    try {
      const updated = await updateLiveSessionState(session.id, { state: nextState });
      setSession(updated);
      onSessionActiveChange?.(updated.state === "active");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to update session state.");
    } finally {
      setBusy(false);
    }
  };

  const handleEndSession = async () => {
    if (!session) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const updated = await updateLiveSessionState(session.id, { state: "ended" });
      setSession(updated);
      onSessionActiveChange?.(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to end session.");
    } finally {
      setBusy(false);
    }
  };

  const handleMuteAll = async () => {
    if (!session) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const updated = await updateLiveSessionState(session.id, { muteAll: true });
      setSession(updated);
      onSessionActiveChange?.(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to mute all channels.");
    } finally {
      setBusy(false);
    }
  };

  const handleCapture = async (kind: LiveInputKind, fallbackPrompt: string) => {
    if (!session) return;
    const finalPrompt = prompt.trim() || fallbackPrompt;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await submitLiveInput(session.id, {
        kind,
        label: frameLabel.trim() || undefined,
        prompt: finalPrompt,
      });
      setSession(res.session);
      setPrompt("");
      setFrameLabel("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to process multimodal frame.");
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async (target: "chat" | "canvas") => {
    if (!session) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const summary = await fetchLiveSessionSummary(session.id);
      if (target === "chat") {
        onSendSummaryToChat(summary.markdown);
        onClose();
      } else {
        onOpenInCanvas(summary.title, summary.markdown);
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to export live summary.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      data-testid="live-multimodal-drawer"
      onClick={onClose}
    >
      <div
        className="drawer-card live-drawer-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-header">
          <div>
            <h3>Live Multimodal Mode</h3>
            <p className="muted-caption">
              Skydive-style audio, screen share, camera, and image workbench (/live)
            </p>
          </div>
          <div className="live-header-right">
            <span className="live-privacy-badge" data-testid="live-privacy-badge">
              Local-First · No cloud capture
            </span>
            <button type="button" className="ghost-btn" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        {!gating.allowed ? (
          <div className="live-gating-panel" data-testid="live-gating-panel">
            <h4>{gating.title}</h4>
            <p>
              Live Multimodal Mode (audio, video, and images) requires an active Multimodal
              model in <strong>Slot 4 (Multimodal Model)</strong>. Super Forge keeps live capture
              strictly local-first and will not activate audio or screen channels until you
              configure a model.
            </p>
            <div className="live-gating-actions">
              <button
                type="button"
                className="primary-btn"
                data-testid="live-gating-settings-btn"
                onClick={() => {
                  onClose();
                  onOpenModelSetup();
                }}
              >
                Open Settings → Model Setup
              </button>
              <button type="button" className="ghost-btn" onClick={onClose}>
                Not now
              </button>
            </div>
          </div>
        ) : (
          <div className="live-workbench">
            <div className="live-status-bar">
              <div className="live-model-meta">
                <span className="live-slot-chip">
                  Slot 4: {modelSlots.multimodalModel?.displayName}
                </span>
                <span
                  className={`live-state-pill live-state-${session?.state ?? "idle"}`}
                  data-testid="live-session-state"
                >
                  {session ? session.state.toUpperCase() : "IDLE"}
                </span>
              </div>
              <div className="live-lifecycle-actions">
                {!session || session.state === "ended" ? (
                  <button
                    type="button"
                    className="primary-btn"
                    data-testid="live-start-btn"
                    disabled={busy}
                    onClick={() => void handleStartSession()}
                  >
                    Start Live Session
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="secondary-btn"
                      data-testid="live-pause-resume-btn"
                      disabled={busy}
                      onClick={() => void handlePauseResume()}
                    >
                      {session.state === "active" ? "Pause" : "Resume"}
                    </button>
                    <button
                      type="button"
                      className="danger-btn"
                      data-testid="live-mute-all-btn"
                      disabled={busy}
                      onClick={() => void handleMuteAll()}
                    >
                      Mute All
                    </button>
                    <button
                      type="button"
                      className="ghost-btn"
                      data-testid="live-end-btn"
                      disabled={busy}
                      onClick={() => void handleEndSession()}
                    >
                      End Session
                    </button>
                  </>
                )}
              </div>
            </div>

            {session && session.state !== "ended" && (
              <>
                <div className="live-channels-row" data-testid="live-channels-row">
                  <button
                    type="button"
                    className={`live-channel-btn ${session.channels.audio_mic ? "enabled" : ""}`}
                    data-testid="live-toggle-mic"
                    disabled={busy}
                    onClick={() =>
                      void handleToggleChannel("audio_mic", session.channels.audio_mic)
                    }
                  >
                    Mic Audio: {session.channels.audio_mic ? "ON" : "MUTED"}
                  </button>
                  <button
                    type="button"
                    className={`live-channel-btn ${session.channels.screen_share ? "enabled" : ""}`}
                    data-testid="live-toggle-screen"
                    disabled={busy}
                    onClick={() =>
                      void handleToggleChannel("screen_share", session.channels.screen_share)
                    }
                  >
                    Screen Share: {session.channels.screen_share ? "ON" : "OFF"}
                  </button>
                  <button
                    type="button"
                    className={`live-channel-btn ${session.channels.video_camera ? "enabled" : ""}`}
                    data-testid="live-toggle-camera"
                    disabled={busy}
                    onClick={() =>
                      void handleToggleChannel("video_camera", session.channels.video_camera)
                    }
                  >
                    Camera: {session.channels.video_camera ? "ON" : "OFF"}
                  </button>
                </div>

                <div className="live-capture-box">
                  <div className="live-capture-inputs">
                    <input
                      type="text"
                      className="text-input"
                      data-testid="live-label-input"
                      placeholder="Optional frame label (e.g. Terminal Pane, UI Mockup)"
                      value={frameLabel}
                      onChange={(e) => setFrameLabel(e.target.value)}
                      disabled={busy || session.state !== "active"}
                    />
                    <input
                      type="text"
                      className="text-input"
                      data-testid="live-prompt-input"
                      placeholder="Ask or caption this audio/screen/image turn…"
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      disabled={busy || session.state !== "active"}
                    />
                  </div>
                  <div className="live-capture-actions">
                    <button
                      type="button"
                      className="secondary-btn"
                      data-testid="live-send-screen-btn"
                      disabled={busy || session.state !== "active" || !session.channels.screen_share}
                      onClick={() =>
                        void handleCapture(
                          "screen_snapshot",
                          "Inspect the active screen pane and highlight next steps"
                        )
                      }
                    >
                      Capture Screen Frame
                    </button>
                    <button
                      type="button"
                      className="secondary-btn"
                      data-testid="live-send-audio-btn"
                      disabled={busy || session.state !== "active" || !session.channels.audio_mic}
                      onClick={() =>
                        void handleCapture(
                          "audio_utterance",
                          "Walk me through the current workspace task"
                        )
                      }
                    >
                      Speak Audio Turn
                    </button>
                    <button
                      type="button"
                      className="secondary-btn"
                      data-testid="live-send-image-btn"
                      disabled={busy || session.state !== "active"}
                      onClick={() =>
                        void handleCapture(
                          "image_upload",
                          "Analyze the uploaded image frame for layout issues"
                        )
                      }
                    >
                      Snap Image Frame
                    </button>
                    {session.channels.video_camera && (
                      <button
                        type="button"
                        className="secondary-btn"
                        data-testid="live-send-camera-btn"
                        disabled={busy || session.state !== "active"}
                        onClick={() =>
                          void handleCapture(
                            "camera_frame",
                            "Read the whiteboard diagram in the camera frame"
                          )
                        }
                      >
                        Snap Camera Frame
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}

            {errorMsg && (
              <div className="error-banner" data-testid="live-error">
                {errorMsg}
              </div>
            )}

            <div className="live-timeline" data-testid="live-timeline">
              {!session || session.turns.length === 0 ? (
                <div className="empty-note">
                  {session
                    ? "Session ready. Capture a screen frame, snap an image, or speak an audio turn to see live multimodal analysis."
                    : "Start a Live Session to stream local audio, screen snapshots, camera frames, or uploaded images."}
                </div>
              ) : (
                session.turns.map((turn) => (
                  <div key={turn.id} className="live-turn-card" data-testid="live-turn-card">
                    <div className="live-turn-meta">
                      <span className="live-turn-kind">{kindBadgeLabel(turn.kind)}</span>
                      <span className="live-turn-label">{turn.label}</span>
                      <span className="live-turn-latency">{turn.latency_ms} ms</span>
                    </div>
                    <div className="live-turn-summary">{turn.summary}</div>
                    <div className="live-turn-reply">{turn.assistant_reply}</div>
                    <div className="live-turn-privacy">{turn.privacy_note}</div>
                  </div>
                ))
              )}
            </div>

            {session && (
              <div className="live-handoff-bar">
                <button
                  type="button"
                  className="secondary-btn"
                  data-testid="live-handoff-chat-btn"
                  disabled={busy}
                  onClick={() => void handleExport("chat")}
                >
                  Send Summary to Chat
                </button>
                <button
                  type="button"
                  className="primary-btn"
                  data-testid="live-handoff-canvas-btn"
                  disabled={busy}
                  onClick={() => void handleExport("canvas")}
                >
                  Open in Artifact Canvas
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
