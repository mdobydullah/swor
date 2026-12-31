import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { disable, enable } from "@tauri-apps/plugin-autostart";
import { useEffect } from "react";
import { isInTauri } from "../services/sttService";
import { useSettingsStore } from "../stores/settingsStore";

export function useSystemSettings() {
  const runInBackground = useSettingsStore((s) => s.runInBackground);
  const launchAtLogin = useSettingsStore((s) => s.launchAtLogin);

  // Hide to tray on close instead of quitting, when runInBackground is enabled.
  // Uses hide_dock_icon (Rust) which sets alpha=0 instead of orderOut so WebKit
  // keeps the JS context alive for global shortcuts and MediaRecorder.
  useEffect(() => {
    if (!runInBackground || !isInTauri()) return;

    const win = getCurrentWindow();
    let unlisten: (() => void) | undefined;

    (async () => {
      unlisten = await win.onCloseRequested(async (event) => {
        event.preventDefault();
        await invoke("hide_dock_icon");
      });
    })();

    return () => {
      unlisten?.();
    };
  }, [runInBackground]);

  // Always convert a real macOS minimize into a tray-hide, regardless of the
  // runInBackground setting. A miniaturized window has its webview suspended,
  // which freezes dictation AND stops the global-shortcut JS callback from
  // firing, so quick-record into an external field would never start. There is
  // no minimize event in Tauri v2, so we poll isMinimized() and reroute it
  // through hide_dock_icon (alpha=0, keeps the webview alive) before suspension.
  useEffect(() => {
    // The browser build has no native window to poll
    if (!isInTauri()) return;

    const win = getCurrentWindow();
    const poll = setInterval(async () => {
      try {
        if (await win.isMinimized()) {
          await win.unminimize();
          await invoke("hide_dock_icon");
        }
      } catch {
        // ignore
      }
    }, 250);

    return () => clearInterval(poll);
  }, []);

  // Sync launchAtLogin setting with the OS autostart entry
  useEffect(() => {
    if (!isInTauri()) return;

    if (launchAtLogin) {
      enable().catch(() => {});
    } else {
      disable().catch(() => {});
    }
  }, [launchAtLogin]);
}
