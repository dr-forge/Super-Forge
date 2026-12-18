import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR = path.resolve(process.cwd(), "../../docs/screenshots");

test.describe("Super Forge Redesigned Desktop UI", () => {
  test("1. Claude-style left chat sidebar, collapse toggle, and single corner Settings button", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 820 });
    await page.goto("/");

    // Default theme is dark
    await expect(page.getByTestId("app-shell")).toHaveAttribute("data-theme", "dark");

    // Clean original home screen (no OpenCode clutter)
    await expect(page.getByTestId("empty-home")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Super Forge" })).toBeVisible();
    await expect(page.locator("body")).not.toContainText("tab agents");
    await expect(page.locator("body")).not.toContainText("ctrl+p commands");

    // Left chat sidebar is visible by default with New chat + Settings in corner
    await expect(page.getByTestId("chat-sidebar")).toBeVisible();
    await expect(page.getByTestId("new-chat-btn")).toBeVisible();
    await expect(page.getByTestId("settings-btn")).toBeVisible();

    // Capture clean Dark Mode home screenshot
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "home-dark.png"),
      fullPage: false,
    });

    // Create a second chat and switch between chats
    const initialRows = await page.getByTestId("chat-list").locator(".chat-row").count();
    await page.getByTestId("new-chat-btn").click();
    await expect(page.getByTestId("chat-list").locator(".chat-row")).toHaveCount(initialRows + 1);

    // Collapse sidebar and verify expand + corner Settings remain accessible
    await page.getByTestId("collapse-sidebar-btn").click();
    await expect(page.getByTestId("sidebar-collapsed")).toBeVisible();
    await expect(page.getByTestId("settings-btn")).toBeVisible();

    await page.getByTestId("expand-sidebar-btn").click();
    await expect(page.getByTestId("chat-sidebar")).toBeVisible();
  });

  test("2. Inline Model Switcher in composer switches between Auto-Delegate and direct models", async ({
    page,
  }) => {
    await page.goto("/");

    const switcher = page.getByTestId("model-switcher");
    await expect(switcher).toBeVisible();
    await expect(switcher).toHaveValue("auto_delegate");

    await switcher.selectOption("qwen2.5-coder-7b-q4");
    await expect(switcher).toHaveValue("qwen2.5-coder-7b-q4");

    await switcher.selectOption("auto_delegate");
    await expect(switcher).toHaveValue("auto_delegate");
  });

  test("3. Corner Settings -> Appearance toggles Dark Mode and Light Mode", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("app-shell")).toHaveAttribute("data-theme", "dark");

    await page.getByTestId("settings-btn").click();
    await expect(page.getByTestId("settings-modal")).toBeVisible();

    await page.getByTestId("settings-tab-appearance").click();
    await expect(page.getByTestId("settings-panel-appearance")).toBeVisible();

    await page.getByTestId("theme-light-btn").click();
    await expect(page.getByTestId("app-shell")).toHaveAttribute("data-theme", "light");

    await page.getByTestId("theme-dark-btn").click();
    await expect(page.getByTestId("app-shell")).toHaveAttribute("data-theme", "dark");

    await page.getByTestId("close-settings-btn").click();
    await expect(page.getByTestId("settings-modal")).toBeHidden();
  });

  test("4. Polite capability gating directs to Settings -> Models and unlocks Mic & Live", async ({
    page,
  }) => {
    await page.goto("/");

    // Clicking Mic when STT is inactive shows polite gating banner
    await page.getByTestId("mic-btn").click();
    await expect(page.getByTestId("gating-banner")).toBeVisible();
    await expect(page.getByTestId("gating-banner")).toContainText("Settings → Models");

    // Jump directly to Settings -> Models from gating banner
    await page.getByTestId("gating-open-settings-btn").click();
    await expect(page.getByTestId("settings-modal")).toBeVisible();
    await expect(page.getByTestId("rec-slot-select")).toHaveValue("stt");
    await expect(page.getByTestId("recommendations-list")).not.toContainText("Loading");

    // Activate recommended STT model
    await page.getByTestId("recommendations-list").getByRole("button", { name: "Activate" }).first().click();
    await expect(page.getByTestId("slot-card-stt")).not.toContainText("Inactive");

    // Also activate Multimodal model
    await page.getByTestId("rec-slot-select").selectOption("multimodal");
    await expect(page.getByTestId("recommendations-list").getByRole("button", { name: "Activate" }).first()).toBeVisible();
    await page.getByTestId("recommendations-list").getByRole("button", { name: "Activate" }).first().click();
    await expect(page.getByTestId("slot-card-multimodal")).not.toContainText("Inactive");

    await page.getByTestId("close-settings-btn").click();

    // Now Mic triggers the Dictation HUD pill and injects Pass A cleaned text
    await page.getByTestId("mic-btn").click();
    await expect(page.getByTestId("dictation-hud")).toBeVisible();
    await expect(page.getByTestId("prompt-input")).toHaveValue(/Super Forge/, { timeout: 5000 });

    // Live button activates Live multimodal banner
    await page.getByTestId("live-btn").click();
    await expect(page.getByTestId("live-session-banner")).toBeVisible();
  });

  test("5. SSE streaming chat, Artifact Canvas, slash commands, Settings Rules/MCP/Dictation, and Light Mode workspace screenshot", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 820 });
    await page.goto("/");

    // Send a coding prompt that triggers SSE streaming + code block artifact
    await page.getByTestId("prompt-input").fill("Create a StatusCard artifact component");
    await page.getByTestId("send-btn").click();

    await expect(page.getByTestId("message-user")).toHaveCount(1);
    await expect(page.getByTestId("message-assistant")).toHaveCount(1);
    await expect(page.getByTestId("artifact-canvas")).toBeVisible({ timeout: 8000 });

    // Slash commands: /checkpoint, /branch, /rewind
    await page.getByTestId("prompt-input").fill("/checkpoint");
    await page.getByTestId("send-btn").click();
    await expect(page.getByTestId("messages-list")).toContainText("Saved Checkpoint #1");

    await page.getByTestId("prompt-input").fill("/rewind");
    await page.getByTestId("send-btn").click();
    await expect(page.getByTestId("message-assistant")).toHaveCount(1);

    await page.getByTestId("prompt-input").fill("/branch");
    await page.getByTestId("send-btn").click();
    await expect(page.getByTestId("chat-list")).toContainText("branch-");

    // Verify Settings -> Rules, MCP Plugins, and Dictation tabs
    await page.getByTestId("settings-btn").click();
    await page.getByTestId("settings-tab-rules").click();
    await expect(page.getByTestId("rules-textarea")).toBeVisible();
    await page.getByTestId("save-rules-btn").click();

    await page.getByTestId("settings-tab-mcp").click();
    const firstToggle = page.getByTestId("settings-panel-mcp").locator("button[role='switch']").first();
    await expect(firstToggle).toBeVisible();
    const beforeState = await firstToggle.getAttribute("aria-checked");
    await firstToggle.click();
    await expect(firstToggle).toHaveAttribute("aria-checked", beforeState === "true" ? "false" : "true");

    await page.getByTestId("settings-tab-dictation").click();
    await page.getByTestId("dictation-style-casual").click();
    await expect(page.getByTestId("dictation-style-casual")).toHaveClass(/active/);

    // Switch to Light Mode for active workspace screenshot
    await page.getByTestId("settings-tab-appearance").click();
    await page.getByTestId("theme-light-btn").click();
    await page.getByTestId("close-settings-btn").click();

    // Open artifact on the active branched chat so both sidebar + messages + artifact canvas show in Light Mode
    await page.getByRole("button", { name: "Open Artifact" }).first().click();
    await expect(page.getByTestId("artifact-canvas")).toBeVisible();
    await expect(page.getByTestId("app-shell")).toHaveAttribute("data-theme", "light");

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "workspace-light.png"),
      fullPage: false,
    });
  });
});
