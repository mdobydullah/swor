# Floating Volume Window & Quick Record

## Overview

The floating volume window is a small always-on-top pill that appears during quick-record (global shortcut) to show recording status, volume visualization, and a cancel button. It allows users to record, transcribe, clean, and paste text into any app without leaving it.

---

## Quick Record Flow

```
1. User presses the shortcut (default Alt+D)
2. beginRecordingActivity() — latency-critical NSActivity (no timer throttling)
3. Capture document.activeElement (paste-at-origin target if Swor is focused)
4. saveFocus() — returns isSelf: true if Swor was frontmost, else captures
   the external app PID (with background-tracker fallback)
5. If external (!isSelf): enterRecordingKeepalive() — make the main window an
   invisible, click-through, floating-level overlay so WebKit cannot suspend it
6. showVolumeFloat() — show + position the pill window
7. Start MediaRecorder; audio chunks sent to API STT in parallel
8. User presses the shortcut again (or 3s silence auto-stops)
9. Float shows "Processing..." state
10. All STT chunks joined -> LLM cleanup
11. Route the result by target:
    - Self  -> hideVolumeFloat() + insert text directly into the focused field
               (native value setter + input event; no clipboard, no Cmd+V)
    - External -> copyAndPaste(): clipboard.writeText() then hide_and_paste()
               (hide float + restore focus + Cmd+V)
12. exitRecordingKeepalive() + endRecordingActivity()
13. Save to history (if auto-save enabled)
14. Toast: "Pasted" / "Copied" / "Failed"
```

### Paste target: self vs external ("paste at origin")

Text lands wherever the cursor was when recording started:

| Frontmost app at start | Target | Mechanism |
|------------------------|--------|-----------|
| Swor itself | Swor's focused field | JS inserts directly into `document.activeElement` (works with controlled React inputs like the notes editor) |
| Another app | That app | clipboard → restore focus → Cmd+V (Rust) |

`save_focus` returns a boolean (`isSelf`) so the JS layer can branch. The
self path never touches the clipboard, so it can't wipe a pasted-and-cleared
clipboard on failure.

> The Notes page also has its own mic button (`useNoteRecording`) that inserts
> directly via an `onText` callback — the simplest path for in-note dictation.
> The global shortcut is the bonus that also works into external apps.

---

## Window Configuration

Defined in `src-tauri/tauri.conf.json`:

```json
{
  "label": "volume-float",
  "url": "volume-float.html",
  "width": 260,
  "height": 56,
  "resizable": false,
  "decorations": false,
  "transparent": true,
  "alwaysOnTop": true,
  "visible": false,
  "skipTaskbar": true,
  "shadow": false
}
```

- Position persisted to `float-position.json` in app data directory
- Restored on app restart; defaults to bottom-right if no saved position
- `macOSPrivateApi: true` required for transparent background

### Capabilities (`capabilities/float.json`)

- `core:default`
- `core:window:allow-start-dragging`

---

## Float Window Implementation

The float window is a **standalone HTML page** (`volume-float.html`) with **vanilla TypeScript** — no React, no framework overhead. This keeps it lightweight and fast to show.

### Visual Layout

```
┌─────────────────────────────────────┐
│  🔴  ▁▃▅▇▅▃▁▂▄▆   00:04   ✕       │
└─────────────────────────────────────┘
```

- Red pulsing mic dot (recording state)
- 10 bars animated by audio volume level
- Timer showing elapsed seconds
- Cancel (✕) button

### States

| State | Mic Icon | Bars | Timer | Cancel |
|-------|----------|------|-------|--------|
| **Recording** | Red pulse (`mic-glow`) | Animated by volume | `MM:SS` counting | Visible |
| **Processing** | Indigo pulse (`mic-glow-processing`) | Dimmed | "Processing" text | Hidden |

---

## Event Communication

Events are passed between the main window and the float window via Tauri's event system:

### Main -> Float

| Event | Payload | Purpose |
|-------|---------|---------|
| `volume-level` | `{ level: number, elapsed: number }` | Update bars + timer |
| `recording-status` | `{ status: "processing" }` | Switch to processing state |

### Float -> Main

| Event | Payload | Purpose |
|-------|---------|---------|
| `cancel-recording` | `{}` | User clicked cancel |

---

## Rust Commands

### `commands/window.rs`

| Command | Purpose |
|---------|---------|
| `save_focus() -> bool` | Returns `true` if Swor was frontmost (paste-at-origin into Swor); else stores the external app PID (falling back to the tracked last-external PID) and returns `false` |
| `restore_focus()` | Re-activates the saved PID app |
| `start_frontmost_tracker()` | Spawns a background thread that records the last non-Swor frontmost app PID every 250ms (`LAST_EXTERNAL_PID`); called once at setup |
| `begin_recording_activity()` | Holds a latency-critical `NSActivity` so background timers (volume, silence, chunk rotation) are not throttled/coalesced during a recording session |
| `end_recording_activity()` | Releases the recording activity |
| `enter_recording_keepalive(app)` | Makes the main window an invisible (`alpha=0`), click-through, floating-level overlay so WebKit cannot suspend the page while recording in the background |
| `exit_recording_keepalive(app)` | Restores the main window (respects tray-hidden state — stays invisible if hidden to tray) |
| `show_float_window(app)` | Sets NSWindow to clear background, shows + positions window |
| `hide_float_window(app)` | Hides the float window |
| `hide_dock_icon(app)` | Sets window `alpha=0` + click-through (kept **on-screen**, not off-screen) + removes Dock icon + begins NSProcessInfo activity to prevent App Nap |
| `show_dock_icon(app)` | Restores window alpha + mouse events + position + Dock icon + ends background activity |

**Statics:**
- `PREV_APP_PID: AtomicI32` — saved PID of the paste target (`pub(crate)` for paste.rs)
- `LAST_EXTERNAL_PID: AtomicI32` — last non-Swor frontmost PID, kept current by the tracker thread
- `SELF_TARGET: AtomicBool` — true when Swor was frontmost at record start (`pub(crate)`)
- `TRAY_HIDDEN: AtomicBool` — true while hidden to tray, so keepalive exit restores the right state
- `POSITIONED: AtomicBool` — tracks if default float position has been set (drag persists)
- `BG_ACTIVITY_TOKEN / REC_ACTIVITY_TOKEN: AtomicUsize` — NSProcessInfo activity tokens (tray background / recording session)

### `commands/paste.rs`

`hide_and_paste(app)` — reached only for **external** paste targets:
1. Hides the float window
2. Restores focus to the saved PID (or refocuses Swor's main window if `SELF_TARGET`)
3. Waits 500ms for macOS app activation
4. Simulates Cmd+V via `osascript` (more reliable than enigo on macOS)

On non-macOS: uses enigo for Ctrl+V simulation. The self-target case does **not**
call this — JS inserts text directly into the focused field instead.

---

## Background Recording (the hard part)

macOS + WebKit aggressively pause backgrounded webviews. Two distinct mechanisms
froze background dictation and both must be defeated:

| Mechanism | Symptom | Fix |
|-----------|---------|-----|
| **App Nap / timer coalescing** | Backgrounded app's `setInterval` throttled or suspended | `begin_recording_activity()` holds an `NSActivity` with `NSActivityUserInitiated \| NSActivityLatencyCritical` for the whole session |
| **WebKit page suspension** | A backgrounded/occluded window's page is fully suspended — timer stuck at `00:00`, no volume events | `enter_recording_keepalive()` makes the main window an invisible, click-through, **floating-level** overlay. Floating level = never occluded → page stays "visible" → never suspended |

Key facts:

- macOS window occlusion is **geometric, not alpha-based** — an `alpha=0` window
  that stays on-screen and uncovered still reports `occlusionState = visible`.
- A floating window level keeps the (invisible) overlay above the foreground app
  so nothing covers it, while `setIgnoresMouseEvents:YES` lets clicks pass through
  to the app underneath — which keeps key focus for the eventual Cmd+V paste.
- The overlay is only used for **external** targets. When Swor is the foreground
  target (note dictation) the window stays normal and visible.
- `hide_dock_icon` keeps the window **on-screen** (not moved to `-10000,-10000`)
  for the same occlusion reason; the old off-screen move caused suspension.

### Minimize handling

A real macOS minimize (yellow button) miniaturizes the window → WebKit suspends
it → dictation freezes. There is no `onMinimizeRequested` event in Tauri v2, so
`useSystemSettings` polls `isMinimized()` (when **Run in Background** is on) and
converts a minimize into `unminimize()` + `hide_dock_icon()` (tray-hide keeps the
webview alive). The close (red) button is likewise rerouted to the tray.

## macOS Transparency

Getting a truly borderless transparent window on macOS requires all of:

1. `transparent: true` + `decorations: false` + `shadow: false` in tauri.conf.json
2. `macOSPrivateApi: true` at app level
3. Rust: `NSWindow.setOpaque(NO)` + `setBackgroundColor(clearColor)` + `contentView.setWantsLayer(true)`
4. CSS: `html, body { background: transparent }`
5. Pill fills 100% of window (no insets revealing window background)

---

## Global Shortcut

### shortcutService.ts

```typescript
export const DEFAULT_SHORTCUT = "Alt+D"

registerDictationShortcut(shortcut, onTrigger)
unregisterDictationShortcut(shortcut)
copyAndPaste(text): Promise<"pasted" | "copied">  // external targets only
```

Shortcut can be customized in Settings -> Preferences. Re-registered whenever the setting changes.

### Accessibility Permission (macOS)

First time `simulate_paste` is called, a one-time modal explains:
- "Accessibility Access Required"
- Instructions to enable in System Settings -> Privacy & Security -> Accessibility
- "Open System Settings" button
- "Skip (copy only)" fallback

---

## Design Decisions

- **No React in float window** — lightweight, fast to show, no framework overhead
- **osascript over enigo** for Cmd+V — enigo had reliability issues on macOS
- **Atomic hide_and_paste** — combining hide + focus restore + paste in one Rust command avoids timing issues
- **Paste at origin** — text lands where the cursor was at record start; self target inserts via JS, external target via Cmd+V
- **Invisible floating keepalive overlay** — the only reliable way to stop WebKit suspending the backgrounded page during recording
- **Session-long latency-critical activity** — prevents App Nap throttling in every window state, not just tray-hidden
- **Processing state in float** — user sees visual feedback while STT/cleanup runs

---

## Known Issues

- **Window border on macOS:** Mostly fixed with `clearColor` + `shadow: false`. May appear faintly on some macOS versions.
- **Paste reliability:** Using osascript. If issues persist, next step is `CGEventPost` via `core-graphics` crate.
- **Auto-stop threshold:** `SILENCE_THRESHOLD = 0.01` in useQuickRecord.ts — may need tuning.
- **Float position:** Position is persisted to disk and restored across app restarts.
---

## Pending Tasks

- [ ] **Minimize + floating window must work when pasting into an external field, regardless of settings.** STILL BROKEN — quick-record into an external app does not work reliably once Swor is minimized. Foreground and plain-background (behind another app, not minimized) DO work via the recording keepalive overlay; the minimized case does not.

  **Attempts so far (none fixed the minimized case):**
  - Unconditional minimize→tray reroute in `useSystemSettings` (polls `isMinimized()` → `unminimize()` + `hide_dock_icon()`).
  - Session-long latency-critical `NSActivity` (`begin/end_recording_activity`).
  - Invisible click-through floating-level keepalive overlay during recording (`enter/exit_recording_keepalive`).
  - Keeping the tray-hidden window itself at floating level + alpha 0 so it stays non-occluded (`hide_dock_icon` `setLevel:3`).

  **Leading hypothesis:** once miniaturized (even briefly, before the poll catches it), WebKit suspends the main webview, so the global-shortcut JS callback never fires — nothing starts. Next ideas: handle the shortcut entirely Rust-side (start capture without waiting on main-window JS), move the recording pipeline into the always-on-top float window's webview, or block miniaturize at the NSWindow level (`NSWindowWillMiniaturizeNotification` / disable the zoom-button miniaturize) so the window never miniaturizes in the first place.
