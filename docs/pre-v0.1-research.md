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

---

## 4. Hourly Pass Research Updates — Dec 18, 2026 (3:00 PM PST)

1. **Adjustable Reasoning Effort Levels (Google Antigravity, Dec 18, 2026)**
   - Antigravity's Gemini Helium rollout introduced four thinking levels (`Low`, `Medium`, `High`, `Extra High`) so developers can trade off latency/token cost against deep repository-wide reasoning without switching models.
   - Source: [Gemini Helium in Google Antigravity](https://antigravity.google/blog/gemini-helium-in-google-antigravity/)
   - **Super Forge response**: Shipped end-to-end 4-level `ReasoningEffort` (`low`, `medium`, `high`, `extra_high`) plus `Auto` effort routing across `sf-core`, `sf-decision`, `sf-mock-server`, Tauri, and the desktop Composer effort pill selector.

2. **Unified Chat-to-Tools Escalation without Mode Fragmentation (Claude AI / r/ClaudeAI, Oct 2026)**
   - After Cowork was merged into main Chat, the majority of users preferred starting a lightweight conversation and escalating seamlessly to tools/code without switching into a separate mode, while power users emphasized keeping project-scoped workspaces intact.
   - Source: [r/ClaudeAI — Is anyone here mourning the loss of "Cowork"](https://www.reddit.com/r/ClaudeAI/comments/1xk5s7w/is_anyone_here_mourning_the_loss_of_cowork/)
   - **Super Forge response**: Refined the active chat header to keep the active project workspace pill visible and let users toggle `Chat ↔ Code` in place without leaving the conversation or losing project scope, while syncing below-composer project changes to the active session.

3. **Preserving Everyday Desktop Ergonomics & Transparent Usage (ChatGPT Desktop / ZDNET, Jul 2026)**
   - Users pushed back when ChatGPT Desktop stripped everyday desktop conveniences while merging Codex/Work and sharing opaque usage limits across modes.
   - Source: [ZDNET — I loved ChatGPT Desktop until OpenAI gutted it to make room for Codex and Work](https://www.zdnet.com/article/openai-gutted-chatgpt-desktop-app-for-codex-work)
   - **Super Forge response**: Preserved the calm low-glare desktop ergonomics, bottom-left gear Settings icon, and per-reply transparent telemetry (model used, routed reasoning effort tier, and visible token counter).

## Persistent Mode Research (OpenAI Codex, Dec 2026)

1. **OpenAI Codex Persistent Mode (`∞` / `/persistent` / `/goal`)**
   - Released by OpenAI on December 11, 2026 alongside GPT-6.3 Astra, Persistent Mode lets Codex keep working toward a user's goal over extended multi-stage execution without waiting for another prompt: it self-checks results, iterates on failures, verifies changes, closes open loops, and can rest between checks while awaiting new input.
   - Activated via an infinity (`∞`) toggle next to the reasoning control in the desktop app, `/persistent` or `/goal` in Codex CLI, or `model_reasoning_effort=persistent` in `codex exec`. Internally, Codex injects a developer instruction block (`persistent_mode.md`) directing the model to verify completed work and pursue follow-ups rather than stopping at a first partial pass, paired with a long-running execution budget.
   - Sources:
     - [ChatGPT Learn — Long-running work (Use Persistent mode)](https://learn.chatgpt.com/docs/long-running-work)
     - [openai/codex — `codex-rs/core/templates/persistent_mode.md`](https://github.com/openai/codex/blob/f1433fc71f2062ae3c007a03d7ff549bc582d386/codex-rs/core/templates/persistent_mode.md)
     - [Kanaries — Codex Persistent Mode: How to Turn It On With GPT-6.3 Astra, and What It Costs (Tested, Dec 13 2026)](https://docs.kanaries.net/topics/AICoding/codex-persistent-mode)
   - **Super Forge response**: Implemented local-first **Persistent Mode** across `sf-core`, `sf-decision`, `sf-mock-server`, `src-tauri`, and the desktop UI (`∞ Persistent` inline footer toggle + `/persistent` slash command), injecting the persistent-execution system directive, **strictly doubling `max_tokens` (2x)** across every reasoning effort tier, and reporting active persistent status + doubled token budget in reply telemetry.

---

## 5. Hourly Pass Research Updates — Dec 18, 2026 (5:00 PM PST)

1. **Prompt-Level Checkpointing & Transparent Rewind Scope (Claude Code `/rewind` — r/ClaudeAI & r/buildinpublic, 2026)**
   - Users love that Claude Code automatically checkpoints every prompt so they can rewind back multiple turns when an earlier assumption went off-track ("The AI's mistake wasn't its last answer, it was three answers ago"), restoring conversation, artifacts/state, or both.
   - However, users strongly criticize opaque rewind UX when it is not obvious what rewind actually restores vs. leaves untouched (specifically, external shell commands and filesystem side effects are not undone).
   - Sources:
     - [r/ClaudeAI — Claude Code's /rewind isn't an undo button. It doesn't track bash, and that's the half that bites.](https://www.reddit.com/r/ClaudeAI/comments/1u8cgpc/claude_codes_rewind_isnt_an_undo_button_it_doesnt/)
     - [r/buildinpublic — The AI's mistake wasn't its last answer, it was three answers ago.](https://www.reddit.com/r/buildinpublic/comments/1xqudvs/the_ais_mistake_wasnt_its_last_answer_it_was/)
   - **Super Forge response**: Shipped end-to-end **Interactive Checkpoint & Rewind Timeline** across `sf-core`, `sf-mock-server`, `src-tauri`, and the desktop `RewindDrawer` — auto-checkpointing before every prompt alongside manual checkpoints, letting users pick any earlier checkpoint with selectable restore scope (`Conversation + Artifact` vs `Conversation only`), pruning later checkpoints cleanly, and displaying an explicit transparent scope notice explaining that external shell commands and disk edits are not reverted.

2. **Reasoning Effort Silently Resetting on New Sessions (Claude Code Desktop — Zenn, Dec 14 2026 / GitHub #106142)**
   - Desktop users documented recurring frustration in Claude Code Desktop where reasoning effort silently drops back to `medium` when starting a new session (open GitHub issue `#106142`), forcing repeated manual re-selection.
   - Source: [Zenn — 5 frustrating behaviors in Claude Code Desktop as of Dec 2026](https://zenn.dev/mohhh_ok/articles/2026-12-claude-code-desktop-known-issues)
   - **Super Forge response**: Verified and locked in persistence of `reasoningEffort` and `persistentMode` across new chats and reloads, and fixed sidebar/palette session switching to sync the below-composer project selector to the selected session's `projectId` without resetting effort or persistent settings.

3. **Live Context Window Indicator & Mid-Task `/compact` (Claude Code — Claude Help Center, Dec 10 2026 & The New Stack)**
   - Users rely on a live context-window fullness indicator plus a `/compact` command to summarize long mid-task threads into a concise recap without losing project context or hitting quality degradation.
   - Sources:
     - [Claude Help Center — Models, usage, and limits in Claude Code](https://support.claude.com/en/articles/14552983-models-usage-and-limits-in-claude-code)
     - [The New Stack — Claude Code will now summarize your session at 400K tokens instead of 1M](https://thenewstack.io/claude-code-400k-autocompact/)
   - **Super Forge response**: Upgraded the active chat header token pill into a live context-window meter (`{tokens} tok · {pct}% ctx`) and added the `/compact` slash command & Command Palette action to condense long threads while preserving project scope, reasoning effort, and persistent mode.


## Hourly Sprint Pass 4 (Dec 18, 2026 — 6:00 PM PST)

1. **Read-Only Plan Mode & Plan-First Workflows (Claude Code Plan Mode, Codex Read-Only Planning, Antigravity Plan Artifacts)**
   - Users across XDA Developers, r/ClaudeCode, and r/ClaudeAI emphasize separating **planning** from **execution**: generating a structured, reviewable implementation plan before mutating files or running shell commands, and letting a higher-effort pass design the plan before approving execution.
   - Meanwhile, Hacker News analysis of Claude Cowork (296 comments: 146 critics vs. 109 recommenders) highlights strong user skepticism toward agents that touch files or execute actions without an explicit read-only planning boundary.
   - Sources:
     - [XDA Developers (Dec 12, 2026) — I started letting Gemini Neon plan my Claude Code projects, and the difference was hard to ignore](https://www.xda-developers.com/started-letting-gemini-neon-plan-my-claude-code-projects-difference-was-hard-to-ignore/)
     - [r/ClaudeCode — Be honest: how many of you are actually using Gemini 4 / Antigravity alongside Claude Code now?](https://www.reddit.com/r/ClaudeCode/comments/1ya9n2u/be_honest_how_many_of_you_are_actually_using/)
     - [r/ClaudeAI — Claude writes the plan, ChatGPT reviews it, and they talk through a shared MCP channel instead of my clipboard](https://www.reddit.com/r/ClaudeAI/comments/1yhryhm/claude_writes_the_plan_chatgpt_reviews_it_and/)
     - [HackerApproved (Nov 11, 2026) — Claude Cowork: what 296 Hacker News commenters say](https://hackerapproved.com/p/claude-cowork/)
   - **Super Forge response**: Shipped end-to-end **Read-Only Plan Mode & Interactive Plan-to-Execute Workflow** across `sf-core` (`plan.rs`: `ExecutionPlan`, `PlanStep`, `parse_plan_markdown`, `format_plan_execution_prompt`), `sf-decision` (`resolve_plan_mode_effort` flooring Auto effort at `High` + read-only directive injection), `sf-mock-server` (`plan_mode` on `/v1/chat/completions` & `/api/decision/route` + `POST /api/plan/parse`), `src-tauri` (`parse_execution_plan`), and the desktop UI (inline below-composer `Plan` toggle, `/plan` slash command, interactive checklist Plan Card with Scope & Guardrails, Open as Artifact, and one-click **Approve & Execute Plan**).

2. **Keyboard-First Full-History Chat Search (Claude Chat Search & Desktop UX)**
   - Users rely on fast, keyboard-driven search across previous chat history to jump directly back into prior context without scrolling sidebar lists.
   - Source: [Claude Help Center — Use Claude's chat search and memory to build on previous context](https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context)
   - **Super Forge response**: Fixed `CommandPalette` (`Ctrl/Cmd+K`) to support full keyboard navigation (`ArrowUp`, `ArrowDown`, `Enter`, `Escape`) and upgraded it to search **all** chat sessions by both title and full message body with inline excerpt previews.

## Hourly Sprint Pass 5 (Dec 18, 2026 — 7:00 PM PST)

### Inline Before/After Diff Review in Canvas/Artifact Editing
- **Source**: [The Prompt Layer (May 17, 2026) — Claude Projects vs. ChatGPT Canvas: Which AI Writing Tool Actually Delivers?](https://thepromptlayer.com/blog/claude-projects-vs-chatgpt-canvas-2026)
- **Finding**: Users praise ChatGPT Canvas's granular inline before/after suggestion UX where you can reject a specific change without losing surrounding context, while criticizing silent rewrites of untouched paragraphs.
- **Super Forge action**: Shipped end-to-end **Inline Artifact Diff Review & Per-Hunk Accept/Reject** (`sf-core::diff` LCS hunk diff engine, `/api/diff/compute` & `/api/diff/apply` endpoints, Tauri IPC commands `compute_artifact_diff` / `apply_artifact_diff_hunks`, and View / Edit / Review Diff modes with per-hunk Accept/Reject toggles in `ArtifactCanvas`).

### Sidebar Visual Hierarchy & Zero-Extra-Click Scannability
- **Source**: [r/ClaudeAI (Oct 17, 2026) — Claude Desktop’s new UI: less control, more clicks, pointless animations](https://www.reddit.com/r/ClaudeAI/comments/1x84ue1/claude_desktops_new_ui_less_control_more_clicks/)
- **Source**: [XDA Developers (Dec 16, 2026) — I gave Claude Code, Codex, and Antigravity the ugliest app I've ever built, and only one made it pretty](https://www.xda-developers.com/gave-claude-code-codex-antigravity-ugliest-app-ive-ever-built-only-one-made-it-pretty/)
- **Finding**: Users dislike sidebars that devolve into a wall of tiny identical gray labels and complain about cluttered top bars and nested menus that add clicks.
- **Super Forge action**: Refined `ChatSidebar` with distinct color-coded mode/type dots (plan, branch, artifact, project, standard chat), compact message-count metadata pills, and an inline zero-extra-click quick-filter input directly above Pinned/Recents with clear button and empty state, while preserving the Claude Desktop ergonomic layout, bottom-left gear icon Settings button, dark/light tokens, and 16-bit Silkscreen header.

---

## 9. Hourly Pass Research Updates — Dec 18, 2026 (8:00 PM PST)

1. **Always-Visible Project Activity Indicators & Uncluttered Statuses (Claude Desktop feedback on X, 2026)**
   - Users criticized Claude Desktop for only showing running-thread indicators when a project is focused ("can you put a gray indicator next to projects that currently have running threads? it only shows when focused. it's very annoying because I can't remember which project I have running work until I click through all of them") alongside unclear statuses and poorly organized nested subagents.
   - Source: [X (@webdevcody) — Claude Desktop UI & project activity feedback](https://x.com/webdevcody/status/2134084972369895822)
   - **Super Forge action**: Added always-visible project and thread activity indicators to `ChatSidebar` (pulsing live indicator dot + `live` / `plan` pills next to pinned projects regardless of focus) and `ProjectsView` status pills, while preserving the Claude Desktop ergonomic layout, bottom-left gear Settings icon, dark/light visual design, and 16-bit Silkscreen header.

2. **Parallel Multi-Agent Workflows with Per-Agent Token Tracking & Safety Isolation (Claude Code, Google Antigravity, & Claude Cowork feedback, 2026)**
   - Across 301 Hacker News developer opinions on Google Antigravity, users praised multi-agent workflows and speed while flagging stalled runs and opaque usage limits as primary pain points; similarly, Claude Code reviews highlighted parallel subagent orchestration with per-agent cost/token tracking and structured logging as a favorite capability, while 296 HN commenters on Claude Cowork warned about reliability and file exfiltration risks.
   - Sources:
     - [DevConsensus — Antigravity Review: What Hacker News Developers Say](https://devconsensus.com/tools/antigravity)
     - [ClixLogix — Best AI Coding Tools for Development Teams (2027)](https://www.clixlogix.com/best-ai-coding-tools/)
     - [Hacker Approved — Claude Cowork: what 296 Hacker News commenters say](https://hackerapproved.com/p/claude-cowork/)
     - [Go9x — Claude Cowork Review: An Honest Take (Dec 2026)](https://go9x.com/blog/claude-cowork-review)
   - **Super Forge action**: Built **Parallel Sub-Agents** end-to-end (`sf-core::subagents`, `sf-mock-server` `/api/subagents/plan` & `/api/subagents/run` with `tokio::task::JoinSet` concurrent execution, Tauri `plan_subagent_batch`, and `SubAgentsDrawer`) with flat per-agent status cards, routed model + prompt/completion token accounting, and per-task safety policy isolation so a blocked sub-task never crashes or taints its sibling agents.


---

## 10. Hourly Pass Research Updates — Dec 18, 2026 (9:00 PM PST)

1. **Unmistakable Chat vs. Code Runtime Environment Boundaries (OpenAI Developer Community, Dec 17, 2026)**
   - Users testing the merged ChatGPT + Codex desktop app pushed back on blurred runtime boundaries: *"Before the merger, I always knew exactly what each new thread was: a regular chat, a cloud Codex session, or a local Codex session. Now that everything is folded into the same space, it's genuinely confusing."* They specifically asked for unmistakable visual indicators in both the sidebar and active chat view distinguishing Regular Chat vs. Local Code sessions.
   - Source: [OpenAI Developer Community — I don't oppose merging ChatGPT and Codex—but right now, only the usage limits feel merged, not the workflow (Dec 17, 2026)](https://community.openai.com/t/i-don-t-oppose-merging-chatgpt-and-codex-but-right-now-only-the-usage-limits-feel-merged-not-the-workflow/1436436)
   - **Super Forge action**: Added per-session `mode` tracking (`chat` | `code`) persisted on `ChatSessionItem`, unmistakable `Chat` / `Code` runtime badges on every sidebar session row in `ChatSidebar`, and a highlighted per-thread `Code` vs. `Chat` environment toggle in the active chat header synced across thread switches — while preserving the Claude Desktop ergonomic layout, bottom-left gear Settings icon, dark/light visual design, and 16-bit Silkscreen header.

2. **Voice-First Dictation Stutter/Filler Resilience & Fast Slash Commands (XDA Developers, Dec 15, 2026)**
   - Hands-on Codex desktop/CLI users praised voice dictation specifically for *"how well it handles the umms, ahhs, stutters, and other vocal tics... while keeping the gist"* alongside compact, fast slash commands for repetitive workflows.
   - Source: [XDA Developers — I stopped typing to Codex, and it turned into a completely different tool (Dec 15, 2026)](https://www.xda-developers.com/stopped-typing-to-codex-and-it-turned-into-a-completely-different-tool/)
   - **Super Forge action**: Fixed a real Pass A dictation cleanup bug in `crates/sf-dictation/src/cleanup.rs` where quoted/parenthesized/bracketed custom dictionary words missed lookup, leading punctuation was dropped on substitution, and repeat-word collapse after fillers discarded terminal sentence punctuation (`.`, `?`, `!`).

3. **Custom Slash Commands & Reusable Skills with `$ARGUMENTS` (Claude Code Skills, 2026)**
   - One of the most widely adopted Claude Code workflows in 2026 is defining reusable Personal and Project-scoped Custom Slash Commands / Skills with `$ARGUMENTS` placeholder expansion so teams invoke repeatable code reviews, security audits, and test workflows with a single `/command`.
   - Source: [Collabnix — Claude Code Memory: How to Use CLAUDE.md, Custom Slash Commands and Skills](https://collabnix.com/claude-code-memory-how-to-use-claude-md-custom-slash-commands-and-skills/)
   - **Super Forge action**: Shipped **Custom Skills & Slash Commands** end-to-end across `sf-core::skills` (`SkillRegistry`, `normalize_skill_command`, `expand_skill_template`), `sf-mock-server` (`GET/POST /api/skills`, `DELETE /api/skills/{id}`, `POST /api/skills/expand`), Tauri IPC (`list_default_skills`, `expand_skill_command`), `SkillsView`, and inline `/` composer autocomplete with `$ARGUMENTS` expansion and per-message `Skill /command` telemetry badges.

---

## 11. Hourly Pass Research Updates — Dec 18, 2026 (10:00 PM PST)

1. **Clean Conversation Branching Without Inactive-Branch Context Leakage**
   - Users love forking a chat from any message to compare approaches, but hate when inactive sibling branches leak into context or ancestor history is dropped. On Dec 16, 2026, a bug report documented that on GPT-6.3 Astra and Work models, "Edited prompts, regenerated responses, and abandoned downstream messages appear to remain accessible", with the model reporting an abandoned exchange such as A → B → A, while regular Chat models saw the active branch only. A follow-up on page 2 of "Context Loss after Branching" (reproduced Dec 17–18, 2026) reported that after Retry the model lost access to an earlier identifier in project conversations.
   - Sources:
     - [OpenAI Developer Community — GPT-6.3 Astra and Work models still keep inactive branches in context after Edit/Regenerate](https://community.openai.com/t/gpt-6-3-astra-and-work-models-still-keep-inactive-branches-in-context-after-edit-regenerate/1433159)
     - [OpenAI Developer Community — Context Loss after Branching (page 2)](https://community.openai.com/t/context-loss-after-branching/1422972?page=2)
   - **Super Forge action**: Shipped **Interactive Conversation Branching & Fork Switcher** end-to-end: `sf-core::session` gained `fork_at`, `sibling_branches_at` (1-based index/count, active flag, latest leaf per sibling), `switch_to_branch`, `active_context_path`, and `branch_view`; `sf-mock-server` exposes `POST /api/sessions/branches/resolve`; Tauri IPC exposes `resolve_conversation_branch`; the desktop UI adds a per-message **⑂ Fork** action, an inline `‹ i / N ›` sibling switcher at fork points, and a subtle header indicator when multiple branches exist. Only the active branch's strict ancestor path is rendered and sent to the model.

2. **Inspectable, Exportable Local Memory & Temporary Chat Control**
   - Fulcra Dynamics (updated December 2026) compared ChatGPT, Claude, Gemini, and Copilot memory: "All four keep that memory on their own servers, and none lets you download it as a file." All offer saved memories, and Claude (incognito chats) and Gemini (Temporary Chats) skip memory for temporary conversations.
   - Source: [Fulcra Dynamics (Dec 2026) — ChatGPT vs Claude vs Gemini Memory: Compared](https://fulcradynamics.com/guides/chatgpt-vs-claude-vs-gemini-memory)
   - **Super Forge action**: Upgraded Settings → **Rules & Memory** with one-click **Export Markdown** and **Export JSON** downloads of `SUPERFORGE.md` stored locally, and added a **Temporary (No-Memory) Chat** toggle (home screen and active chat header) that skips workspace rules & memory injection and never saves the temporary chat to `localStorage`, while preserving the Claude Desktop ergonomic layout, bottom-left gear Settings icon, dark/light visual design, and 16-bit Silkscreen header.

3. **Bugfix: Multi-Turn Conversation Context Was Never Sent to the Model**
   - Audit finding: `streamChatCompletion` in `apps/desktop/src/lib/api.ts` built each `/v1/chat/completions` request from only the latest user prompt (plus mode system directives), so every follow-up turn lost all ancestor history.
   - **Super Forge action**: Each request now carries the workspace rules & memory (unless Temporary chat) followed by the active branch's ancestor-only message path, verified by the Playwright regression test "Multi-turn context regression: follow-up prompts send prior turns of the active branch".

---

` 12. Hourly Pass Research Updates — Dec 18, 2026 (Hourly Pass)

1. **Model Quality Swings, Forgotten Instructions & Opaque Usage Burn (Reddit r/ClaudeCoding / r/ClaudeCode, Dec 18, 2026)**
   - Users reported frustration with perceived model quality swings, forgotten instructions, and opaque rapid usage burn, driving demand for transparent per-turn token/latency visibility and direct side-by-side model comparison.
   - Source: [Reddit r/ClaudeCoding — TLDR Claude is dogwater now (via r/ClaudeCode)](https://ssl.reddit.com/r/ClaudeCoding/comments/1yno89n/tldr_claude_is_dogwater_now_via_rclaudecode/)
   - Verification note: during this pass Reddit returned HTTP 403 to automated fetches, so this item is logged as reported by the pass brief and could not be independently re-read.
   - **Super Forge action**: Added a subtle per-turn telemetry pill (`420 ms · ~38 tok`) to assistant message metadata and shipped side-by-side multi-model comparison.

2. **Neutral UIs & Pre-Download Export File-Size Estimates (XDA Developers, Dec 16, 2026)**
   - A hands-on comparison of Claude Code, Codex, and Google Antigravity redesigning an intentionally ugly photo-editor app. The author asked for a neutral interface; the article notes Antigravity's export menu "also estimates the file size before you download, which I'd never have thought to ask for."
   - Source: [XDA Developers — I gave Claude Code, Codex, and Antigravity the ugliest app I've ever built, and only one made it pretty (Dec 16, 2026)](https://www.xda-developers.com/gave-claude-code-codex-antigravity-ugliest-app-ive-ever-built-only-one-made-it-pretty/)
   - Verification: fetched this pass (HTTP 200); publication date Dec 16, 2026 and the export-size quote confirmed.
   - **Super Forge action**: Settings → Rules & Memory now shows exact UTF-8 size estimates on the **Export Markdown** and **Export JSON** buttons, plus `SUPERFORGE.md` line, word, and byte counts, while keeping the original neutral dark/light design.

3. **Vendor-Neutral Local Desktop Command Centers & Side-by-Side Multi-Model Comparison**
   - ToolAI covers Theo's Dec 2026 praise for Google's Antigravity desktop app as a dedicated local command center; Amir Pournasserian maps 51 open-source AI chat apps (Oct 19, 2026) for users who want their own keys, models, or server; TypingMind documents sending one message to several models at once and reading answers side by side (Nov 30, 2026). Together these point to demand for vendor-neutral local desktop command centers with transparent telemetry and side-by-side comparison on the same prompt.
   - Sources:
     - [ToolAI — Theo Says Antigravity Desktop Beats ChatGPT/Codex: Which Agent Client Fits Your Setup?](https://www.toolai.io/info/theo-says-antigravity-desktop-beats-chatgpt-codex-which-agent-client-fits-your-setup)
     - [Amir Pournasserian — Open-source AI chat apps in 2026: 51 mapped, 12 compared (Oct 19, 2026)](https://pournasserian.com/writing/open-source-ai-chat-apps-2026)
     - [TypingMind — How to compare AI models side by side in one chat (Nov 30, 2026)](https://www.typingmind.com/blog/compare-ai-models-side-by-side)
   - Verification: all three fetched this pass (HTTP 200).
   - **Super Forge action**: Shipped **Multi-Model Side-by-Side Comparison** end-to-end: `sf-core::compare` (`validate_comparison_models` for 2–4 unique models, `estimate_token_count`, `build_comparison_report`, deterministic simulated candidates), `sf-mock-server` `POST /api/compare` (400 on invalid input), Tauri IPC `compare_models`, and `ModelCompareDrawer` with model chips, per-candidate latency / completion tokens / tok/s telemetry, **Fastest** / **Most Detailed** badges, and **Adopt into chat** that appends into the active branch while preserving `parentId` / `activeHeadId`. Entry points: chat header **Compare**, home screen **Compare models**, Command Palette, and the `/compare` slash command (reserved in `sf-core::skills`).

4. **Bugfixes**
   - `sf-dictation` `VadGuard::has_speech`: `frame_size == 0` no longer panics (`chunks_exact(0)`), empty audio returns false, and buffers shorter than one frame no longer bypass `min_active_frames` (default 3); trailing remainders of at least half a frame are counted.
   - Desktop dictation: a monotonic `dictationRunIdRef` prevents a cancelled in-flight Pass A cleanup from injecting stale text or mutating dictation state after Esc.

---

## 13. Hourly Pass Research Updates — Dec 18, 2026 (Hourly Pass)

1. **Opaque Auto-Compaction Defaults & Startup-Context Squeeze (The New Stack, Dec 4, 2026)**
   - "Claude Code will now summarize your session at 400K tokens instead of 1M": Claude Code v2.1.334 lowered the default auto-compact window on 1M-token models from roughly 967K to roughly 400K tokens, sparking developer pushback over opaque context limits and the squeeze on remaining working room. The article also notes users can run `/compact` with specific instructions on what to retain (e.g. `/compact focus on the auth migration`).
   - Source: [The New Stack — Claude Code will now summarize your session at 400K tokens instead of 1M (Dec 4, 2026)](https://thenewstack.io/claude-code-400k-autocompact/)
   - Verification: fetched this pass (HTTP 200); date Dec 4, 2026, v2.1.334, and the ~967K → ~400K / 367K figures confirmed.

2. **Compaction Fires Below the Window; Large Startup Context Eats Working Room (Bartłomiej Krupa, Dec 11, 2026)**
   - "Your 1M context window now compacts at 367K": auto-compaction triggers about 33K tokens below the auto-compact window (~367K on a 400K window), and a session with a large startup context (e.g. 94K tokens, a reporter's figure in issue #116109) now gets about 273K tokens of working room, down from about 873K — unless users can inspect and control compaction.
   - Source: [Bartłomiej Krupa — Your 1M context window now compacts at 367K (Dec 11, 2026)](https://bartlomiejkrupa.dev/articles/claude-code-autocompact-400k/)
   - Verification: fetched this pass (HTTP 200); publication date 2026.12.11, the ~33K offset, and the 94K / ~273K figures confirmed.

3. **Explicit `/compact` and `/usage` Visibility (Claude Blog, Apr 15, 2026)**
   - "Using Claude Code: session management and 1M context" documents `/compact` (which can be steered with instructions such as `/compact focus on the auth refactor, drop the test debugging`) and `/usage`, noting `/usage` "was informed by a number of conversations with customers".
   - Source: [Claude Blog — Using Claude Code: session management and 1M context (Apr 15, 2026)](https://claude.com/blog/using-claude-code-session-management-and-1m-context)
   - Verification: fetched this pass (HTTP 200); `/compact` steering and `/usage` passages confirmed.

   - **Super Forge action (tweak)**: Refined the existing active-chat header context meter into a crisp, low-glare **Live Context Window Budget Pill** rendered as a button: `{used} / {window} · {pct}% ctx` with a small color-coded status dot (healthy / warning / critical) and a subtle `· startup {rules tokens}` segment that distinguishes startup Rules & Memory overhead from conversation turns. Clicking it opens the new **Context & Compaction** drawer with the full breakdown. The Claude Desktop ergonomic layout, bottom-left gear Settings icon, dark/light tokens, and 16-bit Silkscreen header are unchanged.
   - **Super Forge action (new feature)**: Shipped **On-Demand Context Compaction (`/compact`)** end-to-end: `sf-core::context` (`compute_context_budget`, `compact_context` with UTF-8-safe deterministic summaries, keep-recent selection, optional focus instruction, and validation errors), `sf-mock-server` `POST /api/context/budget` and `POST /api/context/compact` (400 on validation errors), Tauri IPC `compute_context_budget` / `compact_conversation_context`, and `ContextCompactDrawer` with token breakdown, persisted warning threshold (50% / 75% / 90% / Off), keep-recent selector, focus input, Preview / Apply Compaction, and a one-click **Restore Pre-Compaction Snapshot**. Entry points: the header budget pill, `/compact [optional focus]`, and Command Palette "Compact context".

4. **Bugfix: Context Meter Showed App-Wide Cumulative Usage**
   - Audit finding: the header context meter computed `Math.max(estimate, totalTokens)`, where `totalTokens` accumulated `usage.total_tokens` from every completion across all chats and sub-agent runs and never decreased, so a fresh chat could display hundreds of tokens of usage inherited from other chats, and the meter ignored the startup Rules & Memory overhead.
   - **Super Forge action**: The pill now shows the `sf-core` budget for the active chat only — startup Rules & Memory (skipped for Temporary chats) plus the active branch's turns — verified by the Playwright regression test "Context budget pill regression: usage is scoped to the active chat, not cumulative across chats" (fails on the pre-fix build with 294 vs the expected < 150).

---

## 14. Hourly Pass Research Updates — Dec 19, 2026 — 1:00 AM PST

1. **Unchecked Destructive Commands, Prompt-Injection Exfiltration & Opaque Limits (Google Antigravity — Hacker News, 816 commenters)**
   - Developers strongly warn about destructive and unchecked agent commands (such as accidental drive/file deletion and indirect prompt-injection data exfiltration) and contrast that unfavorably with tools like Gemini CLI that default to explicit command confirmation. Users also complain about silent quota/rate-limit cuts and unstable updates.
   - Source: [Hacker Approved — Google Antigravity (Hacker News, 816 commenters)](https://hackerapproved.com/p/google-antigravity/)

2. **Cloud File-Access Blast Radius & Opaque Background Footprint (Claude Cowork — Hacker News, 296 commenters)**
   - Users recommend Claude Cowork for automating everyday office and workspace tasks, but warn against unrestricted cloud file access, prompt-injection exfiltration risks, and opaque background behavior (such as creating a 10GB VM bundle without warning).
   - Source: [Hacker Approved — Claude Cowork (Hacker News, 296 commenters)](https://hackerapproved.com/p/claude-cowork/)

3. **Explicit Workspace Trust & Command Confirmation Defaults (Gemini CLI & Claude Code)**
   - Gemini CLI documents **Trusted Folders** (explicitly asking users to approve a folder before running full capabilities to prevent malicious code execution), and Anthropic's engineering post on Claude Code permission prompts highlights pairing explicit approval boundaries with structured, inspectable safety controls rather than silent auto-execution.
   - Sources: [Gemini CLI — Trusted Folders](https://geminicli.com/docs/cli/trusted-folders/) · [Claude Blog — Beyond permission prompts: making Claude Code more secure and autonomous](https://claude.com/blog/beyond-permission-prompts-making-claude-code-more-secure-and-autonomous)
   - **Super Forge action (bugfix)**: Fixed a false-positive pipe-to-shell substring bug in `sf-decision::deterministic_command_fast_path` and `sf-core::routines::evaluate_routine_prompt_safety` where `compact_pipes.contains("|sh")` falsely blocked harmless commands like `git log | sha256sum`, `cat Cargo.toml | shasum -a 256`, and `ls | shuf`, while missing `| /bin/sh`, `| env bash`, and `| zsh`; also guarded read-only `SAFE_PREFIXES` against write/exec flags like `git diff --output=...`.
   - **Super Forge action (existing feature tweak)**: Upgraded the Composer `/` slash-command autocomplete with full keyboard navigation (`ArrowDown` / `ArrowUp` selection, `Tab` / `Enter` completion, `Escape` dismiss, `aria-selected` highlight) and registered `/run` in both the Composer palette and `sf-core::skills::RESERVED_SLASH_COMMANDS`.
   - **Super Forge action (new feature)**: Shipped **Sandboxed Command Runner & Decision-Model Safety Gate** end-to-end across `sf-decision` (`assess_command_safety`, `run_sandboxed_command_simulated`, `CommandExecutionPolicy::{ConfirmAll, AutoReview}`, structured `CommandRiskLevel` and `CommandRiskCategory`, `CommandAuditEntry`), `sf-mock-server` (`POST /api/commands/review`, `POST /api/commands/run`), Tauri IPC (`review_command`, `run_sandboxed_command`), and `CommandTerminalDrawer` (defaulting to **Confirm All**, with optional **Auto-Review (Decision Model)**, risk category tags, explicit **Approve & Run** / **Deny** controls, hard-block enforcement, and an inspectable **Command Audit Log**; accessible via the chat header, Command Palette, and `/run <cmd>`).

---

## 15. Hourly Pass Research Updates — Dec 19, 2026 — 2:00 AM PST

1. **Portable Agent Context (`AGENTS.md`), Verification Receipts & Legible Token Metering (RedMonk, Dec 16, 2026)**
   - Kate Holterhoff's RedMonk synthesis ("10 Things Developers Want from Their Agents in 2027") highlights three major developer demands across Claude Code, OpenAI Codex, and Google Antigravity: (a) **"Context That Travels"** — developers are consolidating around `AGENTS.md` as a portable cross-harness instruction standard alongside `CLAUDE.md` (including the Dec 7, 2026 Interoperable Context initiative by OpenAI, Notion, Microsoft, and Nvidia, and Claude Code now reading `AGENTS.md`); (b) **"Receipts, Not Summaries"** — verifiable command/test/permission evidence rather than opaque summaries; and (c) **"A Legible Token Meter"** so developers don't burn quotas blindly.
   - Source: [RedMonk — 10 Things Developers Want from Their Agents in 2027 (Dec 16, 2026)](https://redmonk.com/kholterhoff/2026/12/16/10-things-developers-want-from-their-agents-in-2027/)
   - Verification: fetched this pass (HTTP 200); Dec 16, 2026 publication date and `AGENTS.md` / Interoperable Context details confirmed.
   - **Super Forge action (tweak)**: Added a one-click **Export AGENTS.md** button (with exact UTF-8 byte-size estimate) alongside **Export Markdown** (`SUPERFORGE.md`) and **Export JSON** in **Settings → Rules & Memory** so workspace rules travel cleanly across harnesses without changing Super Forge's dark/light design or layout.

2. **Follow-Up Message / Prompt Queuing While Streaming & Streaming-State Reliability (Claude Code & OpenAI Codex)**
   - Developers love Claude Code's built-in message queue (`Enter` while working queues follow-up messages instead of blocking or interrupting, `Up` recalls the last queued prompt back into the input box to edit/cancel, and queued prompts drain automatically once the active turn finishes). Conversely, Codex users reported usability bugs when streaming-state desyncs leave follow-up prompts stuck in the queue (`openai/codex#50118`).
   - Sources:
     - [Omniscio — How to Queue a Message in Claude Code (Enter, Send Now)](https://omniscio.com/guides/claude-code-message-queue)
     - [GitHub Issue #50118 — openai/codex (VS Code Codex queues prompts after completed turn)](https://github.com/openai/codex/issues/50118)
   - Verification: Omniscio guide fetched this pass (HTTP 200); Codex #50118 verified in search results.
   - **Super Forge action (new feature)**: Shipped an end-to-end **Follow-Up Prompt Queue** across `sf-core::queue` (`PromptQueue`, FIFO dequeue, max capacity, inline edit, reorder, `pop_latest` recall, `take_item` Send Now, pause/resume, clear), `sf-mock-server` (`/api/sessions/{session_id}/queue*`), Tauri v2 IPC (`list_prompt_queue`, `enqueue_prompt`, `update_queued_prompt`, `remove_queued_prompt`, `dequeue_next_prompt`, `take_queued_prompt`, `pop_latest_queued_prompt`, `set_prompt_queue_paused`, `clear_prompt_queue`), and `Composer` / `App.tsx` (keep typing while streaming, `Enter` or `+ Queue` to enqueue, `ArrowUp` on empty composer to recall, compact tray above composer with edit/reorder/Send Now/Pause/Clear, `/queue` slash command, and automatic FIFO draining when the active stream completes).

3. **Multi-Agent Role Pairing & Human Review Controls (Ka Lun Chan & Avi Perera Reviews)**
   - Hands-on developer reviews comparing Claude Code, Codex, Grok, and Google Antigravity note that engineers increasingly pair models by task (building vs. reviewing vs. testing) and emphasize keeping explicit review controls and local data-privacy defaults enabled.
   - Sources:
     - [Ka Lun Chan — Claude vs Codex vs Grok vs Antigravity: Pros and Cons From Real Use](https://kalunchan.dev/writing/claude-codex-grok-antigravity-pros-cons/)
     - [Avi Perera — Google Antigravity Review: IDE, 2.0, CLI & Risks](https://aviperera.com/google-antigravity-review/)
   - Verification: both fetched this pass (HTTP 200).

4. **Bugfix: Streaming Abort Race Condition in `App.tsx`**
   - Audit finding: `handleSubmit`'s `finally` block unconditionally ran `setIsStreaming(false)` and a duplicate misaligned `setStreamingSessionId(null)` outside the `if (streamAbortRef.current === abortController)` guard. Aborting a stream and immediately starting a new stream allowed the stale aborted promise's `finally` to clobber the newer active stream's `isStreaming` state. Additionally, `handleSubmit` checked the asynchronous React `isStreaming` state rather than `streamAbortRef.current !== null`, which could block immediate dispatch right after `stopActiveStream()`.
   - **Super Forge action**: Scoped `setIsStreaming(false)` and `setStreamingSessionId(null)` inside `if (streamAbortRef.current === abortController)`, removed the duplicate call, guarded `handleSubmit` with `streamAbortRef.current !== null`, and added a Playwright E2E regression test proving a newer stream remains active when an earlier aborted stream settles.

---

## 16. Hourly Pass Research Updates — Dec 19, 2026 — 3:00 AM PST

1. **Opaque Usage Limits & Cost Anxiety Across AI Coding Harnesses (Google Antigravity & HN Developer Consensus)**
   - Independent reviews and 301 Hacker News opinions from 259 developers show that while users appreciate fast scoped code generation and agent-first workflows that produce plans and verifiable proof, **usage limits and opaque quotas** are the single most criticized pain point (49 mentions, 31 complaints on HN; vague weekly/5-hour quota refreshes).
   - Sources:
     - [DevConsensus — Antigravity Review: What Hacker News Developers Say](https://devconsensus.com/tools/antigravity)
     - [Mivi — Google Antigravity review (Nov 17, 2026): pricing, pros and cons](https://mivi.pro/reviews/google-antigravity/)
     - [Nimbalyst — Google Antigravity IDE Review (2026): Worth Switching?](https://nimbalyst.com/blog/antigravity-ide-review/)
   - Verification: all three fetched this pass via `webFetch`.
   - **Super Forge action**: Shipped an end-to-end **Transparent Usage, Token & Cost Ledger** (`sf-core::usage`, `sf-mock-server` `/api/usage*`, Tauri v2 IPC, `UsageLedgerDrawer`, chat header live pill, Command Palette, and `/usage` slash command) tracking per-model prompt/completion tokens, estimated cloud spend, **local $0.00 savings vs frontier cloud**, configurable daily budget alerts (`Healthy` / `Warning` / `Exceeded`), and one-click JSON/CSV export.

2. **Direct Artifact Editing & Quick-Action Shortcuts (Claude Artifacts vs ChatGPT Canvas)**
   - Comparative analysis of Claude Artifacts and ChatGPT Canvas highlights that users loved Canvas's inline direct editing and targeted quick-action shortcuts alongside Artifacts' standalone side-panel workspace — especially after OpenAI removed Canvas from GPT-5.5 Instant/Thinking in May 2026.
   - Source:
     - [TryArtifacts — Claude Artifacts vs ChatGPT Canvas: What Changed in 2026](https://tryartifacts.com/blog/claude-artifacts-vs-chatgpt-canvas)
   - Verification: fetched this pass via `webFetch`.
   - **Super Forge action**: Tweaked `ArtifactCanvas` to add **Canvas Quick-Action Shortcuts** (`Add Comments`, `Simplify`, `Harden`) that open directly into Super Forge's inspectable inline hunk diff reviewer, added line/character count metadata, and fixed stale `diffNotice` banners lingering when switching between artifacts.

3. **Local-First Trust & Predictable State Persistence (Claude Cowork HN Analysis)**
   - Across 296 Hacker News commenters reviewing Claude Cowork, critics repeatedly flagged file-exfiltration risks and flaky reliability, underscoring the value of local-first defaults and rock-solid session state recovery.
   - Source:
     - [HackerApproved — Claude Cowork: what 296 Hacker News commenters say](https://hackerapproved.com/p/claude-cowork/)
   - Verification: fetched this pass via `webFetch`.
   - **Super Forge action (Bugfix)**: Fixed a **Streaming Persistence & Branch-Head Hydration Bug** in `App.tsx` and `lib/branches.ts`: previously, stripping empty streaming placeholders before writing to `localStorage` left `activeHeadId` dangling (causing reload to silently jump onto a newer sibling branch) and left `streaming: true` on partially streamed messages (permanently hiding their message action bar). Added `sanitizeMessagesForStorage` (walking `activeHeadId` back along the active branch's `parentId` chain and clearing stale `streaming` flags) before normalization and on persistence, plus a Playwright E2E regression test.

---

## 17. Hourly Pass Research Updates — December 19, 2026 — 04:00 PST pass

1. **Finding Past Agent Sessions by Phrase (Atuin thread search, updated Dec 11, 2026)**
   - Atuin documents searching past Claude Code and Codex sessions by phrase (`atuin threads search "connection refused"`) across thread titles, messages, and tool calls, and recommends reading `preview.text` and `message_index` before loading a whole conversation — i.e. users want the matching passage and its location, not just the session name.
   - Source: [Atuin — Search past Claude Code and Codex sessions (updated Dec 11, 2026)](https://atuin.sh/resources/search-agent-sessions/)
   - Verification: fetched this pass via `webFetch` (page loaded); the Dec 11, 2026 update date, phrase search across titles/messages/tool calls, and `preview.text` / `message_index` guidance confirmed.
   - **Super Forge action (new feature)**: Shipped **Transcript Search & Export** (`/find`, `/export`) — see item 3.

2. **Portable Transcript Export & Named Sessions (Claude Code `/export`)**
   - A 2026 guide (updated Nov 12, 2026) explains that `/export` in Claude Code saves the conversation to a file or the clipboard and `/export notes.md` writes it to disk, while the Claude app only offers a full account data export emailed as a download link rather than a per-chat export. It also notes users end up with "hundreds of sessions called 'explain this function'" and recommends naming sessions so they can be found later.
   - Source: [Kent Gigger — How to export a Claude chat or Claude Code conversation (2026)](https://kentgigger.com/posts/claude-code-export-save-conversation)
   - Verification: fetched this pass via `webFetch` (page loaded); `/export`, `/export notes.md`, the Settings → Privacy full-export flow, and the session-naming passage confirmed.

3. **Users Value Simple Markdown Exports of Long Chats; Attachments and Formatting Are the Weak Spots (Gemini exporter reviews)**
   - Chrome-Stats summarizes 787 ratings (4.92 average) of a Gemini chat exporter: reviewers "especially value quick, simple bulk exports of Gemini chats to Markdown or PDF, including lengthy conversations", while a few report missing attachments or imperfect formatting. A Dec 11, 2026 Portuguese review describes exporting a gigantic Gemini conversation (184 thousand lines) to `.md` in about a minute.
   - Source: [Chrome-Stats — AI Chat Exporter: Gemini to PDF, MD and more, user reviews](https://chrome-stats.com/d/jfepajhaapfonhhfjmamediilplchakk/reviews)
   - Verification: fetched this pass via `webFetch` (page loaded); rating count, average, review summary, and the Dec 11, 2026 review confirmed.
   - **Super Forge action (new feature)**: Shipped end-to-end **Transcript Search & Export**: `sf-core::transcript` (`search_transcripts` with case-insensitive or case-sensitive matching, active-branch scoping with optional inactive branches, per-message occurrence counts, Unicode-safe snippets, and `export_transcript` producing Markdown or JSON with a slug filename, exact UTF-8 byte size, message counts, and token estimate), `sf-mock-server` `POST /api/transcripts/search` and `POST /api/transcripts/export` (400 on invalid input), Tauri IPC `search_chat_transcripts` / `export_chat_transcript`, and `TranscriptDrawer` with Find and Export tabs, All chats / This chat scope, Match case and Include inactive branches toggles, highlighted snippets, previous/next match navigation, jump-to-message (switching to the hit's branch when it is inactive and highlighting the message), and Markdown/JSON × Active branch/All branches export with live preview, Download, and Copy to clipboard. Entry points: `/find [text]`, `/export`, `Ctrl/Cmd+Shift+F`, and Command Palette.

4. **Disappearing Conversations & Lost Edit Controls Erode Trust (ChatGPT outages and Chat/Work merger regressions, Dec 2026)**
   - Hespress (Dec 10, 2026) reported ChatGPT users seeing disappearing projects, inaccessible conversations, and errors denying access to their own chat histories during an OpenAI-confirmed disruption, with earlier conversation errors on December 5, 7, and 8. A Dec 19, 2026 OpenAI Developer Community bug report describes regressions after the Chat/Work merger, including a missing Edit button for prior user messages and memory failing to load.
   - Sources: [Hespress EN — ChatGPT users report disappearing conversations and projects (Dec 10, 2026)](https://en.hespress.com/150891-chatgpt-users-report-disappearing-conversations-and-projects-as-openai-confirms-disruption.html) · [OpenAI Developer Community — [Bug Report] Severe regressions after the Chat/Work merger (Dec 19, 2026)](https://community.openai.com/t/bug-report-severe-regressions-after-the-chat-work-merger/1440506)
   - Verification: both fetched this pass via `webFetch` (pages loaded); the dates and cited passages confirmed.
   - **Super Forge action (bugfix)**: `planMode` was declared in `PersistedState` and read on startup, but the persistence effect never wrote it, so enabling Read-Only Plan Mode and reloading silently returned the app to standard execution mode. The persistence payload and effect dependencies now include `planMode`; the Playwright regression test "Plan Mode persistence regression: Read-Only Plan Mode survives reload" fails on the pre-fix build and passes with the fix.

5. **Local Reliability and Session Recovery (Claude Cowork feedback summary)**
   - CoworkHow's feedback summary praises Cowork's multi-file reasoning and clarifying questions, but lists sluggish long conversations, "ghosting where the UI thinks a task is running but the agent has stalled", and inconsistent session recovery after desktop crashes among recurring complaints — reinforcing the value of predictable local state and fast ways to relocate earlier work.
   - Source: [CoworkHow — Claude Cowork User Feedback: Benefits and Risks](https://coworkhow.com/guides/user-feedback-summary)
   - Verification: fetched this pass via `webFetch` (page loaded); the "ghosting" and "Session Recovery After Crashes" passages confirmed.
   - **Super Forge action (tweak)**: The Command Palette chat results previously always previewed the latest message, even when the query matched only an older message. When a chat matches only through its message history, the subtitle now shows a single-line snippet around the matching passage (with ellipses), so the hit is recognizable before jumping. Verified by the Playwright test "Command palette tweak: chat matched by older message shows the matching passage snippet" (fails on the pre-tweak build).

## 18. Hourly Pass Research Updates — December 19, 2026 — 05:00 PST pass

Verified competitive and ecosystem findings informing the 05:00 PST engineering pass:

1. **Spoken Self-Correction Cleanup in Desktop Dictation (Claude Quick Write)**
   - Source: [Technology.org — Anthropic's Claude Quick Write Brings Dictation to Almost Any Desktop App (Dec 18, 2026)](https://www.technology.org/2026/12/18/anthropic-claude-quick-write-dictation-desktop-live-translation-60-languages/)
   - Key takeaway: Anthropic launched Claude Quick Write in beta on Dec 17, 2026 across Mac, Windows, and Linux with spoken self-correction cleanup (e.g. `"Let's meet at 3, actually, make it 4"` -> `"Let's meet at 4"`) and a secondary shortcut for wording help.
   - Super Forge action: Added deterministic spoken self-correction cleanup (`"scratch that"`, `"never mind"`, `"actually, make it <X>"`, `"no wait, <X>"`, `"wait no, <X>"`) to `sf-dictation` Pass A (for non-Verbatim styles only), fixed Verbatim preservation and `dictationStyle` persistence across reloads, surfaced the active cleanup style badge in `DictationHud`, and added a live Pass A cleanup tester in Settings -> Dictation.

2. **Inspectable, File-Backed Agent Memory (Claude Managed Agents)**
   - Source: [Claude Changelog — Memory for Claude Managed Agents (Apr 23, 2026)](https://claude.com/changelog/managed-agents-memory-beta)
   - Key takeaway: Filesystem-backed, inspectable, exportable Agent Memory allows agents to carry learned preferences, conventions, and decisions across sessions while keeping users in explicit control over what is inspected, enabled, exported, or removed.
   - Super Forge action: Shipped `sf-core::memory` (`MemoryStore`, scope/kind filtering, token-budgeted context block builder, and `MEMORY.md` export with exact UTF-8 byte counts), HTTP endpoints (`/api/memory*`), Tauri v2 commands, and the `/memory` Agent Memory Manager drawer with live injected context preview (and automatic suppression in Temporary chats).

3. **Local-First Research Workspaces & Reusable Outputs**
   - Source: [Android Police — I gave Antigravity my local research folder; it outperformed Gemini (Dec 14, 2026)](https://www.androidpolice.com/antigravity-outperformed-gemini-on-research/)
   - Key takeaway: Users strongly prefer AI workspaces that directly manage local files and notes and emit concrete, reusable artifacts across multi-step work rather than ephemeral chat-only replies.
   - Super Forge action: Reinforced portable local-first outputs by making Agent Memory exportable as standard `MEMORY.md` with exact UTF-8 byte reporting and direct copy/download controls.


---

## 19. Hourly Pass Research Updates — Dec 19, 2026 — 6:00 AM PST

1. **Cross-Model Second-Opinion & Adversarial Code Review (`/codex:review`, `/codex:adversarial-review`, `/code-review`)**
   - Developers increasingly pair two distinct AI models/harnesses so an independent model reviews another model's code, diffs, or plans — both standard bug/security audits and **adversarial reviews** that challenge design assumptions — and strongly prefer running that second opinion inside one workspace instead of copy-pasting between apps.
   - Sources:
     - [DEV Community — How to have Codex review Claude Code's work (and Claude review Codex's) (Dec 4, 2026)](https://dev.to/nora_podium/how-to-have-codex-review-claude-codes-work-and-claude-review-codexs-14km)
     - [Enjoy Agentic Industries — Antigravity vs Codex in 2026: which to use, and when to use both (updated Dec 18, 2026)](https://enjoy.dev/blog/antigravity-vs-codex/)
   - Verification: both fetched this pass via `webFetch`.
   - **Super Forge action (new feature)**: Shipped end-to-end **Cross-Model Second-Opinion & Adversarial Review** (`sf-core::review`, `sf-mock-server` `POST /api/review/cross-model` wired into `UsageLedger`, Tauri v2 `run_cross_model_review` IPC command, `CrossModelReviewDrawer`, `/critique` slash command, Command Palette action, and one-click `2nd Opinion` button in `ArtifactCanvas`).

2. **Parallel Sub-Agent Worktree Isolation & Cowork Safety/Reliability Feedback**
   - Developers praise Claude Code Desktop's ability to run parallel subsessions with isolated git worktrees so concurrent agents don't clobber each other, while a synthesis of 296 Hacker News commenters on Claude Cowork (109 recommend, 41 mixed, 146 criticize) highlights concerns around file exfiltration risk, permission babysitting, and flaky reliability when agent scopes aren't explicitly isolated.
   - Sources:
     - [HackerApproved — Claude Cowork: what 296 Hacker News commenters say](https://hackerapproved.com/p/claude-cowork/)
     - [The Product Compass — Claude Desktop v2.0 / Code Tab Guide (updated Nov 16, 2026)](https://www.productcompass.pm/p/claude-desktop-code-tab)
     - [Collabnix — Claude Code Multi-Agent & Subagents: Run Parallel AI Tasks Like a Pro (Dec 19, 2026)](https://collabnix.com/claude-code-multi-agent-subagents-run-parallel-ai-tasks-like-a-pro/)
   - Verification: all fetched/verified this pass.
   - **Super Forge action (existing feature tweak)**: Enhanced `sf-core::subagents` and `SubAgentsDrawer` to assign and display explicit per-task isolated worktree scopes (`worktree: sf-agent-* (read-only snapshot)` vs `(isolated branch)`) in planned tasks, result cards, and synthesis Markdown, plus added a one-click **Copy Synthesis** action.

3. **Background Streaming Cleanup on Chat Deletion (Bugfix)**
   - Audited `App.tsx` `handleDeleteSession` and fixed a real lifecycle bug where deleting a non-active chat that was still streaming in the background left its SSE request orphaned and `isStreaming` stuck active, while also removing a React state-updater side effect (`setActiveSessionId` called inside `setSessions`). Added a Playwright E2E regression test proving immediate abort and active-chat unlock.


---

## 20. Hourly Pass Research Updates — Dec 19, 2026 — 7:00 AM PST

1. **Deterministic Lifecycle Hooks & Fail-Closed Security Guardrails (Claude Code Hooks & arXiv:2612.22175v2)**
   - Users love Claude Code lifecycle hooks (`PreToolUse`, `PostToolUse`, `Notification`, `Stop`) because critical invariants ("refuse `rm -rf`", "format after edits", "log every command") run deterministically at fixed lifecycle points instead of relying on the model remembering instructions.
   - However, a Dec 2026 security audit (`Who Guards the Guard?`, arXiv:2612.22175v2) of 2,639 public AI coding-agent hook scripts across 2,051 repositories found **16.0% (422 scripts)** contain fail-open patterns and showed unisolated pre-tool guards can still write host files even while returning Deny.
   - Sources:
     - [Nimbalyst — Claude Code Hooks: A Practical Guide with Examples (Dec 6, 2026)](https://nimbalyst.com/blog/claude-code-hooks-guide/)
     - [i10X — AI Coding Agent Hooks Can Deny Commands Yet Write Host Files (Dec 18, 2026)](https://i10x.ai/news/ai-coding-agent-security-hooks-fail-open-write-host-files-study)
   - Verification: both fetched this pass via `webFetch`.
   - **Super Forge action (new feature)**: Shipped end-to-end **Deterministic Lifecycle Hooks & Fail-Closed Guardrail Studio (`/hooks`)** across `sf-core::hooks`, `sf-mock-server` (`/api/hooks*` plus live `PreCommand` enforcement inside `POST /api/commands/run`), Tauri v2 IPC, and `HooksDrawer`, with `fail_closed` defaults, a live security linter flagging `FAIL_OPEN_GUARD` / `OVERLY_BROAD_DENY` / `UNSAFE_HOOK_SINK`, a dry-run simulator, and portable `hooks.json` export.

2. **Compact 600-Token Session Handoff Pack (Stopping Context Rot & Token Waste)**
   - Power users of Claude Code, ChatGPT, and Codex highlight that pasting a full multi-day transcript into a fresh chat causes context rot, contradictory old attempts, and up to ~87% redundant input token spend, and prefer a structured <=600-token handoff pack (Goal & Constraints, Confirmed Decisions, Artifacts, Next Step).
   - Source:
     - [StackReceipt — 600-Token AI Coding Session Handoff Protocol (Dec 18, 2026)](https://gist.github.com/xdswwwj/78b7dab8f57a63c046c0e990c9f27ebc)
   - Verification: fetched this pass via `webFetch`.
   - **Super Forge action (existing feature tweak)**: Extended `sf-core::context` (`build_handoff_pack`), `POST /api/context/handoff`, Tauri `build_context_handoff`, and `ContextCompactDrawer` with a one-click **Build 600-Token Handoff** generator, token-savings badge, and **Copy Handoff** button.

3. **Reliability, Predictable Quotas & Desktop Workspace Continuity (Antigravity & ChatGPT/Codex Feedback)**
   - A synthesis of 301 Hacker News opinions from 259 developers on Google Antigravity (45% overall approval, 42% over the last 90 days) shows developers praise speed (19 praise / 7 complaints) and code quality, while reliability (57 complaints), usage limits (31 complaints), and UX (29 complaints) are the top pain points. Similarly, a Dec 17, 2026 OpenAI Developer Community reflection from a Pro subscriber underscores demand for predictable usage limits and a cohesive local desktop workspace that remembers project state.
   - Sources:
     - [DevConsensus — Antigravity Review: What Hacker News Developers Say](https://devconsensus.com/tools/antigravity)
     - [OpenAI Developer Community — My Reflections as a Long-Term User of ChatGPT, Codex, and the Entire OpenAI Product Ecosystem (Dec 17, 2026)](https://community.openai.com/t/my-reflections-as-a-long-term-user-of-chatgpt-codex-and-the-entire-openai-product-ecosystem/1435232)
   - Verification: both fetched this pass via `webFetch`.
   - **Super Forge action (bugfix)**: Fixed a state-lifecycle bug in `App.tsx` where `/clear` left `compactionSnapshot` populated on the cleared chat, allowing deleted messages to be resurrected via `/compact`. Added a Playwright E2E regression test confirming `/clear` purges the snapshot.

## 21. Hourly Pass Research Updates — Dec 19, 2026 — 8:00 AM PST

### Verified User Feedback & Industry Signals (Fetched & Verified Dec 19, 2026)

1. **Portus AI — *What are ChatGPT, Claude and Gemini users unhappy about?*** ([portus-ai.co.jp/en/reports/ai-user-voice](https://www.portus-ai.co.jp/en/reports/ai-user-voice), Dec 8–15, 2026 JST, ~49,000 public X posts, 6,449 classified complaints across ChatGPT, Codex, Claude, Claude Code, Gemini, and Antigravity):
   - **Complaint rates**: Chat tools clustered at **8–10%** (ChatGPT, Claude, Gemini), while coding harnesses spiked much higher (**19%** for Codex, **27%** for Antigravity).
   - **Top complaint by service**: **Answer Quality** was #1 for **ChatGPT (36%)**, **Gemini (30%)**, and **Claude Code (31%)**; **Usage Limits** was #1 for **Codex (33%)** and **Antigravity (34%)**; **Backlash against company policies** was #1 for **Claude (21%)**.
   - **Bugs & UI friction**: Accounted for **13–16%** of all complaints across coding tools (**Codex 13%**, **Claude Code 15%**, **Antigravity 16%**). Account suspension (8%) and waiting for usage limits to reset (5%) were the top specific complaints across all services.
   - **Takeaway for Super Forge**: Answer quality / ungrounded responses are the #1 user pain point across major chat and coding tools, reinforcing local-first cited retrieval without cloud usage limits or policy lock-in.

2. **AI Tools Digest — *NotebookLM vs Perplexity Spaces vs Claude Projects*** ([aitoolsdigest.com/blog/notebooklm-vs-perplexity-spaces-vs-claude-projects-2026](https://www.aitoolsdigest.com/blog/notebooklm-vs-perplexity-spaces-vs-claude-projects-2026), Marcus Webb, published Oct 22, 2026, updated Dec 18, 2026):
   - **Why users love NotebookLM (Gemini Notebook)**: Strict file-only grounding by default and **exact clickable passage citations** proving where every claim originated.
   - **Where Claude Projects & Perplexity Spaces frustrate users**: Claude Projects blends uploaded files with model training data and frequently omits inline citations, while Perplexity Spaces leaks web results unless manually disabled. All three impose paid-tier caps ($19.99–$20/mo) and cloud file uploads.
   - **Takeaway for Super Forge**: Ship **Local Knowledge Base & Cited RAG Studio (`/rag`)** with deterministic chunking, BM25 lexical retrieval, exact `[doc-id#cN]` clickable citations, per-document toggles, project/global scoping, automatic chat injection, and Temporary-chat suppression.

3. **Anthropic Claude Desktop MCP Issue Tracker — `anthropics/claude-ai-mcp`** ([github.com/anthropics/claude-ai-mcp/issues?q=state%3Aopen%20label%3A%22bug%22](https://github.com/anthropics/claude-ai-mcp/issues?q=state%3Aopen%20label%3A%22bug%22), Dec 15–18, 2026):
   - `#1440` (Dec 18, 2026): Claude Desktop Notion connector side-panel intermittently disappears and shows "Unavailable" while tools keep working (UI/backend plugin state desync).
   - `#1438` (Dec 17, 2026): Code sessions restart local extensions and break MCP App UI messaging.
   - `#1435` (Dec 16, 2026): Plugin-bundled local MCP server never connects in chat.
   - `#1430` (Dec 15, 2026): Connector displays connected while reconnect reports "server not responding".
   - **Takeaway for Super Forge**: Fixed MCP plugin toggle state desync/loss on reload (persisting overrides in `localStorage` + syncing to stateful backend `POST /api/mcp/plugins/{id}/toggle` and Tauri IPC `toggle_mcp_plugin`) and upgraded `PluginsView` with live enabled count, transport/status filters, and capability badges.

### Shipped in This Pass (Dec 19, 2026 — 8:00 AM PST)
- **Bugfix**: Fixed MCP plugin toggle state failing to persist across reloads or sync with backend (`sf-mock-server` stateful `mcp_plugins` + `POST /api/mcp/plugins/{id}/toggle`, Tauri IPC `list_mcp_plugins`/`toggle_mcp_plugin`, and unified `handleToggleMcpPlugin` + `localStorage` persistence in `App.tsx`).
- **Existing Feature Tweak**: Upgraded `PluginsView` with enabled/total counter, transport/status filter pills (`All`, `Enabled`, `Disabled`, `stdio`, `http`), live `Connected`/`Disabled` status badges, and capability/permission badges.
- **New Feature**: Shipped **Local Knowledge Base & Cited RAG Studio (`/rag`)** end-to-end across `sf-core::rag` (deterministic sliding-window chunking, BM25 retrieval, `[doc-id#cN]` citations, project/global scoping, token-budgeted context builder with Temporary-chat suppression, JSON/Markdown export), `sf-mock-server`, Tauri v2 IPC, and Desktop UI (`RagDrawer`, `/rag` slash command, Command Palette, chat header pill, and automatic grounded RAG injection).

---

## 22. Hourly Pass Research Updates — Dec 19, 2026 — 9:00 AM PST

### Verified User Feedback & Industry Signals (Fetched & Verified Dec 19, 2026)

1. **@-Mentions Are Loved for Pointing at Context, but Eager Whole-File Attachment Burns Tokens (wmedia.es & Flavio Copes)**
   - [wmedia.es — Claude Code @ file mentions eat tokens: send the path, not the file (Oct 24, 2026; updated Nov 20, 2026)](https://wmedia.es/en/tips/claude-code-disable-file-mentions-path-not-file): every @ in Claude Code "attaches the whole file before Claude starts". In the author's measurement, asking about one function in a 22 KB file cost 16,418 new tokens by default versus 5,637 when only the path was sent. Files above the 25,000-token Read limit attach "nothing" and say "nothing", a silent drop.
   - [Flavio Copes — What are @ mentions in coding agents? (Dec 11, 2026)](https://flaviocopes.com/ai-glossary/at-mentions/): typing @ "opens a fuzzy picker over your workspace"; eager loading "spends context window tokens upfront", while path-only loading "keeps the prompt light". The comparison table lists @ support in Claude Code, Codex CLI (/mention), Grok Build, and Antigravity (@rules:, @conversation:).
   - **Takeaway for Super Forge**: keep the @ picker users like, but show per-file token estimates, enforce an explicit per-turn token budget, report truncation instead of dropping silently, and offer a path-only mode.

2. **Dictation Punctuation Commands Collide with Ordinary Words (Apple Dictation feedback)**
   - [Ask Different — How do I get my iPhone to type the word "Period" instead of the punctuation while dictating?](https://apple.stackexchange.com/questions/344807/how-do-i-get-my-iphone-to-type-the-word-period-instead-of-the-punctuation-whil): an accounting user reports that "however I say 'period', it always puts the full-stop punctuation"; an answer notes dictation "seems highly skewed to always prefer punctuation" and gives "That movie was a very nice period piece." as an example.
   - [DictaFlow — Apple Dictation Still Can't Handle Punctuation and Formatting in 2026 (June 6, 2026)](https://dictaflow.io/blog/apple-dictation-punctuation-formatting-2026.html): users rely on spoken commands such as "period", "comma", "new line", and "new paragraph" for formatting, so those commands must stay reliable.
   - **Takeaway for Super Forge**: Pass A must distinguish lexical uses ("grace period", "a new line of products") from real spoken commands.

3. **Usage Limits Remain the Main Cowork Frustration (go9x Cowork review, Dec 11, 2026)**
   - [go9x — Claude Cowork Review: An Honest Take (2026)](https://go9x.com/blog/claude-cowork-review): praises Cowork because "it reads your files, works across your connected apps, and finishes multi-step tasks", while "Usage limits are the main frustration" and "long, bloated conversations burn it quicker still".
   - **Takeaway for Super Forge**: local-first context controls that keep attached context lean directly address token/usage anxiety.

### Shipped in This Pass (Dec 19, 2026 — 9:00 AM PST)
- **Bugfix**: `sf-dictation` Pass A replaced every standalone "period", "comma", "question mark", "exclamation point", "new line", and "new paragraph" with punctuation, corrupting ordinary phrases ("the grace period ends Friday" became "the grace. ends Friday"). It also dropped a meaningful sentence-initial "like" ("like the previous version" became "the previous version"). Spoken phrases are now classified by neighbouring words before replacement, and bare sentence-initial "like" is preserved while comma-delimited filler "like," is still stripped.
- **Existing Feature Tweak**: the composer's "+" attach menu now searches the workspace index (files and folders), shows a token estimate per entry, and adds an Inline contents / Path only mode toggle plus a 400 / 1,200 / 4,000 token budget selector; attached chips show token estimates.
- **New Feature**: **Workspace @ Context Picker with Token Budgets**, wired end-to-end across `sf-core::workspace_context`, `sf-mock-server`, Tauri v2 IPC, and the composer.


## 23. Hourly Pass Research Updates — Dec 19, 2026 — 10:00 AM PST

### Verified User Feedback & Industry Signals (Fetched & Verified Dec 19, 2026)

1. **Editable Research Plans & Multi-Source Grounded Reports (ChatGPT Deep Research vs Gemini Deep Research vs Claude Research)**
   - [Workbranch — ChatGPT deep research vs Gemini Deep Research vs Claude Research (updated Nov 13, 2026)](https://workbranch.ai/guides/deep-research-tools-compared): Gemini Deep Research "always writes a plan first, which you can edit before clicking Start research". ChatGPT deep research "may ask clarifying questions, then shows an editable research plan", can be limited to chosen sites, and lets users "Download as Markdown, Word or PDF". For Claude Research, "Anthropic doesn't describe a plan you review first; it chooses each next search based on the results so far"; it is limited to "Paid plans only", and "No dedicated export is described".
   - [BenchLeader — Best AI models for deep research (data as of Dec 19, 2026)](https://www.benchleader.com/use/deep-research): weights the job 30% reasoning, 25% broad quality, 25% knowledge "recall that is right, and an unwillingness to invent what it does not know", and 20% long context.
   - **Takeaway for Super Forge**: show an editable plan before running, let users scope sources, never fabricate citations when local evidence is missing, and export the cited report as Markdown.

2. **Shared Usage Allowances & Sandbox/Auto-Review Visibility (Codex vs Claude Code)**
   - [Kextcache — Codex vs Claude Code (2026): prices, limits and safety after 14 December (Dec 18, 2026)](https://kextcache.com/codex-vs-claude-code/): "from 14 December 2026 both make your chat and your coding draw on one allowance". Codex starts with an "OS sandbox, network off", while Claude Code "starts in an auto mode where a second model reviews its actions". The article also reports that "Limits are the top complaint for both, now sharper on the OpenAI side because of the shared allowance."
   - **Takeaway for Super Forge**: when several workflows draw on one allowance, show usage per workflow (calls, tokens, local $0 vs cloud), not only per model.

3. **Git Worktree & Review Surface Clarity (Orca / Enjoy / Claude Code / Codex)**
   - [Small Corner Labs — Orca for Codex and Claude Code with Git worktrees (Dec 11, 2026)](https://smallcornerlabs.com/blog/orca-ai-coding-agents-git-worktrees): Orca "gives each task its own Git worktree, terminal, and review surface", and parallel agents pay off when teams "Track time to a reviewable diff".
   - [Enjoy Agentic Industries — How to merge a Claude Code or Codex worktree into main in 2026: 9 ways compared (updated Dec 18, 2026)](https://enjoy.dev/blog/merge-worktree-into-main/): compares nine merge/handoff paths, noting that for review you "open a pull request, which Claude Code's desktop app, Conductor, Orca and T3 Code do with a button" and "Codex hands a chat back to your checkout".
   - **Takeaway for Super Forge**: make clear which surface a result lives on and offer one-click handoff (report to Artifact Canvas, download) without losing context.

### Shipped in This Pass (Dec 19, 2026 — 10:00 AM PST)
- **Bugfix**: @ context resolution ignored headers, fences, the wrapper, and notes when enforcing the token budget, so blocks exceeded the budget; the budget now caps the whole rendered block. The fallback marker was corrected from a stray dollar-bracket form to plain [Context: …].
- **Existing Feature Tweak**: Usage & Cost Ledger gained a **By Workflow** breakdown (calls, tokens, token share, local $0 vs cloud calls, cost).
- **New Feature**: **Local-First Deep Research Studio (/research)** with editable plan, source scoping, clickable [R#] citations, Markdown download, and Artifact Canvas handoff.

## 24. Hourly Pass Research Updates — Dec 19, 2026 — 11:00 AM PST

### Verified User Feedback & Industry Signals (Fetched & Verified Dec 19, 2026)

1. **Codex Code Review in the ChatGPT Desktop App**
   - [Codex Workshop — Codex Code Review: Desktop App and Automatic PR Reviews (Sep 29, 2026)](https://www.codexworkshop.com/research/codex-code-review-desktop-app-setup): Codex Code Review, announced at DevDay on 29 September 2026, "puts a pull request's description, changed files, comments, and checks in one place". Reviewers "Read Summary for the description, activity, comments, and checks" and "Open Changes to see the diff with comments beside it"; "Mark as viewed tracks the files you have read". "Local /review in the CLI, IDE, and app" is available on "All plans, including API-key sign-in".
   - [MergeHelper — How to review a pull request with Claude Code, Codex or Cursor (Nov 8, 2026)](https://mergehelper.com/guides/review-pull-requests-with-claude-code): "The most useful thing an AI can do before you review is tell you where to start." Its sample prompt asks for a three-sentence summary, "List the changed files in the order I should read them", closer-look items, and "the scenarios I should test by hand". It notes daily-review friction: "The answer is a block of terminal text, with no link to the lines it talks about. You still switch to the browser to read the diff".
   - **Takeaway for Super Forge**: put a branch's summary, changed files, diffs, reading order, and manual test scenarios in one local desktop review workbench.

2. **Claude Desktop "Quick Write" Dictation & Command-Mode Rewrites**
   - [TechPlugged — Claude can now type for you in almost any desktop app (Dec 18, 2026)](https://techplugged.com/claude-can-now-type-for-you-in-almost-any-desktop-app/): Anthropic announced "quick write" on "Thursday, 17 December". Users "hold a keyboard shortcut and speak. A second shortcut asks Claude to write a response or edit highlighted text, for example by shortening a paragraph or making it friendlier." It "runs through the Claude desktop app on Mac, Windows and Linux" and "doesn't work in terminal or password fields". "Anthropic says quick write listens only while the shortcut is held and does not store audio."
   - **Takeaway for Super Forge**: offer one-click rewrite presets for Command Mode and make the privacy boundaries (local-first, mic only while held/latched, excluded fields) visible.

3. **Calm, Ergonomic Dark/Light UI Stability**
   - [GitHub anthropics/claude-code #104695 — Desktop (Windows) fizzy_lake redesign dark theme regression](https://github.com/anthropics/claude-code/issues/104695): "Claude had the best interface of any AI app: calm, premium, and comfortable to read for hours. Today's update threw that away." The reporter writes: "I'm an engineer who spends 12+ hours a day in this app, and what used to be the calmest, most comfortable interface I use now feels loud and harsh", and asks to "roll it back, or at minimum give us a Classic option."
   - **Takeaway for Super Forge**: avoid harsh contrast and disruptive visual churn; preserve the calm dark/light theme, the bottom-left gear Settings icon, and the 16-bit Silkscreen header.

### Shipped in This Pass (Dec 19, 2026 — 11:00 AM PST)
- **Bugfix**: `sf-dictation` Pass A "scratch that" / "never mind" kept a cancelled clause when that clause ended with sentence punctuation right before the cue ("send it to bob period scratch that send it to alice period" became "send it to bob. Send it to alice."). The terminator that closes the cancelled clause is now skipped when searching back for the previous sentence boundary.
- **Existing Feature Tweak**: Dictation gained one-click Command Mode rewrite presets (Shorten, Friendlier, Fix Grammar, Bulletize) in Settings → Dictation, and a compact Privacy & Safety Guard badge ("Local-first · Mic active only while held/latched · Password/terminal fields excluded") in Settings and the Dictation HUD; the HUD also shows the active Command Mode instruction.
- **New Feature**: **Local-First Git & PR Workflow Workbench (`/git`)** with branch status, reading-order file list, colored diff viewer, Pre-Commit Safety Checks, Conventional Commit draft, and PR description + manual test checklist with Artifact Canvas and /critique handoff.


## 25. Hourly Pass Research Updates — Dec 19, 2026 — 12:00 PM PST

### Pass: Dec 19, 2026 — 12:00 PM PST

### Verified User Feedback & Industry Signals (Fetched & Verified Dec 19, 2026)

1. **OpenAI Codex Desktop App Review (Wetheflywheel, Sep 16, 2026)**
   - [Wetheflywheel — OpenAI Codex Desktop App Review (Sep 16, 2026)](https://wetheflywheel.com/en/guides/codex-desktop-app-review/):
     - Dislikes: "Panel spacing is tight, typography doesn't separate code from system messages clearly, and keyboard shortcuts aren't consistently discoverable."
     - Also: "Cloud-first: code runs in OpenAI's sandboxes, not on the developer's machine... a hard no for teams with data-residency or air-gapped requirements."
   - **Takeaway for Super Forge**: make keyboard shortcuts and slash commands consistently discoverable via crisp `<kbd>` badges in the Command Palette, and keep execution & multimodal capture strictly local-first.

2. **OpenAI Codex App Review (Awesome Agents, Feb 27, 2026)**
   - [Awesome Agents — Review: OpenAI Codex App (Feb 27, 2026)](https://awesomeagents.ai/reviews/review-openai-codex-app/):
     - Likes: "Worktrees, automations, and parallel agent threads make it uniquely powerful for managing complex, long-running coding tasks."
     - Dislikes: "macOS-only at launch (Apple Silicon required), restrictive Plus tier limits, and privacy concerns around cloud execution."
   - **Takeaway for Super Forge**: ship native Linux desktop builds with transparent local-first privacy guarantees and zero cloud-capture surprises.

3. **Claude Cowork vs Claude Code (Rough Works, Dec 11, 2026)**
   - [Rough Works — Claude Cowork vs Claude Code (Dec 11, 2026)](https://roughworks.ca/blog/claude-cowork-vs-claude-code/):
     - Insight: "Anthropic's announcement says it built Cowork 'as a separate place for bigger work', and that people found deciding where a task belonged was the frustrating part."
     - Also: "Both now default to Auto for most people. A safety check approves most actions instead of you. Know which mode you're in before you start."
   - **Takeaway for Super Forge**: display the active execution mode ("Plan Mode (Read-Only)", "Auto-Delegate", or "Standard") directly inside the Command Palette footer so users always know which mode they are in before running a command.

4. **Google Antigravity vs Cursor (MorphLLM, Dec 19, 2026)**
   - [MorphLLM — Google Antigravity vs Cursor (Dec 19, 2026)](https://www.morphllm.com/comparisons/google-antigravity-vs-cursor):
     - Likes: "Antigravity 2.0 leads on the Gemini 4 model line, two surfaces (desktop and CLI), parallel subagents, and a self-hosting SDK. Cursor leads on a mature single-editor workflow, a plan pool that includes Grok and Composer models for everyday coding, and agentic code review."
   - **Takeaway for Super Forge**: combine multi-surface multimodal workflows with a unified, calm single-desktop workspace.

5. **Claude Artifacts vs ChatGPT Canvas (TryArtifacts, Nov 9, 2026)**
   - [TryArtifacts — Claude Artifacts vs ChatGPT Canvas (Nov 9, 2026)](https://tryartifacts.com/blog/claude-artifacts-vs-chatgpt-canvas):
     - Insight: Users valued having both side-by-side editing (Canvas) and standalone reusable outputs (Artifacts) in one unified workspace rather than losing one when modes shift.
   - **Takeaway for Super Forge**: give Live Multimodal Mode (`/live`) 1-click handoff to both active Chat and the Artifact Canvas so multimodal session outputs stay reusable in one unified workspace.

### Shipped in This Pass (Dec 19, 2026 — 12:00 PM PST)
- **Bugfix**: `unquote_path` in `crates/sf-core/src/git_workflow.rs` did not decode Git's C-style 3-digit octal UTF-8 escape sequences (e.g., `"docs/caf\303\251.md"`), corrupting non-ASCII filenames into literal digits (`"docs/caf303251.md"`) in `git status --porcelain` and `git diff --numstat` parsing. Fixed `unquote_path` to decode octal escapes and control escapes into raw UTF-8 bytes (`String::from_utf8_lossy`), verified by regression test `git_workflow::tests::unquote_path_decodes_git_octal_utf8_escapes`.
- **Existing Feature Tweak**: Upgraded `CommandPalette` (`apps/desktop/src/components/CommandPalette.tsx` + `App.tsx` + `styles.css`) with optional `shortcut?: string` `<kbd>` badges on registered actions (`Ctrl+K`, `/live`, `/git`, `/research`, `/rag`, `/hooks`, `/critique`, `/memory`, `/rewind`, `/compare`, `Settings`, etc.) plus a footer bar displaying the active execution mode (`Plan Mode (Read-Only)` / `Auto-Delegate` / `Standard`) and keyboard navigation hints (`↑↓ Navigate · ↵ Run · Esc Close`).
- **New Feature**: **Live Multimodal Mode (`/live`) — Skydive-Style Audio + Video/Screen + Image Workbench**, wired end-to-end across `sf-core::live_multimodal`, `sf-mock-server` (`/api/live/sessions*`), Tauri v2 IPC (`live_*`), and `LiveMultimodalDrawer.tsx` with polite Slot 4 capability gating (`checkCapability(modelSlots, "live_multimodal")`), 1-click jump to Settings → Model Setup, per-channel capture toggles (Mic Audio, Screen Share, Camera), `Local-First · No cloud capture` privacy badge, instant `Mute All` kill switch, live turn timeline with latency telemetry, and 1-click handoff to Chat or Artifact Canvas.

---

## 26. Hourly Pass Research Updates — Dec 19, 2026 — 1:00 PM PST

### Verified User Feedback Across Closed-Source AI Harnesses & Apps

1. **Google Gemini Canvas — Targeted Inline Editing & 1-Click Export vs. Whole-Reply Regeneration**
   - Source: [Android Police — "I stopped using Gemini like a normal chatbot after trying its Canvas workspace" (Dec 5, 2026)](https://www.androidpolice.com/i-stopped-using-gemini-like-a-normal-chatbot-after-trying-its-canvas-workspace/)
   - **Likes**: Users prefer Canvas over linear chat specifically because highlighting a narrow section lets them rewrite *only* those lines without regenerating and corrupting surrounding numbers, facts, or phrasing; desktop users also value the top Export menu with instant `.md` downloads and interactive live previews (flashcards, trackers).
   - **Dislikes**: Mobile/limited canvases fall back to whole-chat prompts and lack quick inline selection edits; floating UI overlays occasionally obscure bottom content.
   - **Super Forge Takeaway**: Upgraded **Artifact Canvas** with **Targeted Line-Range Editing** (`Edit Lines` bar) that rewrites only the selected line range while keeping all surrounding lines byte-for-byte intact and opening per-hunk diff review, plus a 1-click **Export `.md`** download button.

2. **OpenAI Codex Desktop (Windows App 26.1215.40051) — Input, Caret & Voice Stability Regressions**
   - Source: [OpenAI Developer Community — "Codex in Windows App 26.1215.40051: Voice unresponsive, missing text caret, and UI freezes" (Dec 19, 2026)](https://community.openai.com/t/codex-in-windows-app-26-1215-40051-voice-unresponsive-missing-text-caret-and-ui-freezes/1441129)
   - **Dislikes**: Users reported voice buttons silently doing nothing, invisible text insertion carets, sluggish window controls, and full UI freezes after restore—highlighting that desktop responsiveness and basic input reliability matter more than adding cloud chrome.
   - **Super Forge Takeaway**: Keep Super Forge's native Tauri v2 + Rust core fast, deterministic, and gated by full Playwright E2E + Rust workspace test suites on every pass.

3. **Anthropic Claude Cowork — Everyday Agent Utility vs. Exfiltration & Flakiness Concerns**
   - Source: [HackerApproved — "Claude Cowork: what 296 Hacker News commenters say" (Nov 2025 – Oct 2026)](https://hackerapproved.com/p/claude-cowork/)
   - **Likes & Dislikes**: Across 296 HN commenters (109 recommend, 41 mixed, 146 criticize; 43% approval share), users appreciate bringing agent capabilities to everyday non-coding workflows, while critics repeatedly warn about file exfiltration risks and flaky reliability.
   - **Super Forge Takeaway**: Reinforces Super Forge's local-first execution model, fail-closed lifecycle hooks (`/hooks`), and zero-cloud-capture guarantees across workbenches.

4. **Google Antigravity — Multi-Model & Interactive Prototyping Praise vs. Quota Cuts & Risky Actions**
   - Source: [HackerApproved — "Google Antigravity: what 816 Hacker News commenters say" (Nov 2025 – Oct 2026)](https://hackerapproved.com/p/google-antigravity/)
   - **Likes & Dislikes**: Across 816 HN commenters (198 recommend, 84 mixed, 534 criticize; 27% approval share), fans cite multi-model choice and rich interactive workflows, while critics cite sudden quota cuts, bugs, and risky agent actions.
   - **Super Forge Takeaway**: Shipped the **Local-First 3D Modeling Workbench (`/3d`)**—bringing interactive parametric 3D prototyping (6 watertight procedural primitives, live HTML5 Canvas orbit/wireframe/shaded viewport, exact geometry/manifold telemetry, real ASCII STL + Wavefront OBJ export, and 1-click Artifact Canvas handoff) 100% locally with zero quotas and zero external CDN dependencies.

### Shipped in This Pass (1:00 PM PST)
- **Bugfix**: Fixed Unicode word-boundary misclassification and UTF-8 char-boundary slice panic in `sf_decision::engine::contains_keyword_boundary` (`crates/sf-decision/src/engine.rs`) with 2 targeted regression tests.
- **Existing Feature Tweak**: Upgraded **Artifact Canvas** (`ArtifactCanvas.tsx`) with **Targeted Line-Range Editing** (`Edit Lines` preserving all untouched lines + per-hunk diff review) and 1-click **Export `.md`** download.
- **New Feature**: **Local-First 3D Modeling Workbench (`/3d`)**, wired end-to-end across `sf-core::modeling_3d`, `sf-mock-server` (`/api/modeling3d/*`), Tauri v2 IPC (`modeling3d_*`), and `Modeling3dDrawer.tsx`.


---

## 27. Hourly Pass Research Updates — Dec 19, 2026 — 2:00 PM PST

### Verified User Feedback Across Closed-Source AI Harnesses & Apps

1. **Google Gemini Notebook (formerly NotebookLM) — Audio Overviews: Brief, Deep Dive Interactive Q&A & Immersive Multi-Speaker Shows**
   - Sources:
     - [TechRepublic — "Gemini Notebook Immersive vs Deep Dive: Do You Really Need 10 AI Speakers?" (Dec 18, 2026)](https://www.techrepublic.com/article/news-gemini-notebook-immersive-vs-deep-dive/)
     - [The Next Web — "Gemini Notebook's new audio summaries add music, sound effects and accents" (Dec 2026)](https://thenextweb.com/news/google-gemini-notebook-immersive-audio-overviews-beta)
   - **Likes**: Users have generated more than 250 million Audio Overviews across Brief (single speaker, under 2 minutes), Deep Dive (two hosts with Interactive voice Q&A where users join during playback to ask clarifying follow-up questions), and the new Immersive beta (up to 10 speakers, customizable tone/style, 80+ languages). TechRepublic specifically highlights that Deep Dive's interactive Q&A is a killer capability that a bigger cast alone cannot replace.
   - **Dislikes / Limitations**: Cloud-only web/mobile rollout with unspecified daily generation limits on the web, potential audio glitches/hallucinations, and shared links cannot join Interactive Q&A.
   - **Super Forge Takeaway**: Shipped **Local-First Audio Overview Studio (`/audio`)**—turning local notes and active chat transcripts into citation-grounded Brief (1 speaker), Deep Dive (2 hosts + Interactive Q&A), or Panel (4 speakers) briefings with Conversational/Documentary/Debate/Study Guide styles, interactive playback controls, strict refusal to hallucinate when local sources lack evidence, Markdown (`.md`) & WebVTT (`.vtt`) export, and 1-click Artifact Canvas handoff—100% locally with zero quotas.

2. **OpenAI ChatGPT, Work & Codex — Pushback Against Merged Shared Usage Allowances**
   - Source: [Analytics India Magazine — "OpenAI Users Push Back Against ChatGPT, Work and Codex Usage Limit Merger" (Dec 18, 2026)](https://analyticsindiamag.com/ai-news/openai-users-push-back-against-chatgpt-work-and-codex-usage-limit-merger)
   - **Dislikes**: Following OpenAI's Dec 14, 2026 merger of ChatGPT, Work, and Codex into a single shared usage allowance, paying Plus/Pro/Business subscribers complained that intensive coding sessions in Codex can exhaust the allowance and lock them out of reasoning models in ChatGPT (and vice versa), forcing manual rationing across workflows.
   - **Super Forge Takeaway**: Upgraded **Transparent Usage & Cost Ledger (`/usage`)** with **Per-Workflow Daily Spend Caps & Daily Budget Share %** (`workflow_caps_usd`, `budget_share_percent`, `cap_status`), letting users isolate and cap spend per workflow (Chat, Compare, Sub-Agents, Scheduled Routines, Deep Research, Audio Overview) so one heavy workflow never silently consumes the entire daily allowance.

3. **OpenAI Codex Voice Mode — Natural Filler Handling vs. Code-Identifier Typing**
   - Source: [XDA Developers — "I stopped typing to Codex, and it turned into a completely different tool" (Dec 15, 2026)](https://www.xda-developers.com/stopped-typing-to-codex-and-it-turned-into-a-completely-different-tool/)
   - **Likes & Dislikes**: Users praised voice mode for cleanly stripping "umms, ahhs, stutters, and other vocal tics" while preserving intent and enabling multitasking without focus-lock, while noting they still revert to typing for specific code identifiers, file paths, and technical details.
   - **Super Forge Takeaway**: Validates Super Forge's local two-pass dictation cleanup (Polished vs. Verbatim styles) alongside keyboard-first slash commands and Command Palette shortcuts.

4. **Anthropic Claude Code (REPL / Code Mode) — Verification Trust & Silent Regressions**
   - Source: [GitHub — anthropics/claude-code Issue #116066: "Opus 5.5 quality dropped sharply this week, and REPL/code mode has no way to send feedback" (Dec 10–16, 2026)](https://github.com/anthropics/claude-code/issues/116066)
   - **Dislikes**: Users reported frustration when agents claim work is done without verifying it against the real branch/build, or state root causes before checking logs, alongside opaque cloud model behavior changes.
   - **Super Forge Takeaway**: Reinforces deterministic local-first tooling, transparent local model selection, and strict end-to-end verification across Rust + Playwright + Tauri release builds on every sprint pass.

### Shipped in This Pass (2:00 PM PST)
- **Bugfix**: Fixed two snippet-centering bugs in `sf_core::transcript::build_snippet` & `char_span_of` (`crates/sf-core/src/transcript.rs`): multi-space/multiline queries were not whitespace-normalized to match the flattened snippet text, and case-expanding Unicode characters (such as Turkish `'İ'` -> `"i\u{307}"`) failed `folded == needle` despite matching `count_occurrences`, causing `build_snippet` to fall back to offset `0`. Verified by 2 new regression tests (`build_snippet_centers_on_multiline_and_multi_space_query_matches` and `build_snippet_centers_on_unicode_case_expanding_match`).
- **Existing Feature Tweak**: Upgraded **Transparent Usage & Cost Ledger (`/usage`)** (`sf-core::usage`, `sf-mock-server`, Tauri IPC `update_usage_workflow_cap`, `UsageLedgerDrawer.tsx`) with **Per-Workflow Daily Spend Caps**, live `Healthy`/`Warning`/`Exceeded` per-workflow cap badges, and `% of daily budget` share per workflow.
- **New Feature**: **Local-First Audio Overview Studio (`/audio`)**, wired end-to-end across `sf-core::audio_overview`, `sf-mock-server` (`/api/audio-overview/*`), Tauri v2 IPC (`audio_overview_*`), `AudioOverviewDrawer.tsx` (with Command Palette `/audio`, playback transport, Interactive Host Q&A, `.md`/`.vtt` export, and Artifact Canvas handoff), and Playwright E2E tests.

