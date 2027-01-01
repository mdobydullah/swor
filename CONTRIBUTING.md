# Contributing to Swor

Bug reports, fixes and improvements are welcome. For a larger change, open an issue first so we can agree on the approach.

## Setup

Follow the [Setup Guide](docs/core/01-setup.md), then start the app:

```bash
npm run tauri dev
```

Swor is a desktop app. macOS on Apple Silicon and Windows 11 are the tested platforms, so reports from Intel Macs, Windows 10 and Linux are especially useful.

## Making a Change

1. Fork the repo and create a branch
2. Read the [Code Style](docs/contributing/00-code-style.md) guide
3. Make the change. Update `docs/` when behaviour changes
4. Run the checks below
5. Open a pull request that says what changed and how you tested it

## Checks

```bash
npx tsc --noEmit
npx biome check <files you changed>
npx vite build --outDir /tmp/swor-build
cd src-tauri && cargo check && cargo test --lib
```

Don't run `npm run lint` for a pull request: it rewrites files under `src` that you didn't touch. The frontend has no test runner, so try your change in the app.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/) with a short subject line. Add a body only when the reason isn't obvious.

```
feat: add folder drag and drop to notes
fix: keep the clipboard when pasting fails
```

## Languages and Engines

- **Add a language to the catalog:** [Adding to the catalog](docs/features/05-multi-language.md#adding-to-the-catalog)
- **Add an on-device model pack:** [On-device STT](docs/features/00-recording-and-stt.md#on-device-stt-tinyasr)
- **Change how providers are called:** [Service Layer](docs/core/02-architecture.md#service-layer)

## License

By contributing, you agree that your work is released under the [MIT License](LICENSE).
