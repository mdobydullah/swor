# Floating Volume Window & Quick Record

## Overview

The floating volume window is a small always-on-top pill that appears during quick-record (global shortcut) to show recording status, volume visualization, the recording controls and the reason when something goes wrong. It allows users to record, transcribe, clean and paste text into any app without leaving it.

---

## Quick Record Flow

```
1. User presses the shortcut (default Alt+D) or the mic button of the idle float
2. checkBackgroundSTTReady(): if transcription can't work (missing key,
   endpoint or model, no on-device model), show why, stop here
3. beginRecordingActivity(): latency-critical NSActivity (no timer throttling)
4. Capture document.activeElement (paste-at-origin target if Swor is focused)
5. saveFocus({ fromFloat, inTextField }): chooses the paste target (table below):
   returns isSelf: true for Swor's own field, else remembers the other app's PID
6. If external (!isSelf): enterRecordingKeepalive(): make the main window an
   invisible, click-through, floating-level overlay so WebKit cannot suspend it
7. showVolumeFloat(): show + position the pill window
8. Play the start sound if sounds are on, then start MediaRecorder; audio chunks are transcribed in parallel
9. User presses the shortcut again or lets go of it in "Hold to talk" (or silence auto-stops, after 3s unless changed). The last chunk is
   included, unless nothing was heard since the previous one
    With "Paste while you speak" each chunk is also pasted as soon as it is transcribed
10. Float shows the processing state
11. All chunks joined -> LLM cleanup ("Paste while you speak" cleans up only the last
    piece or nothing. Step 12 then delivers only the text that wasn't pasted yet)
12. Route the result by target:
    - "Copy to clipboard only" -> clipboard.writeText(), whatever the target
    - Self  -> hideVolumeFloat() + insert text directly into the focused field
               (native value setter + input event; no clipboard, no Cmd+V)
    - External -> copyAndPaste(): clipboard.writeText() then hide_and_paste()
               (hide float + restore focus + Cmd+V, on Windows Ctrl+V). With "Keep transcription in
               clipboard" off, it puts the text that was copied before back 1s later
13. Save to history (if auto-save enabled)
14. endSession(): show the notice or return the float to idle/hidden; then
    exitRecordingKeepalive() + endRecordingActivity()
```

Every way a session can end (success, failure, cancel, silence) goes through
`endSession()`, so the keepalive overlay and the activity token are always released.

### When something goes wrong

| Situation | Pasted | Notice |
|-----------|--------|--------|
| Not ready (step 2), microphone unavailable | nothing | error: the reason and the fix |
| Every chunk failed | nothing | error: the first failure |
| Some chunks failed | what was transcribed | error: part is missing and why |
| Paste refused or no field focused in Swor | text stays on the clipboard | info: press Cmd/Ctrl+V and why |
| Last paste refused after "Paste while you speak" pasted a part | the part. The rest is on the clipboard | info: press Cmd/Ctrl+V for the rest and why |
| Clipboard write failed | nothing | error (and whether History has the text) |
| AI cleanup action failed | text as it was before that action | info: the reason |
| "Copy to clipboard only" | text is on the clipboard | info: press Cmd/Ctrl+V |
| Chosen microphone not connected | as usual | [which one is used](00-recording-and-stt.md#microphone), added to the above |
| Nothing said | nothing | none |

Failed chunks never leave placeholder text in the document. The notice appears in
the float and in the main window (`QuickRecordNotice`) until dismissed or the next
quick record. The main window's copy is set only after pasting is over and never
takes focus, so it can't disturb a paste. A normal successful paste shows nothing.

### After dictating

Settings → Preferences decides what happens to the text:

- **Paste into the active app** (default). "Add after the text" adds a space or a new line to
  what is pasted, also in Swor's own fields. If pasting fails, the clipboard has the text with it.
- **Copy to clipboard only.** No key is pressed, so no Accessibility permission is needed or
  asked for. Nothing is added to the text and the clipboard isn't restored.

History keeps the text without the addition.

### Paste while you speak

Off by default. With it on, quick record pastes the text each time the user pauses (a
[chunk](00-recording-and-stt.md) ends after 1.5 seconds of silence or after 30 seconds) instead of once
at the end. It needs "Paste into the active app". The settings are read when a recording starts.

- **AI actions don't run** by default, because they need the whole text. Dictionary replacements still apply.
- **Run AI actions on each piece** (off by default) runs the selected actions on each piece before it is
  pasted, so it arrives a little later. An action sees only that piece, so one that needs the whole text
  works less well and a piece under the action's [word limit](01-ai-text-cleanup.md#skip-condition) stays
  as it is. No piece is sent twice, also when it can't be pasted right away. If an action fails, the piece
  is pasted without it and the first reason is shown at the end.
- **Hold to talk** isn't affected: held keys would combine with the paste keystroke. The text is pasted
  when the shortcut is let go and actions run as usual.
- **Another app in front:** Swor never switches apps during a recording. The text waits for the next
  chunk or the end of the recording, which brings the target back to the front as usual. On Linux the
  app in front isn't known, so all of the text is pasted at the end.
- **Waiting text:** while text couldn't be pasted, the float shows a small amber dot at the corner of its
  mark. It goes away once the text is pasted or the recording ends.
- **A paste that fails** isn't reported during the recording. Swor stops trying until the end, pastes
  the rest then and shows the notice if that fails too.
- **Pieces** are pasted one at a time and in order, at least a second apart, so that a slow app has read
  one from the clipboard before the next replaces it. "Add after the text" only applies at the end.
- **Clipboard:** afterwards it has the whole text or, with "Keep transcription in clipboard" off, what
  the user had copied before. A cancelled recording puts that back too.
- **Cancelling** keeps what was already pasted.
- **History** has the whole text as it was transcribed and as it was delivered.

### Stopping after silence

Quick record stops after 2, 3, 5 or 10 seconds without sound (default 3), checked twice a
second. With Off only the shortcut or the float stops it. There is no maximum duration: a
recording that is left running goes on. Silence is cut into chunks of
[at most 5.5 minutes](00-recording-and-stt.md#audiorecorderservicets) and not sent anywhere.

### Sounds

Off by default. With "Sounds" in Settings → Preferences, quick record plays a short sound when it
starts, stops, is cancelled or fails. Record and Notes have none. `soundService.ts` makes them with
Web Audio in the main window, which stays alive during a recording. The volume is fixed and low.

- **Start** (70 ms) plays while the paste target is saved and the float appears. The microphone is
  only opened once it is over, so it is never in the recording. That makes the start about 0.1
  seconds later. Without an audio output the recording starts after at most 0.4 seconds.
- **Stop** and **cancel** play after the microphone is released.
- **Error** plays when a quick record ends with nothing pasted or copied because something failed.

### Hold to talk

With "Hold to talk" in Settings → Preferences the recording runs while the shortcut is held and is
transcribed and pasted when it is let go. The mic button of the float works as before and a press
of the shortcut then stops the recording. What a press or release means is decided in
`src/lib/shortcutPress.ts`.

- **Less than 0.3 seconds** counts as an accident. The recording is cancelled without a message.
  Falling back to "press to stop" would leave the microphone on after touching the keys by mistake.
- **Letting go while the recording still starts** ends it as soon as the microphone is ready, which
  is released again. If the start hasn't come that far, nothing starts.
- **Repeated presses** from keys that stay down are ignored, in both modes.
- **Order of letting go:** the end of the main key counts. Letting go of a modifier first changes
  nothing until then.
- **Stop after silence** doesn't apply while the keys are held. Holding says "I'm not done".
- **If the release never arrives**, the recording can be ended with the float's stop button, by
  pressing the shortcut again and letting go or by a full minute of silence, also when "Stop after
  silence" is off. Swor can't tell a lost release from keys that are still held.

This was checked on macOS. On Linux with X11 a held key can repeat as releases and presses, which
would end the recording early.

### Cancel shortcut

An optional second shortcut that throws the running recording away, like the float's ×. Swor takes
the key when a recording starts and gives it back when it ends, so Escape works as usual in other
apps the rest of the time. It is also tried once when it is chosen, to say right away if the system
refuses it. The system reports exact combinations only: while ⌥D is held, Escape arrives as ⌥Escape. So
both are registered. Once the recording has stopped and is being transcribed, it can't be cancelled.

### Paste target: self vs external ("paste at origin")

Text lands wherever the cursor was when recording started (`choose_paste_target`):

| Frontmost app at start | Started with | Target |
|------------------------|--------------|--------|
| Another app | shortcut or float | That app |
| Swor | shortcut | Swor's focused field |
| Swor, cursor in a text field of the main window | float | Swor's focused field |
| Swor, otherwise | float | The last other app, which is brought to the front right away. Swor if there is none |
| Unknown | shortcut or float | The last other app. If there is none, the text stays on the clipboard |

- **Swor's field:** JS inserts directly into `document.activeElement` (works with
  controlled React inputs like the notes editor). Without a usable field, the text goes
  to the clipboard and the notice says so.
- **Another app:** clipboard → restore focus if it was lost → Cmd+V, on Windows Ctrl+V (Rust).

`save_focus` returns a boolean (`isSelf`) so the JS layer can branch. The
self path only touches the clipboard when there is no field to insert into.

> The Notes page also has its own mic button (`useNoteRecording`) that inserts
> directly via an `onText` callback, the simplest path for in-note dictation.
> The global shortcut is the bonus that also works into external apps.

---

## Window Configuration

Defined in `src-tauri/tauri.conf.json`:

```json
{
  "label": "volume-float",
  "url": "src/volume-float.html",
  "width": 240,
  "height": 46,
  "resizable": false,
  "decorations": false,
  "transparent": true,
  "alwaysOnTop": true,
  "acceptFirstMouse": true,
  "visible": false,
  "skipTaskbar": true,
  "shadow": false
}
```

- `acceptFirstMouse`: the buttons react to the first click even though the float isn't the key window
- Never takes the keyboard or activates Swor when clicked or dragged (macOS and Windows, see below)
- Position saved to `float-position.json` in app data whenever the float is hidden and restored on app restart; defaults to bottom-right
- `macOSPrivateApi: true` required for transparent background

### Clicks don't activate Swor

Clicking an ordinary window activates its app, so the text field the user wants to
dictate into would lose the keyboard. On macOS `keep_float_from_activating()` (called at setup)
prevents that with `-[NSWindow _setPreventsActivation:]` and `set_focusable(false)`.

- This is the effect of a non-activating `NSPanel`, without the panel. Tao only creates
  `NSWindow`s. Adding the panel style to an existing window has no effect on activation
  (the window server's flag is set at creation). Swapping the window's class crashed
  when the window was closed.
- The setter is private (the app already uses `macOSPrivateApi`). If a macOS version
  lacks it, the float stays an ordinary window: clicks activate Swor. The target
  rules above send the text back to the last other app.
- Debug builds print the float's window properties at startup and every paste target
  decision to stderr, prefixed `[focus]`.
- **Windows:** the float is created with `focus: false` and `focusable: false`
  (`keep_float_from_activating` in `window.rs`, called from `lib.rs` before the windows exist) and
  shown and hidden with `SetWindowPos` and `SWP_NOACTIVATE` (`set_float_visible`). Tauri's own
  `show()` would activate it. A tracker remembers the last foreground window of another app.
  `save_focus` stores the target window and `hide_and_paste` brings it back before Ctrl+V.
  Windows may refuse that switch. The text then stays on the clipboard and a notice says so.
- **Linux:** nothing prevents activation there. A click can focus the float;
  pasting relies on the system returning focus to the previous window once it is hidden.

### Capabilities (`capabilities/float.json`)

- `core:default`
- `core:window:allow-start-dragging`

Growing for a notice needs no extra window permission: it goes through Swor's own
`expand_float_window` / `collapse_float_window` commands.

---

## Float Window Implementation

The float window is a **standalone HTML page** (`volume-float.html`) with **vanilla TypeScript**, without React. This keeps it lightweight and fast to show.

### States

| State | Mark | Middle | Controls |
|-------|------|--------|----------|
| **Idle** (always-show only) | Mic button, starts a recording | The configured shortcut, "to dictate". With "Hold to talk", "Hold" before it if there is room | None |
| **Recording** | Red dot | Scrolling level history, timer | Pause, **Stop and paste** (solid; "Stop and copy" with copy only), Discard |
| **Paused** | Amber pause icon | Frozen, dimmed history, timer | Resume (amber), Stop and paste, Discard |
| **Processing** | Spinner | "Transcribing", final time | None |
| **Notice** | Red alert / blue clipboard icon | The whole message | Dismiss (a click anywhere works) |

**Waiting text:** in the recording and paused states a small amber dot at the corner of the mark says that
text of [Paste while you speak](#paste-while-you-speak) couldn't be pasted yet. It takes no room, doesn't
move and has a tooltip on the pill. The float removes it by itself in any other state.

**Notice:** the window grows to 340 px wide and as tall as the text (which scrolls past
180 px), away from the nearer top/bottom screen edge and inside the work area. It
dismisses itself after 6 to 20 s depending on length, then returns to the pill's exact
place (always-show on) or hides. The timer runs in the float because the main
window's page may be suspended by then.

### Appearance settings

- Text colour "default" picks light or dark text to suit the background colour.
- Transparent background or opacity below 60%: every part gets its own dark (or, for
  dark text, light) backing, so it stays readable over any desktop.
- A notice is always opaque and ignores a text colour with too little contrast.

### Performance rules

- No `backdrop-filter`: CSS can't blur what is behind a transparent OS window.
- Only `transform` and `opacity` animate. Each level sample (10 per second) sets one
  bar's `scaleY` once; `requestAnimationFrame` then only moves the strip.
- No animation frame is requested in silence or in any state but recording. The
  processing spinner is a CSS transform animation.
- The timer text is written only when the second changes.
- `float-hidden` resets the page to idle, so a hidden float does no work.
- `prefers-reduced-motion`: the history becomes a still row of bars that light up and
  the spinner fades instead of turning.

---

## Event Communication

The names and payload types live in `services/floatWindowService.ts` (`FloatEvents`,
`FloatRequest`), shared by both windows.

### Main -> Float (`emitTo("volume-float")`)

| Event | Payload | Purpose |
|-------|---------|---------|
| `recording-status` | `{ status: "idle" \| "recording" \| "paused" \| "processing" }` | Switch state (closes an open notice) |
| `text-waiting` | `{ isWaiting: boolean }` | Show or hide the mark for waiting text. Sent when it changes and after `float-ready` |
| `volume-level` | `{ level: number, elapsed: number }` | Level history + timer, 10 per second |
| `float-config` | `{ bg, opacity, textColor, shortcut: string[], holds, alwaysShow, pastes }` | Appearance, shortcut hint, what to do after a notice, name of the stop button |
| `float-notice` | `{ kind: "error" \| "info", message: string }` | Show a notice |

### Rust -> Float

| Event | Payload | Purpose |
|-------|---------|---------|
| `float-hidden` | none | The window was hidden: reset to idle |

### Float -> Main (payload `{}`)

| Event | Purpose |
|-------|---------|
| `float-ready` | Page loaded: asks for the current config, status and whether text is waiting |
| `start-recording` | Mic button in the idle state |
| `pause-recording` / `resume-recording` | |
| `stop-recording` | Stop and paste or copy |
| `cancel-recording` | Discard |

---

## Rust Commands

### `commands/window.rs`

| Command | Purpose |
|---------|---------|
| `save_focus(from_float, in_text_field) -> bool` | Chooses the paste target. Returns `true` for Swor's own field. Otherwise stores the target (the app's PID on macOS, the window on Windows) and returns `false` |
| `keep_float_from_activating` | Clicks on the float leave the active app alone. macOS: called once at setup with the app. Windows: called with the config before the windows are created and turns off `focus` and `focusable` for the float |
| `start_frontmost_tracker()` | Spawns a background thread that records the last non-Swor frontmost app PID every 250ms (`LAST_EXTERNAL_PID`), on Windows the last foreground window of another app (`LAST_EXTERNAL_WINDOW`); called once at setup |
| `begin_recording_activity()` | Holds a latency-critical `NSActivity` so background timers (volume, silence, chunk rotation) are not throttled/coalesced during a recording session. Does nothing outside macOS |
| `end_recording_activity()` | Releases the recording activity |
| `enter_recording_keepalive(app)` | Makes the main window an invisible (`alpha=0`), click-through, floating-level overlay so WebKit cannot suspend the page while recording in the background. Does nothing outside macOS |
| `exit_recording_keepalive(app)` | Restores the main window (stays invisible if hidden to tray) |
| `show_float_window(app)` | Sets NSWindow to clear background, shows + positions window. On macOS uses `orderFrontRegardless`, so it never takes keyboard focus |
| `hide_float_window(app)` | Restores the normal size, saves the position, hides the window, emits `float-hidden`. Does nothing if already hidden |
| `expand_float_window(app, width, height)` | Grows the float for a notice (logical px) and remembers its place |
| `collapse_float_window(app)` | Undoes `expand_float_window` |
| `hide_dock_icon(app)` | Sets window `alpha=0` + click-through (kept **on-screen**, not off-screen) + restores a minimized window, which nobody sees because it is invisible by then + removes Dock icon + begins NSProcessInfo activity to prevent App Nap. On Windows it hides the window, which takes it off the taskbar |
| `show_main_window(app)` | Brings the main window to the front, leaving tray-hidden mode if needed. A window kept invisible for a recording stays invisible |
| `show_dock_icon(app)` | Restores window alpha + mouse events + Dock icon + ends background activity. The position only if the window was hidden to the tray. Also used for a click on the Dock icon. On Windows it shows the window again |

**Statics:**
- `PREV_APP_PID: AtomicI32`: saved PID of the paste target (`pub(crate)` for paste.rs)
- `LAST_EXTERNAL_PID: AtomicI32`: last non-Swor frontmost PID, kept current by the tracker thread
- `TRAY_HIDDEN: AtomicBool`: true while hidden to tray, so keepalive exit restores the right state
- `POSITIONED: AtomicBool`: tracks if default float position has been set (drag persists)
- `BG_ACTIVITY_TOKEN / REC_ACTIVITY_TOKEN: AtomicUsize`: NSProcessInfo activity tokens (tray background / recording session)

The two PIDs and the activity tokens exist on macOS only. On Windows `PREV_WINDOW` and `LAST_EXTERNAL_WINDOW` (`AtomicIsize`) take the place of the PIDs, because Windows brings windows to the front, not apps.

### `commands/paste.rs`

`hide_and_paste(app)` is reached only for **external** paste targets:
1. Hides the float window
2. Brings the saved target back to the front, unless it already is: the app by PID on macOS, the window on Windows. Fails if there is none or it was closed
3. Waits 500ms, then up to 1s more until that target is frontmost. Fails if it isn't, rather than typing into another app
4. Sends the paste keystroke: Cmd+V via `osascript` on macOS (more reliable than enigo there), Ctrl+V via enigo elsewhere
5. Fails with a user-facing reason if macOS refused the keystroke (Accessibility or Automation permission)

On Linux steps 2 and 3 are skipped. The self-target case does **not**
call this: JS inserts text directly into the focused field instead.

`paste_if_frontmost(app, text) -> bool` is for [Paste while you speak](#paste-while-you-speak). If the
saved target is in front, it puts the text on the clipboard, sends the paste keystroke and returns
`true`. Otherwise it returns `false` and leaves the clipboard alone. It doesn't hide the float, doesn't
activate an app and keeps the target for the next paste. Fails with a user-facing reason if the
keystroke was refused. Always `false` on Linux.

---

## Background Recording (the hard part)

macOS + WebKit aggressively pause backgrounded webviews. Two distinct mechanisms
froze background dictation and both must be defeated:

| Mechanism | Symptom | Fix |
|-----------|---------|-----|
| **App Nap / timer coalescing** | Backgrounded app's `setInterval` throttled or suspended | `begin_recording_activity()` holds an `NSActivity` with `NSActivityUserInitiated \| NSActivityLatencyCritical` for the whole session |
| **WebKit page suspension** | A backgrounded/occluded window's page is fully suspended: timer stuck at `00:00`, no volume events | `enter_recording_keepalive()` makes the main window an invisible, click-through, **floating-level** overlay. Floating level = never occluded → page stays "visible" → never suspended |

Key facts:

- macOS window occlusion is **geometric, not alpha-based**: an `alpha=0` window
  that stays on-screen and uncovered still reports `occlusionState = visible`.
- A floating window level keeps the (invisible) overlay above the foreground app
  so nothing covers it, while `setIgnoresMouseEvents:YES` lets clicks pass through
  to the app underneath, which keeps key focus for the eventual Cmd+V paste.
- The overlay is only used for **external** targets. When Swor is the foreground
  target (note dictation) the window stays normal and visible.
- `hide_dock_icon` keeps the window **on-screen** (not moved to `-10000,-10000`)
  for the same occlusion reason; the old off-screen move caused suspension.

### Minimize handling

A real macOS minimize (yellow button) miniaturizes the window. WebKit then treats
its page as hidden and slows timers to one tick a second, which breaks dictation.
There is no `onMinimizeRequested` event in Tauri v2, so `useSystemSettings` polls
`isMinimized()` and calls `hide_dock_icon()`. That makes the
window invisible first and then restores it, so its page counts as visible again.
The close (red) button [goes to the tray too](02-settings.md#system).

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
// rejects with a reason for the user if the system refuses the shortcut
registerShortcut(shortcut, { onPress, onRelease }): Promise<void>
unregisterShortcut(shortcut)
// external targets only; rejects if the clipboard write failed
copyAndPaste(text, keepInClipboard): Promise<{ result: "pasted" } | { result: "copied", reason: string }>
// during a recording; false if the target isn't in front, rejects if the paste failed
pasteIfFrontmost(text): Promise<boolean>
// await it after a paste, before the clipboard changes
waitForPaste(): Promise<void>
```

Shortcut can be customized in Settings -> Preferences. Re-registered whenever the setting changes. `useQuickRecordShortcuts` connects both shortcuts to quick record and keeps the reason for a refusal in `shortcutStore`, which Preferences shows.

`src/lib/shortcut.ts` has the default (`DEFAULT_SHORTCUT`), turns key presses into shortcuts and shortcuts into key symbols. On macOS, Command is saved as `CommandOrControl` and Control as `Control`. Function keys work without a modifier. macOS only supports F1 to F20 as global shortcuts.

### Accessibility Permission (macOS)

Sending ⌘V to another app needs the user's permission. When the shortcut is pressed
while idle (`useAccessibilityPrompt`, called from `AppLayout`):

| Permission | User already told (`accessibilityExplained`) | Result |
|------------|----------------------------------------------|--------|
| Not needed: "Copy to clipboard only" | any | Records. No check, no dialog |
| Granted | any | Records. No dialog |
| Missing | no | Doesn't record. Brings the main window forward and shows `AccessibilityDialog` |
| Missing | yes | Records. The paste fails, the text stays on the clipboard, the float notice says why |

- If the check itself fails, access is assumed, so it can't block recording. Once the
  user has been told, the check no longer runs.
- The dialog re-checks whenever the main window gains focus. Once granted it confirms
  briefly and closes. If access is still missing it suggests reopening Swor or removing
  and re-adding it (macOS ties the grant to the code signature, so an ad-hoc signed build
  loses it on every rebuild).
- `accessibilityExplained` is set when the dialog closes. It replaces
  `hasSeenAccessibilityModal`, which older versions set without showing anything. It was
  renamed rather than migrated: raising the persist version would make an older build
  discard all settings.
- Only the shortcut is gated. The float's own mic button records straight away.

| `permissionService.ts` | Command (`commands/permissions.rs`) |
|------------------------|-------------------------------------|
| `getAccessibilityStatus()` | `check_accessibility_access() -> { granted, pane }` |
| `requestAccessibilityAccess()` | `request_accessibility_access()`: asks macOS to prompt, opens the pane |
| `getPermissions(startSystemEvents)` | `check_permissions(start_system_events)`: all three permissions, asks for none |
| `requestMicrophoneAccess()` | none: opens the microphone and releases it at once |
| `requestAutomationAccess()` | `request_automation_access()`: makes macOS ask, types nothing |
| `openPrivacySettings(pane)` | `open_privacy_settings(pane)`: Microphone or Automation |

**macOS 27.3 and later:** the pane is called "System & App Protection Override", apps may
have to be added with +. Access can be limited to chosen apps. Plain
`AXIsProcessTrusted()` is true even when only one app is allowed, so the check asks about
all applications (`kAXTrustedCheckTargetAllApplications`, looked up at runtime).

**Who the permission belongs to:** macOS checks the *responsible* process, for Swor and for
the `osascript` it starts. For a bundled app opened normally that is Swor. Under
`tauri dev` or when the binary is run from a shell, it is the terminal or IDE: grant
access to that app instead. Swor's own entry in the list then has no effect.

**Automation is separate:** `osascript` also needs permission to control System Events.
The check before a recording doesn't cover it. A refusal is reported by the float notice and in
Settings → Permissions.

### Checking Permissions

[Settings → Permissions](02-settings.md#permissions) shows all three at any time, also after the
dialog was dismissed. The dialog and the notice about a failed paste point there.

- **Microphone:** `AVCaptureDevice.authorizationStatus`.
- **Pasting:** the same check as above. After an update Swor can be switched on in System Settings
  and still have no access, because the entry belongs to the old signature.
- **System Events:** `AEDeterminePermissionToAutomateTarget`, without asking. macOS attributes the
  question to the responsible process, as it does for `osascript`, so both are about the same
  permission. It only answers while System Events is running. The section starts that in the
  background (it has no window) and shows "Checked when you paste" if there is still no answer. The
  dot in the sidebar never starts it, so it can miss a refusal until the section is opened.

---

## Design Decisions

- **No React in float window**: lightweight, fast to show, no framework overhead
- **osascript over enigo** for Cmd+V: enigo had reliability issues on macOS
- **Atomic hide_and_paste**: combining hide + focus restore + paste in one Rust command avoids timing issues
- **Paste at origin**: text lands where the cursor was at record start; self target inserts via JS, external target via Cmd+V (Ctrl+V on Windows)
- **Invisible floating keepalive overlay**: the only reliable way to stop WebKit suspending the backgrounded page during recording
- **Session-long latency-critical activity**: prevents App Nap throttling in every window state, not just tray-hidden
- **Processing state in float**: user sees visual feedback while STT/cleanup runs

---

## Known Issues

- **Window border on macOS:** Mostly fixed with `clearColor` + `shadow: false`. May appear faintly on some macOS versions.
- **Paste reliability:** Using osascript. If issues persist, next step is `CGEventPost` via `core-graphics` crate.
- **Auto-stop threshold:** `THRESHOLDS` in `src/lib/silence.ts`, chosen by the [sensitivity](00-recording-and-stt.md#sensitivity) setting, may need tuning. Chunking uses it too.
- **Recording into another app after Swor was minimized** doesn't start reliably. It works while Swor is in the foreground or behind another app.
  - A cause that is fixed: the page wasn't allowed to call `unminimize()`, so the reroute above failed silently and the window stayed minimized. `hide_dock_icon()` now does it in Rust. Whether that solves the issue has not been confirmed in the app yet.
  - Ideas if it doesn't: handle the shortcut in Rust, move the recording pipeline into the float's webview or stop the window from miniaturizing at the `NSWindow` level.
