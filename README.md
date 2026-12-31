<div align="center">
  <h1><img src="docs/assets/logo.svg" width="96" height="96" alt="Swor logo"><br>Swor</h1>
  <p>Speak and Swor types it into any app, in English and many more languages.<br>Free, open-source desktop app that runs on-device or with your own API keys.</p>
  <p>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="License: MIT"></a>
    <img src="https://img.shields.io/badge/built%20with-Rust-orange?style=flat-square" alt="Built with Rust">
  </p>
</div>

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

AI cleanup and tones need a provider with an API key or your own server, such as Ollama. Without one, your text stays as dictated.

## What Works Where

| Engine | Needs a key | Works offline | Languages | What leaves your device |
|--------|-------------|---------------|-----------|-------------------------|
| On-device ([TinyASR](https://huggingface.co/TelegramMessenger/TinyASR), default) | No | Yes, after downloading a model (30 to 41 MB, plus 6 MB once) | [74 languages](docs/features/00-recording-and-stt.md#on-device-stt-tinyasr), including English, Spanish, Bangla, Hindi, Arabic and Chinese | Nothing |
| OpenAI | Yes | No | What the model supports | Audio, to OpenAI |
| Groq | Yes | No | What the model supports | Audio, to Groq |
| Custom endpoint (not Ollama) | If your server asks for one | If the server runs on your computer | What the model supports | Audio, to the server you enter |

Ollama works for AI cleanup but not for transcription, because it doesn't read the audio formats Swor records.

## Platforms

| Platform | Status |
|----------|--------|
| macOS | Supported and tested |
| Windows, Linux | Should build, but untested |

Swor is a desktop app. There is no mobile or web version.

## Install

There are no releases yet, so build Swor from source. You need:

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

On first launch, open **Settings → Transcription** and download a model or enter an API key. The [Setup Guide](docs/core/01-setup.md) has more details and troubleshooting.

## macOS Permissions

| Permission | Why | Where in System Settings → Privacy & Security |
|------------|-----|-----------------------------------------------|
| Microphone | To record your voice | Microphone |
| Pasting into other apps | Swor presses ⌘V for you | Accessibility. On macOS 27.3 and later: System & App Protection Override |
| Controlling System Events | Used to send ⌘V | Automation |

Without the paste permission, Swor copies the text and you paste it yourself.

When you run `npm run tauri dev`, macOS gives these permissions to the terminal or IDE that started Swor. Allow that app instead.

**Minimizing** the window hides Swor in the menu bar. Click its icon there to reopen the window. **Known issue:** quick record may not start reliably after that. If it doesn't, leave the window open behind other apps instead.

## Privacy

- **No Swor server:** Swor has no account and no backend. Requests go straight from your computer to the provider you selected.
- **On-device transcription** sends nothing. Downloading a model contacts Hugging Face.
- **Cloud transcription** sends audio only to the provider selected for transcription.
- **Model lists:** Settings asks the provider you selected which models it has, using your key.
- **AI cleanup** sends text only to the provider selected under Settings → Intelligence, even when transcription is on-device.
- **Stored on your computer:** settings, API keys, history, notes and models are in the app data folder (`~/Library/Application Support/app.swor.dictate` on macOS). API keys are **not encrypted** there. Settings exports contain them too, so don't share those files.

## Tech Stack

| | Technology |
|-|-----------|
| Shell | Tauri 2 (Rust) |
| On-device speech | TinyASR |
| Frontend | React 19 + TypeScript 5 |
| Build | Vite 6 |
| Styling | Tailwind CSS v4, own component set |
| Icons | Lucide |
| State | Zustand, TanStack Query |
| Routing | TanStack Router |
| Linting | Biome |

## Documentation

| Doc | Description |
|-----|-------------|
| [Overview](docs/core/00-overview.md) | Tech stack, project structure |
| [Setup](docs/core/01-setup.md) | Prerequisites, run, checks, troubleshooting |
| [Architecture](docs/core/02-architecture.md) | Pipelines, services, stores, data flow |
| [Build & Publish](docs/core/03-build-and-publish.md) | Production builds, signing, CI |
| [Recording & STT](docs/features/00-recording-and-stt.md) | Audio recording, chunking, transcription engines |
| [AI Text Cleanup](docs/features/01-ai-text-cleanup.md) | Cleanup, tones, actions, error messages |
| [Settings](docs/features/02-settings.md) | Settings sections, provider configuration |
| [Quick Record & Floating Window](docs/features/03-floating-volume-window.md) | Global shortcut, pasting, macOS permissions |
| [Theming](docs/features/04-theming.md) | Light and dark mode, design tokens, components |
| [Multi-Language](docs/features/05-multi-language.md) | Language list, custom codes, status per engine |
| [Notes](docs/features/06-notes.md) | Notes, folders, voice input |
| [Export / Import](docs/features/07-export-import.md) | Settings, notes and history as files |
| [Code Style](docs/contributing/00-code-style.md) | Conventions, constraints, patterns |

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first.

## License

[MIT](LICENSE)

## Acknowledgments

- [Tauri](https://tauri.app): app framework
- [TinyASR](https://huggingface.co/TelegramMessenger/TinyASR): on-device speech recognition (Apache-2.0)
- [Lucide](https://lucide.dev): icons (ISC)
- [Groq](https://groq.com): hosted transcription and language models
- [OpenAI Whisper](https://github.com/openai/whisper): the speech model behind several of the cloud options
