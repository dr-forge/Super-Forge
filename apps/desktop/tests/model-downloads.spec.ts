import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCREENSHOT_DIR = path.resolve(__dirname, "../../../docs/screenshots");
const MODEL_ID = "parakeet-tdt-0.6b-onnx";

test("Model downloads: download, pause, resume, verify, and activate a suggested model", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 840 });
  await page.goto("/");
  await page.getByTestId("settings-btn").click();
  await page.getByTestId("settings-tab-models").click();
  await page.getByTestId("rec-slot-select").selectOption("stt");

  const card = page.getByTestId(`rec-card-${MODEL_ID}`);
  const status = card.getByTestId(`download-status-${MODEL_ID}`);
  const bar = card.getByTestId(`download-bar-${MODEL_ID}`);

  await card.getByTestId(`download-model-${MODEL_ID}`).click();
  await expect(status).toHaveAttribute("data-state", "downloading");
  await expect.poll(async () => Number(await bar.getAttribute("aria-valuenow"))).toBeGreaterThan(0);

  await card.getByTestId(`pause-download-${MODEL_ID}`).click();
  await expect(status).toHaveAttribute("data-state", "paused");
  const pausedText = (await status.textContent()) ?? "";
  const pausedPercent = Number(/Paused at (\d+)%/.exec(pausedText)?.[1]);
  expect(pausedPercent).toBeGreaterThan(0);
  expect(pausedPercent).toBeLessThan(100);

  // Nothing moves while paused, and the saved progress survives closing Settings.
  await page.waitForTimeout(500);
  await expect(status).toHaveText(pausedText);
  await page.getByTestId("close-settings-btn").click();
  await page.getByTestId("settings-btn").click();
  await page.getByTestId("settings-tab-models").click();
  await page.getByTestId("rec-slot-select").selectOption("stt");
  await expect(status).toHaveText(pausedText);

  await card.getByTestId(`resume-download-${MODEL_ID}`).click();
  await expect(status).toHaveAttribute("data-state", "completed", { timeout: 10_000 });
  await expect(status).toContainText("Verified");
  await expect(status).toContainText(/resumed from \d+ KB/);
  await expect(card.getByTestId(`resume-download-${MODEL_ID}`)).toHaveCount(0);

  // The verified fingerprint is the SHA-256 of the exact file the server sent.
  const served = await page.request.get(
    "http://127.0.0.1:4177/mock-downloads/encoder-model.int8.onnx",
  );
  const sha256 = createHash("sha256")
    .update(await served.body())
    .digest("hex");
  await expect(status).toHaveAttribute("data-sha256", sha256);
  await expect(status).toContainText(sha256.slice(0, 12));

  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "model-downloads.png") });

  await card.getByTestId(`activate-model-${MODEL_ID}`).click();
  await expect(page.getByTestId("settings-panel-models")).toContainText(
    "NVIDIA Parakeet TDT 0.6B v2 (ONNX)",
  );
});
