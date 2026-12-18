import { useEffect, useState } from "react";
import { fetchRecommendations } from "../lib/api";
import {
  CatalogSlot,
  ModelSlotsConfig,
  PreferencePriority,
  Recommendation,
  ThemeMode,
} from "../types/domain";

interface ModelSetupModalProps {
  open: boolean;
  initialSlot: "chat" | "decision" | "stt" | "multimodal";
  slots: ModelSlotsConfig;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onUpdateSlots: (next: ModelSlotsConfig) => void;
  onClose: () => void;
}

export function ModelSetupModal({
  open,
  initialSlot,
  slots,
  theme,
  onToggleTheme,
  onUpdateSlots,
  onClose,
}: ModelSetupModalProps) {
  const [activeTab, setActiveTab] = useState<CatalogSlot>(initialSlot);
  const [priority, setPriority] = useState<PreferencePriority>("balanced");
  const [hwSummary, setHwSummary] = useState<string>("Detecting Linux hardware...");
  const [recs, setRecs] = useState<Recommendation[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setActiveTab(initialSlot);
  }, [initialSlot, open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    fetchRecommendations(activeTab, priority)
      .then((res) => {
        if (cancelled) return;
        setHwSummary(res.summary);
        setRecs(res.recommendations);
      })
      .catch(() => {
        if (!cancelled) {
          setHwSummary("Hardware probe unavailable (mock server offline)");
          setRecs([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, activeTab, priority]);

  if (!open) return null;

  function activateEntry(rec: Recommendation) {
    const ref = {
      id: rec.entry.id,
      displayName: rec.entry.name,
      provider: (rec.entry.slot === "stt" || rec.entry.slot === "tts"
        ? "local_onnx"
        : "llama_cpp") as "local_onnx" | "llama_cpp",
    };

    if (activeTab === "chat") {
      onUpdateSlots({ ...slots, defaultChatModel: ref });
    } else if (activeTab === "decision") {
      onUpdateSlots({ ...slots, decisionModel: ref });
    } else if (activeTab === "stt") {
      onUpdateSlots({
        ...slots,
        sttModel: ref,
        ttsModel: slots.ttsModel ?? {
          id: "kokoro-82m-onnx",
          displayName: "Kokoro 82M v1.0 (ONNX)",
          provider: "local_onnx",
        },
      });
    } else if (activeTab === "multimodal") {
      onUpdateSlots({ ...slots, multimodalModel: ref });
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" data-testid="model-setup-modal">
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>Settings &amp; 4-Slot Model Setup</div>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }} data-testid="hardware-summary">
              {hwSummary}
            </div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="icon-btn" onClick={onToggleTheme}>
              Theme: {theme === "dark" ? "Dark" : "Light"}
            </button>
            <button type="button" className="icon-btn" onClick={onClose} data-testid="close-model-setup">
              Close
            </button>
          </div>
        </div>

        <div className="modal-body">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <div className="slot-tabs">
              {(
                [
                  ["chat", "1. Default Chat"],
                  ["decision", "2. Decision Model"],
                  ["stt", "3. STT & TTS"],
                  ["multimodal", "4. Multimodal"],
                ] as const
              ).map(([slotKey, label]) => (
                <button
                  key={slotKey}
                  type="button"
                  data-testid={`slot-tab-${slotKey}`}
                  className={`icon-btn ${activeTab === slotKey ? "active" : ""}`}
                  onClick={() => setActiveTab(slotKey)}
                >
                  {label}
                </button>
              ))}
            </div>

            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
              <span style={{ color: "var(--text-muted)" }}>Recommender:</span>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as PreferencePriority)}
                style={{
                  background: "var(--bg-canvas)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 5,
                  padding: "4px 8px",
                }}
              >
                <option value="balanced">Balanced</option>
                <option value="speed">Speed</option>
                <option value="quality">Quality</option>
                <option value="low_memory">Low Memory</option>
              </select>
            </label>
          </div>

          {activeTab === "chat" && (
            <div
              className="rec-card"
              style={{ borderLeft: "3px solid var(--accent)" }}
            >
              <div>
                <div style={{ fontWeight: 700 }}>Routing Mode: Default Chat vs Auto-Delegate</div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                  Auto-Delegate uses your active Decision Model to pick the best model per task.
                </div>
              </div>
              <button
                type="button"
                data-testid="toggle-auto-delegate"
                className={`icon-btn ${slots.defaultChatMode === "auto_delegate" ? "active" : ""}`}
                onClick={() =>
                  onUpdateSlots({
                    ...slots,
                    defaultChatMode:
                      slots.defaultChatMode === "auto_delegate" ? "direct" : "auto_delegate",
                  })
                }
              >
                {slots.defaultChatMode === "auto_delegate"
                  ? "Auto-Delegate: ON"
                  : "Auto-Delegate: OFF"}
              </button>
            </div>
          )}

          {loading ? (
            <div style={{ color: "var(--text-muted)" }}>Loading hardware-aware recommendations...</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {recs.map((rec) => {
                const isActive =
                  (activeTab === "chat" && slots.defaultChatModel?.id === rec.entry.id) ||
                  (activeTab === "decision" && slots.decisionModel?.id === rec.entry.id) ||
                  (activeTab === "stt" && slots.sttModel?.id === rec.entry.id) ||
                  (activeTab === "multimodal" && slots.multimodalModel?.id === rec.entry.id);

                return (
                  <div className="rec-card" key={rec.entry.id} data-testid={`rec-${rec.entry.id}`}>
                    <div>
                      <div style={{ fontWeight: 700 }}>
                        {rec.entry.name}{" "}
                        <span style={{ fontSize: 11, color: "var(--accent)" }}>
                          score {rec.score}
                        </span>
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                        {rec.entry.hf_repo} • {rec.entry.size_mb} MB • {rec.reason}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid={`activate-${rec.entry.id}`}
                      className={isActive ? "icon-btn active" : "send-btn"}
                      onClick={() => activateEntry(rec)}
                    >
                      {isActive ? "Active" : "Activate"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
