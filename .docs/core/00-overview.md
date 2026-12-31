# Swor — Overview

## What is Swor?

Swor is a cross-platform AI-powered voice dictation app with tone and style transformation. Speak naturally, and Swor transcribes your voice, cleans up filler words, fixes errors, and transforms the text into your desired tone — casual, formal, email, SMS, and more.

**Primary languages:** English and Bangla (Bengali), with an extensible multi-language architecture.

**Platforms:** macOS, Windows, Linux, iOS, Android, and Web (React frontend).

---

## Tech Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Shell** | Tauri 2 (Rust) | Cross-platform native wrapper |
| **Frontend** | React 19 + TypeScript 5 | UI framework |
| **Build** | Vite 6 | Dev server and bundler |
| **Styling** | Tailwind CSS v4 + shadcn/ui | Utility CSS + component library |
| **Icons** | Lucide React | Icon set |
| **Animations** | Framer Motion | Mic pulse, page transitions |
| **State** | Zustand | Global app state |
| **Async State** | TanStack Query v5 | API calls, caching |
| **Routing** | TanStack Router | Type-safe routing |
| **Forms** | React Hook Form + Zod | Form handling + validation |
| **Audio** | MediaRecorder API | Browser-side audio recording |
| **HTTP** | Native `fetch` | API calls (no axios needed) |
| **Storage** | @tauri-apps/plugin-store | Persistent key-value storage |
| **Linting** | Biome | Linting + formatting (replaces ESLint + Prettier) |
| **Testing** | Vitest + Playwright | Unit + E2E tests |

---

## Project Structure

```
swor/
├── src/                          # React frontend
│   ├── main.tsx                  # Entry point
│   ├── App.tsx                   # Router setup
│   ├── components/
│   │   ├── ui/                   # shadcn/ui components (auto-generated)
│   │   ├── ToneSelector.tsx      # Tone mode picker
│   │   ├── LanguageSelector.tsx  # Language picker (EN / BN / Auto)
│   │   ├── Toast.tsx             # Reusable toast notification
│   │   ├── AppLayout.tsx         # Sidebar + bottom nav shell
│   │   └── ThemeToggle.tsx       # Dark/light toggle
│   ├── pages/
│   │   ├── RecordingPage.tsx     # Main recording screen
│   │   ├── TranscriptPage.tsx    # Result screen
│   │   ├── HistoryPage.tsx       # Past transcripts
│   │   └── SettingsPage.tsx      # App settings
│   ├── stores/
│   │   ├── recordingStore.ts     # Zustand: recording state
│   │   ├── transcriptStore.ts    # Zustand: transcript state
│   │   ├── settingsStore.ts      # Zustand: user settings
│   │   └── settingsModalStore.ts # Zustand: settings modal open state
│   ├── services/
│   │   ├── sttService.ts         # STT dispatcher (device / OpenAI / Groq / custom)
│   │   ├── llmService.ts         # LLM text cleanup (any OpenAI-compatible API)
│   │   ├── audioRecorderService.ts # MediaRecorder + chunking + volume level
│   │   ├── storageService.ts     # History read/write
│   │   ├── shortcutService.ts    # Global shortcut register/unregister + paste
│   │   └── floatWindowService.ts # Show/hide the volume-float window
│   ├── hooks/
│   │   ├── useRecording.ts       # Recording logic (main recording page)
│   │   └── useQuickRecord.ts     # Background quick-record (shortcut -> paste)
│   ├── types/
│   │   ├── transcript.ts         # Transcript type
│   │   ├── tone.ts               # ToneMode enum
│   │   └── api.ts                # API response types
│   ├── lib/
│   │   ├── utils.ts              # shadcn utility (cn function)
│   │   ├── constants.ts          # API endpoints, limits
│   │   ├── languages.ts          # Language definitions + helpers
│   │   └── formatters.ts         # Time, word count formatters
│   └── styles/
│       └── globals.css           # Tailwind v4 theme + CSS variables
├── src-tauri/                    # Rust / Tauri backend
│   ├── src/
│   │   ├── main.rs               # Tauri entry point
│   │   ├── lib.rs                # Plugin + command registration
│   │   └── commands/
│   │       ├── audio.rs          # Mic recording commands
│   │       ├── storage.rs        # File operations
│   │       ├── permissions.rs    # OS permission handling
│   │       ├── paste.rs          # simulate_paste + hide_and_paste
│   │       ├── window.rs         # Float window show/hide + focus save/restore
│   │       └── http.rs           # HTTP POST proxy (bypasses CORS)
│   ├── Cargo.toml                # Rust dependencies
│   ├── tauri.conf.json           # Tauri config (windows, plugins, permissions)
│   └── capabilities/
│       ├── default.json          # Main window permissions
│       └── float.json            # Volume-float window permissions
├── volume-float.html             # Standalone float window entry (no React)
├── .docs/                        # Project documentation (you are here)
├── package.json
├── vite.config.ts
├── tsconfig.json
├── biome.json                    # Biome linter config
└── CLAUDE.md                     # AI assistant instructions
```

---

## Key Concepts

- **BYOK (Bring Your Own Key)** — Swor is free. Users provide their own API keys for OpenAI, Groq, or any OpenAI-compatible provider.
- **Device STT** — Free speech-to-text via the browser's Web Speech API.
- **API STT** — Higher quality transcription via OpenAI Whisper, Groq, or custom endpoints.
- **AI Cleanup** — An LLM pass that removes filler words, fixes errors, and applies tone transformations.
- **Quick Record** — Global keyboard shortcut that records, transcribes, cleans, and pastes text into any app without leaving it.
- **Float Window** — A small always-on-top pill that shows recording status during quick record.
