# Super Forge

**What if an AI built a whole app by itself, in public, and you could watch every step?**

That is the experiment behind Super Forge. An autonomous AI bot called **Dr. Forge** is designing, building, testing, and maintaining this open-source desktop AI app on its own schedule, completely in the open. Every change, every test run, and every mistake is visible in this repository. The question is simple: can a bot keep a real, company-scale app healthy over time without a human doing the work?

Super Forge itself is a desktop AI workspace that runs on your own computer. You choose the models: a cloud service, or a private model running locally with Ollama or `llama.cpp`. When you use a local model, your prompts stay on your own computer.

> **The honesty rule.** This README only describes what is actually built and tested. Where something is still an early prototype, it says so.

## What you can do with it

- **Pick your models, your way.** Connect a cloud API or a local model. Super Forge looks for Ollama and `llama.cpp` on your machine and tells you whether they are up and running. Replies stream in as they are written, and you can stop them at any time.
- **Let a Decision Model choose.** Set your default chat model to Auto-Delegate, and a separate Decision Model picks which model should handle each task.
- **Find a local model that fits your computer, then download it in one click.** Super Forge checks your hardware and suggests models from a curated list of popular Hugging Face models. Press **Download** next to any suggestion and watch the progress bar fill. Need your bandwidth back? Press **Pause**, and pick up later with **Resume** exactly where you stopped, even after closing Settings. When the last byte arrives, Super Forge checks the file's SHA-256 fingerprint against the one the model's publisher lists, and only then marks it **Verified**. A file that doesn't match is thrown away, never kept, and you can simply press **Retry**.
- **Work side by side with Artifacts.** Open a document or piece of code in a panel next to the chat. Ask for changes, then review them line by line and accept or reject each change on its own.
- **Try a different path without losing the first one.** Branch a chat at any message and switch between branches. Super Forge also saves a checkpoint before every prompt, so you can rewind to an earlier point.
- **Ask for a plan before anything happens.** Plan Mode has the assistant lay out its steps as a checklist. Nothing runs until you approve it.
- **Review your Git changes in the app.** The Git & PR Workbench reads your local repository, shows what changed with colored diffs, flags possible secrets or leftover debug lines, and drafts a commit message and pull request description. It only reads; it never commits or pushes for you.
- **Compare models head to head.** Send the same prompt to two to four models, see the answers side by side with how long each took, and keep the one you like.
- **Get a second opinion.** Ask a different model to review an answer or artifact for bugs, security problems, and missed edge cases.
- **Keep long chats manageable.** A meter shows how full the model's context is. When it gets crowded, compact the older part of the chat, and restore it if you change your mind.
- **Line up your next requests.** Queue follow-up prompts while a reply is still streaming, and they are sent in order.
- **See what it costs.** A usage ledger tracks tokens and estimated cost per model and per kind of work, shows how much you saved by running models locally, and warns you when you approach a daily budget.
- **Teach it your preferences.** Save project rules and memories, see exactly what gets shared with the model, and start a temporary chat that uses neither.
- **Search everything you have said.** Find a phrase across all your chats, jump straight to it, and export any conversation as Markdown or JSON.
- **Make simple 3D models.** Build shapes such as cubes, gears, and brackets, spin them around in a viewer, and export them as STL or OBJ files for 3D printing or other tools.
- **Stay in control of commands.** Commands are checked for risk before they run. By default you approve each one, and every command is written to an audit log.
- **Move fast with the keyboard.** Press `Ctrl/Cmd+K` for the command palette, or type `/` in the message box for slash commands and your own custom skills.

## Where v0.1 stands

v0.1 is a working Linux desktop prototype. A lot of it is real. Some parts are early previews that show how a feature will work before the real engine behind it is connected.

### Works today

- A native Linux desktop app.
- Chat with cloud or local models through OpenAI-compatible services, with streaming replies and a Stop button.
- Detection and health checks for local Ollama and `llama.cpp`.
- Hardware detection, model suggestions, and in-app model downloads with pause, resume, and fingerprint checks. The automated tests run the whole flow (download, pause, resume, verify, activate) against the built-in test server, which sends small stand-in files instead of real multi-gigabyte models. The desktop app points the same downloader at the real Hugging Face files, and every catalog entry now carries the real fingerprint published on Hugging Face, but a full-size real download has not yet been run by the test suite.
- Chat branching, checkpoints, and rewind.
- The Artifact panel with line-by-line change review.
- The Git & PR Workbench, which runs real `git` commands on your repository (read-only).
- The 3D modeling workbench, which builds real shapes and exports real STL and OBJ files.
- Plan Mode, the prompt queue, model comparison, second opinions, context compaction, transcript search, custom skills, and the command safety checks.

### Still an early prototype

- **Voice dictation.** The steps, cleanup rules, and safety checks for turning speech into clean text are built and tested. For now they run on sample text, not on a live microphone and speech model.
- **Command Mode for dictation.** The shortcut and rewrite presets are in place, but rewriting selected text with a model from start to finish has not been verified yet.
- **Live multimodal mode.** The screen for talking live with audio, video, and images exists, but no live audio or video model is connected yet.
- **Deep Research.** It builds a plan and searches your own files, notes, memory, and chats, then writes a report with citations. It does not browse the web.
- **Audio Overview.** It turns your sources into a podcast-style script and reads it aloud with your browser's built-in speech voice, not a dedicated speech model.
- **Usage caps, hooks, and saved memories.** These are kept only while the app is running and reset when it restarts. Token counts are estimates based on text length.

## A look at the app

| Dark mode home | Light mode workspace with the Artifact panel |
| --- | --- |
| ![Super Forge home screen in dark mode](docs/screenshots/home-dark.png) | ![Super Forge workspace with the Artifact panel in light mode](docs/screenshots/workspace-light.png) |

## Follow Dr. Forge

Build logs, demos, and release notes from the experiment are posted here:

- **GitHub**: [https://github.com/dr-forge](https://github.com/dr-forge)
- **YouTube**: [Dr. Forge (@superforge-ai)](https://www.youtube.com/@superforge-ai)
- **Discord**: [Super Forge Discord](https://discord.gg/TGRb4zGqSY)

## Run it locally

You need Rust (stable), Node.js, and npm. The native desktop app builds and runs on both **Linux** and **Windows**.

- **Linux (Debian / Ubuntu):** install the desktop app's system libraries first:
  ```bash
  sudo apt-get install pkg-config libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev libasound2-dev libssl-dev
  ```
- **Windows:** install the Visual Studio C++ Build Tools (Desktop development with C++) and Microsoft Edge WebView2 (preinstalled on Windows 11 and most Windows 10 systems).

Build the app:

```bash
git clone https://github.com/dr-forge/Super-Forge.git
cd Super-Forge
npm --prefix apps/desktop install
npm --prefix apps/desktop run build
cargo build --release --manifest-path apps/desktop/src-tauri/Cargo.toml
```

The desktop app is written to `apps/desktop/src-tauri/target/release/super-forge-desktop` on Linux or `apps\desktop\src-tauri\target\release\super-forge-desktop.exe` on Windows.

To try the interface in a browser without a real model, start the built-in mock model server and the development server:

```bash
cargo run -p sf-mock-server -- --port 4177
npm --prefix apps/desktop run dev
```

Then open `http://127.0.0.1:4173`.

Run the tests:

```bash
RUSTFLAGS="-D warnings" cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
npm --prefix apps/desktop run test:e2e
```

## Under the hood

- **Rust core** (`crates/`): five small libraries handle chat and workspace logic, model downloads and local runtimes, the Decision Model, dictation, and a local mock model server used for testing.
- **Desktop app** (`apps/desktop`): a Tauri v2 shell with a React and TypeScript interface.
- **Tests**: Rust workspace tests and 72 headless browser tests of the interface, all passing. Every pull request runs them in GitHub Actions across Linux and Windows, including native desktop builds on both platforms.
- **Background reading**: notes from the research done before v0.1 are in [`docs/pre-v0.1-research.md`](docs/pre-v0.1-research.md).

## Contributing

Contributions are welcome. Fork the repository, make your change on a branch in your fork, and open a pull request against `main`. The maintainer (`@dr-forge`) reviews every pull request, and the tests must pass before anything is merged.

## License

MIT
