# Setup Guide

## Prerequisites

On a Mac, macOS 13 or later. On a PC, Windows 10 or 11. Intel Macs and Linux should build but are untested.

| Tool | Version | Install |
|------|---------|---------|
| Node.js | 22 or later | [nodejs.org](https://nodejs.org) |
| Rust | 1.88 or later | [rustup.rs](https://rustup.rs) |
| Platform tools | Xcode Command Line Tools on macOS | [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for every platform |

The locked dependencies set the Rust version: `time`, `image` and `cookie_store` need 1.88. `rust-version` in `src-tauri/Cargo.toml` says the same.

Verify your environment:

```bash
node --version
rustc --version
```

---

## Install

```bash
git clone https://github.com/mdobydullah/swor.git
cd swor
npm install
```

Cargo fetches the Rust dependencies on the first run. That build takes several minutes.

---

## Run

### Desktop app

```bash
npm run tauri dev
```

Opens the app with hot reload. Rust recompiles when something in `src-tauri/` changes.

### Frontend in a browser

```bash
npm run dev
```

Opens at `http://localhost:1420`. This is a developer tool for quick UI work, not a supported version of Swor. On-device transcription, the global shortcut, the floating pill, pasting and the tray are not available. Settings and notes are kept in the browser's `localStorage`.

---

## First Launch

New installs use On-device transcription. Download a model in **Settings → Transcription** and no API key is needed.

The Text Cleanup action is selected from the start. It does nothing until the provider in **Settings → Intelligence** (Groq at first) has a key.

Keys are optional and entered in Settings, never in `.env` files or source code:

| Provider | Used for | Get a key |
|----------|----------|-----------|
| Groq | Transcription and AI cleanup | [console.groq.com](https://console.groq.com) |
| OpenAI | Transcription and AI cleanup | [platform.openai.com](https://platform.openai.com/api-keys) |
| Custom endpoint | Any OpenAI-compatible API. Ollama works for AI cleanup only | Depends on the server |

Keys are stored unencrypted in `settings.json` in the app data folder:

| Platform | App data folder |
|----------|-----------------|
| macOS | `~/Library/Application Support/app.swor.dictate/` |
| Windows | `%APPDATA%\app.swor.dictate\` |
| Linux | `~/.local/share/app.swor.dictate/` |

---

## macOS Permissions in Development

macOS gives permissions to the app that started the process. Under `npm run tauri dev` that is your terminal or IDE, so allow **that app**, not Swor, to paste. Settings → Permissions shows that app's permissions too and says so in development builds. See [Accessibility Permission](../features/03-floating-volume-window.md#accessibility-permission-macos).

---

## Checks

```bash
npx tsc --noEmit
npx biome check <files you changed>
npx vite build --outDir /tmp/swor-build
cd src-tauri && cargo check && cargo test --lib
```

- `npm run lint` runs `biome check --apply ./src`. It rewrites every file it can fix under `src`, including ones you didn't touch.
- The frontend has no test runner. The Rust side has unit tests.

To test on-device transcription with real models and a 16 kHz mono 32-bit float clip:

```bash
cd src-tauri && SWOR_ASR_MODELS_DIR=<dir> SWOR_ASR_PCM=<file.f32> SWOR_ASR_LANG=en \
  cargo test --lib -- --ignored transcribes_real_audio --nocapture
```

---

## Troubleshooting

**Rust compile errors on first run**
> Run `rustup update stable` and try again.

**`port 1420 already in use`**
> Another dev server is running. Find it with `lsof -i :1420` on macOS or `netstat -ano | findstr :1420` on Windows and stop it.

**Text is copied but not pasted**
> On macOS the app that started Swor lacks the paste permission. See the section on macOS permissions above. On Windows the target app may run as administrator, which Swor can't paste into.

**Starting with a clean state**
> Quit Swor and move the app data folder away. It holds your settings, API keys, history, notes and downloaded models.

**CORS errors in browser dev mode**
> Vite proxies calls to Groq and OpenAI only. A custom endpoint has to allow the browser's origin. See [CORS Strategy](02-architecture.md#cors-strategy).
