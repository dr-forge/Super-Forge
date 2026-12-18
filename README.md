# Super Forge

Super Forge is an open-source experiment testing whether an autonomous AI bot can design, build, test, and maintain a company-scale AI workspace application on schedules.

## Architecture

- **Rust Core Workspace (`crates/`)**:
  - `sf-core`: 4-slot model configuration (`Default Chat` with `Direct` or `Auto-Delegate`, `Decision Model`, optional `STT & TTS`, optional `Multimodal`), polite `CapabilityGate`, branching chat session tree with checkpoints/rewind, workspace rules (`SUPERFORGE.md`), and curated MCP plugin registry types.
  - `sf-models`: Linux hardware detection (CPU, RAM, GPU/VRAM), curated Hugging Face local model catalog, hardware-aware recommender, resumable SHA-256-verified HTTP downloader (`Range` resume via `.part` files), and `LocalRuntimeManager` for Ollama (`/api/tags`, `/api/show`) and `llama.cpp` (`/health`, `/v1/models`) discovery and health checks.
  - `sf-decision`: `ModelProvider` trait, OpenAI-compatible HTTP client (cloud APIs, Ollama, `llama.cpp`, `sf-mock-server`), and `DecisionEngine` for Auto-Delegate routing, recommendation refinement, mid-level decisions, and auto-mode command safety review.
  - `sf-dictation`: Local-first dictation state machine (`Idle -> Recording -> Transcribing -> Cleaning -> Injecting -> Idle`) with push-to-talk, hands-free latch, Esc cancel, Command Mode, 300 ms 16 kHz `PreRollBuffer`, energy/VAD hallucination guard, pluggable `SttEngine`, and two-pass cleanup (Pass A deterministic rules + Pass B LLM polish with style/app overrides and guardrails).
  - `sf-mock-server`: Local HTTP server providing `/v1/models`, `/v1/chat/completions` (both standard JSON and SSE streaming `stream: true`), `/mock-downloads/{file}` (with HTTP `Range` support), and local UI bridge endpoints (`/api/hardware`, `/api/catalog`, `/api/recommend`, `/api/dictation/cleanup`, `/api/mcp/plugins`, `/api/workspace/rules`) for deterministic integration and Playwright tests.
- **Desktop GUI (`apps/desktop`)**:
  - Tauri v2 + React + TypeScript workspace modeled after OpenCode's clean, dark-first layout with a Light Mode toggle.
  - Includes first-run 4-slot model setup, hardware-aware recommender, polite capability gating banners, incremental SSE streaming chat, inline slash command autocomplete (`/help`, `/clear`, `/theme`, `/models`, `/branch`, `/checkpoint`, `/rewind`, `/mcp`, `/rules`), branching chats & checkpoint/rewind, Artifacts/canvas split pane, One-Click MCP Plugins drawer, Project Rules & Memory (`SUPERFORGE.md`) editor, `Ctrl/Cmd+K` / `Ctrl/Cmd+P` command palette, subtle footer telemetry (tokens, hardware RAM/VRAM budget, active slots), and floating Dictation HUD pill with live RMS waveform bars.
- **CI Pipeline (`.github/workflows/ci.yml`)**:
  - `rust-workspace`: `cargo test --workspace` + `cargo clippy --workspace --all-targets -- -D warnings`.
  - `desktop-e2e`: builds `sf-mock-server`, builds `apps/desktop`, and runs headless Playwright E2E tests.
  - `tauri-linux-check`: installs Linux Tauri v2 system libraries and runs `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml`.

## Current Shipped & Verified Status (v0.1)

- [x] Rust Cargo workspace (`sf-core`, `sf-models`, `sf-decision`, `sf-dictation`, `sf-mock-server`)
- [x] Local runtime adapters (`LocalRuntimeManager` for Ollama & `llama.cpp`) and SSE streaming chat
- [x] Tauri v2 desktop scaffold + OpenCode-style dark/light React/Vite/TypeScript frontend
- [x] Core harness features: slash commands, branching & checkpoints/rewind, One-Click MCP Plugins drawer, Project Rules (`SUPERFORGE.md`), subtle footer telemetry
- [x] GitHub Actions CI workflow (`.github/workflows/ci.yml`)
- [x] Automated Rust test suite: **30 passing** (`cargo test --workspace`, zero warnings under `-D warnings`)
- [x] Headless Playwright E2E UI test suite: **7 passing** (`npm run test:e2e` against `sf-mock-server`)

## Visual Verification

- Dark Mode Home: `docs/screenshots/home-dark.png`
- Light Mode Active Workspace + Artifact Canvas: `docs/screenshots/workspace-light.png`

## Running Tests

### Rust Workspace
```bash
cargo test --workspace
```

### Frontend Build & Typecheck
```bash
cd apps/desktop
npm install
npm run build
```

### Headless Playwright E2E Tests
```bash
cd apps/desktop
npm run test:e2e
```

### Tauri v2 Native Desktop Build Prerequisites (Linux)
Building `apps/desktop/src-tauri` natively on Linux requires system development headers:
`pkg-config`, `libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `libasound2-dev`, and `libssl-dev`.

## License

MIT
