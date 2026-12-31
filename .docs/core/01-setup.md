# Setup Guide

## Prerequisites

| Tool | Version | Install |
|------|---------|---------|
| Node.js | 22+ LTS | [nodejs.org](https://nodejs.org) |
| Rust | latest stable | `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs \| sh` |
| Xcode | 15+ (macOS/iOS only) | Mac App Store |
| Android Studio | latest (Android only) | [developer.android.com](https://developer.android.com/studio) |

Verify your environment:

```bash
node --version    # v22+
npm --version     # 10+
rustc --version   # 1.77+
cargo --version
```

---

## Install

```bash
# 1. Clone the repo
git clone <repo-url>
cd swor

# 2. Install JS dependencies
npm install

# 3. Install Rust dependencies (first time — fetches crates)
cd src-tauri && cargo fetch && cd ..
```

---

## API Keys

Keys are stored securely via Tauri's plugin-store — never in `.env` files or source code.

On first launch, go to **Settings** and configure:

| Key | Required | Purpose |
|-----|----------|---------|
| `GROQ_API_KEY` | Recommended | Free-tier STT + AI cleanup ([console.groq.com](https://console.groq.com)) |
| `OPENAI_API_KEY` | Optional | Premium STT + AI cleanup ([platform.openai.com](https://platform.openai.com)) |
| Custom endpoint | Optional | Any OpenAI-compatible API (Ollama, LM Studio, etc.) |

---

## Run

### macOS Desktop (primary development)

```bash
npm run tauri dev
```

Opens a native macOS window with hot-reload. Rust recompiles automatically on `src-tauri/` changes.

### Web Only (React, no Tauri)

```bash
npm run dev
```

Opens at `http://localhost:1420`. Tauri APIs are stubbed — useful for fast UI iteration.

### iOS Simulator

```bash
npm run tauri ios dev
```

Requires Xcode + iOS simulator.

### Android Emulator

```bash
npm run tauri android dev
```

Requires Android Studio + running emulator.

---

## Lint & Format

```bash
# Check + auto-fix
npm run lint

# Format only
npm run format
```

Uses [Biome](https://biomejs.dev) — replaces ESLint + Prettier.

---

## Tests

```bash
# Unit tests (Vitest)
npm run test

# Watch mode
npm run test:watch

# E2E tests (Playwright)
npm run test:e2e
```

---

## Troubleshooting

**Rust compile errors on first run**
> Run `rustup update stable` then retry.

**`port 1420 already in use`**
> Kill the process: `lsof -ti:1420 | xargs kill`

**iOS build fails with signing error**
> Open `src-tauri/gen/apple/swor.xcodeproj` in Xcode and set your Team ID under Signing & Capabilities.

**Stronghold/store init error in dev**
> Delete `~/Library/Application Support/swor/` (macOS) or `~/.local/share/swor/` (Linux) to reset the vault.

**CORS errors in browser dev mode**
> API calls are proxied through Vite in browser dev mode. In Tauri dev mode, calls go through the Rust `http_post` command which bypasses CORS. See [Architecture](02-architecture.md) for details.
