import React, { useState } from "react";

export const DICTATION_COMMAND_PRESETS: { id: string; label: string; instruction: string }[] = [
  { id: "shorten", label: "Shorten", instruction: "Shorten the highlighted text while keeping its meaning." },
  { id: "friendlier", label: "Friendlier", instruction: "Make the highlighted text friendlier and warmer." },
  { id: "fix-grammar", label: "Fix Grammar", instruction: "Fix grammar, spelling, and punctuation in the highlighted text." },
  { id: "bulletize", label: "Bulletize", instruction: "Turn the highlighted text into concise bullet points." },
];
import { cleanupDictationPassA } from "../lib/api";
import { useModelDownloads } from "../lib/modelDownloads";
import { ModelDownloadButton, ModelDownloadStatus } from "./ModelDownload";
import {
  CatalogSlot,
  DictationStyle,
  HardwareProfile,
  McpPluginItem,
  ModelRef,
  ModelSlotsConfig,
  PreferencePriority,
  Recommendation,
  SettingsTab,
  ThemeMode,
  WorkspaceRulesItem,
} from "../types/domain";

interface SettingsModalProps {
  open: boolean;
  activeTab: SettingsTab;
  onSelectTab: (tab: SettingsTab) => void;
  onClose: () => void;
  theme: ThemeMode;
  onSetTheme: (theme: ThemeMode) => void;
  slots: ModelSlotsConfig;
  onSetDefaultChatMode: (mode: "direct" | "auto_delegate") => void;
  onClearSlot: (slot: CatalogSlot) => void;
  hardwareSummary: string;
  hardwareProfile: HardwareProfile | null;
  recSlot: CatalogSlot;
  recPriority: PreferencePriority;
  recommendations: Recommendation[];
  loadingRecs: boolean;
  onChangeRecSlot: (slot: CatalogSlot) => void;
  onChangeRecPriority: (priority: PreferencePriority) => void;
  onActivateModel: (slot: CatalogSlot, model: ModelRef) => void;
  rules: WorkspaceRulesItem;
  onChangeRules: (content: string) => void;
  onSaveRules: () => void;
  rulesSavedNotice: boolean;
  mcpPlugins: McpPluginItem[];
  onToggleMcpPlugin: (id: string) => void;
  dictationStyle: DictationStyle;
  onChangeDictationStyle: (style: DictationStyle) => void;
  onTestDictationHud: () => void;
  dictationCommandInstruction?: string;
  onChangeDictationCommandInstruction?: (instruction: string) => void;
}

/** Exact UTF-8 byte length of a string. */
export function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** Human-readable size label, e.g. "412 B" or "1.3 KB". */
export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return bytes + " B";
  return (bytes / 1024).toFixed(1) + " KB";
}

/** Builds a portable AGENTS.md export compatible with cross-harness agent instruction standards. */
export function buildAgentsMdExport(rules: WorkspaceRulesItem): string {
  const body = rules.content.trim();
  const header = "<!-- Portable AGENTS.md exported from Super Forge (" + rules.filename + ") -->\n\n";
  return body ? header + body + "\n" : header;
}

/** Serializes the Rules & Memory JSON export exactly as downloaded. */
export function buildRulesJsonExport(rules: WorkspaceRulesItem, exportedAt: string): string {
  return JSON.stringify(
    {
      filename: rules.filename,
      content: rules.content,
      storage: "local",
      exported_at: exportedAt,
    },
    null,
    2
  );
}

function downloadLocalFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime + ";charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const TABS: { id: SettingsTab; label: string }[] = [
  { id: "models", label: "Models" },
  { id: "appearance", label: "Appearance" },
  { id: "rules", label: "Rules & Memory" },
  { id: "mcp", label: "MCP Plugins" },
  { id: "dictation", label: "Dictation" },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  activeTab,
  onSelectTab,
  onClose,
  theme,
  onSetTheme,
  slots,
  onSetDefaultChatMode,
  onClearSlot,
  hardwareSummary,
  hardwareProfile,
  recSlot,
  recPriority,
  recommendations,
  loadingRecs,
  onChangeRecSlot,
  onChangeRecPriority,
  onActivateModel,
  rules,
  onChangeRules,
  onSaveRules,
  rulesSavedNotice,
  mcpPlugins,
  onToggleMcpPlugin,
  dictationStyle,
  onChangeDictationStyle,
  onTestDictationHud,
  dictationCommandInstruction = "",
  onChangeDictationCommandInstruction,
}) => {
  const mdExportBytes = utf8ByteLength(rules.content);
  const agentsMdExportBytes = utf8ByteLength(buildAgentsMdExport(rules));
  // ISO timestamps are fixed-length (24 chars), so this matches the downloaded JSON size.
  const jsonExportBytes = utf8ByteLength(buildRulesJsonExport(rules, new Date().toISOString()));
  const rulesLineCount = rules.content.trim() ? rules.content.replace(/\n$/, "").split("\n").length : 0;
  const rulesWordCount = rules.content.trim() ? rules.content.trim().split(/\s+/).length : 0;

  const [dictationTestInput, setDictationTestInput] = useState(
    "Let's meet at 3, actually, make it 4"
  );
  const [dictationTestOutput, setDictationTestOutput] = useState<string>("");
  const [dictationTestBusy, setDictationTestBusy] = useState(false);
  const downloads = useModelDownloads(open && activeTab === "models");

  const handleRunDictationCleanupTest = async () => {
    setDictationTestBusy(true);
    try {
      const cleaned = await cleanupDictationPassA(dictationTestInput, dictationStyle);
      setDictationTestOutput(cleaned);
    } catch {
      setDictationTestOutput(
        dictationStyle === "Verbatim" ? dictationTestInput.trim() : dictationTestInput.trim()
      );
    } finally {
      setDictationTestBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      data-testid="settings-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      onClick={onClose}
    >
      <div className="settings-shell" onClick={(e) => e.stopPropagation()}>
        <aside className="settings-nav">
          <div className="settings-nav-title">Settings</div>
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`settings-nav-btn ${activeTab === tab.id ? "active" : ""}`}
              data-testid={`settings-tab-${tab.id}`}
              onClick={() => onSelectTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </aside>

        <section className="settings-content">
          <header className="settings-content-header">
            <h2>{TABS.find((t) => t.id === activeTab)?.label}</h2>
            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              aria-label="Close settings"
              data-testid="close-settings-btn"
            >
              ×
            </button>
          </header>

          <div className="settings-scroll">
            {activeTab === "models" && (
              <div className="settings-section" data-testid="settings-panel-models">
                <div className="settings-group-header">
                  <div>
                    <h3>4-Slot Default Models</h3>
                    <p className="settings-hint">
                      Configure default chat routing, decision model, and optional speech or multimodal slots.
                    </p>
                  </div>
                  <div className="mode-toggle-group">
                    <button
                      type="button"
                      className={`seg-btn ${slots.defaultChatMode === "auto_delegate" ? "active" : ""}`}
                      onClick={() => onSetDefaultChatMode("auto_delegate")}
                      data-testid="mode-auto-delegate-btn"
                    >
                      Auto-Delegate
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${slots.defaultChatMode === "direct" ? "active" : ""}`}
                      onClick={() => onSetDefaultChatMode("direct")}
                      data-testid="mode-direct-btn"
                    >
                      Direct
                    </button>
                  </div>
                </div>

                <div className="slots-grid">
                  <div className="slot-card" data-testid="slot-card-chat">
                    <div className="slot-card-top">
                      <span className="slot-index">1</span>
                      <span className="slot-title">Default Chat</span>
                    </div>
                    <div className="slot-value">
                      {slots.defaultChatMode === "auto_delegate"
                        ? `Auto-Delegate (${slots.defaultChatModel?.displayName ?? "Fallback"})`
                        : slots.defaultChatModel?.displayName ?? "Not configured"}
                    </div>
                  </div>

                  <div className="slot-card" data-testid="slot-card-decision">
                    <div className="slot-card-top">
                      <span className="slot-index">2</span>
                      <span className="slot-title">Decision Model</span>
                    </div>
                    <div className="slot-value">
                      {slots.decisionModel?.displayName ?? "Not configured"}
                    </div>
                  </div>

                  <div className="slot-card" data-testid="slot-card-stt">
                    <div className="slot-card-top">
                      <span className="slot-index">3</span>
                      <span className="slot-title">STT & TTS (Optional)</span>
                      {slots.sttModel && (
                        <button
                          type="button"
                          className="slot-clear-btn"
                          onClick={() => onClearSlot("stt")}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <div className="slot-value">
                      {slots.sttModel?.displayName ?? "Inactive — dictation gated"}
                    </div>
                  </div>

                  <div className="slot-card" data-testid="slot-card-multimodal">
                    <div className="slot-card-top">
                      <span className="slot-index">4</span>
                      <span className="slot-title">Multimodal (Optional)</span>
                      {slots.multimodalModel && (
                        <button
                          type="button"
                          className="slot-clear-btn"
                          onClick={() => onClearSlot("multimodal")}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <div className="slot-value">
                      {slots.multimodalModel?.displayName ?? "Inactive — live mode gated"}
                    </div>
                  </div>
                </div>

                <div className="hardware-bar" data-testid="hardware-summary">
                  <span className="hardware-dot" />
                  <span>{hardwareSummary}</span>
                  {hardwareProfile && hardwareProfile.gpus.length > 0 && (
                    <span className="hardware-gpu">
                      {hardwareProfile.gpus.map((g) => `${g.name} (${Math.round(g.vram_mb / 1024)} GB)`).join(", ")}
                    </span>
                  )}
                </div>

                <div className="recommender-header">
                  <div>
                    <h3>Curated Hugging Face Catalog & Recommender</h3>
                    <p className="settings-hint">
                      Hardware-aware recommendations scored against detected RAM and VRAM.
                      Download a model right here: pause any time, resume later, and every file is
                      checked against its published SHA-256 fingerprint before it is marked ready.
                    </p>
                  </div>
                  <div className="recommender-controls">
                    <select
                      className="sf-select"
                      data-testid="rec-slot-select"
                      value={recSlot}
                      onChange={(e) => onChangeRecSlot(e.target.value as CatalogSlot)}
                    >
                      <option value="chat">Slot: Chat</option>
                      <option value="decision">Slot: Decision</option>
                      <option value="stt">Slot: STT</option>
                      <option value="tts">Slot: TTS</option>
                      <option value="multimodal">Slot: Multimodal</option>
                    </select>
                    <select
                      className="sf-select"
                      data-testid="rec-priority-select"
                      value={recPriority}
                      onChange={(e) => onChangeRecPriority(e.target.value as PreferencePriority)}
                    >
                      <option value="balanced">Balanced</option>
                      <option value="speed">Speed</option>
                      <option value="quality">Quality</option>
                      <option value="low_memory">Low Memory</option>
                    </select>
                  </div>
                </div>

                {downloads.error && (
                  <div className="download-error" role="alert" data-testid="download-error">
                    {downloads.error}
                  </div>
                )}
                <div className="rec-list" data-testid="recommendations-list">
                  {loadingRecs && <div className="empty-note">Loading recommendations...</div>}
                  {!loadingRecs &&
                    recommendations.map((rec) => (
                      <div key={rec.entry.id} className="rec-card" data-testid={`rec-card-${rec.entry.id}`}>
                        <div className="rec-info">
                          <div className="rec-title-row">
                            <span className="rec-name">{rec.entry.name}</span>
                            <span className="rec-badge">{rec.entry.quantization}</span>
                            <span className="rec-badge">
                              {(rec.entry.size_mb / 1024).toFixed(1)} GB
                            </span>
                            <span className={`rec-fit ${rec.fits_vram || rec.fits_ram ? "ok" : "warn"}`}>
                              {rec.fits_vram ? "Fits VRAM" : rec.fits_ram ? "Fits RAM" : "Tight fit"}
                            </span>
                          </div>
                          <div className="rec-meta">
                            <span>{rec.entry.hf_repo}</span>
                            <span>·</span>
                            <span>Score {rec.score.toFixed(0)}</span>
                            <span>·</span>
                            <span>{rec.reason}</span>
                          </div>
                          <ModelDownloadStatus modelId={rec.entry.id} job={downloads.jobs[rec.entry.id]} />
                        </div>
                        <div className="rec-actions">
                          <ModelDownloadButton
                            modelId={rec.entry.id}
                            job={downloads.jobs[rec.entry.id]}
                            onStart={downloads.start}
                            onPause={downloads.pause}
                          />
                          <button
                          type="button"
                          className="primary-sm-btn"
                          data-testid={`activate-model-${rec.entry.id}`}
                          onClick={() =>
                            onActivateModel(recSlot, {
                              id: rec.entry.id,
                              displayName: rec.entry.name,
                              provider: recSlot === "stt" || recSlot === "tts" ? "local_onnx" : "llama_cpp",
                            })
                          }
                        >
                          Activate
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {activeTab === "appearance" && (
              <div className="settings-section" data-testid="settings-panel-appearance">
                <h3>Theme</h3>
                <p className="settings-hint">
                  Super Forge defaults to a quiet dark palette. Switch to Light Mode anytime.
                </p>
                <div className="theme-cards">
                  <button
                    type="button"
                    className={`theme-card ${theme === "dark" ? "active" : ""}`}
                    data-testid="theme-dark-btn"
                    onClick={() => onSetTheme("dark")}
                  >
                    <div className="theme-swatch dark-swatch">
                      <span className="swatch-sidebar" />
                      <span className="swatch-main" />
                    </div>
                    <div className="theme-card-label">
                      <strong>Dark</strong>
                      <span>Default low-glare workspace</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    className={`theme-card ${theme === "light" ? "active" : ""}`}
                    data-testid="theme-light-btn"
                    onClick={() => onSetTheme("light")}
                  >
                    <div className="theme-swatch light-swatch">
                      <span className="swatch-sidebar" />
                      <span className="swatch-main" />
                    </div>
                    <div className="theme-card-label">
                      <strong>Light</strong>
                      <span>High-contrast daylight surface</span>
                    </div>
                  </button>
                </div>
              </div>
            )}

            {activeTab === "rules" && (
              <div className="settings-section" data-testid="settings-panel-rules">
                <div className="settings-group-header">
                  <div>
                    <h3>{rules.filename}</h3>
                    <p className="settings-hint">
                      Project rules and workspace memory injected into every session.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="primary-sm-btn"
                    data-testid="save-rules-btn"
                    onClick={onSaveRules}
                  >
                    {rulesSavedNotice ? "Saved" : "Save rules"}
                  </button>
                </div>
                <div className="rules-export-row" data-testid="rules-export-row">
                  <span className="settings-hint">
                    Stored locally on this device. Export your rules &amp; memory as a local file anytime.
                  </span>
                  <div className="rules-export-actions">
                    <button
                      type="button"
                      className="secondary-btn"
                      data-testid="export-rules-md-btn"
                      onClick={() => downloadLocalFile(rules.filename, rules.content, "text/markdown")}
                    >
                      Export Markdown ({formatByteSize(mdExportBytes)})
                    </button>
                    <button
                      type="button"
                      className="secondary-btn"
                      data-testid="export-agents-md-btn"
                      title="Export portable AGENTS.md compatible with Claude Code, Codex, and other agent harnesses"
                      onClick={() =>
                        downloadLocalFile("AGENTS.md", buildAgentsMdExport(rules), "text/markdown")
                      }
                    >
                      Export AGENTS.md ({formatByteSize(agentsMdExportBytes)})
                    </button>
                    <button
                      type="button"
                      className="secondary-btn"
                      data-testid="export-rules-json-btn"
                      onClick={() =>
                        downloadLocalFile(
                          rules.filename.replace(/\.md$/i, "") + ".json",
                          buildRulesJsonExport(rules, new Date().toISOString()),
                          "application/json"
                        )
                      }
                    >
                      Export JSON ({formatByteSize(jsonExportBytes)})
                    </button>
                  </div>
                  <span className="settings-hint rules-export-stats" data-testid="rules-export-stats">
                    {rules.filename}: {rulesLineCount} {rulesLineCount === 1 ? "line" : "lines"} ·{" "}
                    {rulesWordCount} {rulesWordCount === 1 ? "word" : "words"} ·{" "}
                    {utf8ByteLength(rules.content).toLocaleString()} bytes (UTF-8)
                  </span>
                </div>
                <textarea
                  className="rules-editor"
                  data-testid="rules-textarea"
                  rows={12}
                  value={rules.content}
                  onChange={(e) => onChangeRules(e.target.value)}
                />
              </div>
            )}

            {activeTab === "mcp" && (
              <div className="settings-section" data-testid="settings-panel-mcp">
                <h3>One-Click MCP Plugins</h3>
                <p className="settings-hint">
                  Enable or disable local Model Context Protocol servers for this workspace.
                </p>
                <div className="mcp-list">
                  {mcpPlugins.map((plugin) => (
                    <div key={plugin.id} className="mcp-row" data-testid={`mcp-row-${plugin.id}`}>
                      <div>
                        <div className="mcp-name">
                          {plugin.name}
                          <span className="mcp-transport">{plugin.transport}</span>
                        </div>
                        <div className="mcp-desc">{plugin.description}</div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={plugin.enabled}
                        className={`toggle-switch ${plugin.enabled ? "on" : ""}`}
                        data-testid={`mcp-toggle-${plugin.id}`}
                        onClick={() => onToggleMcpPlugin(plugin.id)}
                      >
                        <span className="toggle-thumb" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === "dictation" && (
              <div className="settings-section" data-testid="settings-panel-dictation">
                <h3>Local-First Dictation Pipeline</h3>
                <p className="settings-hint">
                  Two-pass cleanup (Pass A deterministic rules + optional Pass B LLM polish) with clipboard-preserving injection.
                </p>

                <div className="dictation-grid">
                  <div className="dictation-card">
                    <div className="dictation-card-label">Push-to-Talk</div>
                    <kbd>Ctrl + Space</kbd>
                  </div>
                  <div className="dictation-card">
                    <div className="dictation-card-label">Hands-Free Latch</div>
                    <kbd>Hold + Tap Space</kbd>
                  </div>
                  <div className="dictation-card">
                    <div className="dictation-card-label">Command Mode</div>
                    <kbd>Shift + Hotkey</kbd>
                  </div>
                  <div className="dictation-card">
                    <div className="dictation-card-label">Cancel</div>
                    <kbd>Esc</kbd>
                  </div>
                </div>

                <div
                  className="dictation-privacy-badge"
                  data-testid="settings-dictation-privacy-badge"
                  title="Dictation privacy & safety guard"
                >
                  Local-first · Mic active only while held/latched · Password/terminal fields excluded
                </div>

                <div className="dictation-command-presets" data-testid="dictation-command-presets">
                  <div className="field-label">Command Mode Rewrite Presets</div>
                  <div className="settings-hint">
                    One click sets the Command Mode (Shift + Hotkey) instruction for the highlighted text. Click again to clear it.
                  </div>
                  <div className="dictation-preset-row" role="group" aria-label="Command Mode rewrite presets">
                    {DICTATION_COMMAND_PRESETS.map((preset) => {
                      const active = dictationCommandInstruction === preset.instruction;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          className={`seg-btn dictation-preset-chip ${active ? "active" : ""}`}
                          aria-pressed={active}
                          data-testid={`dictation-preset-${preset.id}`}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() =>
                            onChangeDictationCommandInstruction?.(active ? "" : preset.instruction)
                          }
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                  <div
                    className="dictation-command-instruction"
                    data-testid="dictation-command-instruction"
                    aria-live="polite"
                  >
                    {dictationCommandInstruction
                      ? `Command Mode instruction: ${dictationCommandInstruction}`
                      : "No Command Mode preset selected."}
                  </div>
                </div>

                <div className="dictation-style-row">
                  <div>
                    <div className="field-label">Pass B Cleanup Style</div>
                    <div className="settings-hint">Applied when LLM polish is active.</div>
                  </div>
                  <div className="mode-toggle-group">
                    {(["Polished", "Casual", "Formal", "Verbatim"] as DictationStyle[]).map((style) => (
                      <button
                        key={style}
                        type="button"
                        className={`seg-btn ${dictationStyle === style ? "active" : ""}`}
                        data-testid={`dictation-style-${style.toLowerCase()}`}
                        onClick={() => onChangeDictationStyle(style)}
                      >
                        {style}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="dictation-live-tester">
                  <div className="field-label">Test Pass A Cleanup ({dictationStyle})</div>
                  <div className="settings-hint">
                    Test spoken self-corrections (e.g. &ldquo;scratch that&rdquo;, &ldquo;actually, make it 4&rdquo;) and Verbatim vs Polished cleanup live.
                  </div>
                  <div className="dictation-tester-row">
                    <input
                      type="text"
                      className="text-input"
                      data-testid="dictation-test-input"
                      value={dictationTestInput}
                      onChange={(e) => setDictationTestInput(e.target.value)}
                      placeholder="Enter sample dictated transcript..."
                    />
                    <button
                      type="button"
                      className="secondary-btn"
                      data-testid="dictation-test-run"
                      disabled={dictationTestBusy}
                      onClick={handleRunDictationCleanupTest}
                    >
                      {dictationTestBusy ? "Running..." : "Run Cleanup"}
                    </button>
                  </div>
                  <div
                    className="dictation-tester-output"
                    data-testid="dictation-test-output"
                    aria-live="polite"
                  >
                    {dictationTestOutput || "Click Run Cleanup to preview Pass A output."}
                  </div>
                </div>

                <div className="dictation-test-row">
                  <div>
                    <div className="field-label">Floating HUD Pill Preview</div>
                    <div className="settings-hint">
                      Requires an active STT model in Settings → Models.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="primary-sm-btn"
                    data-testid="test-dictation-btn"
                    onClick={onTestDictationHud}
                  >
                    Test Dictation HUD
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
