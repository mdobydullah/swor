import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useRef } from "react";
import { isMac } from "../lib/platform";
import { syncLoginItem } from "../services/loginItemService";
import { isInTauri } from "../services/sttService";
import { checkForUpdateAtStartup } from "../services/updateService";

export function useSystemSettings() {
  const hasSyncedRef = useRef(false);

  // Always convert a real macOS minimize into a tray-hide. WebKit treats the page of
  // a minimized window as hidden and slows its timers to one tick a second, which
  // breaks dictation. There is no minimize event in Tauri v2, so we poll isMinimized()
  // and reroute it through hide_dock_icon, which makes the window invisible and restores it.
  useEffect(() => {
    // The browser build has no native window to poll. On Windows a minimized window stays on the
    // taskbar, as users expect: its page keeps its timers (additionalBrowserArgs, tauri.conf.json)
    if (!isInTauri() || !isMac()) return;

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

  useEffect(() => {
    if (hasSyncedRef.current) return;
    hasSyncedRef.current = true;
    syncLoginItem().catch(() => {
      // Settings → System shows the real state and what went wrong
    });
    // Settings → About shows what it found
    void checkForUpdateAtStartup();
  }, []);
}
