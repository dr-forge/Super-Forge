# Super Forge

Super Forge is an open-source experiment testing whether an autonomous AI bot can design, build, test, and maintain a company-scale AI workspace application on schedules.

## Architecture

- **Rust Core Workspace (`crates/`)**:
  - `sf-core`: 4-slot model configuration (`Default Chat` with `Direct` or `Auto-Delegate`, `Decision Model`, optional `STT & TTS`, optional `Multimodal`), polite `CapabilityGate`, branching chat session tree with checkpoints/rewind and conversation branch inspection/forking/sibling switching (`fork_at`, `sibling_branches_at`, `switch_to_branch`, `active_context_path`, `branch_view`), **Local Scheduled Routines** (`RoutineRegistry`, cadences, Decision-Model-guarded safety policies, and structured `RoutineRun` history with artifact output), workspace rules (`SUPERFORGE.md`), curated MCP plugin registry types, Read-Only Plan Mode, inline line-level artifact diffing, **Parallel Sub-Agents** (`SubAgentRole`, `plan_subagent_tasks`, `SubAgentBatchReport`), **Custom Skills & Slash Commands** (`SkillRegistry`, `normalize_skill_command`, `expand_skill_template`), **Context Budget & Compaction** (`compute_context_budget`, `compact_context`), **Follow-Up Prompt Queue** (`PromptQueue`, FIFO auto-drain, reorder, inline edit, `pop_latest` recall, `take_item` Send Now, pause/resume), **Transparent Usage & Cost Ledger** (`UsageLedger`, per-model local/cloud pricing, local $0 savings vs cloud, daily budget alerts, and CSV/JSON export), **Transcript Search & Export** (`search_transcripts` cross-chat message search with snippets and branch scoping, `export_transcript` Markdown/JSON export of the active branch or all branches), and **Inspectable Agent Memory** (`sf-core::memory` with `MemoryStore`, Global/Project scoping, token-budgeted context block builder, and `MEMORY.md` export).
  - `sf-models`: Linux hardware detection (CPU, RAM, GPU/VRAM), curated Hugging Face local model catalog, hardware-aware recommender, resumable SHA-256-verified HTTP downloader (`Range` resume via `.part` files), and `LocalRuntimeManager` for Ollama (`/api/tags`, `/api/show`) and `llama.cpp` (`/health`, `/v1/models`) discovery and health checks.
  - `sf-decision`: `ModelProvider` trait, OpenAI-compatible HTTP client (cloud APIs, Ollama, `llama.cpp`, `sf-mock-server`), and `DecisionEngine` for Auto-Delegate routing, recommendation refinement, validated/clamped mid-level decisions, and deterministic + Decision Model command safety review.
  - `sf-dictation`: Local-first dictation state machine (`Idle -> Recording -> Transcribing -> Cleaning -> Injecting -> Idle`) with push-to-talk, hands-free latch, Esc cancel, Command Mode, 300 ms 16 kHz `PreRollBuffer`, energy/VAD hallucination guard, pluggable `SttEngine`, and UTF-8-safe two-pass cleanup (Pass A deterministic rules with style-aware Verbatim preservation and spoken self-corrections like `scratch that` / `actually, make it <X>` + Pass B LLM polish with style/app overrides and guardrails).
  - `sf-mock-server`: Local HTTP server providing `/v1/models`, `/v1/chat/completions` (standard JSON and SSE streaming with `reasoning_effort` echo), `/api/decision/route` (Auto-Delegate model & effort routing), `/mock-downloads/{file}` (HTTP `Range` support), `/api/routines` (CRUD + Run Now + safety verification), and local UI bridge endpoints (`/api/hardware`, `/api/catalog`, `/api/recommend`, `/api/dictation/cleanup`, `/api/mcp/plugins`, `/api/workspace/rules`, `/api/subagents/plan`, `/api/subagents/run`, `/api/skills`, `/api/skills/{id}`, `/api/skills/expand`, `/api/sessions/branches/resolve`, `/api/context/budget`, `/api/context/compact`, `/api/commands/review`, `/api/commands/run`, `/api/sessions/{session_id}/queue*`, `/api/usage`, `/api/usage/record`, `/api/usage/budget`, `/api/usage/export.csv`, `/api/transcripts/search`, `/api/transcripts/export`).
- **Desktop GUI (`apps/desktop`)**:
  - Tauri v2 + React + TypeScript desktop app with Super Forge's calm, low-glare slate-black dark theme (`#0e0f12` / `#15171c` / `#1a1d24` + softened `#e6e8ee` text, Light Mode inside Settings) and bundled offline 16-bit Silkscreen `SUPER FORGE` pixel header.
  - **Claude-ergonomic left sidebar** (collapsible): top collapse + Chat/Code segmented mode switch, `+ New`, navigation items (`Search`, `Projects`, `Artifacts`, `Scheduled`, `Skills`, `Plugins`), collapsible `Pinned` + `Recents` sections, and a bottom-left **gear icon** button for Settings (still reachable when collapsed).
  - **Focused home & split workspace**: centered 16-bit `SUPER FORGE` header, rounded composer with `+` `@file` context attach, Mic & Live icon buttons, Stop-streaming `AbortController` support, below-composer `Project or folder` selector + inline **Model Switcher** + 4-level **Reasoning Effort** selector (`Auto`, `Low`, `Medium`, `High`, `Extra High`), in-header project scope pill & `Chat ↔ Code` toggle, `Recent artifacts` preview card strip, `localStorage` workspace persistence, right-hand `Artifact Canvas` split pane (with inline hunk diff review), **Parallel Sub-Agents** drawer with per-agent token accounting & safety isolation, live project/thread activity badges in the sidebar and Projects view, and dedicated **Scheduled Routines** view.
  - **Unified Gear-Icon Settings Modal**: tabbed interface for **Models** (4-slot default models + hardware-aware Hugging Face catalog & recommender), **Appearance** (Dark / Light mode), **Rules & Memory** (`SUPERFORGE.md`), **MCP Plugins** (one-click toggles), and **Dictation** (hotkeys, Pass B style, HUD preview).
- **CI Pipeline (`.github/workflows/ci.yml`)**:
  - `rust-workspace`: `cargo test --workspace` + `cargo clippy --workspace --all-targets -- -D warnings`.
  - `desktop-e2e`: builds `sf-mock-server`, builds `apps/desktop`, and runs headless Playwright E2E tests.
  - `tauri-linux-check`: installs Linux Tauri v2 system libraries and runs `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml`.

## Current Shipped & Verified Status (v0.1)

- [x] Rust Cargo workspace (`sf-core`, `sf-models`, `sf-decision`, `sf-dictation`, `sf-mock-server`)
- [x] Local runtime adapters (`LocalRuntimeManager` for Ollama & `llama.cpp`) and SSE streaming chat with `AbortController` cancel & EOF flush
- [x] Local **Scheduled Routines** engine (inspired by Claude Routines & Codex Automations) with Decision Model safety review, run history, and Artifact Canvas report generation
- [x] End-to-end **4-Level Reasoning Effort Control** (`Auto`, `Low`, `Medium`, `High`, `Extra High`) with `DecisionEngine` complexity routing, `/v1/chat/completions` & `/api/decision/route` support, Tauri command bridge, and per-reply effort telemetry
- [x] End-to-end **Inline Artifact Diff Review & Per-Hunk Accept/Reject** (`sf-core::diff` LCS hunk diff engine, `/api/diff/compute` & `/api/diff/apply` endpoints, Tauri IPC commands `compute_artifact_diff` / `apply_artifact_diff_hunks`, and `ArtifactCanvas` View / Edit / Review Diff modes with one-click Suggest Polish, per-hunk Accept/Reject toggles, Accept All / Reject All, and selective apply)
- [x] **Sidebar Visual Hierarchy & Zero-Extra-Click Quick-Filter** (color-coded project/plan/branch/artifact/chat dots, message-count metadata pills, and inline sidebar quick-filter with clear button & empty state)
- [x] **Resumable Downloader 416 Recovery** (`sf-models::downloader` validates `Content-Range` on HTTP 416 and 206 responses and discards stale/oversized `.part` files to restart cleanly from byte 0)
- [x] End-to-end **Read-Only Plan Mode & Interactive Plan-to-Execute Workflow** (inline `Plan` footer toggle, `/plan` slash command, Auto->High effort floor, structured `ExecutionPlan` parser in `sf-core`, interactive checklist Plan Card with Scope & Guardrails, Artifact export, and one-click **Approve & Execute Plan**) + keyboard-first full-history **Command Palette** (`Ctrl/Cmd+K`, `↑/↓/Enter/Esc`, message-body search)
- [x] End-to-end **Interactive Checkpoint & Rewind Timeline** (auto-checkpoints before every prompt + manual checkpoints, selectable restore scope `Conversation + Artifact` vs `Conversation only`, transparent external-scope disclosure, and clean later-checkpoint pruning) across `sf-core`, `sf-mock-server`, `src-tauri`, and the desktop `RewindDrawer`
- [x] Live **Context Window Budget Pill** (`{used} / {window} · {pct}% ctx`, color-coded healthy/warning/critical dot, startup Rules & Memory segment; opens Context & Compaction on click) + session-scoped project sync preserving reasoning effort and persistent mode
- [x] End-to-end **On-Demand Context Compaction (`/compact`)** (`sf-core::context` budget + deterministic UTF-8-safe compaction, `/api/context/budget` & `/api/context/compact`, Tauri IPC `compute_context_budget` / `compact_conversation_context`, `ContextCompactDrawer` with token breakdown, persisted 50% / 75% / 90% / Off warning threshold, keep-recent selector, focus instruction, preview with exact tokens saved, apply, and one-click **Restore Pre-Compaction Snapshot**)
- [x] Context meter bugfix: the header pill now reports only the active chat's budget (startup Rules & Memory + active branch turns) instead of app-wide cumulative completion usage
- [x] End-to-end **Codex-style Persistent Mode** (`∞ Persistent` inline footer toggle + `/persistent` slash command) across `sf-core`, `sf-decision`, `sf-mock-server`, `src-tauri`, and desktop UI — strictly doubling `max_tokens` (2x) across all effort tiers with multi-stage continuation directives and reply telemetry
- [x] Tauri v2 + React/Vite/TypeScript desktop GUI with Claude-ergonomic layout, original slate-black Super Forge design, 16-bit Silkscreen header, gear Settings icon, Recent Artifacts strip, and `localStorage` persistence
- [x] Native Linux Tauri v2 release desktop binary (`apps/desktop/src-tauri/target/release/super-forge-desktop`) with embedded frontend & Silkscreen font assets + release workspace binary (`target/release/sf-mock-server`)
- [x] Pre-v0.1 closed-source harness research (`docs/pre-v0.1-research.md`)
- [x] GitHub Actions CI workflow (`.github/workflows/ci.yml`)
- [x] End-to-end **Custom Skills & Slash Commands** (`sf-core::skills` registry & `$ARGUMENTS` expansion, `/api/skills` CRUD & `/api/skills/expand`, Tauri IPC commands `list_default_skills` / `expand_skill_command`, `SkillsView` library, inline `/` composer autocomplete, and per-message `Skill /command` pills)
- [x] Per-session **Chat vs. Code Runtime Badges** across `ChatSidebar` and the active chat header + `sf-dictation` Pass A punctuation/quote/paren preservation and repeat-collapse terminal-punctuation fix
- [x] End-to-end **Interactive Conversation Branching & Fork Switcher** (per-message `⑂ Fork` action, inline `‹ i / N ›` sibling branch switcher at fork points, subtle active-branch header indicator, and model requests carrying only the active branch's strict ancestor path)
- [x] **Rules & Memory Local Export & Temporary Chat** (one-click **Export Markdown** / **Export JSON** of `SUPERFORGE.md` in Settings → Rules & Memory, plus a **Temporary (No-Memory) Chat** toggle that skips rules & memory injection and is never saved locally) and workspace rules & memory injection into normal chat requests
- [x] **Multi-turn context bugfix**: chat completion requests previously contained only the latest prompt; they now include prior turns of the active branch
- [x] End-to-end **Multi-Model Side-by-Side Comparison** (`sf-core::compare`, mock server `POST /api/compare`, Tauri `compare_models`, `ModelCompareDrawer` with 2–4 model selection, per-candidate latency / token / tok/s telemetry, **Fastest** / **Most Detailed** badges, and **Adopt into chat** into the active branch; open via chat header, home screen, Command Palette, or `/compare`)
- [x] **Rules & Memory export size estimates**: exact UTF-8 size shown on the **Export Markdown** / **Export JSON** buttons plus `SUPERFORGE.md` line, word, and byte counts
- [x] **Per-turn telemetry pill** on assistant messages showing response latency and estimated completion tokens (e.g. `420 ms · ~38 tok`)
- [x] Dictation bugfixes: `VadGuard::has_speech` no longer panics on `frame_size == 0`, rejects empty audio, and sub-frame clicks no longer bypass `min_active_frames`; cancelling dictation (Esc) while Pass A cleanup is in flight no longer injects stale text
- [x] End-to-end **Sandboxed Command Runner & Decision-Model Safety Gate** (`sf-decision` structured risk levels `Safe` / `NeedsConfirmation` / `Blocked`, risk categories, `Confirm All` default vs `Auto-Review` policy, and sandboxed runner; `sf-mock-server` `POST /api/commands/review` & `POST /api/commands/run`; Tauri IPC `review_command` & `run_sandboxed_command`; `CommandTerminalDrawer` with policy toggle, Approve & Run / Deny controls, hard-block enforcement, and inspectable Command Audit Log; accessible via chat header `Terminal`, Command Palette, and `/run <cmd>`)
- [x] **Composer slash-command keyboard navigation**: `ArrowDown` / `ArrowUp` selection, `Tab` / `Enter` completion, and `Escape` dismiss in the `/` slash popover
- [x] **Command & routine safety bugfixes**: fixed false-positive pipe-to-shell blocking on harmless commands like `git log | sha256sum` / `ls | shuf`, closed bypasses on `| /bin/sh` / `| env bash` / `| zsh`, and guarded read-only `SAFE_PREFIXES` against write/exec flags such as `git diff --output=...`
- [x] End-to-end **Follow-Up Prompt Queue** (`sf-core::queue` FIFO `PromptQueue` with capacity/validation, edit, reorder, `pop_latest` recall, `take_item` Send Now, and pause/resume; `sf-mock-server` `/api/sessions/{session_id}/queue*`; Tauri v2 IPC commands; `Composer` tray with Enter-to-queue while streaming, `+ Queue` button, `ArrowUp` recall, `/queue` slash command, and automatic FIFO draining on stream completion)
- [x] **Portable `AGENTS.md` export** in Settings → Rules & Memory alongside `SUPERFORGE.md` and JSON exports, with exact UTF-8 byte-size estimate
- [x] **Streaming abort race bugfix**: scoped `handleSubmit`'s `finally` cleanup inside `streamAbortRef.current === abortController`, removed duplicate `setStreamingSessionId(null)`, and guarded dispatch with `streamAbortRef.current !== null` so an aborted stream cannot clobber a newer active stream
- [x] End-to-end **Transparent Usage, Token & Cost Ledger** (`sf-core::usage` per-model local/cloud pricing, local $0 savings vs cloud, daily budget alerts `Healthy` / `Warning` / `Exceeded`, and CSV/JSON export; `sf-mock-server` `/api/usage*`; Tauri v2 IPC commands; `UsageLedgerDrawer`, live header usage pill, Command Palette, and `/usage` slash command)
- [x] **Artifact Canvas quick-action shortcuts** (`Add Comments`, `Simplify`, `Harden` opening directly into the inline hunk diff reviewer), line/character count metadata, and stale diff-notice clearing on artifact switch
- [x] **Streaming persistence & branch-head hydration bugfix**: `sanitizeMessagesForStorage` strips empty streaming placeholders while walking `activeHeadId` back along the active branch's `parentId` chain (preventing reload from jumping onto a sibling branch) and clears stale `streaming` flags so message actions are never locked out after reload
- [x] End-to-end **Transcript Search & Export** (`sf-core::transcript`; `sf-mock-server` `/api/transcripts/search` and `/api/transcripts/export`; Tauri v2 IPC `search_chat_transcripts` / `export_chat_transcript`; `TranscriptDrawer` with cross-chat find, highlighted snippets, All chats / This chat scope, case-sensitive and inactive-branch toggles, match navigation, jump-to-message with branch switching and highlight, and Markdown/JSON export with live preview, exact byte size, Download, and Copy; opened via `/find [text]`, `/export`, `Ctrl/Cmd+Shift+F`, or Command Palette)
- [x] **Command Palette match snippets**: chats matched only through older message text preview the matching passage instead of the latest message
- [x] **Plan Mode persistence bugfix**: Read-Only Plan Mode is now written to `localStorage`, so it survives reload
- [x] End-to-end **Inspectable Agent Memory Manager** (`/memory`, `Ctrl/Cmd+Shift+M`, header pill, Command Palette): `sf-core::memory` (`MemoryStore`, `MemoryContextBlock`, `MemoryExport`), `sf-mock-server` `/api/memory*` endpoints, Tauri v2 IPC `build_memory_context` / `export_memories_markdown`, and `MemoryDrawer` with search/scope/kind filters, pin/enable/delete, live injected context preview (automatically suppressed in Temporary chats), and `MEMORY.md` export with exact UTF-8 byte counts
- [x] **Dictation Pass A self-corrections, HUD style badge & live tester**: deterministic spoken self-corrections (`"scratch that"`, `"never mind"`, `"actually, make it <X>"`, `"no wait, <X>"`, `"wait no, <X>"`), style badge in `DictationHud`, and live Pass A cleanup tester in Settings -> Dictation
- [x] **Dictation Verbatim & persistence bugfix**: `dictationStyle` now persists across reloads in `localStorage`, and Verbatim style preserves raw text without Pass A filler/repeat/command stripping
- [x] **Cross-Model Second-Opinion & Adversarial Review (`/critique`)**: independent second-model audit in Standard (bugs, security, edge cases) or Adversarial (challenge design, verification, bounds) mode with severity-tagged findings, same-model warnings, Usage Ledger accounting, Markdown copy/insert, and one-click `2nd Opinion` from `ArtifactCanvas`
- [x] **Parallel Sub-Agents worktree scope & Copy Synthesis**: per-task isolated worktree scope badges (`read-only snapshot` vs `isolated branch`) across planned tasks, result cards, and synthesis Markdown, plus one-click Copy Synthesis
- [x] **Background streaming deletion bugfix**: deleting a non-active chat that is still streaming now aborts its SSE stream immediately and avoids state-updater side effects
- [x] **Deterministic Lifecycle Hooks & Fail-Closed Guardrail Studio (`/hooks`)**: declarative lifecycle rules (`PreCommand`, `PostCommand`, `PreSend`, `OnArtifact`, `OnStop`) defaulting to `fail_closed` with live security auditing (`FAIL_OPEN_GUARD`, `OVERLY_BROAD_DENY`, `UNSAFE_HOOK_SINK`), dry-run simulator, portable `hooks.json` export, and live `PreCommand` enforcement in the sandboxed command runner
- [x] **600-Token Session Handoff Pack (`/compact`)**: structured, token-budgeted Markdown handoff generator (Goal & Constraints, Confirmed Decisions, Artifacts & Files, Latest State & Next Step) with token-savings badge and one-click Copy Handoff
- [x] **`/clear` compaction-snapshot bugfix**: clearing a chat now purges any pre-compaction snapshot so deleted messages cannot be resurrected via `/compact`
- [x] **Local Knowledge Base & Cited RAG Studio (`/rag`)**: local-first document indexing with deterministic sliding-window chunking, BM25 lexical retrieval, clickable `[doc-id#cN]` passage citations, Global/Project scoping, per-document enable/disable toggles, portable JSON/Markdown export, and token-budgeted grounded context injection (automatically suppressed in Temporary chats)
- [x] **Persisted & Filterable MCP Plugins Control Center**: fixed MCP plugin toggle state loss across reloads by syncing toggles to stateful backend (`POST /api/mcp/plugins/{id}/toggle` + Tauri IPC) and `localStorage`, and upgraded `PluginsView` with live enabled count, transport/status filter pills, and capability badges
- [x] End-to-end **Workspace @ Context Picker with Token Budgets**: typing `@` in the composer (or using the `+` attach menu) opens a fuzzy picker over the local workspace index (files and folders) with per-entry token estimates; selected mentions are resolved into a `<workspace_context>` block with the real file contents, capped by a per-turn token budget (400 / 1,200 / 4,000). Oversized files are truncated on a line boundary and labelled, files beyond the budget are reported as omitted, unknown paths are reported as not found, and a **Path only** mode attaches just the path. A post-send receipt lists each attachment's status. Backed by `sf-core::workspace_context` (`WorkspaceIndex::search` / `resolve`), `sf-mock-server` `GET /api/workspace/files` and `POST /api/workspace/context/resolve`, and Tauri v2 IPC `search_workspace_files` / `resolve_workspace_context`
- [x] **+ Attach menu tweak**: the static four-file list is now a searchable workspace list with token estimates, an Inline contents / Path only toggle, and a token-budget selector; attached chips show token estimates
- [x] **Dictation Pass A lexical-phrase bugfix**: spoken punctuation/layout commands (`period`, `comma`, `question mark`, `exclamation point`, `new line`, `new paragraph`) no longer overwrite ordinary uses such as "the grace period" or "a new line of products", and a meaningful sentence-initial "like" is preserved while comma-delimited filler "like," is still removed
- [x] **@ context budget bugfix**: `WorkspaceIndex::resolve` counted only file bodies against the token budget and ignored section headers, code fences, the `<workspace_context>` wrapper, and omitted/not-found notes, so the emitted block exceeded the chosen budget (e.g. a 40-token budget produced a 70-token block). The budget now caps the whole rendered block, truncating to the largest body that fits. Also fixed the fallback context marker that rendered as `$[Context: …$]` instead of `[Context: …]`
- [x] **Usage Ledger tweak — By Workflow breakdown**: the ledger now groups recorded usage by workflow (Chat, Compare & Cross-Model Review, Sub-Agents, Scheduled Routines, Deep Research) with calls, tokens, share of tokens, local $0 vs cloud calls, and cost per workflow, so the shared usage allowance is visible per workflow
- [x] End-to-end **Local-First Deep Research Studio (`/research`, `/research <topic>`)**: `sf-core::research` builds an editable 4-step plan (`plan_research`) and runs enabled steps over local workspace file chunks, Knowledge Base chunks, Agent Memory, and active-session messages with BM25 scoring, deduplicated `[R1]`, `[R2]`, … citations, and a Markdown report (Executive Summary, Findings by Step, Sources & Citations). Backend: `POST /api/research/plan` and `POST /api/research/run` (records `deep_research` usage) plus Tauri v2 IPC `plan_deep_research` / `run_deep_research`. UI: 3-phase drawer (topic & source checkboxes → editable plan with step toggle/edit/remove/+ Add Step → cited report with stats, clickable citation pills that highlight the source card, Open in Artifact Canvas, Copy Markdown, Download .md). Temporary chats exclude Knowledge Base and Agent Memory
- [x] Automated Rust test suite: **175 passing** (`RUSTFLAGS="-D warnings" cargo test --workspace`)
- [x] Headless Playwright E2E UI test suite: **59 passing** (`npm run test:e2e` against `sf-mock-server`)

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
