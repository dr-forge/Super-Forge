import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

const configDir = path.dirname(fileURLToPath(import.meta.url));
const systemChrome = "/usr/bin/google-chrome";
const executablePath =
  process.env.PLAYWRIGHT_CHROME_PATH ??
  (fs.existsSync(systemChrome) ? systemChrome : undefined);

const mockServerBin = path.resolve(
  configDir,
  "..",
  "..",
  "target",
  "debug",
  process.platform === "win32" ? "sf-mock-server.exe" : "sf-mock-server"
);

export default defineConfig({
  testDir: "./tests",
  timeout: 30_000,
  retries: 0,
  use: {
    baseURL: "http://127.0.0.1:4173",
    headless: true,
    launchOptions: {
      ...(executablePath ? { executablePath } : {}),
      args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    },
  },
  webServer: [
    {
      command: `"${mockServerBin}" --port 4177`,
      url: "http://127.0.0.1:4177/health",
      reuseExistingServer: !process.env.CI,
      timeout: 15_000,
    },
    {
      command: "npm run preview",
      url: "http://127.0.0.1:4173",
      reuseExistingServer: !process.env.CI,
      timeout: 15_000,
    },
  ],
});
