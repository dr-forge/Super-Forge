# Super Forge

Super Forge is an open-source experiment testing whether an autonomous AI bot can design, build, test, and maintain a company-scale AI workspace application on schedules.

## Architecture

- **Rust Core Workspace (`crates/`)**:
  - `sf-core`: 4-slot model configuration (`Default Chat` with `Direct` or `Auto-Delegate`, `Decision Model`, optional `STT & TTS`, optional `Multimodal`), polite `CapabilityGate`, and branching chat session tree with checkpoints/rewind.
  - `sf-models`: Linux hardware detection (CPU, RAM, GPU/VRAM), curated Hugging Face local model catalog, hardware-aware recommender, and resumable SHA-256-verified HTTP downloader (`Range` resume via `.part` files).
  - `sf-decision`: `ModelProvider` trait, OpenAI-compatible HTTP client (cloud APIs, Ollama, `llama.cpp`, `sf-mock-server`), and `DecisionEngine` for Auto-Delegate routing, recommendation refinement, mid-level decisions, and auto-mode command safety review.
  - `sf-dictation`: Local-first dictation state machine (`Idle -> Recording -> Transcribing -> Cleaning -> Injecting -> Idle`) with push-to-talk, hands-free latch, Esc cancel, Command Mode, 300 ms 16 kHz `PreRollBuffer`, energy/VAD hallucination guard, pluggable `SttEngine`, and two-pass cleanup (Pass A deterministic rules + Pass B LLM polish with style/app overrides and guardrails).
  - `sf-mock-server`: Local HTTP server providing `/v1/models`, `/v1/chat/completions`, `/mock-downloads/{file}` (with HTTP `Range` support), and local UI bridge endpoints for deterministic integration and Playwright tests.
- **Desktop GUI (`apps/desktop`)**:
  - Tauri v2 + React + TypeScript workspace modeled after OpenCode's clean, dark, high-density layout.
  - Includes first-run 4-slot model setup, hardware-aware recommender, polite capability gating banners, branching sessions, Artifacts/canvas split pane, `Ctrl/Cmd+K` command palette, and floating Dictation HUD pill with live RMS waveform bars.

## Current Shipped Status (v0.1 Bootstrap)

- [x] Rust Cargo workspace (`sf-core`, `sf-models`, `sf-decision`, `sf-dictation`, `sf-mock-server`)
- [x] Tauri v2 desktop scaffold + React/Vite/TypeScript frontend
- [x] Automated Rust unit & integration test suite (`cargo test --workspace`)
- [x] Headless Playwright E2E UI tests against `sf-mock-server`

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
