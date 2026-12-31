# Architecture

## Recording Pipeline

The core flow from microphone to clean text:

```
[Mic] -> [MediaRecorder API] -> [audio chunks]
  -> [STT: device / OpenAI / Groq / custom] -> [raw text]
  -> [LLM cleanup: OpenAI / Groq / custom] -> [clean text]
```

### Quick Record Pipeline (Global Shortcut)

A separate flow for "record anywhere and paste" without leaving the current app:

```
[Global Shortcut (Option+S)] -> [show volume-float window]
  -> [background MediaRecorder] -> [API STT chunks in parallel]
  -> [LLM cleanup] -> [clipboard writeText]
  -> [simulate_paste (Cmd+V via osascript)]
  -> [hide float window] -> [toast: "Pasted" / "Copied" / "Failed"]
  -> [save to history]
```

- Auto-stops after 3 seconds of silence
- Pressing the shortcut again also stops recording
- Float window has a cancel button to abort
- Falls back to clipboard copy if accessibility permission is not granted
- Requires API STT (OpenAI / Groq / Custom) — device STT not supported in background

---

## Audio Chunking Strategy

- Split audio every **30 seconds** OR on **1.5 second silence**
- Send chunks to the STT API in **parallel** (`Promise.all`)
- Stream results progressively to UI as each chunk completes
- Final single cleanup pass after all chunks are joined
- Always pass `language` hint (`"bn"` or `"en"`) to reduce latency
- Compress to **opus** format before upload (smallest size, best quality)
- Hard limit: each chunk must be **under 25MB** (OpenAI limit)
- Skip LLM cleanup if text is **under 5 words**

---

## Service Layer

All external API calls live in `src/services/`. Components and stores never call APIs directly.

| Service | File | Purpose |
|---------|------|---------|
| **STT Dispatcher** | `sttService.ts` | Routes transcription to the correct provider based on settings |
| **LLM Cleanup** | `llmService.ts` | Sends raw text to an LLM for cleanup and tone transformation |
| **Audio Recorder** | `audioRecorderService.ts` | MediaRecorder wrapper with chunking, silence detection, and volume levels |
| **Storage** | `storageService.ts` | Read/write transcript history to Tauri Store |
| **Shortcut** | `shortcutService.ts` | Global shortcut registration + clipboard + paste simulation |
| **Float Window** | `floatWindowService.ts` | Show/hide the volume-float window |
| **HTTP Proxy** | `src/lib/http.ts` | Routes fetch calls through Rust in Tauri, through Vite proxy in browser |

### CORS Strategy

| Context | How API calls are made |
|---------|----------------------|
| **Tauri app** (dev + prod) | `invoke("http_post", ...)` -> Rust `reqwest` -> direct HTTPS |
| **Browser dev** (`npm run dev`) | `fetch("/groq-api/...")` -> Vite proxy -> `api.groq.com` |

Detection: `window.__TAURI_INTERNALS__` or `window.__TAURI__`.

---

## State Management (Zustand Stores)

| Store | File | Persisted | Purpose |
|-------|------|-----------|---------|
| **Recording** | `recordingStore.ts` | Partially (language, tone prefs) | Recording state, language, tone mode |
| **Transcript** | `transcriptStore.ts` | No (session only) | Current transcript raw/clean text |
| **Settings** | `settingsStore.ts` | Yes (Tauri Store) | API keys, providers, models, preferences |
| **Settings Modal** | `settingsModalStore.ts` | No | Modal open/close state |

### Persistence Pattern

Settings persist to `@tauri-apps/plugin-store` in Tauri, with `localStorage` fallback in browser dev mode:

```typescript
import { create } from "zustand";
import { persist } from "zustand/middleware";

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({ /* ... */ }),
    { name: "settings-store" }
  )
);
```

---

## Rust Backend (src-tauri)

Tauri commands exposed to the frontend:

| Command | File | Purpose |
|---------|------|---------|
| `http_post` | `commands/http.rs` | Proxy HTTP POST through Rust (bypasses CORS) |
| `save_focus` | `commands/window.rs` | Capture frontmost app PID before showing float |
| `restore_focus` | `commands/window.rs` | Re-activate saved PID app |
| `show_float_window` | `commands/window.rs` | Show + position the float window |
| `hide_float_window` | `commands/window.rs` | Hide the float window |
| `hide_and_paste` | `commands/paste.rs` | Atomic: hide float + restore focus + simulate Cmd+V |

### Tauri Windows

| Window | Label | Purpose |
|--------|-------|---------|
| Main | `main` | Primary app window |
| Volume Float | `volume-float` | Small always-on-top pill during quick record |

---

## Routing

Routes managed by TanStack Router:

| Route | Page | Purpose |
|-------|------|---------|
| `/` | `RecordingPage` | Main recording screen |
| `/transcript/:id` | `TranscriptPage` | View/edit transcript result |
| `/history` | `HistoryPage` | Past transcripts list |

Settings is a modal overlay, not a route.

---

## Navigation Layout

- **Desktop (>= md):** Left sidebar with icons + labels
- **Mobile (< md):** Bottom tab bar with icons
- Layout switches based on Tailwind breakpoints
