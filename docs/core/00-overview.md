# Swor: Overview

## What is Swor?

Swor is a desktop voice dictation app. Speak and Swor transcribes your voice, cleans up filler words, fixes errors and rewrites the text in the tone you choose: casual, formal, email, SMS and more or one you write yourself. A global shortcut does all of this from any app and pastes the result there.

**Languages:** New installs start with English. Users add any language Whisper or the on-device models know or a custom code. See [Multi-Language Support](../features/05-multi-language.md).

**Platforms:** Desktop only. macOS 13 or later is supported and tested on Apple Silicon. Windows 10 and 11 are supported on 64-bit PCs and tested on Windows 11. Linux should build but is untested, see the [release plan](03-build-and-publish.md). `npm run dev` runs the frontend in a browser as a developer tool, without the Tauri features.

---

## Tech Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Shell** | Tauri 2 (Rust) | Native windows, tray, global shortcut, pasting |
| **On-device speech** | TinyASR (Rust) | Offline transcription |
| **Frontend** | React 19 + TypeScript 5 | UI framework |
| **Build** | Vite 6 | Dev server and bundler |
| **Styling** | Tailwind CSS v4 + own component set | Design tokens in `globals.css`, components in `components/ui/` |
| **Icons** | Lucide React | Icon set |
| **Animations** | Framer Motion | Menus, dialogs and toasts |
| **State** | Zustand | Global app state |
| **Async state** | TanStack Query v5 | On-device models, provider model lists, app version |
| **Routing** | TanStack Router | Type-safe routing |
| **Validation** | Zod | API and backend responses |
| **Audio** | MediaRecorder API | Recording in the webview |
| **HTTP** | Rust `reqwest` and `@tauri-apps/plugin-http` | API calls without CORS limits |
| **Storage** | `@tauri-apps/plugin-store` | JSON files in the app data folder |
| **Linting** | Biome | Linting + formatting |
| **Testing** | `cargo test` | Rust unit tests. The frontend has no test runner |

---

## Project Structure

```
swor/
├── src/                          # React frontend
│   ├── main.tsx                  # Entry point
│   ├── App.tsx                   # Query client, store hydration, router
│   ├── routeTree.tsx             # Routes
│   ├── volume-float.html / .ts   # Floating pill (no React)
│   ├── components/               # Shared components
│   │   ├── ui/                   # Design system primitives
│   │   ├── AppLayout.tsx         # Sidebar, shortcut registration, dialogs
│   │   ├── AccessibilityDialog.tsx # Explains macOS's paste permission
│   │   ├── LocalModelList.tsx    # On-device model downloads
│   │   └── LevelMeter.tsx        # Microphone level while recording
│   ├── pages/
│   │   ├── RecordingPage.tsx     # Main recording screen
│   │   ├── TranscriptPage.tsx    # Result screen
│   │   ├── NotesPage.tsx         # Notes and folders
│   │   ├── HistoryPage.tsx       # Past transcripts
│   │   ├── SettingsPage.tsx      # Settings dialog and its navigation
│   │   └── settings/             # One file per settings section
│   ├── hooks/
│   │   ├── useRecording.ts       # Record page
│   │   ├── useNoteRecording.ts   # Voice input in Notes
│   │   ├── useQuickRecord.ts     # Global shortcut: record, clean up, paste
│   │   ├── useCloseToMenuBar.ts  # Closing the window keeps Swor running
│   │   ├── useSTTReadiness.ts    # Can the chosen language be transcribed?
│   │   └── useSystemSettings.ts  # Login item at startup, minimize handling
│   ├── services/                 # API calls and Tauri commands, see Architecture
│   ├── stores/                   # Zustand stores
│   ├── types/                    # Shared types
│   ├── lib/
│   │   ├── providerSetup.ts      # Where requests go. The only source of a base URL
│   │   ├── apiError.ts           # Readable messages for API errors
│   │   ├── languageCatalog.ts    # The languages Whisper or the on-device models know
│   │   ├── languages.ts          # Language names, search, status per engine
│   │   ├── settingsMigration.ts  # Settings from older versions
│   │   ├── settingsSchema.ts     # What an imported setting may be
│   │   ├── shortcut.ts           # Shortcut names, capture and key symbols
│   │   └── constants.ts          # API URLs, default cleanup prompt
│   └── styles/globals.css        # Tailwind v4 theme + CSS variables
├── src-tauri/                    # Rust / Tauri backend
│   ├── src/
│   │   ├── main.rs               # Binary entry point
│   │   ├── lib.rs                # Plugins, tray, command registration
│   │   └── commands/
│   │       ├── asr.rs            # On-device models and transcription
│   │       ├── asr_packs.rs      # Catalog of the on-device models
│   │       ├── http.rs           # HTTP GET and POST proxy (bypasses CORS)
│   │       ├── login_item.rs     # The login item on macOS and Windows
│   │       ├── paste.rs          # Paste into the target app
│   │       ├── permissions.rs    # macOS permissions, microphone for the Windows webview
│   │       ├── window.rs         # Float, focus, tray, keeping the webview alive
│   │       └── storage.rs        # Saves stores without risking the old file
│   ├── capabilities/             # Permissions per window
│   ├── Cargo.toml
│   └── tauri.conf.json
├── scripts/
│   └── update-manifest.mjs       # Adds a build to latest.json, the file updates are found with
├── docs/                         # Project documentation (you are here)
├── CONTRIBUTING.md
└── CLAUDE.md                     # AI assistant instructions
```

---

## Key Concepts

- **BYOK (Bring Your Own Key):** Swor is free and open source. For cloud engines, users provide their own API keys for OpenAI, Groq or any OpenAI-compatible provider.
- **On-device STT:** The default. Transcribes offline after a one-time model download.
- **API STT:** Transcription through OpenAI, Groq or a custom endpoint.
- **AI cleanup:** An optional LLM pass that removes filler words, fixes errors and applies a tone.
- **One provider at a time:** Requests only go to the provider the user selected. There is no fallback to another one.
- **Quick record:** A global shortcut that records, transcribes, cleans up and pastes text into any app.
- **Float window:** A small always-on-top pill that shows the state of a quick record.
