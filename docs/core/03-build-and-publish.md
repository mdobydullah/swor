# Build & Publish

**Release plan:** 1.0.0 is the macOS release, for Apple Silicon. 1.1.0 adds Windows. 1.2.0 adds updates from inside the app. 1.3.0 adds pasting while you speak. Linux is planned for later. Until then it can only be built from source and is untested.

Releases are made by hand on an Apple Silicon Mac and on a Windows PC. They are published on GitHub Releases. The Mac app is ad-hoc signed and not notarized, because there is no Apple Developer membership behind it. The Windows installers are not signed.

---

## One Release From Several Machines

Every platform is built on its own system, so a release with more than one platform takes more than one machine. A GitHub release is stored on GitHub, not on the machine that made it. Any machine that is logged in with `gh` can create it, add files to it or publish it. The order of the machines doesn't matter.

1. **Set the version** once, as described under [Release for macOS](#1-set-the-version). Commit and push to `main`.
2. **On the first machine:** `git pull`, build with `npm ci && npm run release` and verify. Then create a draft with its files:

   ```bash
   gh release create v1.3.0 <files> --draft --target main \
     --title "Swor 1.3.0" --notes-file <notes.md>
   ```

   A draft is not public and has no tag yet. Write `<add after building>` in the notes where the SHA-256 of a file from another machine belongs.
3. **On every other machine:** `git pull`, build with `npm ci && npm run release` and verify. Then add its files to the same draft:

   ```bash
   gh release upload v1.3.0 <files>
   ```

   Put the SHA-256 of these files in the notes. `gh release view v1.3.0 --json body -q .body > notes.md` fetches them, `gh release edit v1.3.0 --notes-file notes.md` saves them.
4. **On every machine**, the first one too, once the draft exists: add this build to the [update files](#updates).

   ```bash
   node scripts/update-manifest.mjs --upload
   ```
5. **Publish** from any machine or on the GitHub website, once every file is there and tested:

   ```bash
   gh release edit v1.3.0 --draft=false
   ```

   This makes the release public and creates the tag `v1.3.0` on the newest commit of `main`.

Don't push to `main` between the first build and publishing. Every machine has to build the same commit and the tag goes to whatever `main` points to when the release is published. If a build needs a fix, push it, then build again on the machines that already built.

`gh release list` shows the draft. 1.1.0 was made this way: the draft with the two Windows installers came from the PC, the DMG from the Mac.

---

## Updates

Installed copies of Swor ask `https://github.com/mdobydullah/swor/releases/latest/download/latest.json` for the newest version when they start (`plugins.updater` in `tauri.conf.json`). That address always leads to the newest published release, so a draft is never offered. The file names the version and, for every platform, the file to install and its signature. Swor installs nothing whose signature doesn't fit the public key it was built with.

### The updater key

This key has nothing to do with Apple or Windows code signing. It was made once with:

```bash
npm run tauri signer generate -- -w ~/.tauri/swor.key --ci -p ""
```

- The **public key** (`swor.key.pub`) is the `pubkey` in `tauri.conf.json`.
- The **private key** (`swor.key`) has to be on every machine that builds a release, in `~/.tauri/`. Never commit it. It has no password, so whoever has the file can sign updates for Swor.
- **Keep a copy somewhere safe.** Without the private key no update can be signed. Installed copies then refuse every update and every user has to install the next version by hand.

Before a release build, tell Tauri where the key is. Set the empty password too. Without it the build stops to ask for one:

```bash
# macOS, Linux and Git Bash on Windows
export TAURI_SIGNING_PRIVATE_KEY="$HOME/.tauri/swor.key"
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD=""
```

On Windows, run these and the build in **Git Bash**, not in PowerShell or the Command Prompt. Both of those delete a variable that is set to nothing, so the password is missing again. The build then makes the installers and waits for a password without saying so: it never ends and writes no `.sig` files.

### Update files

`npm run release` is `tauri build` with `src-tauri/tauri.release.conf.json`, which turns on `createUpdaterArtifacts`. It fails without the key. `npm run tauri build` needs no key and makes no update files, which is what building from source needs.

| Platform | The file an update installs | Signature |
|----------|-----------------------------|-----------|
| macOS | `macos/Swor.app.tar.gz` | `macos/Swor.app.tar.gz.sig` |
| Windows | The installers themselves | `nsis/Swor_1.3.0_x64-setup.exe.sig` and `msi/Swor_1.3.0_x64_en-US.msi.sig` |

`node scripts/update-manifest.mjs --upload` does the rest, on every machine after its build:

1. It fetches `latest.json` from the release, if another machine added one already.
2. It adds this machine's platform with the content of the `.sig` file and the address the file will have. On macOS it first copies the archive to `Swor_1.3.0_aarch64.app.tar.gz`.
3. It uploads the update files and the new `latest.json` to the release.

Without `--upload` it only writes `src-tauri/target/release/bundle/latest.json` and lists the files. The `.sig` files are not uploaded: their content is in `latest.json`.

A copy installed from the `-setup.exe` is updated with the `-setup.exe`, one installed from the `.msi` with the `.msi`. Versions up to 1.1.0 have no updater and are updated by hand.

### Test an update

An update can only be tested from a version that has the updater. After publishing, open the previous version: **Update to** and the new version shows above **Settings**. **Update and restart** in Settings → About has to end with the new version in About. If a platform is missing from `latest.json`, Swor on that platform finds no update and says nothing.

---

## Release for macOS

### 1. Set the version

The version is in five files. Keep them the same:

| File | How |
|------|-----|
| `package.json`, `package-lock.json` | `npm version 1.3.0 --no-git-tag-version` |
| `src-tauri/tauri.conf.json` | By hand |
| `src-tauri/Cargo.toml` | By hand |
| `src-tauri/Cargo.lock` | `cd src-tauri && cargo check` |

Settings → About shows the version from `tauri.conf.json`. Set the date in `CHANGELOG.md` too. Commit as `chore: bump version to 1.3.0`.

### 2. Build

Set the [updater key](#the-updater-key) first.

```bash
npm ci && npm run release
```

| Output in `src-tauri/target/release/bundle/` | |
|---|---|
| `dmg/Swor_1.3.0_aarch64.dmg` | The file to publish |
| `macos/Swor.app` | The same app |
| `macos/Swor.app.tar.gz` and `.sig` | What an [update](#updates) installs |

Creating the DMG drives Finder to lay out its window. It needs a logged-in desktop session and macOS may ask to let the terminal control Finder. Without one, `npm run release -- --bundles app` builds the app only.

### 3. Verify

```bash
cd src-tauri/target/release/bundle
codesign --verify --deep --strict --verbose=2 macos/Swor.app
codesign -dv --entitlements - macos/Swor.app
shasum -a 256 dmg/Swor_1.3.0_aarch64.dmg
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
git tag v1.3.0
git push origin v1.3.0
gh release create v1.3.0 \
  src-tauri/target/release/bundle/dmg/Swor_1.3.0_aarch64.dmg \
  --title "Swor 1.3.0" --notes-file <notes.md>
```

This publishes at once and is for a release with macOS files only. Run `node scripts/update-manifest.mjs --upload` right after it. When other machines add files, use a draft, see [One Release From Several Machines](#one-release-from-several-machines).

Put the changelog entry, the requirements, the `xattr` command from the [README](../../README.md#macos) and the SHA-256 in the notes.

### 5. Test the download

Download the DMG **with a browser** on a clean account or another Mac. Only then does it get the quarantine flag. A file copied from the build folder has none and proves nothing. Then follow the README step by step:

1. Swor is blocked at first and opens after the `xattr` command.
2. The first recording asks for the microphone, with the text from `Info.plist`.
3. The first press of the shortcut explains the paste permission.
4. The first paste asks to control System Events and the text arrives.
5. Settings → Permissions shows all three as allowed. Refuse or remove one at a time and check that the page says so after switching back to Swor.

---

## Release for Windows

On a 64-bit Windows PC with the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/#windows). Set the version as for macOS or check out the commit that did.

### 1. Build

Open **Git Bash**, set the [updater key](#the-updater-key) there and build in the same window. PowerShell and the Command Prompt can't pass the empty password on, so the build never ends.

```bash
npm ci && npm run release
```

| Output in `src-tauri/target/release/bundle/` | |
|---|---|
| `nsis/Swor_1.3.0_x64-setup.exe` | The installer to publish |
| `msi/Swor_1.3.0_x64_en-US.msi` | The same app as an MSI |
| A `.sig` file next to each | Its signature for [updates](#updates) |

Quit a running Swor first: the build can't replace a program that is in use.

After the build, `git status` may list `src-tauri/Cargo.toml` as modified. The build wrote it again with other line endings and changed nothing else. `git checkout src-tauri/Cargo.toml` clears it. Don't commit it.

### 2. Verify

`Get-FileHash` in PowerShell gives the SHA-256 of both files for the release notes.

Run `src-tauri/target/release/swor.exe` and check:

1. The window opens and has the keyboard.
2. Closing it leaves Swor in the system tray. The shortcut still starts a recording.
3. Starting `swor.exe` again shows the window of the running Swor. Task Manager lists one.
4. `swor.exe --autostart` starts without a window.
5. Dictating into another app pastes there. Clicking the float doesn't take the keyboard from that app.

Running it adds this copy to the startup apps, unless **Open at login** is off. The installed Swor corrects the path when it starts.

### 3. Publish

Add both files to the release, with `gh release upload v1.3.0 <files>` if it exists already, see [One Release From Several Machines](#one-release-from-several-machines). Then run `node scripts/update-manifest.mjs --upload`. Put the **Run anyway** step from the [README](../../README.md#windows) and the SHA-256 in the notes.

### 4. Test the download

Download the installer **with a browser**, so that Windows marks it as downloaded and SmartScreen shows. Install it, then go through the list under Verify with the installed app. Check **Settings → Apps → Startup** for Swor.

---

## What Ad-Hoc Signing Means

`"signingIdentity": "-"` in `tauri.conf.json` makes Tauri sign the bundle without a certificate. Without that line it wouldn't sign the bundle at all and `Entitlements.plist` and the hardened runtime wouldn't apply.

macOS ties permissions to the signature. An ad-hoc signature is different for every build, so users have to [allow pasting again](../install/macos.md#after-an-update-or-a-rebuild) after every update. Mention it in the release notes.

---

## Other Platforms

Build on the platform you are building for. Only Windows has been tried with Swor, see above.

| Platform | Command | Output in `src-tauri/target/release/bundle/` |
|----------|---------|--------|
| macOS on Intel | `npm run tauri build` | `.app` and `.dmg` |
| Linux | `npm run tauri build` | `.deb`, `.rpm` and `.AppImage` |

- **Windows:** the NSIS installer has a language selector (`bundle.windows.nsis` in `tauri.conf.json`). `additionalBrowserArgs` there keeps WebView2 from slowing down the page of a hidden window and lets the start sound play without a click. Both windows need the same value.
- **Linux:** install the [system libraries Tauri needs](https://v2.tauri.app/start/prerequisites/#linux) first. Nobody has built or run Swor on Linux yet, so expect the first build to need fixes. Its files join a release like those of any other machine, see [One Release From Several Machines](#one-release-from-several-machines).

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
