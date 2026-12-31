# Settings

## Overview

Settings opens as a centered modal dialog (not a full page). It uses a two-column layout with a sidebar for section navigation and a content area for the selected section.

**Modal size:** 840px wide x 600px tall, less when the window is smaller
**Trigger:** Clicking "Settings" in the main sidebar opens the modal.

---

## Layout

### Left Sidebar (188px)

Sections, grouped by spacing: Preferences / Transcription, Intelligence, Actions / Data, System / About. Settings opens on Preferences the first time, unless something links to another section. After that it opens on the last one used until the app restarts. Below 640px it becomes a row of icons.

The dialog and navigation are in `src/pages/SettingsPage.tsx`; each section is a file in `src/pages/settings/`.

---

## Sections

### Preferences

| Setting | Control | Store Field |
|---------|---------|-------------|
| Default Language | Dropdown: Auto-detect and the user's languages | `defaultLanguage` |
| Languages | List with add, remove and reorder | `languages` |
| Default Tone | Dropdown (8 tones) | `defaultToneMode` |
| Theme | Segmented: Light / Dark / System | `theme` |
| Dictation Shortcut | Keyboard badge + "Change" button | `dictationShortcut` |
| Always show (floating widget) | Toggle | `alwaysShowFloatWidget` |
| Background, opacity and text color (floating widget) | Swatches and slider | `floatWidgetBg`, `floatWidgetOpacity`, `floatWidgetTextColor` |
| Keep transcription in clipboard | Toggle | `keepInClipboard` |
| Auto-save to history | Toggle, for shortcut recordings only | `autoSaveHistory` |

**Languages:** "Add language" searches the catalog by English name, native name or code and ends with a custom code option. Reordering uses the same up and down buttons as Actions. The last language can't be removed. Removing the default language leaves it selected with a warning, because Swor doesn't change what the user dictates in by itself. See [Multi-Language Support](05-multi-language.md).

**Shortcut customization:** "Change" waits for a key combination, then "Save" stores it. "Reset" restores the default, `Alt+D` (Option+D on macOS).

### Transcription

Description: "Choose how Swor transcribes your voice"

**Provider pills:** On-device | OpenAI | Groq | Custom

On-device lists the models with their size and a download or delete button. Models for the user's languages come first. After a download, the row offers to add the model's languages that aren't in the user's list.

Each cloud provider shows:
- **API Key input**: password field with show/hide toggle, "Get key ->" link
- **Model selector**: radio list with name, description and a "Default" or "Recommended" note
- **Custom model input**: text field below the list for entering any model name

**Custom provider** shows three fields:
- Endpoint URL (placeholder: `https://api.openai.com/v1`)
- API key (optional, can stay empty for a local server)
- Model name (placeholder: `whisper`)

**Incomplete setup:** a warning below the API key or Endpoint URL field says what is missing, for example "Add an endpoint URL to transcribe." It appears when a cloud provider has no key or when the custom endpoint is blank or not a full `http://` or `https://` URL. Intelligence shows the same, with "Until then, your text is kept as dictated." See [When Cleanup Is Not Set Up](01-ai-text-cleanup.md#when-cleanup-is-not-set-up).

Below custom fields, an **Ollama helper** section with:
- Install link, pull command, auto-fill settings button

Ollama only helps for Intelligence. It can't transcribe audio, so a local Ollama endpoint under Transcription makes the app fall back to [browser speech](00-recording-and-stt.md#device-stt-web-speech-api).

### Intelligence

Description: "Choose the AI model that cleans and transforms your text"

There is no on/off switch here: cleanup runs when an [action](01-ai-text-cleanup.md#actions) is selected.

Same layout as Transcription, with OpenAI, Groq and Custom. There is no on-device option.

### Actions

The prompts that can run on a transcript, stored in `aiActions`. Users add, edit, reorder, turn off and delete them. The built-in "Text Cleanup" can't be deleted.

### Data

See [Export / Import](07-export-import.md).

### System

| Setting | Control | Store Field | Purpose |
|---------|---------|-------------|---------|
| Launch at login | Toggle | `launchAtLogin` | Creates/removes macOS LaunchAgent via `tauri-plugin-autostart` |
| Run in background | Toggle | `runInBackground` | Closing the window hides to menu bar instead of quitting |

**Background mode behavior:** When "Run in background" is on and the user clicks the close button:
1. Main window becomes invisible and click-through (alpha=0, still on screen). It is **not** hidden via `orderOut`, so WebKit keeps the JS context alive
2. Dock icon is removed (`NSApplicationActivationPolicyAccessory`)
3. `NSProcessInfo.beginActivity` prevents App Nap so global shortcuts and recording continue to work
4. App remains accessible via menu bar tray icon ("Show Swor" / "Quit Swor")
5. Clicking the tray icon restores the window and Dock icon and ends the background activity

**Implementation:** `useSystemSettings` hook in `src/hooks/useSystemSettings.ts` intercepts `onCloseRequested` and invokes the Rust `hide_dock_icon` command.

### About

- App icon, name and version (`getVersion()` in the app, `package.json` in browser dev mode)
- What it costs (nothing) and where keys, notes, audio and text go
- Credit for TinyASR, with a link

---

## Settings Store Fields

```typescript
interface SettingsStore {
  // Preferences
  defaultLanguage: "auto" | string
  languages: { code: string; name?: string }[]  // name only for custom codes
  defaultToneMode: ToneMode
  theme: "dark" | "light" | "system"
  dictationShortcut: string
  accessibilityExplained: boolean  // internal, never exported
  alwaysShowFloatWidget: boolean
  floatWidgetBg: string
  floatWidgetOpacity: number
  floatWidgetTextColor: string
  keepInClipboard: boolean
  autoSaveHistory: boolean

  // Transcription
  transcriptionProvider: "openai" | "groq" | "custom" | "local"  // "local" = on-device TinyASR, the default for new installs
  transcriptionModel: string
  openaiApiKey: string
  groqApiKey: string
  customTranscriptionEndpoint: string
  customTranscriptionApiKey: string
  customTranscriptionModel: string

  // Intelligence
  intelligenceProvider: "openai" | "groq" | "custom"
  intelligenceModel: string
  aiActions: AIAction[]
  customIntelligenceEndpoint: string
  customIntelligenceApiKey: string
  customIntelligenceModel: string

  // System
  launchAtLogin: boolean
  runInBackground: boolean
}
```

---

## Behavior

- API keys save **on blur** (clicking away from field), unencrypted, in `settings.json` in the app data folder
- Inline "Saved" confirmation appears for 2 seconds after saving
- Saved keys are masked in the field, with "Saved key ends in" and the last four characters below it
- Provider + model selections persist immediately
- Modal closes on X, clicking outside or pressing Escape
- External links (console.groq.com, etc.) open via Tauri shell plugin

---

## Design Details

- Every setting is a `SettingsRow`: label and help on the left, control on the right. Related rows share a `SettingsGroup`.
- Transcription and Intelligence share `ProviderFields.tsx` (key, model list, custom endpoint, Ollama helper).
- Models are a radio list; "Default" and "Recommended" are plain text.
- Deleting an action or an on-device model asks for confirmation.
