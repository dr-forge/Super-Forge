import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR = path.resolve(process.cwd(), "../../docs/screenshots");

test.describe("Super Forge v0.1 Desktop UI", () => {
  test("defaults to OpenCode dark mode, shows footer telemetry, and toggles to light mode cleanly", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");

    // Verify minimal home screen elements
    await expect(page.getByLabel("Super Forge")).toBeVisible();
    await expect(page.getByTestId("prompt-input")).toHaveAttribute("placeholder", "Ask anything...");
    await expect(page.getByTestId("footer-path")).toHaveText("~");
    await expect(page.getByTestId("footer-version")).toHaveText("0.1.0");
    await expect(page.getByTestId("footer-telemetry")).toContainText("2/4 slots");

    // Verify dark mode default
    const html = page.locator("html");
    await expect(html).toHaveAttribute("data-theme", "dark");

    // Save visual verification screenshot: Dark Mode Home
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "home-dark.png") });

    // Toggle to light mode
    await page.getByTestId("theme-toggle").click();
    await expect(html).toHaveAttribute("data-theme", "light");

    // Toggle back to dark mode
    await page.getByTestId("theme-toggle").click();
    await expect(html).toHaveAttribute("data-theme", "dark");
  });

  test("opens 4-slot model setup with hardware detection and recommendations", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("open-model-setup").click();

    await expect(page.getByTestId("model-setup-modal")).toBeVisible();
    await expect(page.getByTestId("hardware-summary")).toContainText("cores");
    await expect(page.getByTestId("rec-qwen2.5-coder-7b-q4")).toBeVisible();

    // Switch to Decision slot tab
    await page.getByTestId("slot-tab-decision").click();
    await expect(page.getByTestId("rec-qwen2.5-1.5b-decision-q4")).toBeVisible();

    await page.getByTestId("close-model-setup").click();
    await expect(page.getByTestId("model-setup-modal")).not.toBeVisible();
  });

  test("enforces polite capability gating for STT/TTS and Multimodal, then unlocks after activation", async ({ page }) => {
    await page.goto("/");

    // 1. Trigger Voice Dictation while Slot 3 is inactive -> polite gating banner
    await page.getByTestId("dictation-trigger").click();
    const banner = page.getByTestId("capability-gating-banner");
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("Speech Model Required");

    // Jump straight to Model Setup STT tab and activate Parakeet
    await page.getByTestId("gating-open-settings").click();
    await expect(page.getByTestId("rec-parakeet-tdt-0.6b-onnx")).toBeVisible();
    await page.getByTestId("activate-parakeet-tdt-0.6b-onnx").click();
    await page.getByTestId("close-model-setup").click();

    // Voice Dictation now unlocks and opens HUD pill
    await page.getByTestId("dictation-trigger").click();
    await expect(page.getByTestId("dictation-hud")).toBeVisible();
    await expect(page.getByTestId("dictation-state")).toHaveText("recording");
    await page.getByTestId("dictation-cancel-btn").click();

    // 2. Trigger Live Multimodal while Slot 4 is inactive -> polite gating banner
    await page.getByTestId("live-multimodal-trigger").click();
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("Multimodal Model Required");

    await page.getByTestId("gating-open-settings").click();
    await expect(page.getByTestId("rec-qwen2.5-omni-7b-q4")).toBeVisible();
    await page.getByTestId("activate-qwen2.5-omni-7b-q4").click();
    await page.getByTestId("close-model-setup").click();

    // Live Multimodal now unlocks
    await page.getByTestId("live-multimodal-trigger").click();
    await expect(page.getByTestId("live-multimodal-active")).toBeVisible();
  });

  test("streams SSE chat completion with Auto-Delegate badge, Artifact pane, and telemetry update", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");

    const input = page.getByTestId("prompt-input");
    await input.fill("Generate a React status card artifact");
    await page.getByTestId("send-prompt-btn").click();

    await expect(page.getByTestId("msg-user")).toContainText("Generate a React status card artifact");
    await expect(page.getByTestId("msg-assistant")).toContainText("Generated artifact");
    await expect(page.getByTestId("auto-delegate-badge")).toContainText("Auto-Delegate");
    await expect(page.getByTestId("artifact-pane")).toBeVisible();
    await expect(page.getByTestId("artifact-pane")).toContainText("StatusCard");

    // Token telemetry incremented after streaming completion
    await expect(page.getByTestId("footer-telemetry")).not.toContainText("0 tok");

    // Switch to Light Mode and capture visual verification screenshot: Active Workspace + Artifact
    await page.getByTestId("theme-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "workspace-light.png") });
  });

  test("executes slash commands (/theme, /checkpoint, /branch, /rewind, /mcp) with autocomplete popover", async ({ page }) => {
    await page.goto("/");
    const input = page.getByTestId("prompt-input");

    // Typing "/" shows inline autocomplete popover
    await input.fill("/");
    await expect(page.getByTestId("slash-popover")).toBeVisible();
    await expect(page.getByTestId("slash-opt-theme")).toBeVisible();
    await expect(page.getByTestId("slash-opt-mcp")).toBeVisible();

    // /theme toggles dark -> light
    await input.fill("/theme");
    await input.press("Enter");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

    // Send a normal message, then /checkpoint and /branch
    await input.fill("First architecture message");
    await input.press("Enter");
    await expect(page.getByTestId("msg-assistant")).toHaveCount(1);

    await input.fill("/checkpoint v1-baseline");
    await input.press("Enter");
    await expect(page.getByTestId("workspace-sidebar")).toBeVisible();
    await expect(page.getByTestId("workspace-sidebar")).toContainText("v1-baseline");

    // Add a second message and rewind via /rewind
    await input.fill("Second exploratory message");
    await input.press("Enter");
    await expect(page.getByTestId("msg-assistant")).toHaveCount(2);

    await input.fill("/rewind");
    await input.press("Enter");
    await expect(page.getByTestId("msg-assistant")).toHaveCount(1);

    // Fork a new branch via /branch
    await input.fill("/branch feature-exp");
    await input.press("Enter");
    await expect(page.getByTestId("active-branch-label")).toHaveText("feature-exp");
    await expect(page.getByTestId("session-branch-feature-exp")).toBeVisible();

    // Open MCP plugins drawer via /mcp and toggle a plugin
    await input.fill("/mcp");
    await input.press("Enter");
    await expect(page.getByTestId("mcp-plugins-drawer")).toBeVisible();
    const ragToggle = page.getByTestId("mcp-toggle-local-rag");
    await expect(ragToggle).toHaveText("Enable");
    await ragToggle.click();
    await expect(ragToggle).toHaveText("Enabled");
    await page.getByTestId("close-mcp-drawer").click();
    await expect(page.getByTestId("mcp-plugins-drawer")).not.toBeVisible();
  });

  test("forks branch from a message and edits Project Rules & Memory in sidebar", async ({ page }) => {
    await page.goto("/");
    const input = page.getByTestId("prompt-input");

    await input.fill("Draft core engine");
    await input.press("Enter");
    await expect(page.getByTestId("msg-assistant")).toHaveCount(1);

    // Click Fork on the first message
    await page.getByTestId("fork-msg-btn").first().click();
    await expect(page.getByTestId("workspace-sidebar")).toBeVisible();
    await expect(page.getByTestId("active-branch-label")).toHaveText("fork-1");
    await expect(page.getByTestId("msg-user")).toHaveCount(1);

    // Switch to Rules tab in Sidebar and save updated workspace rules
    await page.getByTestId("sidebar-tab-rules").click();
    const rulesInput = page.getByTestId("sidebar-rules-input");
    await expect(rulesInput).toBeVisible();
    await rulesInput.fill("# Custom Rules\n- Always run cargo test.");
    await page.getByTestId("sidebar-save-rules").click();

    // Open Project Rules modal via /rules to verify persistence
    await input.fill("/rules");
    await input.press("Enter");
    await expect(page.getByTestId("project-rules-modal")).toBeVisible();
    await expect(page.getByTestId("project-rules-input")).toHaveValue(
      "# Custom Rules\n- Always run cargo test."
    );
    await page.getByTestId("close-rules-modal").click();
  });

  test("opens command palette via Ctrl+K and runs Dictation HUD cleanup & injection", async ({ page }) => {
    await page.goto("/");

    // Focus app and open command palette with Ctrl+K
    await page.getByTestId("prompt-input").click();
    await page.keyboard.press("Control+KeyK");
    await expect(page.getByTestId("command-palette")).toBeVisible();
    await page.getByTestId("palette-action-model-setup").click();

    // Activate STT model so dictation HUD can run
    await page.getByTestId("slot-tab-stt").click();
    await page.getByTestId("activate-parakeet-tdt-0.6b-onnx").click();
    await page.getByTestId("close-model-setup").click();

    // Open command palette with Ctrl+P and start dictation
    await page.getByTestId("prompt-input").click();
    await page.keyboard.press("Control+KeyP");
    await expect(page.getByTestId("command-palette")).toBeVisible();
    await page.getByTestId("palette-action-start-dictation").click();

    await expect(page.getByTestId("dictation-hud")).toBeVisible();
    await expect(page.getByTestId("dictation-state")).toHaveText("recording");
    await page.getByTestId("dictation-latch-btn").click();
    await expect(page.getByTestId("dictation-latch-btn")).toHaveText("Latched");

    // Transcribe -> Pass A cleanup on sf-mock-server -> inject into prompt
    await page.getByTestId("dictation-stop-btn").click();
    await expect(page.getByTestId("dictation-hud")).not.toBeVisible();
    await expect(page.getByTestId("prompt-input")).toHaveValue(
      "run the Super Forge workspace tests, please"
    );
  });
});
