# Settings

## Overview

Settings opens as a centered modal dialog (not a full page). It uses a two-column layout with a sidebar for section navigation and a content area for the selected section.

**Modal size:** 840px wide x 600px tall, less when the window is smaller
**Trigger:** Clicking "Settings" in the main sidebar opens the modal.

---

## Layout

### Left Sidebar (188px)

Sections, grouped by spacing: Preferences / Transcription, Intelligence, Actions, Tones, Dictionary / Data, System, Permissions (macOS only) / About. Settings opens on Preferences the first time, unless something links to another section. After that it opens on the last one used until the app restarts. Below 640px it becomes a row of icons.

The dialog and navigation are in `src/pages/SettingsPage.tsx`; each section is a file in `src/pages/settings/`.

---

## Sections

### Preferences

| Setting | Control | Store Field |
|---------|---------|-------------|
| Default Language | Dropdown: Auto-detect and the user's languages | `defaultLanguage` |
| Languages | List with add, remove and reorder | `languages` |
| Default Tone | Dropdown: No tone and the enabled tones | `defaultToneMode` |
| Theme | Segmented: Light / Dark / System | `theme` |
| Dictation Shortcut | Keyboard badge + "Change" button | `dictationShortcut` |
| Shortcut mode | Dropdown: Press to start and stop (default) / Hold to talk | `shortcutMode` |
| Cancel shortcut | Keyboard badge + "Set", "Change" and "Remove" buttons. None by default | `cancelShortcut` |
| Always show (floating widget) | Toggle | `alwaysShowFloatWidget` |
| Background, opacity and text color (floating widget) | Swatches and slider | `floatWidgetBg`, `floatWidgetOpacity`, `floatWidgetTextColor` |
| Stop after silence | Dropdown: Off / 2 / 3 / 5 / 10 seconds | `silenceStop` |
| Sounds | Toggle, off by default | `recordingSounds` |
| After dictating | Dropdown: Paste into the active app / Copy to clipboard only | `afterDictation` |
| Paste while you speak | Toggle, off by default, only when pasting | `pasteWhileSpeaking` |
| Run AI actions on each piece | Toggle, off by default, only with Paste while you speak | `actionsPerPiece` |
| Add after the text | Dropdown: Nothing / A space / A new line, only when pasting | `textEnding` |
| Keep transcription in clipboard | Toggle, only when pasting | `keepInClipboard` |
| Auto-save to history | Toggle, for shortcut recordings only | `autoSaveHistory` |

**Languages:** "Add language" searches the catalog by English name, native name or code and ends with a custom code option. Reordering uses the same up and down buttons as Actions and Tones. The last language can't be removed. Removing the default language leaves it selected with a warning, because Swor doesn't change what the user dictates in by itself. See [Multi-Language Support](05-multi-language.md).

**Defaults:** the default language and tone apply when the app launches and as soon as they are changed here. Otherwise the last choice on the Record screen or in Notes stays. If the default tone is turned off or deleted, a warning names the tone used instead.

**Keep transcription in clipboard:** when off, the text the user had copied is put back one second after pasting. The dictated text stays on the clipboard if pasting failed, if there was no text to put back (such as a copied image) or if the user copied something else in the meantime.

**Paste while you speak:** pastes the text at each pause. AI actions don't run unless **Run AI actions on each piece** is on, which cleans up each piece by itself before it is pasted. Neither applies while the shortcut is held. See [Paste while you speak](03-floating-volume-window.md#paste-while-you-speak).

**Dictated text** (After dictating and the rows below it) is about shortcut recordings only. Record and Notes don't use it. See [After dictating](03-floating-volume-window.md#after-dictating).

**Stop after silence** is about shortcut recordings too. What counts as silence depends on the [sensitivity](00-recording-and-stt.md#sensitivity), also before the first word. Paused time doesn't count. With Off there is no time limit. It doesn't apply while the shortcut is held, see [Hold to talk](03-floating-volume-window.md#hold-to-talk).

**Shortcut customization:** "Change" waits for a function key or a key together with a modifier, then "Save" stores it. On macOS, Command and Control are different keys. If the system refuses the shortcut, a warning below it says why. "Reset" restores the default, `Alt+D` (Option+D on macOS). The cancel shortcut works the same and also takes Escape alone. The two can't be the same.

### Transcription

Description: "Choose how Swor transcribes your voice"

**Provider pills:** On-device | OpenAI | Groq | Custom

On-device lists the English model first, installed or not. Then come the other installed models and what the user's languages still need (`listPacks` in `src/lib/languages.ts`). A new install lists the English model only. "Show all languages" opens a list of [every model](00-recording-and-stt.md#on-device-stt-tinyasr), searchable by any name of its languages. Choosing one downloads it. After a download, the row offers to add the model's languages that aren't in the user's list.

Each cloud provider shows:
- **API Key input**: password field with show/hide toggle, "Get key ->" link
- **Model**: the model in use. Opens the [list of the provider's models](#model-lists)

**Custom provider** shows three fields:
- Endpoint URL, the exact base URL (placeholder: `https://api.openai.com/v1`). For transcription, plain `http://` works for `localhost` and `127.0.0.1` only, see [API STT Endpoints](00-recording-and-stt.md#api-stt-endpoints)
- API key (optional, can stay empty for a local server)
- Model, required, chosen from the [endpoint's own list](#model-lists) or typed

**Incomplete setup:** a warning below the API key, Endpoint URL or Model field says what is missing, for example "Add an endpoint URL to transcribe." It appears when a cloud provider has no key or when the custom endpoint is blank or not a full `http://` or `https://` URL or when the custom model is blank. Intelligence shows the same, with "Until then, your text is kept as dictated." See [When Cleanup Is Not Set Up](01-ai-text-cleanup.md#when-cleanup-is-not-set-up).

A local Ollama endpoint gets the same kind of warning, because [Ollama can't transcribe Swor's recordings](00-recording-and-stt.md#ollama).

### Intelligence

Description: "Choose the AI model that cleans and transforms your text"

There is no on/off switch here: cleanup runs when an [action](01-ai-text-cleanup.md#actions) is selected.

Same layout as Transcription, with OpenAI, Groq and Custom. There is no on-device option.

Below the custom fields, an **Ollama helper** has an install link, an example pull command and a button that fills in the settings. The models then come from Ollama like from any other endpoint.

### Model Lists

The model picker shows what the provider returns for `GET {baseUrl}/models`, under the exact names it uses. The request goes to the selected provider only, with the key saved for it. Swor adds no descriptions or recommendations.

**When it asks:** when the provider's fields are shown and the key (OpenAI, Groq) or the endpoint (Custom) is saved. The answer is kept for 10 minutes, in memory only. "Refresh" asks again. Typing in a field sends nothing: fields save on blur. After the server in a custom endpoint changes while a key is saved, Swor waits until the list is opened or refreshed or a new key is saved, so a saved key doesn't reach another server unasked. Recording and cleanup never ask for models.

**What it shows:** `/models` returns everything a provider has and rarely says what a model can do. `src/lib/modelList.ts` guesses from the name, plus the type or output kinds some servers add. For OpenAI it also hides the names of models that don't work with chat completions. A wrong guess hides a model from the first view only: "Show all" lists everything and any name can be typed. If no model seems to fit, all are shown.

**A model the provider doesn't list** stays selected and gets the warning "Not in this provider's list". It may be retired. Swor never switches models by itself. A name without a tag matches Ollama's `:latest`.

**When there is no list:** the reason is shown in plain words and any model name can still be typed. OpenAI and Groq then offer the short built-in list in `src/lib/fallbackModels.ts`, which also holds the defaults for new installs. It may be out of date.

### Actions

The prompts that can run on a transcript, stored in `aiActions`. Users add, edit, reorder, turn off and delete them. The built-in "Text Cleanup" can't be deleted. An action whose prompt has no `{toneMode}` is marked with "Doesn't use the tone". "Options" holds the [settings most people don't need](01-ai-text-cleanup.md#action-options): skipping short text, another model and creativity.

### Tones

The [writing styles](01-ai-text-cleanup.md#tones) an action can apply, stored in `tones`. The list works like Actions and shares its `EditableList` component.

- **Add tone** adds a tone that is off until the user turns it on
- **Name** must be unique and not empty. Until it is, the old name is kept
- **Instruction** may be empty, with a warning that the model then only gets the name
- **Reset to default** restores the name and instruction of a built-in tone. It only shows when they differ
- Built-in tones can't be deleted. Any tone can be turned off, even all of them
- ["No tone"](01-ai-text-cleanup.md#tones) is always available and not in the list
- Fields save on blur and when the row or Settings closes

### Dictionary

Names and words Swor gets wrong: terms to spell correctly and replacements. See [Dictionary](08-dictionary.md).

### Data

| Setting | Control | Store Field |
|---------|---------|-------------|
| Keep history | Dropdown: Last 100 (default) / Last 1,000 / Everything | `historyLimit` |

Older transcripts are removed when a new one is saved. If a lower limit would remove some that are stored, a dialog says how many and asks first. The History page says when the limit is reached.

History is one array in `history.json`. Every save rewrites the file, in a [safe way](../core/02-architecture.md#saving-files). With transcripts of about 100 words, 1,000 take 1.5 MB and 10,000 take 15 MB, which a release build reads and writes in tens of milliseconds. The History page shows 100 at a time.

For the buttons see [Export / Import](07-export-import.md). A line below the buttons says that settings, API keys, notes and history are stored on this device.

### System

| Setting | Control | Store Field | Purpose |
|---------|---------|-------------|---------|
| Microphone | Dropdown with a live level | `microphone` | The [microphone](00-recording-and-stt.md#microphone) for every recording. One that is missing stays selected as "Not connected" |
| Sensitivity | Segmented: Automatic / Low / Medium (default) / High, with the live level and a line at the limit | `sensitivity` | What counts as [silence](00-recording-and-stt.md#sensitivity) |
| Open at login | Toggle | `launchAtLogin` | On by default. Swor starts with the computer and waits in the menu bar, on Windows in the system tray, see [Open at login](#open-at-login) |

**When the window is closed**, Swor keeps running in the menu bar on macOS and in the system tray on Windows. On macOS:
1. Main window becomes invisible and click-through (alpha=0, still on screen). It is **not** hidden via `orderOut`, so WebKit keeps the JS context alive
2. Dock icon is removed (`NSApplicationActivationPolicyAccessory`)
3. `NSProcessInfo.beginActivity` prevents App Nap so global shortcuts and recording continue to work
4. A left click on the menu bar icon, "Show Swor" in its right-click menu or opening Swor again restores the window and Dock icon and ends the background activity

The first time, a notice in the float says "Swor is still running in the menu bar. Quit it from the menu bar icon." (`closeExplained`). On Windows it says "system tray" instead. During a quick record the float is busy, so the notice waits for the next time. On macOS minimizing hides Swor in the same way, see [Minimize handling](03-floating-volume-window.md#minimize-handling).

"Quit Swor" in the menu of the menu bar icon and ⌘Q quit completely. The stores are saved [on the way out](../core/02-architecture.md#saving-files). ⌘Q asks macOS to end the app. It doesn't close the window first, so nothing intercepts it. On Windows the tray menu is the only way to quit.

**Implementation:** the `useCloseToMenuBar` hook intercepts `onCloseRequested` and invokes the Rust command `hide_dock_icon`. If the page hasn't loaded yet, nothing intercepts the close and the window is destroyed. `lib.rs` then quits Swor: the hidden float window would otherwise keep it running without a main window. On Windows `hide_dock_icon` hides the window, which takes it off the taskbar. Swor stays in the system tray. Its page keeps running at full speed because of `additionalBrowserArgs` in `tauri.conf.json`. Minimizing is left alone there. Opening Swor again shows the running one (`tauri-plugin-single-instance`). On Linux, where `hide_dock_icon` does nothing, closing quits.

#### Open at login

`loginItemService.ts` adds and removes the login item with `tauri-plugin-autostart`. On macOS that is the LaunchAgent `~/Library/LaunchAgents/Swor.plist`, which starts the executable inside the app bundle with `--autostart`. With that argument, `lib.rs` starts Swor hidden. Any other launch shows the window. On Windows the login item is the value `Swor` under `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`. `check_login_item` compares its path with the running program, so a copy started from another place corrects it. Switching Swor off in Windows' own Startup settings counts as off.

- On by default for new installs. macOS shows a "background item added" notification the first time. A saved "off" stays off. Settings saved before the field existed mean off.
- The first start passes the setting on to the system (`loginItemSynced`). From then on the setting follows the system at every start. A login item the user removed or switched off never comes back by itself.
- The toggle shows the real state, read when the section opens and when Swor gets the focus. The plugin only knows whether the file exists. Switching Swor off in System Settings → General → Login Items keeps the file, so the Rust command `check_login_item` also asks macOS (`SMAppService.statusForLegacyURL`).
- An update that replaces the app in the same place changes nothing. If the app was moved, macOS can't start it at login until Swor was opened once from the new place, which corrects the path.
- If adding or removing fails, a message below the toggle says so and the setting stays as it was.
- Development builds never add themselves: the login item would start `target/debug/swor`. They can only remove the installed app's.

### Permissions

macOS only (`PermissionsSection.tsx`). What Swor needs from macOS, each with its state and one button:

| Row | Permission | If it isn't granted |
|-----|------------|---------------------|
| Microphone | Microphone | Not asked yet: "Allow" makes macOS ask. Refused: opens System Settings |
| Paste into other apps | Accessibility (macOS 27.3 and later: System & App Protection Override) | Opens System Settings, with the steps and what to do after an update |
| Send ⌘V through System Events | Automation | Not asked yet: "Allow". Not known: "Test paste permission". Both make macOS ask and type nothing. Refused: opens System Settings |

- The two for pasting say "Not needed" with "Copy to clipboard only".
- The state is read when the section opens, when Swor gets the focus and after a button. Nothing is polled.
- A dot on Settings in the sidebar and on Permissions marks something that is switched off and needed. A microphone macOS hasn't asked about yet is normal and gets no dot.
- [How each state is found out](03-floating-volume-window.md#checking-permissions).

### About

- App icon, name and version (`getVersion()` in the app, `package.json` in browser dev mode)
- That Swor is free and open source and where keys, notes, audio and text go.
- Credit for TinyASR, with a link. The licenses are in `THIRD-PARTY-NOTICES.md`, which is also in the app bundle
- Updates, in the installed app only (`UpdateGroup`, hidden in development builds and in the browser)

#### Updates

| Row | Control | Notes |
|-----|---------|-------|
| Check for updates | Toggle (`autoUpdate`) | On by default. When Swor starts, it asks GitHub Releases for `latest.json` and compares the version with its own. A failure at startup is not shown, because the computer may not be online yet |
| Status | **Check now** or **Update and restart** | What the check found. **Check now** also works with the toggle off and shows a failure |

- `updateService.ts` is the only caller of `@tauri-apps/plugin-updater`. `updateStore` holds the state: `idle`, `checking`, `current`, `available`, `installing` with a progress or `failed` with a message for the user.
- While an update is available, the sidebar shows **Update to** and the version above **Settings**. It opens Settings → About.
- **Update and restart** downloads the file, which the plugin checks against the public key in `tauri.conf.json`, installs it and calls `relaunch()`. On Windows the installer runs in `passive` mode, closes Swor and starts the new version.
- Swor never installs an update without that click. On Windows the installer closes the app, which would end a recording. On macOS the new version has another ad-hoc signature, so the paste permission has to be [allowed again](../install/macos.md#after-an-update-or-a-rebuild). About says so before the update.
- How the files for an update get into a release is in [Build & Publish](../core/03-build-and-publish.md#updates).

---

## Settings Store Fields

```typescript
interface Settings {
  // Preferences
  defaultLanguage: "auto" | string
  languages: { code: string; name?: string }[]  // name only for custom codes
  defaultToneMode: string  // a tone's id
  tones: Tone[]
  theme: "dark" | "light" | "system"
  dictationShortcut: string
  shortcutMode: "toggle" | "hold"
  cancelShortcut: string  // empty for none
  silenceStop: 0 | 2 | 3 | 5 | 10  // seconds, 0 is off
  afterDictation: "paste" | "copy"
  pasteWhileSpeaking: boolean
  actionsPerPiece: boolean
  textEnding: "none" | "space" | "newline"
  recordingSounds: boolean
  accessibilityExplained: boolean  // internal, never exported
  closeExplained: boolean  // internal, never exported
  alwaysShowFloatWidget: boolean
  floatWidgetBg: string
  floatWidgetOpacity: number
  floatWidgetTextColor: string
  keepInClipboard: boolean
  autoSaveHistory: boolean

  // Transcription
  transcriptionProvider: "openai" | "groq" | "custom" | "local"  // "local" = on-device TinyASR, the default for new installs
  transcriptionModels: { openai: string; groq: string }
  openaiApiKey: string
  groqApiKey: string
  customTranscriptionEndpoint: string
  customTranscriptionApiKey: string
  customTranscriptionModel: string

  // Intelligence
  intelligenceProvider: "openai" | "groq" | "custom"
  intelligenceModels: { openai: string; groq: string }
  aiActions: AIAction[]

  // Dictionary
  dictionaryTerms: string[]  // newest first
  dictionaryReplacements: { id: string; heard: string[]; write: string }[]

  // Intelligence, custom provider
  customIntelligenceEndpoint: string
  customIntelligenceApiKey: string
  customIntelligenceModel: string

  // System
  microphone: { deviceId: string; label: string } | null  // never exported
  sensitivity: "auto" | "low" | "medium" | "high"
  historyLimit: 100 | 1000 | "all"
  launchAtLogin: boolean
  loginItemSynced: boolean  // internal, never exported
  autoUpdate: boolean
}
```

Settings from older versions are brought to this shape when they are loaded or imported (`src/lib/settingsMigration.ts`). Fields that no longer exist are dropped at the next save.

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
- Transcription and Intelligence share `ProviderFields.tsx` (key, custom endpoint) and `ModelField.tsx` (model picker). Only Intelligence shows its Ollama helper.
- The model picker, "Add language" and the list of on-device models share `SearchList`: the search field keeps the focus and the arrow keys move through the list.
- Deleting an action, a tone or an on-device model asks for confirmation.
