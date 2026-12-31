# Build & Publish

macOS is the only platform that has been tested. The Windows and Linux steps follow Tauri's defaults and have not been tried with Swor.

There are no published releases yet.

---

## Build for Production

Build on the platform you are building for.

### macOS

```bash
# For the Mac you are on
npm run tauri build
# Output: src-tauri/target/release/bundle/ (.app and .dmg)

# Universal binary (Apple Silicon + Intel)
rustup target add aarch64-apple-darwin x86_64-apple-darwin
npm run tauri build -- --target universal-apple-darwin
# Output: src-tauri/target/universal-apple-darwin/release/bundle/
```

### Windows

```bash
npm run tauri build
# Output: src-tauri\target\release\bundle\ (NSIS installer and .msi)
```

The NSIS installer has a language selector (`bundle.windows.nsis` in `tauri.conf.json`).

### Linux

```bash
npm run tauri build
# Output: src-tauri/target/release/bundle/ (.deb, .rpm and .AppImage)
```

Install the [system libraries Tauri needs](https://v2.tauri.app/start/prerequisites/#linux) first.

### Frontend only

`npm run build` type-checks and writes the frontend to `dist/`. The Tauri build runs it for you. The result is not a usable web app.

---

## Minimum OS Versions

| Platform | Minimum | Set by |
|----------|---------|--------|
| macOS | 10.15 | `bundle.macOS.minimumSystemVersion` in `tauri.conf.json` |
| Windows | 10 | The WebView2 runtime |
| Linux | WebKitGTK 4.1 | Tauri 2 |

These are configured values. Older systems have not been tested.

---

## App Icons

The master is `docs/assets/app-icon.svg`. To regenerate `src-tauri/icons`:

```bash
npx tauri icon docs/assets/app-icon.svg
```

This also creates `android` and `ios` folders. Delete them: Swor is desktop only.

---

## Signing

### macOS

Distribution outside the App Store needs an [Apple Developer Program](https://developer.apple.com/programs/) membership and a **Developer ID Application** certificate. With the certificate in your keychain, set these before building:

```bash
export APPLE_SIGNING_IDENTITY="Developer ID Application: Your Name (TEAMID)"

# For notarization
export APPLE_ID="you@example.com"
export APPLE_PASSWORD="app-specific-password"
export APPLE_TEAM_ID="TEAMID"
```

In CI, where the keychain is empty, also set `APPLE_CERTIFICATE` (the exported `.p12`, base64-encoded) and `APPLE_CERTIFICATE_PASSWORD`. Tauri then signs and notarizes during the build. See [Tauri's macOS signing guide](https://v2.tauri.app/distribute/sign/macos/).

Things to know:

- macOS ties the paste permission to the code signature. An unsigned or ad-hoc signed build loses it on every rebuild.
- `Info.plist` has no `NSAppleEventsUsageDescription` yet. Pasting controls System Events, so a signed build may be refused without a prompt. Test this before a release.
- Swor uses private macOS APIs (`macOSPrivateApi` and one AppKit setter), so the Mac App Store is not a target.

### Windows

Get a code-signing certificate and configure it in `tauri.conf.json`:

```json
"bundle": {
  "windows": {
    "certificateThumbprint": "YOUR_CERT_THUMBPRINT",
    "digestAlgorithm": "sha256",
    "timestampUrl": "http://timestamp.digicert.com"
  }
}
```

---

## CI

The repo has no workflows yet. A starting point for `.github/workflows/release.yml`:

```yaml
name: Release
on:
  push:
    tags: ["v*"]

jobs:
  build:
    strategy:
      fail-fast: false
      matrix:
        include:
          - runner: macos-latest
            args: --target universal-apple-darwin
          - runner: windows-latest
          - runner: ubuntu-22.04
    runs-on: ${{ matrix.runner }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - uses: dtolnay/rust-toolchain@stable
        with:
          targets: ${{ runner.os == 'macOS' && 'aarch64-apple-darwin,x86_64-apple-darwin' || '' }}
      - name: Install Linux dependencies
        if: runner.os == 'Linux'
        run: |
          sudo apt-get update
          sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev \
            librsvg2-dev patchelf
      - run: npm ci
      - run: npm run tauri build -- ${{ matrix.args }}
        env:
          APPLE_CERTIFICATE: ${{ secrets.APPLE_CERTIFICATE }}
          APPLE_CERTIFICATE_PASSWORD: ${{ secrets.APPLE_CERTIFICATE_PASSWORD }}
          APPLE_SIGNING_IDENTITY: ${{ secrets.APPLE_SIGNING_IDENTITY }}
          APPLE_ID: ${{ secrets.APPLE_ID }}
          APPLE_PASSWORD: ${{ secrets.APPLE_PASSWORD }}
          APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID }}
```

This workflow is an untested sketch. Keep signing secrets in the repository's Actions secrets, never in the repo.

---

## Versioning

The version is defined in three places. Keep them in sync:

| File | Field |
|------|-------|
| `package.json` | `"version"` |
| `src-tauri/tauri.conf.json` | `"version"` |
| `src-tauri/Cargo.toml` | `version` |

```bash
npm version 1.2.0 --no-git-tag-version   # package.json and package-lock.json
# Update tauri.conf.json and Cargo.toml by hand, then refresh Cargo.lock:
cd src-tauri && cargo check
```

Commit the change as `chore: bump version to 1.2.0` and tag it `v1.2.0`.
