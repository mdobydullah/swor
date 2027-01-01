# Swor on macOS

Installing, permissions, updating and uninstalling. For Windows see [Swor on Windows](windows.md).

**Requirements:** an Apple Silicon Mac (M1 or later) with macOS 13 or later. On an Intel Mac, [build from source](../../README.md#build-from-source) (untested).

---

## Install

1. Download the latest `.dmg` from [Releases](https://github.com/mdobydullah/swor/releases/latest).
2. Open it and drag **Swor** into **Applications**.
3. Swor is not signed with an Apple Developer ID or notarized by Apple, so macOS blocks it on first open, sometimes with a message that the app is damaged. Clear the download flag once in Terminal:

   ```bash
   xattr -dr com.apple.quarantine /Applications/Swor.app
   ```

4. Open Swor. Then open **Settings → Transcription** and download a model or enter an API key.

That command removes the quarantine flag macOS puts on downloaded files. It changes nothing else. If you would rather not skip Apple's check, build Swor from source instead.

Without Terminal, try to open Swor once, then open System Settings → Privacy & Security, scroll down and click **Open Anyway**. Apple describes this in [Safely open apps on your Mac](https://support.apple.com/en-us/102445). If macOS says the app is damaged, use the command.

---

## Permissions

macOS asks for three permissions as you start using Swor:

1. **Microphone:** at your first recording.
2. **Pasting:** at your first press of the shortcut, Swor explains the permission and opens System Settings.
3. **System Events:** at the first paste.

| Permission | Why | Where in System Settings → Privacy & Security |
|------------|-----|-----------------------------------------------|
| Microphone | To record your voice | Microphone |
| Pasting into other apps | Swor presses ⌘V for you | Accessibility. On macOS 27.3 and later: System & App Protection Override |
| Controlling System Events | Used to send ⌘V | Automation |

**Settings → Permissions** shows which of these macOS has granted and takes you to the right place to allow the rest. Without the paste permission, Swor copies the text and you paste it yourself.

### After an update or a rebuild

Swor isn't signed with an Apple Developer ID, so macOS treats every new version as a different app. That also goes for every build you make from source. It may ask for the microphone and System Events again. The paste permission is the confusing one: Swor still looks switched on in System Settings, but that no longer counts. Remove Swor from the list and add it again or let macOS forget the old entry:

```bash
tccutil reset Accessibility app.swor.dictate
```

When you run `npm run tauri dev`, macOS gives these permissions to the terminal or IDE that started Swor. Allow that app instead.

---

## Update

When Swor starts, it asks its release page on GitHub whether there is a newer version. If there is, **Update to** and the version shows above **Settings**. Click it, then **Update and restart** in **Settings → About**. Swor downloads the update, checks its signature, installs it and starts again. Your settings, notes, history and models stay. The `xattr` command is not needed after an update.

To stop the check, turn off **Check for updates** in **Settings → About**. **Check now** there still looks when you ask.

**By hand:** versions up to 1.1.0 don't update themselves. Quit Swor, download the new `.dmg`, replace the app in **Applications** and run the `xattr` command again.

macOS then [asks for the permissions again](#after-an-update-or-a-rebuild).

---

## Closing the Window

**Closing** the window keeps Swor in the menu bar, ready for your shortcut. The Dock icon goes away until you open the window again: click the menu bar icon or open Swor from **Applications**.

**Quitting:** right-click the menu bar icon and choose **Quit Swor** or press ⌘Q while the window is open.

**Minimizing** the window always hides Swor in the menu bar. **Known issue:** quick record may not start reliably after that. If it doesn't, leave the window open behind other apps instead.

---

## Opening at Login

Swor opens at login by default and waits in the menu bar without showing its window. macOS tells you about it with a "background item added" notification the first time. To stop it, turn off **Open at login** in **Settings → System**.

You can also switch Swor off in **System Settings → General → Login Items**. It then stays off until you switch it on again.

---

## Uninstall

1. Turn off **Open at login** in **Settings → System** and quit Swor.
2. Move Swor from **Applications** to the Trash.
3. Delete `~/Library/Application Support/app.swor.dictate`. It holds your settings, API keys, notes, history and downloaded models.
4. If you deleted the app before step 1, also delete `~/Library/LaunchAgents/Swor.plist`.
5. Take back the permissions in Terminal:

   ```bash
   tccutil reset All app.swor.dictate
   ```
