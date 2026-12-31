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
  // runInBackground setting. WebKit treats the page of a minimized window as
  // hidden and slows its timers to one tick a second, which breaks dictation.
  // There is no minimize event in Tauri v2, so we poll isMinimized() and reroute
  // it through hide_dock_icon, which makes the window invisible and restores it.
  useEffect(() => {
    // The browser build has no native window to poll
    if (!isInTauri()) return;

    const win = getCurrentWindow();
    const poll = setInterval(async () => {
      try {
        if (await win.isMinimized()) await invoke("hide_dock_icon");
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
