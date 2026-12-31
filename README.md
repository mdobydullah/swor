# Swor

AI-powered voice dictation with tone and style transformation. Speak naturally - Swor transcribes, cleans up filler words, fixes errors, and transforms your text into the tone you want.

Built with Tauri 2 + React + TypeScript. Runs on macOS, Windows, Linux, iOS, Android, and Web.

---

## Features

- **Voice to Text** — Record and transcribe using device speech, OpenAI Whisper, Groq, or any OpenAI-compatible API
- **AI Cleanup** — Removes filler words (um, uh, like, basically), fixes errors, adds punctuation
- **Tone Transformation** — Casual, Formal, Email, SMS, Pure Bangla, English, Expand, Simplify
- **Quick Record** — Global keyboard shortcut records, transcribes, cleans, and pastes text into any app
- **Floating Volume Window** — Small always-on-top pill shows recording status during quick record
- **Multi-Language** — English and Bangla built-in, easy to add more
- **BYOK** — Bring your own API keys. Swor is free — connect OpenAI, Groq, or any compatible provider
- **History** — All transcripts saved locally with search
- **Dark / Light Mode** — Follows system preference, user-overridable

---

## Quick Start

### Prerequisites

- [Node.js](https://nodejs.org) 22+
- [Rust](https://rustup.rs) (latest stable)

### Install & Run

```bash
git clone https://github.com/sworapp/swor.git
cd swor
npm install

# macOS / Windows / Linux desktop
npm run tauri dev

# Web only (no Tauri features)
npm run dev
```

See [Setup Guide](.docs/core/01-setup.md) for iOS, Android, and troubleshooting.

---

## Screenshots

<!-- TODO: Add screenshots -->

---

## Tech Stack

| | Technology |
|-|-----------|
| Shell | Tauri 2 (Rust) |
| Frontend | React 19 + TypeScript 5 |
| Build | Vite 6 |
| Styling | Tailwind CSS v4 + shadcn/ui |
| State | Zustand |
| Routing | TanStack Router |
| Linting | Biome |

---

## How It Works

```
Mic -> MediaRecorder -> Audio Chunks
  -> STT (Device / OpenAI / Groq / Custom) -> Raw Text
  -> LLM Cleanup (OpenAI / Groq / Custom) -> Clean Text
```

**Quick Record** adds a global shortcut that records in the background, transcribes, cleans, and pastes the result directly into your current app.

See [Architecture](.docs/core/02-architecture.md) for the full data flow.

---

## Documentation

| Doc | Description |
|-----|-------------|
| [Overview](.docs/core/00-overview.md) | Tech stack, project structure |
| [Setup](.docs/core/01-setup.md) | Prerequisites, install, run, troubleshoot |
| [Architecture](.docs/core/02-architecture.md) | Pipelines, services, stores, data flow |
| [Build & Publish](.docs/core/03-build-and-publish.md) | Production builds, signing, CI, app stores |
| [Recording & STT](.docs/features/00-recording-and-stt.md) | Audio recording, chunking, STT providers |
| [AI Text Cleanup](.docs/features/01-ai-text-cleanup.md) | LLM cleanup, tone modes, system prompt |
| [Settings](.docs/features/02-settings.md) | Settings UI, provider configuration |
| [Floating Window](.docs/features/03-floating-volume-window.md) | Quick record, global shortcut, auto-paste |
| [Theming](.docs/features/04-theming.md) | Dark/light mode, color tokens |
| [Multi-Language](.docs/features/05-multi-language.md) | Language support, adding new languages |
| [Code Style](.docs/contributing/00-code-style.md) | Conventions, constraints, patterns |

---

## Contributing

1. Fork the repo
2. Create a feature branch (`git checkout -b feat/my-feature`)
3. Read the [Code Style Guide](.docs/contributing/00-code-style.md)
4. Make your changes
5. Run `npm run lint` and `npm run test`
6. Commit using [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, etc.)
7. Open a pull request

---

## License

<!-- TODO: Choose a license -->

---

## Acknowledgments

- [Tauri](https://tauri.app) — Cross-platform app framework
- [shadcn/ui](https://ui.shadcn.com) — Component library
- [Groq](https://groq.com) — Fast free-tier AI inference
- [OpenAI Whisper](https://openai.com/research/whisper) — Speech-to-text model
