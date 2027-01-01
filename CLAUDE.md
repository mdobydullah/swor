# Swor: AI Assistant Instructions

> Full project documentation lives in [docs/](docs/). This file contains instructions for AI assistants working on the codebase.

## Project Summary

Desktop voice dictation app with on-device or cloud transcription and AI text cleanup. macOS and Windows are the tested platforms. Linux is untested. No mobile or web version.
Built with **Tauri 2 + React 19 + TypeScript 5 + Vite 6**.
See [docs/core/00-overview.md](docs/core/00-overview.md) for the full tech stack and project structure.

---

## Key Architecture Rules

- All API calls in `src/services/` only, never in components or stores
- Requests only go to the provider the user selected. `resolveServer` in `src/lib/providerSetup.ts`, which `resolveProvider` builds on, is the only source of a base URL. Never add a default or fallback provider. The check for updates (`updateService.ts`) is the only other request
- **Zod** to validate JSON from external APIs and on-device commands
- **TanStack Query** for async operations, never raw fetch in components
- **Zustand** with persist middleware for state that survives restart
- **Biome** for linting + formatting
- TypeScript **strict mode**, zero `any` types
- Text (docs, comments, UI): plain sentences, no dashes as punctuation and no comma before "and" or "or"
- No `console.log` in production code
- UI is built from the components in `src/components/ui/` and the tokens in `globals.css`
- User-facing errors are plain sentences from `src/lib/apiError.ts`, never raw response bodies
- Loading + error + empty states for every async operation
- **Reuse over duplication:** always reuse existing services, hooks and components before creating new ones. Export shared helpers rather than copying them.

---

## Services

| Service | File | Purpose |
|---------|------|---------|
| STT | `src/services/sttService.ts` | Routes transcription to on-device / OpenAI / Groq / custom. Owns the one retry policy |
| Languages | `src/lib/languages.ts` | The user's languages, catalog and `getLanguageStatus` per engine. Never hardcode a language list |
| Tones | `src/lib/tones.ts` | Built-in tones, `NO_TONE`, `getToneInUse` and validation. Never hardcode a tone list |
| Dictionary | `src/lib/dictionary.ts` | Terms, replacements, the hint for speech models and the block for cleanup prompts |
| Action options | `src/lib/aiActions.ts` | An action's own model and temperature. `getActionModel` never sends a model to a provider it wasn't chosen for |
| Local STT | `src/services/localSttService.ts` | On-device TinyASR: model download/delete, PCM decode, `asr_*` Tauri commands |
| LLM | `src/services/llmService.ts` | Text cleanup via any OpenAI-compatible API |
| Models | `src/services/modelService.ts` | A provider's own model list, for Settings only. Never add a list to a component: the offline fallback and the defaults are in `src/lib/fallbackModels.ts` |
| Audio | `src/services/audioRecorderService.ts` | MediaRecorder + chunking + volume levels |
| Silence | `src/lib/silence.ts` | What counts as silence for each sensitivity. Only the recorder asks |
| Sounds | `src/services/soundService.ts` | Quick record's start, stop, cancel and error sounds. Await the start sound before opening the microphone |
| Microphone | `src/services/microphoneService.ts` | The only caller of `getUserMedia`: chosen device, fallback to the system default, device list |
| Storage | `src/services/storageService.ts` | History read/write (Tauri Store). Open every store with `openStore` in `src/lib/tauriStorage.ts`, which saves without risking the old file |
| Shortcut | `src/services/shortcutService.ts` | Global shortcut + clipboard + paste. Key names and capture are in `src/lib/shortcut.ts`, presses and holds in `src/lib/shortcutPress.ts` |
| Float | `src/services/floatWindowService.ts` | Volume-float window show/hide |
| Permissions | `src/services/permissionService.ts` | macOS microphone, Accessibility and Automation permissions: check and request. The only place for it |
| Login item | `src/services/loginItemService.ts` | Open at login: the real state in macOS or Windows, on and off. The only caller of the autostart plugin |
| Update | `src/services/updateService.ts` | Checks GitHub Releases for a newer version and installs it. The only caller of the updater plugin. Its state is in `updateStore` |
| HTTP | `src/lib/http.ts` | CORS proxy (Rust in Tauri, Vite proxy in browser) and `withTimeout` |
| Export/Import | `src/services/exportImportService.ts` | Settings & notes export (JSON) / import, history export, with native file dialogs. Fields and their checks are in `src/lib/settingsSchema.ts`, old formats in `src/lib/settingsMigration.ts` |
| Notes Storage | `src/services/notesStorageService.ts` | Notes & folders CRUD (Tauri Store + localStorage fallback) |

---

## CORS Strategy

| Context | How API calls work |
|---------|-------------------|
| Tauri app, text cleanup | `invoke("http_post")` -> Rust `reqwest` -> provider |
| Tauri app, model lists | `invoke("http_get")` -> Rust `reqwest` -> provider |
| Tauri app, transcription | `fetch` from `@tauri-apps/plugin-http` -> provider |
| Browser dev (`npm run dev`) | `fetch("/groq-api/...")` -> Vite proxy -> API |

Detection: `window.__TAURI_INTERNALS__` or `window.__TAURI__`.

---

## Cleanup Prompt

`DEFAULT_CLEANUP_PROMPT` in `src/lib/constants.ts`, with `{toneMode}` and `{language}` filled in by `llmService.ts`. Its wording is product behaviour: don't edit it in passing. Shared types such as `Tone` and `Transcript` are in `src/types/`.

---

## Technical Constraints

- Audio chunks must be **under 25MB** (OpenAI limit)
- Chunk on **30s intervals** or **1.5s of silence**, total silence after 5 minutes. These limits live in `audioRecorderService.ts`, the definition of silence in `src/lib/silence.ts`
- Always send `language` hint to STT API calls, except for Auto-detect
- Record compressed audio (**opus** where available), never raw WAV
- Skip LLM cleanup if text is **under 5 words**, unless the action has another limit
- Tailwind only reads `src` for class names (`source("..")` in `globals.css`)
- `npm run dev` runs the frontend in a browser as a developer tool: guard Tauri-only code

---

## Dev Commands

```bash
npm run tauri dev      # Desktop app
npm run dev            # Frontend only, in a browser (no Tauri features)

# Checks
npx tsc --noEmit
npx biome check <files>
npx vite build --outDir /tmp/swor-build
cd src-tauri && cargo check && cargo test --lib
```

Avoid `npm run lint`: it runs `biome check --apply ./src` and rewrites files you didn't touch. The frontend has no test runner.

---

## Export / Import

Settings and notes can be exported and imported from **Settings → Data**.

- **Native file dialogs** via `@tauri-apps/plugin-dialog` (save/open), with a browser fallback for `npm run dev`
- **Settings export** → `swor-settings-YYYY-MM-DD.json` (versioned: `_type: "swor-settings"`, `_version: 1`)
- **Notes export** → `swor-notes-YYYY-MM-DD.json` (versioned: `_type: "swor-notes"`, `_version: 1`)
- **Settings import** → `useSettingsStore.setState()` batch update + `next-themes` sync for theme
- **Notes import** → merge by ID (skips existing), then reload `notesStore` (folders + counts)
- API keys are included in settings export: warn users about sharing files

---

## Git Commit Style

Use **conventional commits**:

```
type: short description
```

Common types: `feat`, `fix`, `refactor`, `chore`, `docs`, `test`

- Subject line lowercase after the colon
- No body needed unless the change is complex
- Examples:
  - `feat: add folder drag-and-drop to notes page`
  - `fix: replace HTML5 drag-and-drop with mouse events for Tauri webview`
  - `refactor: extract note storage into service layer`

---

## Tauri-Specific Gotchas

- `dragDropEnabled: true` in `tauri.conf.json` intercepts **all** HTML5 drag events at the webview level. Use mouse events (`mousedown/mousemove/mouseup`) instead for in-app DnD
- Never use the webview's own `fetch` for external APIs in the app: see CORS Strategy
- Use `isInTauri()` from `src/services/sttService.ts` before any Tauri-specific code

---

## Documentation

Detailed docs in `docs/`:

**Core:**
- [00-overview.md](docs/core/00-overview.md): Tech stack, project structure
- [01-setup.md](docs/core/01-setup.md): Prerequisites, install, run
- [02-architecture.md](docs/core/02-architecture.md): Pipelines, services, stores
- [03-build-and-publish.md](docs/core/03-build-and-publish.md): Build, release, signing

**Install:**
- [macos.md](docs/install/macos.md): Install, permissions, update, uninstall on macOS
- [windows.md](docs/install/windows.md): The same for Windows

**Features:**
- [00-recording-and-stt.md](docs/features/00-recording-and-stt.md): Audio, chunking, STT providers
- [01-ai-text-cleanup.md](docs/features/01-ai-text-cleanup.md): LLM cleanup, tones, system prompt
- [02-settings.md](docs/features/02-settings.md): Settings modal, providers
- [03-floating-volume-window.md](docs/features/03-floating-volume-window.md): Quick record, shortcut, paste
- [04-theming.md](docs/features/04-theming.md): Dark/light mode
- [05-multi-language.md](docs/features/05-multi-language.md): Language support, RTL
- [06-notes.md](docs/features/06-notes.md): Notes feature, folders, drag-and-drop
- [07-export-import.md](docs/features/07-export-import.md): Settings & notes export/import, file formats
- [08-dictionary.md](docs/features/08-dictionary.md): Terms, replacements, hints for speech models
- [09-history.md](docs/features/09-history.md): Search, limit, export

**Contributing:**
- [00-code-style.md](docs/contributing/00-code-style.md): Conventions, constraints, patterns
