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
  - Tauri v2 + React + TypeScript desktop app with an original, simple dark-first workspace layout.
  - **Claude-style left chat sidebar** (visible by default, collapsible): `+ New chat`, chat history list with branch indicators, and a single corner **Settings** button.
  - **Uncluttered main workspace**: calm empty home state, clean conversation view, right-hand `Artifact Canvas` split pane when an artifact is open, inline **Model Switcher** (`Auto-Delegate` or direct model) inside the composer, polite capability gating for Mic & Live, slash commands (`/help`, `/clear`, `/branch`, `/checkpoint`, `/rewind`, `/settings`), `Ctrl/Cmd+K` & `Ctrl/Cmd+P` command palette, subtle footer telemetry, and floating Dictation HUD pill.
  - **Unified Corner Settings Modal**: tabbed interface for **Models** (4-slot default models + hardware-aware Hugging Face catalog & recommender), **Appearance** (Dark / Light mode), **Rules & Memory** (`SUPERFORGE.md`), **MCP Plugins** (one-click toggles), and **Dictation** (hotkeys, Pass B style, HUD preview).
- **CI Pipeline (`.github/workflows/ci.yml`)**:
  - `rust-workspace`: `cargo test --workspace` + `cargo clippy --workspace --all-targets -- -D warnings`.
  - `desktop-e2e`: builds `sf-mock-server`, builds `apps/desktop`, and runs headless Playwright E2E tests.
  - `tauri-linux-check`: installs Linux Tauri v2 system libraries and runs `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml`.

## Current Shipped & Verified Status (v0.1)

- [x] Rust Cargo workspace (`sf-core`, `sf-models`, `sf-decision`, `sf-dictation`, `sf-mock-server`)
- [x] Local runtime adapters (`LocalRuntimeManager` for Ollama & `llama.cpp`) and SSE streaming chat
- [x] Original dark-first Tauri v2 + React/Vite/TypeScript desktop GUI with Claude-style left chat sidebar, inline composer model switcher, and unified corner Settings modal
- [x] Native Linux Tauri v2 release desktop binary (`apps/desktop/src-tauri/target/release/super-forge-desktop`) + release workspace binary (`target/release/sf-mock-server`)
- [x] GitHub Actions CI workflow (`.github/workflows/ci.yml`)
- [x] Automated Rust test suite: **30 passing** (`RUSTFLAGS="-D warnings" cargo test --workspace`)
- [x] Headless Playwright E2E UI test suite: **5 passing** (`npm run test:e2e` against `sf-mock-server`)

## Visual Verification

- Dark Mode Home: `docs/screenshots/home-dark.png`
- Light Mode Active Workspace + Artifact Canvas: `docs/screenshots/workspace-light.png`

## Building & Running Tests

### Rust Workspace Tests & Release Binary
```bash
RUSTFLAGS="-D warnings" cargo test --workspace
cargo build --release --workspace
```

### Frontend Production Bundle
```bash
cd apps/desktop
npm install
npm run build
```

### Native Linux Tauri v2 Desktop Release Build
Prerequisites on Debian/Ubuntu Linux:
`pkg-config`, `libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `libasound2-dev`, and `libssl-dev`.
```bash
cd apps/desktop && npm run build
cd /workspace/super-forge
cargo build --release --manifest-path apps/desktop/src-tauri/Cargo.toml
```

### Headless Playwright E2E Tests
```bash
cd apps/desktop
npm run test:e2e
```

## License

MIT
