# Changelog

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow [Semantic Versioning](https://semver.org).

## [1.3.0] - 2027-01-02

### Added

- **Paste while you speak** under **Settings → Preferences**: shortcut recordings paste the text each time you pause instead of once at the end. Off by default
- **Run AI actions on each piece** cleans up every piece before it is pasted
- The floating widget shows a dot while text waits to be pasted, such as when another app is in front

### Fixed

- Text from a cancelled recording could end up in the next one

## [1.2.0] - 2027-01-01

### Added

- Swor checks for a newer version when it starts and installs it from **Settings → About**. Turn the check off under **Check for updates**

### Known issues

- Versions up to 1.1.0 don't update themselves. Install this one by hand once.
- On macOS, pasting has to be allowed again after every update, because Swor isn't signed with an Apple Developer ID.

## [1.1.0] - 2027-01-01

First release for Windows 10 and 11, 64-bit.

### Added

- Windows installers, as `-setup.exe` and `.msi`
- On Windows, closing the window keeps Swor in the system tray. Opening Swor again shows the running one
- On Windows, dictated text goes to the window you were in when the recording started
- Only one Swor runs at a time on Windows and Linux

### Fixed

- Swor didn't build on Windows and Linux

### Known issues

- The Windows installers aren't signed. See [Install](README.md#windows) for the extra step.
- On Windows, Swor can't paste into an app that runs as administrator. The text stays on the clipboard.

## [1.0.0] - 2027-01-01

First release, for Macs with Apple Silicon and macOS 13 or later.

### Added

**Dictation**

- Quick record: a global shortcut records in any app and pastes the text where the cursor was or only copies it
- Hold to talk and an optional shortcut that throws a recording away
- A floating pill with a level meter, a timer and buttons to pause, stop and discard
- Stop after silence, sensitivity, optional sounds and a choice of microphone

**Transcription**

- On-device transcription with TinyASR in 74 languages, offline after downloading a model
- OpenAI, Groq and OpenAI-compatible endpoints with your own API key
- A language list you choose yourself, Auto-detect and custom language codes
- A dictionary of terms and replacements

**Text**

- AI cleanup with your own provider or a local Ollama
- Your own actions, each with its own prompt, model and creativity
- Eight editable tones and your own

**Notes, history and settings**

- Notes in folders with voice input
- A searchable history with a limit you choose
- Export and import of settings and notes, export of history as Markdown or JSON
- Settings → Permissions, which shows what macOS lets Swor do
- Light and dark themes
- Closing the window keeps Swor in the menu bar without a Dock icon. Quit it from the menu bar icon or with ⌘Q
- Swor opens at login by default and waits in the menu bar. Turn off **Open at login** in **Settings → System** to stop that

### Known issues

- Swor isn't notarized by Apple. See [Install](README.md#macos) for the extra step.
- There is no automatic update. After an update macOS asks for the permissions again.
- Recording into another app may not start reliably after Swor was minimized.
