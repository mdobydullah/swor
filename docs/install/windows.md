# Swor on Windows

Installing, permissions, updating and uninstalling. For macOS see [Swor on macOS](macos.md).

**Requirements:** Windows 10 or 11, 64-bit. Windows 11 is what Swor is tested on.

---

## Install

1. Download the latest `-setup.exe` from [Releases](https://github.com/mdobydullah/swor/releases/latest). There is an `.msi` too, for those who prefer it.
2. Swor is not signed with a code-signing certificate, so Windows may show **Windows protected your PC**. Click **More info**, then **Run anyway**.
3. Follow the installer and open Swor. Then open **Settings → Transcription** and download a model or enter an API key.

---

## Permissions

Windows does not ask for the microphone. If a recording fails, open **Settings → Privacy & security → Microphone** in Windows and let desktop apps use your microphone. Pasting needs no permission.

Swor can't paste into an app that runs as administrator: the text then stays on the clipboard.

---

## Update

When Swor starts, it asks its release page on GitHub whether there is a newer version. If there is, **Update to** and the version shows above **Settings**. Click it, then **Update and restart** in **Settings → About**. Swor downloads the installer, checks its signature and runs it. The installer closes Swor and starts the new version. Your settings, notes, history and models stay.

To stop the check, turn off **Check for updates** in **Settings → About**. **Check now** there still looks when you ask.

**By hand:** versions up to 1.1.0 don't update themselves. Quit Swor from its tray icon and run the new installer.

---

## Closing the Window

**Closing** the window keeps Swor in the system tray, ready for your shortcut. Windows may keep the icon behind the **^** arrow. To open the window again, click the icon or open Swor from the Start menu.

**Quitting:** right-click the tray icon and choose **Quit Swor**.

**Minimizing** the window keeps Swor on the taskbar. **Known issue:** quick record may not start reliably after that. If it doesn't, leave the window open behind other apps instead.

---

## Opening at Login

Swor opens at login by default and waits in the system tray without showing its window. To stop it, turn off **Open at login** in **Settings → System**.

You can also switch it off in **Settings → Apps → Startup** in Windows.

---

## Uninstall

Use **Settings → Apps → Installed apps** in Windows. With the `-setup.exe` install, the uninstaller offers to delete your data, which is in `%APPDATA%\app.swor.dictate`.
