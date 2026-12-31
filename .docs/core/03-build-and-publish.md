# Build & Publish

## Build for Production

### Frontend only

```bash
npm run build
# Output: dist/
```

### macOS

```bash
# Universal binary (Apple Silicon + Intel — recommended)
rustup target add x86_64-apple-darwin
npm run tauri build -- --target universal-apple-darwin
# Output: src-tauri/target/universal-apple-darwin/release/bundle/
#   .app + .dmg (runs natively on both architectures)

# Apple Silicon only (M1/M2/M3/M4)
npm run tauri build -- --target aarch64-apple-darwin

# Intel only
rustup target add x86_64-apple-darwin
npm run tauri build -- --target x86_64-apple-darwin
```

### Windows

Build **on a Windows machine** (cross-compilation from macOS is not supported):

```bash
npm run tauri build
# Output: src-tauri/target/release/bundle/
#   .exe (NSIS installer) + .msi
```

No `--target` flag needed when building on Windows — it defaults to the host platform.

NSIS installer UI: language selector → welcome → install location → progress → finish.
Configured in `tauri.conf.json` under `bundle.windows.nsis`.

### Linux

Build **on a Linux machine** (cross-compilation from macOS is not supported):

```bash
npm run tauri build
# Output: .deb + .AppImage + .rpm
```

### Web

```bash
npm run build
# Output: dist/ (static site, deploy anywhere)
```

Web limitations: no global shortcuts, system tray, floating window, autostart, or native file dialogs (browser fallbacks used). API calls need a CORS proxy in production (Vite proxy only works in dev).

> Cross-compilation from macOS is not supported for Windows/Linux. Use CI for cross-platform builds.

### iOS

```bash
npm run tauri build --target ios
# Output: src-tauri/gen/apple/build/
```

Opens Xcode for final archive + App Store upload.

### Android

```bash
npm run tauri build --target android
# Output: src-tauri/gen/android/app/build/outputs/
#   .aab (Play Store) + .apk (sideload)
```

---

## Minimum OS Versions

| Platform | Min Version | Configured in |
|----------|------------|---------------|
| macOS | 10.15 (Catalina) | `bundle.macOS.minimumSystemVersion` in `tauri.conf.json` |
| Windows | 10 (1803+) | Enforced by WebView2 runtime (no config needed) |
| Linux | N/A | Depends on distro's WebKitGTK version |
| iOS | 14.0 | `bundle.iOS.minimumSystemVersion` in `tauri.conf.json` |
| Android | SDK 24 (Android 7.0) | `minSdk` in `gen/android/app/build.gradle.kts` |

---

## Signing & Certificates

### macOS

1. Enroll in [Apple Developer Program](https://developer.apple.com/programs/) ($99/yr).
2. Create a **Developer ID Application** certificate.
3. Set environment variables before building:

```bash
export APPLE_CERTIFICATE="Developer ID Application: Your Name (TEAMID)"
export APPLE_CERTIFICATE_PASSWORD="keychain-password"
export APPLE_SIGNING_IDENTITY="Developer ID Application: Your Name (TEAMID)"
export APPLE_ID="you@example.com"
export APPLE_PASSWORD="app-specific-password"
export APPLE_TEAM_ID="XXXXXXXXXX"
```

4. Tauri handles notarization automatically during build.

### Windows

1. Obtain a code-signing certificate (DigiCert, Sectigo, etc.).
2. Configure in `tauri.conf.json`:

```json
"bundle": {
  "windows": {
    "certificateThumbprint": "YOUR_CERT_THUMBPRINT",
    "digestAlgorithm": "sha256",
    "timestampUrl": "http://timestamp.digicert.com"
  }
}
```

### Android Keystore

```bash
# Generate keystore (one time)
keytool -genkey -v -keystore swor.keystore \
  -alias swor -keyalg RSA -keysize 2048 -validity 10000

# Set env vars before building
export ANDROID_KEY_ALIAS=swor
export ANDROID_KEY_PASSWORD=your-key-password
export ANDROID_STORE_PASSWORD=your-store-password
```

> Store `swor.keystore` securely — losing it means you cannot update the app on Play Store.

---

## GitHub Actions

### Release Workflow

Create `.github/workflows/release.yml` triggered on version tags:

```yaml
name: Release
on:
  push:
    tags: ["v*"]

jobs:
  build-macos:
    strategy:
      matrix:
        include:
          - runner: macos-latest
            target: aarch64-apple-darwin
            arch: apple-silicon
          - runner: macos-13
            target: x86_64-apple-darwin
            arch: intel
    runs-on: ${{ matrix.runner }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - uses: dtolnay/rust-toolchain@stable
        with:
          targets: ${{ matrix.target }}
      - run: npm ci
      - run: npm run tauri build -- --target ${{ matrix.target }}
        env:
          APPLE_CERTIFICATE: ${{ secrets.APPLE_CERTIFICATE }}
          APPLE_CERTIFICATE_PASSWORD: ${{ secrets.APPLE_CERTIFICATE_PASSWORD }}
          APPLE_SIGNING_IDENTITY: ${{ secrets.APPLE_SIGNING_IDENTITY }}
          APPLE_ID: ${{ secrets.APPLE_ID }}
          APPLE_PASSWORD: ${{ secrets.APPLE_PASSWORD }}
          APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID }}

  build-windows:
    runs-on: windows-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - uses: dtolnay/rust-toolchain@stable
      - run: npm ci
      - run: npm run tauri build

  build-linux:
    runs-on: ubuntu-22.04
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - uses: dtolnay/rust-toolchain@stable
      - name: Install Linux dependencies
        run: |
          sudo apt-get update
          sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev \
            librsvg2-dev patchelf libgtk-3-dev
      - run: npm ci
      - run: npm run tauri build
```

Add all signing secrets in **GitHub -> Settings -> Secrets and variables -> Actions**.

---

## Versioning

Version is defined in three places — keep them in sync:

| File | Field |
|------|-------|
| `package.json` | `"version"` |
| `src-tauri/tauri.conf.json` | `"version"` |
| `src-tauri/Cargo.toml` | `version` |

Bump all three before tagging a release:

```bash
npm version 1.2.0 --no-git-tag-version
# Then manually update src-tauri/tauri.conf.json and Cargo.toml

git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml
git commit -m "chore: bump version to 1.2.0"
git tag v1.2.0
git push && git push --tags
```

---

## Auto-Update (Desktop)

For desktop auto-updates, configure in `tauri.conf.json`:

```json
"plugins": {
  "updater": {
    "active": true,
    "endpoints": ["https://your-update-server.com/{{target}}/{{arch}}/{{current_version}}"],
    "dialog": true,
    "pubkey": "YOUR_PUBLIC_KEY"
  }
}
```

Generate signing keys:

```bash
npm run tauri signer generate -- -w ~/.tauri/swor.key
```

---

## App Store Submission

### Apple (macOS + iOS)

1. Archive in Xcode or let CI do it.
2. Distribute via **Xcode Organizer** -> App Store Connect.
3. Required metadata: screenshots, privacy policy URL (microphone usage), description, keywords.

### Google Play (Android)

1. Build signed `.aab`.
2. Upload to [Google Play Console](https://play.google.com/console) -> Internal Testing -> promote to Production.
3. Required: privacy policy URL, microphone permission justification.

### Microsoft Store (Windows)

1. Build `.msix` (configure in `tauri.conf.json` bundle targets).
2. Submit via [Partner Center](https://partner.microsoft.com/dashboard).
