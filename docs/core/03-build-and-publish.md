# Build & Publish

**Release plan:** 1.0.0 is the macOS release, for Apple Silicon. Windows is planned for 1.1.0 and Linux for later. Until then both can only be built from source and are untested.

Releases are made by hand on an Apple Silicon Mac and published on GitHub Releases. The app is ad-hoc signed and not notarized, because there is no Apple Developer membership behind it.

---

## Release for macOS

### 1. Set the version

The version is in five files. Keep them the same:

| File | How |
|------|-----|
| `package.json`, `package-lock.json` | `npm version 1.0.0 --no-git-tag-version` |
| `src-tauri/tauri.conf.json` | By hand |
| `src-tauri/Cargo.toml` | By hand |
| `src-tauri/Cargo.lock` | `cd src-tauri && cargo check` |

Settings → About shows the version from `tauri.conf.json`. Set the date in `CHANGELOG.md` too. Commit as `chore: bump version to 1.0.0`.

### 2. Build

```bash
npm ci && npm run tauri build
```

| Output in `src-tauri/target/release/bundle/` | |
|---|---|
| `dmg/Swor_1.0.0_aarch64.dmg` | The file to publish |
| `macos/Swor.app` | The same app |

Creating the DMG drives Finder to lay out its window. It needs a logged-in desktop session and macOS may ask to let the terminal control Finder. Without one, `npm run tauri build -- --bundles app` builds the app only.

### 3. Verify

```bash
cd src-tauri/target/release/bundle
codesign --verify --deep --strict --verbose=2 macos/Swor.app
codesign -dv --entitlements - macos/Swor.app
shasum -a 256 dmg/Swor_1.0.0_aarch64.dmg
```

The second command has to show:

- `Identifier=app.swor.dictate`
- `Signature=adhoc`
- `runtime` in the `flags`
- the entitlements `com.apple.security.device.audio-input` and `com.apple.security.automation.apple-events`

Without the last two, macOS refuses the microphone and pasting without asking.

`spctl -a -vv macos/Swor.app` says `rejected`. That is expected for an app that isn't notarized and is why users have to clear the quarantine flag.

### 4. Publish

```bash
git tag v1.0.0
git push origin v1.0.0
gh release create v1.0.0 \
  src-tauri/target/release/bundle/dmg/Swor_1.0.0_aarch64.dmg \
  --title "Swor 1.0.0" --notes-file <notes.md>
```

Put the changelog entry, the requirements, the `xattr` command from the [README](../../README.md#macos) and the SHA-256 in the notes.

### 5. Test the download

Download the DMG **with a browser** on a clean account or another Mac. Only then does it get the quarantine flag. A file copied from the build folder has none and proves nothing. Then follow the README step by step:

1. Swor is blocked at first and opens after the `xattr` command.
2. The first recording asks for the microphone, with the text from `Info.plist`.
3. The first press of the shortcut explains the paste permission.
4. The first paste asks to control System Events and the text arrives.
5. Settings → Permissions shows all three as allowed. Refuse or remove one at a time and check that the page says so after switching back to Swor.

---

## What Ad-Hoc Signing Means

`"signingIdentity": "-"` in `tauri.conf.json` makes Tauri sign the bundle without a certificate. Without that line it wouldn't sign the bundle at all and `Entitlements.plist` and the hardened runtime wouldn't apply.

macOS ties permissions to the signature. An ad-hoc signature is different for every build, so users have to [allow pasting again](../../README.md#after-an-update-or-a-rebuild) after every update. Mention it in the release notes.

---

## Other Platforms

Build on the platform you are building for. None of this has been tried with Swor.

| Platform | Command | Output in `src-tauri/target/release/bundle/` |
|----------|---------|--------|
| macOS on Intel | `npm run tauri build` | `.app` and `.dmg` |
| Windows | `npm run tauri build` | NSIS installer and `.msi` |
| Linux | `npm run tauri build` | `.deb`, `.rpm` and `.AppImage` |

- **Windows:** the NSIS installer has a language selector (`bundle.windows.nsis` in `tauri.conf.json`).
- **Linux:** install the [system libraries Tauri needs](https://v2.tauri.app/start/prerequisites/#linux) first.

`npm run build` type-checks and writes only the frontend to `dist/`. The Tauri build runs it for you. The result is not a usable web app.

---

## Minimum OS Versions

| Platform | Minimum | Set by |
|----------|---------|--------|
| macOS | 13.0 | `bundle.macOS.minimumSystemVersion` in `tauri.conf.json` |
| Windows | 10 | The WebView2 runtime |
| Linux | WebKitGTK 4.1 | Tauri 2 |

These are configured values. The oldest systems have not been tested.

---

## App Icons

The master is `docs/assets/app-icon.svg`. To regenerate `src-tauri/icons`:

```bash
npx tauri icon docs/assets/app-icon.svg
```

This also creates `android` and `ios` folders. Delete them: Swor is desktop only.

---

## If Signing Is Added Later

**macOS:** needs an [Apple Developer Program](https://developer.apple.com/programs/) membership and a **Developer ID Application** certificate in the keychain. Set `APPLE_SIGNING_IDENTITY`, which replaces the identity in `tauri.conf.json`. For notarization also set `APPLE_ID`, `APPLE_PASSWORD` (an app-specific password) and `APPLE_TEAM_ID`. Tauri then signs and notarizes during the build. See [Tauri's macOS signing guide](https://v2.tauri.app/distribute/sign/macos/). The `xattr` step is then no longer needed and permissions survive updates.

Swor uses private macOS APIs (`macOSPrivateApi` and one AppKit setter), so the Mac App Store is not a target.

**Windows:** needs a code-signing certificate, set under `bundle.windows` in `tauri.conf.json`. See [Tauri's Windows signing guide](https://v2.tauri.app/distribute/sign/windows/).
