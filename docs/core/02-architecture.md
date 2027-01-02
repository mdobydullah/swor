# Architecture

## Recording Pipeline

The core flow from microphone to clean text:

```
[Mic] -> [MediaRecorder API] -> [audio chunks]
  -> [STT: on-device / OpenAI / Groq / custom] -> [raw text]
  -> [selected actions: OpenAI / Groq / custom] -> [clean text]
```

### Quick Record Pipeline (Global Shortcut)

A separate flow for "record anywhere and paste" without leaving the current app:

```
[Global shortcut (Alt+D, Option+D on macOS)] -> [show volume-float window]
  -> [background MediaRecorder] -> [STT chunks in parallel]
  -> [selected actions] -> [clipboard writeText]
  -> [hide float, restore focus, Cmd+V via osascript (Ctrl+V elsewhere)]
  -> [save to history] -> [notice in the float if something went wrong]
```

- Auto-stops after 3 seconds of silence. Settings can change that or turn it off
- Pressing the shortcut again also stops recording
- The float window has pause, stop and discard buttons
- Falls back to clipboard copy if macOS's Accessibility permission is not granted (explained once, on the first shortcut press without it)
- Works with every engine: On-device, OpenAI, Groq and Custom
- When Swor's own text field has focus, the text is inserted there without the clipboard

See [Floating Volume Window & Quick Record](../features/03-floating-volume-window.md).

---

## Audio Chunking Strategy

- A new chunk starts every **30 seconds** or after **1.5 seconds of silence** following speech
- Each chunk is a complete file (the recorder stops and restarts), because STT APIs reject WebM fragments
- Format: WebM with **opus** where the webview supports it, otherwise MP4. A chunk stays far below OpenAI's 25 MB limit
- Chunks are transcribed in **parallel** and their text is added in order
- The chosen language goes along as the `language` hint. It is left out for Auto-detect
- On the Record page and in quick record, actions run once on the joined text. With [Paste while you speak](../features/03-floating-volume-window.md#paste-while-you-speak) quick record pastes after each chunk and runs no actions or, if the user chose that, runs them on each piece. In Notes they run on each chunk
- Cleanup is skipped if the text is **under 5 words**

---

## Service Layer

All external API calls live in `src/services/`. Components and stores never call APIs directly. The base URL always comes from `src/lib/providerSetup.ts` (`resolveProvider` or `resolveServer` where no model is needed), so a request can only go to the provider the user selected. The one exception is the check for updates, which the updater plugin sends to GitHub Releases (`plugins.updater.endpoints` in `tauri.conf.json`).

| Service | File | Purpose |
|---------|------|---------|
| **STT Dispatcher** | `sttService.ts` | Routes transcription to the correct provider based on settings |
| **Local STT** | `localSttService.ts` | On-device models: download, delete, decode audio, transcribe |
| **LLM Cleanup** | `llmService.ts` | Sends raw text to an LLM for cleanup and tone transformation |
| **Models** | `modelService.ts` | Lists a provider's models, for Settings only |
| **Sounds** | `soundService.ts` | Quick record's start, stop, cancel and error sounds |
| **Audio Recorder** | `audioRecorderService.ts` | MediaRecorder wrapper with chunking, silence detection and volume levels |
| **Microphone** | `microphoneService.ts` | Opens the chosen microphone or the system default, lists the connected ones |
| **Storage** | `storageService.ts` | Transcript history in Tauri Store: the newest 100, 1,000 or all, as set |
| **Notes Storage** | `notesStorageService.ts` | Notes and folders in Tauri Store |
| **Export / Import** | `exportImportService.ts` | Settings and notes as JSON files, history as JSON or Markdown |
| **Shortcut** | `shortcutService.ts` | Global shortcut registration + clipboard + paste simulation |
| **Float Window** | `floatWindowService.ts` | Show/hide the volume-float window |
| **Permissions** | `permissionService.ts` | macOS permissions (microphone, pasting, System Events): check and request |
| **Login Item** | `loginItemService.ts` | Opening Swor at login: real state, on and off |
| **Update** | `updateService.ts` | Checks GitHub Releases for a newer version at startup, installs it and restarts Swor |
| **App** | `appService.ts` | App version |
| **HTTP Proxy** | `src/lib/http.ts` | Routes fetch calls through Rust in Tauri, through Vite proxy in browser. Every request has a time limit |

### CORS Strategy

| Context | How API calls are made |
|---------|----------------------|
| **Tauri app**, text cleanup | `invoke("http_post", ...)` -> Rust `reqwest` -> provider |
| **Tauri app**, model lists | `invoke("http_get", ...)` -> Rust `reqwest` -> provider |
| **Tauri app**, transcription | `fetch` from `@tauri-apps/plugin-http` (supports file uploads) -> provider |
| **Browser dev** (`npm run dev`) | `fetch("/groq-api/...")` or `fetch("/openai-api/...")` -> Vite proxy -> provider |

Detection: `window.__TAURI_INTERNALS__` or `window.__TAURI__`.

---

## State Management (Zustand Stores)

| Store | File | Persisted | Purpose |
|-------|------|-----------|---------|
| **Recording** | `recordingStore.ts` | Partially (language, tone, selected actions) | Recording state and the current choices |
| **Notes** | `notesStore.ts` | Partially (selection, collapsed folders) | Folders and notes |
| **Transcript** | `transcriptStore.ts` | No (session only) | Transcripts of this session, raw and clean |
| **Settings** | `settingsStore.ts` | Yes (Tauri Store) | API keys, providers, models, preferences |
| **Settings Modal** | `settingsModalStore.ts` | No | Open state and section |
| **Shortcuts** | `shortcutStore.ts` | No | Why the system refused a shortcut |
| **Update** | `updateStore.ts` | No | Where an update stands: checking, available, installing, failed |

### Persistence Pattern

Settings persist to `@tauri-apps/plugin-store` in Tauri, with `localStorage` fallback in browser dev mode:

```typescript
export const useSettingsStore = create<SettingsStore>()(
  persist((set) => ({ /* ... */ }), {
    name: "settings",
    storage: createJSONStorage(() => createTauriStorage("settings.json")),
  })
);
```

Files in the app data folder: `settings.json`, `recording.json`, `history.json`, `notes.json`, `notes-ui.json`, `float-position.json` and `models/tinyasr/`.

### Saving Files

The store plugin writes straight over the old file, so a crash halfway would lose it. `openStore` (`src/lib/tauriStorage.ts`) turns the plugin's own saving off and saves with the Rust command `save_store`: it writes a temporary file in the same folder, flushes it to disk and renames it over the old one. `save_on_exit` does the same when Swor quits, before the plugin would write. A new store needs its name in `STORES` in `commands/storage.rs`.

---

## Rust Backend (src-tauri)

Tauri commands exposed to the frontend:

| Command | File | Purpose |
|---------|------|---------|
| `asr_list_models`, `asr_download_model`, `asr_delete_model` | `commands/asr.rs` | Manage on-device models |
| `asr_check_ready`, `asr_transcribe` | `commands/asr.rs` | Transcribe on-device |
| `check_accessibility_access`, `request_accessibility_access` | `commands/permissions.rs` | macOS paste permission |
| `check_login_item` | `commands/login_item.rs` | Whether the login item points at another place, on macOS also whether macOS blocks it |
| `save_store` | `commands/storage.rs` | Save a store file without risking the old one |
| `http_get`, `http_post` | `commands/http.rs` | Proxy HTTP requests through Rust (bypasses CORS), with a time limit |
| `save_focus` | `commands/window.rs` | Choose the paste target (Swor or another app) before showing the float |
| `show_float_window` | `commands/window.rs` | Show + position the float window |
| `hide_float_window` | `commands/window.rs` | Hide the float window |
| `hide_and_paste` | `commands/paste.rs` | Atomic: hide float + restore focus + simulate Cmd+V (Ctrl+V on Windows and Linux) |
| `paste_if_frontmost` | `commands/paste.rs` | Paste during a recording, only if the target app is in front |

The other window commands (notices, tray, keeping the webview alive) are listed in [Rust Commands](../features/03-floating-volume-window.md#rust-commands).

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
| `/transcript/$id` | `TranscriptPage` | View/edit transcript result |
| `/history` | `HistoryPage` | Past transcripts list |
| `/notes` | `NotesPage` | Notes and folders |

Settings is a modal overlay, not a route.

---

## Navigation Layout

A left sidebar holds the pages, Settings and the theme toggle. The desktop window is at least 800 px wide, so the narrow layout with a bottom tab bar (below 768 px) only appears in browser dev mode.
