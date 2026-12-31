# Settings

## Overview

Settings opens as a centered modal dialog (not a full page). It uses a two-column layout with a sidebar for section navigation and a content area for the selected section.

**Modal size:** 860px wide x 620px tall
**Trigger:** Clicking "Settings" in the main sidebar opens the modal.

---

## Layout

### Left Sidebar (200px)

Section groups with navigation items:

```
ACCOUNT
  Account

APP
  Preferences
  System

SPEECH & AI
  Transcription
  Intelligence
```

Active item has an indigo background pill. Section labels are small, uppercase, muted.

---

## Sections

### Account

- Title: "Swor — Bring Your Own Key"
- Description: "Swor is free. Connect your own API keys in Transcription and Intelligence settings."
- App version display

### Preferences

| Setting | Control | Store Field |
|---------|---------|-------------|
| Default Language | Segmented: Auto / EN / BN | `defaultLanguage` |
| Default Tone | Dropdown (8 tones) | `defaultToneMode` |
| Theme | Segmented: Dark / Light / System | `theme` |
| Dictation Shortcut | Keyboard badge + "Change" button | `dictationShortcut` |
| Auto-save History | Toggle | `autoSaveHistory` |

**Shortcut customization:** "Change" enters capture mode ("Press your shortcut..."), captures keydown, saves. "Reset" restores default (Option+S).

### Transcription

Description: "Choose how Swor transcribes your voice"

**Provider pills:** OpenAI | Groq | Custom

Each provider shows:
- **API Key input** — password field with show/hide toggle, "Get key ->" link
- **Model selector** — styled cards with name, description, "Recommended" badge
- **Custom model input** — text field below model cards for entering any model name

**Custom provider** shows three fields:
- Endpoint URL (placeholder: `https://api.openai.com/v1`)
- API Key (optional — leave empty for local)
- Model name (placeholder: `whisper-large-v3`)

Below custom fields, an **Ollama helper** section with:
- Install link, pull command, auto-fill settings button

### Intelligence

Description: "Choose the AI model that cleans and transforms your text"

**Toggle:** "Enable text cleanup" (on/off)

Same provider pill / model card / custom layout as Transcription, but with LLM models instead of STT models.

### System

| Setting | Control | Store Field | Purpose |
|---------|---------|-------------|---------|
| Launch at login | Toggle | `launchAtLogin` | Creates/removes macOS LaunchAgent via `tauri-plugin-autostart` |
| Run in background | Toggle | `runInBackground` | Closing the window hides to menu bar instead of quitting |

**Background mode behavior:** When both are enabled and the user clicks the close button:
1. Main window becomes invisible (alpha=0, moved off-screen) — **not** hidden via `orderOut`, so WebKit keeps the JS context alive
2. Dock icon is removed (`NSApplicationActivationPolicyAccessory`)
3. `NSProcessInfo.beginActivity` prevents App Nap so global shortcuts and recording continue to work
4. App remains accessible via menu bar tray icon ("Show Swor" / "Quit Swor")
5. Clicking the tray icon restores the window, Dock icon, and ends the background activity

**Implementation:** `useSystemSettings` hook in `src/hooks/useSystemSettings.ts` intercepts `onCloseRequested` and invokes the Rust `hide_dock_icon` command.

---

## Settings Store Fields

```typescript
interface SettingsStore {
  // Preferences
  defaultLanguage: "auto" | string
  defaultToneMode: ToneMode
  theme: "dark" | "light" | "system"
  dictationShortcut: string
  autoSaveHistory: boolean

  // Transcription
  transcriptionProvider: "openai" | "groq" | "custom"
  transcriptionModel: string
  openaiApiKey: string
  groqApiKey: string
  customTranscriptionEndpoint: string
  customTranscriptionApiKey: string
  customTranscriptionModel: string

  // Intelligence
  intelligenceProvider: "openai" | "groq" | "custom"
  intelligenceModel: string
  cleanupEnabled: boolean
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

- API keys save **on blur** (clicking away from field)
- Inline "Saved ✓" confirmation appears for 2 seconds after saving
- Saved keys display masked: `••••••••last4chars`
- Provider + model selections persist immediately
- Modal closes on X, clicking outside, or pressing Escape
- External links (console.groq.com, etc.) open via Tauri shell plugin

---

## Design Details

### Provider Pills
- Rounded-lg, bordered
- Active: indigo background, white text
- Inactive: transparent, subtle border, muted text
- Icons: sparkle (OpenAI), "G" (Groq), wrench (Custom)

### Model Cards
- Full-width rounded cards
- Active: indigo left border (3px) + subtle indigo background tint
- "Recommended" badge: small indigo pill
- Below cards: "OR USE CUSTOM MODEL" text input

### API Key Input
- Lock icon prefix
- Monospace font for key values
- Show/hide toggle
