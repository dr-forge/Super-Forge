# Super Forge Weekly Harness & Community Scan Notes

## 2026-12-28

### Findings (Dec 14–28, 2026)

- **OpenAI Codex CLI & ChatGPT**
  - **Codex CLI v0.178.0 (Dec 15), v0.179.0 (Dec 17), v0.180.0 (Dec 23):** Added a conversation-only focus shortcut (`Ctrl+X o`) that hides both sidebars without losing your draft, Vim motions in transcript select, monthly spending warnings at 70% and 85% in `/status`, Persistent mode via `/goal` and `/persistent`, auto approval review by default for workspace-write sessions, separate approval for unsandboxed retries, symlink-safe read-only sandbox checks, live progress for long-running MCP tasks, and a fix so `/export` does not drop messages when history is only partially loaded.
    - Sources: https://releases.sh/openai/openai-codex-changelog , https://usefulai.com/tools/codex/updates
  - **ChatGPT:** Unified questions, file creation, and web actions in one conversation, starting on Instant and escalating to higher reasoning for harder tasks; shared usage allowance across ChatGPT and Codex on Plus, Pro, and Business plans.
    - Source: https://releases.sh/openai/openai-codex-changelog

- **Anthropic Claude (Desktop, Cowork, Design, Code)**
  - **Claude Desktop v20.3155.0 / .1 (Dec 24) & v20.3155.2 (Dec 28):** Removed the separate Claude Design window so Design links open in the main window or browser; preserved unsent image messages with a Retry option if the app closes before reading them; fixed Ubuntu 26.04 confirmation-dialog crashes and built-in browser freezes.
    - Source: https://claude.com/docs/cowork/changelog
  - **Claude Code v2.1.358 (Dec 24):** Improved Windows Git Bash auto-mode `rm` checks; defaulted to Sonnet 5.6 and Opus 5.6 (1M context). A Dec 27 cloud outage froze some Claude Code web and Cowork sessions and risked corrupting cloud-session files — a practical reminder of why local-first storage matters.
    - Sources: https://lidnight.app/en/intel/coding/ , https://news.promptgoblins.ai/releases/claude-code

- **OpenCode**
  - **v2.6.0–v2.6.7 (Dec 17–22):** Moved from Electron to a native desktop/web shell ("Rune") for lower memory and smaller installers (v2.6.0); brought back a consolidated Home view and toggleable Sessions sidebar vs. top tabs (v2.6.3–v2.6.4); added isolated GUI plugins for remote servers (v2.6.6) and Persistent mode on Responses API models (v2.6.7).
    - Source: https://data.openchamber.dev/news/agents/opencode/

- **Google Antigravity**
  - **v2.42.0 (Dec 17), v2.43.0 (Dec 22), v2.43.1 (Dec 24):** Added sectioned settings, an enhanced file viewer (CSV/TSV tables, offline HTML/SVG previews, file tree filter), custom theme plugins (`/theme`), workspace trust rollout, read-only MCP tool auto-approval in Auto mode, and Gemini Helium with four thinking levels (Low, Medium, High, Extra).
    - Sources: https://antigravity.google/docs/changelog/ , https://x.com/NickVanderDev/status/2136884754117267678

- **Local Model Runtimes & Open-Source Peers**
  - **Ollama v0.40.24–v0.40.26 (Dec 17–24):** Added a native agent runtime, `ollama run -x` JSON chat save/load, per-item buffered streaming for Responses API text/reasoning, blank tool-call argument tolerance, headless Linux signin fix, and support for NemoChonk (Mistral 5), `muse-glimmer-1.5`, Ai2 `MolmoWeb2` (2B–27B), and `pplx-decider` (27B).
    - Sources: https://releases.sh/ollama/ollama , https://rwatcher.yadoc.fr/components/3efe10e0-9fd5-436f-a6f5-361b8dec5119/f432876b-f997-401f-a629-be5fdd6ae677
  - **LM Studio 0.4.32 & Bionic 1.2.9 (Dec 24):** Added upstream NemoChonk tool-use template recognition, automatic reconnect on stalled Hugging Face downloads, upstream engine version labels, and a Linux Wayland hidden-window fix.
    - Sources: https://lmstudio.ai/changelog/lmstudio , https://lmstudio.ai/changelog/bionic-v1.2.9
  - **llama.cpp (b13747–b13759, Dec 28):** Ongoing pre-releases including PLaMo 2 BF16/F32 quantization fixes; Hugging Face also published a Windows 11 `llama.cpp` desktop app.
    - Sources: https://newreleases.io/project/github/ggml-org/llama.cpp/release/b13752 , https://www.bigdata-insider.de/hugging-face-llama-windows-11-app-llama-cpp-a-d81f9b763cccb41b79b86c5872f6b34b/
  - **Open WebUI v0.14.2–v0.14.3 (Dec 18):** Broad SQLite/PostgreSQL performance work across chats, folders, usage stats, skills, and memory (v0.14.2), followed by urgent security fixes (v0.14.3).
    - Sources: https://freedom.tech/project/open-webui/ , https://newreleases.io/project/github/open-webui/open-webui/release/v0.14.3
  - **Open-Source Coding Agents:** Goose v1.64.0 (Dec 17) passes both tool result and error to `PostToolUse` hooks and unified its provider list on `models.dev`. Other active December releases include Cline v4.1.30 (Dec 16), Zed v1.33.0 (Dec 16), and Qwen Code v0.33.1 (Dec 28).
    - Sources: https://www.gradually.ai/changelogs/goose/ , https://lidnight.app/en/intel/coding/ , https://ainnect.com/agents/
  - **Jan:** Active open-source offline desktop chat app (`janhq/jan`, 46.9k stars, written in Rust); no mid-to-late December release noted (last push Nov 23, 2026).

---

### Implemented This Week

- **Conversation-Only Focus Mode (`/focus`, `Ctrl+Shift+O`, Command Palette, and header toggle):** Inspired by Codex CLI v0.179.0's conversation-only shortcut and OpenCode v2.6.4's uncluttered session view. Hides the left sidebar and right Artifact Canvas without clearing your draft or closing your open artifact, and restores both when you exit Focus Mode.

---

### Remaining Ideas

#### UI
- **Enhanced Artifact & File Viewer:** Add clean CSV/TSV table rendering and safe offline SVG/HTML preview inside the Artifact Canvas (inspired by Antigravity v2.43.0).
- **Consolidated Home Activity View:** Show recent sessions grouped by day and project on the Home view, similar to OpenCode v2.6.3.
- **Unsent Message Retry on Restart:** Persist any in-flight or unsent draft/attachment locally so quitting mid-turn never drops user input (inspired by Claude Desktop v20.3155.1).

#### Features
- **Richer `PostToolUse` Hook Payloads:** Pass both tool output and error details into Super Forge's lifecycle hooks (inspired by Goose v1.64.0).
- **Unsandboxed Retry Confirmation & Symlink-Safe Read-Only Checks:** Require a separate approval step if a sandboxed command is retried without restrictions, and verify symlink targets against workspace read-only rules (inspired by Codex CLI v0.179.0).
- **Step-Up Budget Warnings (70% / 85%):** Add clear two-stage budget warnings in the Usage Ledger before hitting 100% of a daily or workflow cap (inspired by Codex CLI v0.178.0).
- **Read-Only MCP Auto-Approval:** Allow users to opt in to auto-approving read-only MCP tool calls while keeping write tools gated (inspired by Antigravity v2.43.0).

#### Model runtime compatibility
- **Ollama Responses API & Blank Tool Arguments:** Tolerate blank tool-call arguments and handle per-item buffered text/reasoning streams from Ollama v0.40.26+.
- **Resilient Hugging Face Downloads:** Add automatic reconnect/backoff on stalled HTTP streams in `sf-models`'s resumable downloader before wiring the UI download button (inspired by LM Studio 0.4.32).
- **Show Upstream Engine Versions:** Display detected Ollama and `llama.cpp` version strings in Settings -> Models so users can spot compatibility gaps (inspired by LM Studio Bionic 1.2.9).

#### Curated Hugging Face model catalog
- **Evaluate December 2026 Trending Local Models for `crates/sf-models/src/catalog.rs`:**
  - **Chat (MoE / high-quality):** `unsloth/Qwen4-35B-A3B-GGUF` (35B MoE, 3B active; 47.6M downloads), `unsloth/Muse-Glimmer-1.5-30B-GGUF` (4M downloads), `nvidia/Nemotron-Labs-Cascade-3-30B-A3B`.
  - **Fast / Decision slot:** `nvidia/NVIDIA-Nemotron-Labs-Dory2.0-4B-GGUF` (4B, fast local option), `gemma-4-e4b` GGUF, and Ollama's `pplx-decider` (27B router model for higher-RAM machines).
  - **Local Audio (STT / TTS):** Evaluate `TelegramMessenger/TinyASR` (local speech recognition) and `neuphonic/neutts-mini-1` (local TTS) alongside Parakeet and Kokoro.
  - Source: https://trendoday.com/hugging-face/models
