<div align="center">
  <h1><img src="docs/assets/logo.svg" width="96" height="96" alt="Swor logo"><br>Swor</h1>
  <p>Speak and Swor types it into any app, in English and many more languages.<br>Free, open-source desktop app that runs on-device or with your own API keys.</p>
  <p>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="License: MIT"></a>
    <img src="https://img.shields.io/badge/built%20with-Rust-orange?style=flat-square" alt="Built with Rust">
  </p>
</div>

<p align="center">
  <img src="docs/assets/screenshot.png" width="800" alt="Swor's Record screen while dictating, split diagonally between the light and dark themes, with live transcript text above a control pill with a level meter and a timer. Placed on top is the separate floating pill, with a microphone button and the text: ⌥ D to dictate">
  <br><sub>The pill on the right (enlarged here) is a separate window. It floats over the app you are typing in, starts dictation with the shortcut and can stay on screen between recordings.</sub>
</p>

Swor transcribes your voice, removes filler words, fixes errors and can rewrite the text in the tone you want. Built with Tauri 2, React and TypeScript.

## Features

- **On-device transcription:** works offline after a one-time model download, with no account and no API key
- **Bring your own keys:** or use OpenAI, Groq or any OpenAI-compatible endpoint
- **Quick record:** press a global shortcut (`Alt+D`, Option+D on macOS) in any app, speak and the text is pasted where your cursor was. It can also stay on the clipboard only
- **Hold to talk:** or hold the shortcut while you speak and let go to paste. A second shortcut can throw a recording away
- **Dictionary:** list the names and jargon you use and what to write instead of words that come out wrong
- **Microphone:** use the system default or choose one, with a level to check that it works
- **Floating pill:** a small always-on-top window shows the recording and has pause, stop and discard buttons
- **AI cleanup:** removes filler words, fixes errors and adds punctuation. You can edit the prompt or add your own actions, each with its own model if you like
- **Tones:** Casual, Formal, Email, SMS, Pure Bangla, To English, Expand and Simplify. Edit them or add your own. Swor starts with No tone, which keeps your own style
- **Languages:** starts with English. Add any language Whisper or the on-device models know or a custom code
- **Notes:** write or dictate notes and sort them into folders
- **History:** search your last 100 transcripts or keep more. They are stored on your computer and can be exported as Markdown or JSON
- **Themes:** light, dark or the system setting

AI cleanup and tones need a provider with an API key or your own server, such as Ollama. The Text Cleanup action is selected from the start but does nothing until you set one up in **Settings → Intelligence**. Until then, your text stays as dictated.

## What Works Where

| Engine | Needs a key | Works offline | Languages | What leaves your device |
|--------|-------------|---------------|-----------|-------------------------|
| On-device ([TinyASR](https://huggingface.co/TelegramMessenger/TinyASR), default) | No | Yes, after downloading a model (a download of 30 to 40 MB, plus 6 MB once) | [74 languages](docs/features/00-recording-and-stt.md#on-device-stt-tinyasr), including English, Spanish, Bangla, Hindi, Arabic and Chinese | Nothing |
| OpenAI | Yes | No | What the model supports | Audio, to OpenAI |
| Groq | Yes | No | What the model supports | Audio, to Groq |
| Custom endpoint (not Ollama) | If your server asks for one | If the server runs on your computer | What the model supports | Audio, to the server you enter |

Ollama works for AI cleanup but not for transcription, because it doesn't read the audio formats Swor records.

## Platforms

| Platform | Status |
|----------|--------|
| macOS 13 or later, Apple Silicon | Supported and tested |
| macOS 13 or later, Intel | Build from source, untested |
| Windows 10 or 11, 64-bit | Supported and tested on Windows 11, since 1.1.0 |
| Linux | Later. Until then build from source, untested |

Swor is a desktop app. There is no mobile or web version.

## Install

### macOS

**Requirements:** an Apple Silicon Mac (M1 or later) with macOS 13 or later. On an Intel Mac, [build from source](#build-from-source) (untested).

1. Download the latest `.dmg` from [Releases](https://github.com/mdobydullah/swor/releases/latest).
2. Open it and drag **Swor** into **Applications**.
3. Swor is not signed with an Apple Developer ID or notarized by Apple, so macOS blocks it on first open, sometimes with a message that the app is damaged. Clear the download flag once in Terminal:

   ```bash
   xattr -dr com.apple.quarantine /Applications/Swor.app
   ```

4. Open Swor. Then open **Settings → Transcription** and download a model or enter an API key.

macOS asks for the microphone at your first recording and for permission to paste at your first press of the shortcut. [Swor on macOS](docs/install/macos.md) has the permissions in detail, a way to open Swor without Terminal and how to update or uninstall.

#### After an update or a rebuild

macOS treats every new version as a different app, so pasting stops working even though Swor still looks switched on in System Settings. Remove Swor from the list and add it again or [let macOS forget the old entry](docs/install/macos.md#after-an-update-or-a-rebuild).

### Windows

**Requirements:** Windows 10 or 11, 64-bit. Windows 11 is what Swor is tested on.

1. Download the latest `-setup.exe` from [Releases](https://github.com/mdobydullah/swor/releases/latest). There is an `.msi` too, for those who prefer it.
2. Swor is not signed with a code-signing certificate, so Windows may show **Windows protected your PC**. Click **More info**, then **Run anyway**.
3. Follow the installer and open Swor. Then open **Settings → Transcription** and download a model or enter an API key.

Windows does not ask for the microphone. If a recording fails, open **Settings → Privacy & security → Microphone** in Windows and let desktop apps use your microphone. Pasting needs no permission. [Swor on Windows](docs/install/windows.md) has the rest, including how to update or uninstall.

### Build from source

You need:

- [Node.js](https://nodejs.org) 22 or later
- [Rust](https://rustup.rs) 1.88 or later
- The [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform

```bash
git clone https://github.com/mdobydullah/swor.git
cd swor
npm install

# Run in development
npm run tauri dev

# Build the app (output in src-tauri/target/release/bundle)
npm run tauri build
```

The [Setup Guide](docs/core/01-setup.md) has more details and troubleshooting.

## Good to Know

- **Closing the window** keeps Swor in the menu bar or the system tray, ready for your shortcut. To quit, right-click its icon there and choose **Quit Swor**.
- **Swor opens at login** by default, without showing its window. To stop it, turn off **Open at login** in **Settings → System**.
- **Updates:** when Swor starts, it checks for a newer version. **Settings → About** then offers to install it and Swor starts again. Your settings, notes, history and models stay. Versions up to 1.1.0 don't do this: install the next one by hand once.

## Privacy

- **No Swor server:** Swor has no account and no backend. Requests go straight from your computer to the provider you selected. The check for updates is the only other request.
- **Updates:** when Swor starts, it asks its release page on GitHub whether there is a newer version. It sends nothing about you. Turn it off under **Check for updates** in **Settings → About**.
- **On-device transcription** sends nothing. Downloading a model contacts Hugging Face.
- **Cloud transcription** sends audio only to the provider selected for transcription.
- **Model lists:** Settings asks the provider you selected which models it has, using your key.
- **AI cleanup** sends text only to the provider selected under Settings → Intelligence, even when transcription is on-device.
- **Stored on your computer:** settings, API keys, history, notes and models are in the app data folder (`~/Library/Application Support/app.swor.dictate` on macOS, `%APPDATA%\app.swor.dictate` on Windows). API keys are **not encrypted** there. Settings exports contain them too, so don't share those files.

## Documentation

- **Using Swor:** [on macOS](docs/install/macos.md), [on Windows](docs/install/windows.md), [Changelog](CHANGELOG.md)
- **Features:** [Recording & STT](docs/features/00-recording-and-stt.md), [AI Text Cleanup](docs/features/01-ai-text-cleanup.md), [Settings](docs/features/02-settings.md), [Quick Record & Floating Window](docs/features/03-floating-volume-window.md), [Theming](docs/features/04-theming.md), [Multi-Language](docs/features/05-multi-language.md), [Notes](docs/features/06-notes.md), [Export / Import](docs/features/07-export-import.md), [Dictionary](docs/features/08-dictionary.md), [History](docs/features/09-history.md)
- **Development:** [Overview and tech stack](docs/core/00-overview.md), [Setup](docs/core/01-setup.md), [Architecture](docs/core/02-architecture.md), [Build & Publish](docs/core/03-build-and-publish.md), [Code Style](docs/contributing/00-code-style.md)

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first.

## License

[MIT](LICENSE). The licenses of the speech engine and other included work are in [Third-Party Notices](THIRD-PARTY-NOTICES.md).

## Acknowledgments

- [Tauri](https://tauri.app): app framework
- [TinyASR](https://huggingface.co/TelegramMessenger/TinyASR): on-device speech recognition (Apache-2.0)
- [Lucide](https://lucide.dev): icons (ISC)
- [Groq](https://groq.com): hosted transcription and language models
- [OpenAI Whisper](https://github.com/openai/whisper): the speech model behind several of the cloud options
