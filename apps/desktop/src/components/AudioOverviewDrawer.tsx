import React, { useEffect, useRef, useState } from "react";
import {
  askAudioHosts,
  exportAudioOverview,
  generateAudioOverview,
} from "../lib/api";
import {
  AudioExportFormat,
  AudioOverview,
  AudioOverviewFormat,
  AudioOverviewStyle,
  AudioSourceInput,
  AudioTurn,
} from "../types/domain";

interface AudioOverviewDrawerProps {
  open: boolean;
  activeSessionTitle: string;
  activeMessages: { role: string; content: string }[];
  onClose: () => void;
  onOpenInCanvas: (title: string, markdown: string) => void;
}

const DEFAULT_SOURCES: AudioSourceInput[] = [
  {
    id: "src-1",
    title: "Local-First Workspace Architecture",
    content:
      "Super Forge runs local-first models through Ollama and llama.cpp with zero cloud upload. Users can switch between Brief, Deep Dive, and Panel audio overviews without daily web quotas.",
  },
  {
    id: "src-2",
    title: "Performance & Privacy Notes",
    content:
      "On-device Q4 models stream at 45 tokens per second with $0.00 cloud API spend. Every generated script cites the exact local source document so nothing is fabricated.",
  },
];

const fmtMmSs = (secs: number) => {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};

export const AudioOverviewDrawer: React.FC<AudioOverviewDrawerProps> = ({
  open,
  activeSessionTitle,
  activeMessages,
  onClose,
  onOpenInCanvas,
}) => {
  const [title, setTitle] = useState("Workspace Briefing");
  const [format, setFormat] = useState<AudioOverviewFormat>("deep_dive");
  const [style, setStyle] = useState<AudioOverviewStyle>("conversational");
  const [focusPrompt, setFocusPrompt] = useState("");
  const [sources, setSources] = useState<AudioSourceInput[]>(DEFAULT_SOURCES);
  const [overview, setOverview] = useState<AudioOverview | null>(null);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Playback state
  const [playing, setPlaying] = useState(false);
  const [activeTurnIdx, setActiveTurnIdx] = useState(0);
  const playTimerRef = useRef<number | null>(null);

  const allTurns: AudioTurn[] = overview
    ? [
        ...overview.turns,
        ...overview.qa_exchanges.flatMap((qa) => qa.answer_turns),
      ]
    : [];

  const stopPlayback = () => {
    setPlaying(false);
    if (playTimerRef.current !== null) {
      window.clearTimeout(playTimerRef.current);
      playTimerRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore unavailable TTS in headless browsers
      }
    }
  };

  useEffect(() => {
    if (!open) {
      stopPlayback();
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      stopPlayback();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!playing || allTurns.length === 0) return;
    const current = allTurns[activeTurnIdx];
    if (!current) {
      stopPlayback();
      return;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(current.text);
        utter.rate = 1.05;
        window.speechSynthesis.speak(utter);
      } catch {
        // Headless fallback
      }
    }
    playTimerRef.current = window.setTimeout(() => {
      if (activeTurnIdx + 1 < allTurns.length) {
        setActiveTurnIdx((idx) => idx + 1);
      } else {
        setPlaying(false);
      }
    }, Math.min(current.duration_secs * 1000, 6000));

    return () => {
      if (playTimerRef.current !== null) {
        window.clearTimeout(playTimerRef.current);
        playTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, activeTurnIdx, overview]);

  if (!open) return null;

  const handleLoadActiveChat = () => {
    const usable = activeMessages.filter((m) => m.content.trim().length > 0);
    if (usable.length === 0) {
      setNotice("Current chat has no messages yet—keeping local sample notes.");
      return;
    }
    const joined = usable
      .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.trim()}`)
      .join("\n");
    setTitle(`Briefing: ${activeSessionTitle}`);
    setSources([
      {
        id: "active-chat",
        title: activeSessionTitle || "Active Chat Transcript",
        content: joined.slice(0, 12000),
      },
    ]);
    setNotice(`Loaded ${usable.length} message(s) from active chat into Sources.`);
  };

  const handleAddSource = () => {
    const idx = sources.length + 1;
    setSources((prev) => [
      ...prev,
      { id: `src-${Date.now()}`, title: `Local Note ${idx}`, content: "" },
    ]);
  };

  const handleUpdateSource = (
    id: string,
    field: "title" | "content",
    value: string
  ) => {
    setSources((prev) =>
      prev.map((s) => (s.id === id ? { ...s, [field]: value } : s))
    );
  };

  const handleRemoveSource = (id: string) => {
    setSources((prev) => prev.filter((s) => s.id !== id));
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    stopPlayback();
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const result = await generateAudioOverview({
        title: title.trim() || undefined,
        format,
        style,
        sources,
        focus_prompt: focusPrompt.trim() || undefined,
      });
      setOverview(result);
      setActiveTurnIdx(0);
      setNotice(
        `Generated ${result.turns.length} grounded turns (${fmtMmSs(result.total_duration_secs)}) locally at $0.00.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to generate audio overview"
      );
    } finally {
      setLoading(false);
    }
  };

  const handleAskHosts = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overview || !question.trim()) return;
    setAsking(true);
    setError(null);
    try {
      const updated = await askAudioHosts({
        overview,
        sources,
        question: question.trim(),
      });
      setOverview(updated);
      setQuestion("");
      const lastQa = updated.qa_exchanges[updated.qa_exchanges.length - 1];
      setNotice(
        lastQa?.grounded
          ? "Hosts answered your question with local source citations."
          : "Hosts found no direct match in your local sources and refused to guess."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to ask hosts");
    } finally {
      setAsking(false);
    }
  };

  const handleExport = async (fmt: AudioExportFormat) => {
    if (!overview) return;
    try {
      const res = await exportAudioOverview(overview, fmt);
      const blob = new Blob([res.content], { type: res.mime_type });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = res.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice(`Exported ${res.filename} (${res.byte_size} bytes).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to export audio overview");
    }
  };

  const handleSendToCanvas = async () => {
    if (!overview) return;
    try {
      const md = await exportAudioOverview(overview, "markdown");
      onOpenInCanvas(overview.title, md.content);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to open in Artifact Canvas");
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Audio Overview Studio"
      data-testid="audio-overview-drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card audio-overview-card">
        <div className="modal-header">
          <div>
            <h2>Audio Overview Studio</h2>
            <p className="modal-subtitle">
              Turn local notes &amp; chat transcripts into cited Brief, Deep Dive, or 4-speaker Panel briefings with Interactive Q&amp;A—100% on-device.
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close Audio Overview Studio"
            data-testid="close-audio-overview-btn"
          >
            ×
          </button>
        </div>

        <div className="audio-overview-body">
          {error && (
            <div className="artifact-diff-error" role="alert" data-testid="audio-overview-error">
              {error}
            </div>
          )}
          {notice && (
            <div className="artifact-diff-notice" data-testid="audio-overview-notice">
              {notice}
            </div>
          )}

          <form className="audio-config-form" onSubmit={handleGenerate}>
            <div className="audio-config-row">
              <label className="usage-field">
                <span>Title</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Workspace Briefing"
                  data-testid="audio-title-input"
                />
              </label>
              <label className="usage-field">
                <span>Format</span>
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value as AudioOverviewFormat)}
                  data-testid="audio-format-select"
                >
                  <option value="brief">Brief (1 speaker)</option>
                  <option value="deep_dive">Deep Dive (2 hosts + Q&amp;A)</option>
                  <option value="panel">Panel (4 speakers)</option>
                </select>
              </label>
              <label className="usage-field">
                <span>Show Style</span>
                <select
                  value={style}
                  onChange={(e) => setStyle(e.target.value as AudioOverviewStyle)}
                  data-testid="audio-style-select"
                >
                  <option value="conversational">Conversational</option>
                  <option value="documentary">Documentary</option>
                  <option value="debate">Debate</option>
                  <option value="study_guide">Study Guide</option>
                </select>
              </label>
            </div>

            <label className="usage-field">
              <span>Optional Focus Lens</span>
              <input
                type="text"
                value={focusPrompt}
                onChange={(e) => setFocusPrompt(e.target.value)}
                placeholder="e.g. Emphasize latency trade-offs and privacy guarantees"
                data-testid="audio-focus-input"
              />
            </label>

            <div className="audio-sources-section">
              <div className="audio-sources-header">
                <h3>Local Sources ({sources.length})</h3>
                <div className="audio-source-actions">
                  <button
                    type="button"
                    className="subtle-btn"
                    onClick={handleLoadActiveChat}
                    data-testid="audio-load-chat-btn"
                  >
                    Load Active Chat
                  </button>
                  <button
                    type="button"
                    className="subtle-btn"
                    onClick={handleAddSource}
                    data-testid="audio-add-source-btn"
                  >
                    + Add Source
                  </button>
                </div>
              </div>
              <div className="audio-sources-list">
                {sources.map((src, idx) => (
                  <div key={src.id} className="audio-source-card">
                    <div className="audio-source-card-head">
                      <input
                        type="text"
                        value={src.title}
                        onChange={(e) =>
                          handleUpdateSource(src.id, "title", e.target.value)
                        }
                        aria-label={`Source ${idx + 1} title`}
                        placeholder="Source title"
                      />
                      {sources.length > 1 && (
                        <button
                          type="button"
                          className="subtle-btn"
                          onClick={() => handleRemoveSource(src.id)}
                          aria-label={`Remove ${src.title}`}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={2}
                      value={src.content}
                      onChange={(e) =>
                        handleUpdateSource(src.id, "content", e.target.value)
                      }
                      aria-label={`Source ${idx + 1} content`}
                      placeholder="Paste local notes, markdown, or excerpts..."
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="audio-generate-bar">
              <button
                type="submit"
                className="primary-btn"
                disabled={loading}
                data-testid="audio-generate-btn"
              >
                {loading ? "Generating..." : "Generate Audio Overview"}
              </button>
              {overview && (
                <div className="audio-export-bar">
                  <button
                    type="button"
                    className="subtle-btn"
                    onClick={() => void handleExport("markdown")}
                    data-testid="audio-export-md-btn"
                  >
                    Export .md
                  </button>
                  <button
                    type="button"
                    className="subtle-btn"
                    onClick={() => void handleExport("web_vtt")}
                    data-testid="audio-export-vtt-btn"
                  >
                    Export .vtt
                  </button>
                  <button
                    type="button"
                    className="subtle-btn"
                    onClick={() => void handleSendToCanvas()}
                    data-testid="audio-send-canvas-btn"
                  >
                    Open in Canvas
                  </button>
                </div>
              )}
            </div>
          </form>

          {overview && (
            <div className="audio-output-section" data-testid="audio-overview-output">
              <div className="audio-cast-bar">
                <div className="audio-cast-pills" data-testid="audio-cast-list">
                  {overview.speakers.map((sp) => (
                    <span key={sp.id} className="effort-tag">
                      {sp.name} · {sp.role}
                    </span>
                  ))}
                </div>
                <span className="audio-duration-badge" data-testid="audio-total-duration">
                  {fmtMmSs(overview.total_duration_secs)} · {allTurns.length} turns
                </span>
              </div>

              <div className="audio-transport-bar">
                <button
                  type="button"
                  className="subtle-btn"
                  onClick={() => setActiveTurnIdx((i) => Math.max(0, i - 1))}
                  disabled={activeTurnIdx === 0}
                  data-testid="audio-prev-turn-btn"
                >
                  Prev
                </button>
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => (playing ? stopPlayback() : setPlaying(true))}
                  data-testid="audio-play-pause-btn"
                >
                  {playing ? "Pause" : "Play Overview"}
                </button>
                <button
                  type="button"
                  className="subtle-btn"
                  onClick={() => {
                    stopPlayback();
                    setActiveTurnIdx(0);
                  }}
                  data-testid="audio-stop-btn"
                >
                  Stop
                </button>
                <button
                  type="button"
                  className="subtle-btn"
                  onClick={() =>
                    setActiveTurnIdx((i) => Math.min(allTurns.length - 1, i + 1))
                  }
                  disabled={activeTurnIdx >= allTurns.length - 1}
                  data-testid="audio-next-turn-btn"
                >
                  Next
                </button>
                <span className="audio-turn-counter">
                  Turn {activeTurnIdx + 1} / {allTurns.length}
                </span>
              </div>

              <div className="audio-transcript-list" data-testid="audio-turns-list">
                {allTurns.map((turn, idx) => (
                  <div
                    key={turn.id}
                    className={`audio-turn-item ${idx === activeTurnIdx ? "active" : ""}`}
                    onClick={() => setActiveTurnIdx(idx)}
                  >
                    <div className="audio-turn-meta">
                      <strong>{turn.speaker_name}</strong>
                      <span className="audio-turn-role">{turn.role}</span>
                      <span className="audio-turn-ts">{fmtMmSs(turn.start_sec)}</span>
                    </div>
                    <p className="audio-turn-text">{turn.text}</p>
                    {turn.citations.length > 0 && (
                      <div className="audio-turn-citations">
                        {turn.citations.map((c) => (
                          <span key={c} className="usage-origin-pill local">
                            Source: {c}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <form className="audio-qa-form" onSubmit={handleAskHosts}>
                <label className="usage-field">
                  <span>Interactive Host Q&amp;A (grounded in your local sources)</span>
                  <div className="audio-qa-input-row">
                    <input
                      type="text"
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      placeholder="Ask the hosts a follow-up question..."
                      data-testid="audio-qa-input"
                    />
                    <button
                      type="submit"
                      className="primary-btn"
                      disabled={asking || !question.trim()}
                      data-testid="audio-qa-submit-btn"
                    >
                      {asking ? "Asking..." : "Ask Hosts"}
                    </button>
                  </div>
                </label>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
