# Super Forge Pre-v0.1 Closed-Source Harness Research

*Compiled: December 18, 2026 — Evidence-backed audit of what developers and users genuinely like and dislike across Claude (Chat, Desktop, Code, Cowork, Design), ChatGPT / OpenAI Codex (App & CLI), and Google Gemini / Antigravity.*

---

## 1. What Users Genuinely Like

1. **Calm, low-glare dark ergonomics & uncluttered hierarchy (Claude Desktop / Claude Chat)**
   - Engineers spending 8–12+ hours/day in an AI desktop app strongly prefer softened off-white typography on layered dark charcoal surfaces rather than glaring pure-white-on-gray contrast, paired with clear markdown hierarchy and a collapsible left sidebar organizing **Pinned** and **Recents** chats, **Projects**, **Search**, and a **Chat/Code** toggle.
   - Source: [GitHub Issue #104695 — anthropics/claude-code](https://github.com/anthropics/claude-code/issues/104695)
2. **Side-by-side interactive Artifacts & Recent Artifacts home strip (Claude Artifacts & Claude Design)**
   - Users value having generated code, interactive previews, documents, and annotated diffs open cleanly beside the conversation — with a quick "Recent artifacts" strip right under the home composer so reusable outputs don't get buried in chat history.
   - Sources: [Claude Help Center — What are artifacts?](https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them), [Claude Design](https://claude.com/product/design)
3. **First-class Scheduled Routines & Background Automations (Claude Desktop Routines & OpenAI Codex Automations)**
   - Giving scheduled/triggered agents a dedicated **Scheduled** home (prompt + workspace/repo + schedule/trigger + run history) was highlighted as "the single most under-appreciated part" of Claude Code Desktop's 2026 redesign, and parallel automations/worktrees are the standout feature of the OpenAI Codex app.
   - Sources: [Nimbalyst — Claude Code Desktop after the redesign](https://nimbalyst.com/blog/claude-code-desktop-after-the-redesign/), [VentureBeat — Anthropic's redesigned Claude Code desktop app and Routines](https://venturebeat.com/orchestration/we-tested-anthropics-redesigned-claude-code-desktop-app-and-routines-heres-what-enterprises-should-know), [Awesome Agents — OpenAI Codex App Review](https://awesomeagents.ai/reviews/review-openai-codex-app/)
4. **Multi-model flexibility in one workspace (Google Antigravity)**
   - Developers appreciate routing tasks across different models (e.g., fast local/cheap models for quick edits, stronger reasoning models for hard architecture) without switching apps.
   - Sources: [Antigravity vs Codex (Enjoy Agentic Industries)](https://enjoy.dev/blog/antigravity-vs-codex/), [Google Workspace Blog — Antigravity](https://workspace.google.com/blog/product-announcements/google-antigravity-and-new-ai-discovery-hub-come-to-google-workspace)

---

## 2. What Users Genuinely Dislike (Pain Points Super Forge Solves)

1. **Glaring dark-mode contrast regressions & cramped UI templates**
   - Claude Desktop's `fizzy_lake` redesign drew intense backlash for overshooting contrast into glare (14.3:1 harsh white text), weakening markdown bold/table styling, and feeling like a cramped generic gray template. OpenAI's Codex Desktop app drew similar criticism for cramped layout and weak typographic hierarchy.
   - Sources: [GitHub Issue #104695](https://github.com/anthropics/claude-code/issues/104695), [Prommer — OpenAI Codex Desktop App Review](https://prommer.net/en/tech/guides/codex-desktop-app-review/)
   - **Super Forge response**: Keep our original layered slate-black dark theme (`#0e0f12` / `#15171c` / `#1a1d24`) with softened off-white text (`#e6e8ee`, avoiding harsh pure white glare), crisp 16-bit Silkscreen `SUPER FORGE` header, Light Mode inside Settings, and Claude's clean spatial ergonomics (collapsible sidebar, gear Settings icon, uncluttered composer, below-composer project/model bar, Recent Artifacts cards).
2. **Cloud-only Routines & aggressive subscription usage walls**
   - Claude Routines run only on Anthropic's cloud infrastructure; Codex Plus users cite hitting 30–150 message caps mid-session as their #1 complaint.
   - Sources: [Nimbalyst](https://nimbalyst.com/blog/claude-code-desktop-after-the-redesign/), [Awesome Agents](https://awesomeagents.ai/reviews/review-openai-codex-app/)
   - **Super Forge response**: Run Scheduled Routines 100% locally against local runtimes (`llama.cpp`, Ollama) or user-chosen APIs with zero platform rate caps.
3. **Inconsistent, noisy command approval prompts**
   - Codex users report approval prompts firing inconsistently — approving a command once still re-prompts later in the same session.
   - Source: [Hashnode — Codex: A Developer's Honest Guide](https://glorypraise.hashnode.dev/codex-a-developer-s-honest-guide-to-openai-s-coding-agent)
   - **Super Forge response**: Deterministic fast-path allowlist/denylist + Decision Model safety review (`sf-decision`) that records explicit, auditable verdicts on every routine run.

---

## 3. Selected Flagship Feature for Pre-v0.1 Sprint

**Local Scheduled Routines & Decision-Guarded Run History** (inspired by **Claude Desktop / Claude Code Routines** and **OpenAI Codex Automations**):
- Lives cleanly under the **Scheduled** nav item in the left sidebar — zero clutter on the home screen.
- Lets users create, toggle (active/paused), delete, and **Run Now** autonomous local routines scoped to a Project/workspace, cadence (`Manual`, `Hourly`, `Daily`, `Weekly`, `On Repo Change`), and model slot (`Auto-Delegate` or explicit model).
- Every run passes through `sf-decision`'s deterministic + Decision Model safety review, logs a structured `RoutineRun` audit record (status, routed model, safety verdict, duration, summary), and optionally outputs a live **Artifact** that opens directly in the Artifact Canvas and appears in Recent Artifacts.