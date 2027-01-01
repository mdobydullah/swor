import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useRef } from "react";
import { staysInTray, trayName } from "../lib/platform";
import { showFloatNotice } from "../services/floatWindowService";
import { isInTauri } from "../services/sttService";
import { useSettingsStore } from "../stores/settingsStore";

/**
 * Closing the window hides Swor in the menu bar, on Windows in the system tray. On macOS
 * hide_dock_icon (Rust) sets alpha=0 instead of orderOut so WebKit keeps the page alive for the
 * shortcut and the recorder. If the window is closed before this is registered, lib.rs quits Swor.
 * Quitting (⌘Q, the tray icon) doesn't come through here.
 */
export function useCloseToMenuBar(isQuickRecording: boolean) {
  const isQuickRecordingRef = useRef(isQuickRecording);
  isQuickRecordingRef.current = isQuickRecording;

  useEffect(() => {
    // Elsewhere hide_dock_icon does nothing, so closing quits
    if (!isInTauri() || !staysInTray()) return;

    const listening = getCurrentWindow().onCloseRequested(async (event) => {
      event.preventDefault();
      await invoke("hide_dock_icon");

      const { closeExplained, setCloseExplained } = useSettingsStore.getState();
      // The float is busy during a quick record. The next time is soon enough
      if (closeExplained || isQuickRecordingRef.current) return;
      setCloseExplained(true);
      await showFloatNotice({
        kind: "info",
        message: `Swor is still running in the ${trayName()}. Quit it from the ${trayName()} icon.`,
      });
    });

    return () => {
      listening.then(
        (unlisten) => unlisten(),
        () => {}
      );
    };
  }, []);
}
