import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { isInTauri } from "./sttService";

export interface AccessibilityStatus {
  /** Whether Swor may paste into other apps. Always true outside macOS. */
  granted: boolean;
  /** Name of the pane under System Settings → Privacy & Security that controls it. */
  pane: string;
}

/** Reports access when the check itself fails: it must never stop a recording. */
export async function getAccessibilityStatus(): Promise<AccessibilityStatus> {
  if (!isInTauri()) return { granted: true, pane: "" };
  try {
    return await invoke<AccessibilityStatus>("check_accessibility_access");
  } catch {
    return { granted: true, pane: "" };
  }
}

/** Make macOS offer Swor for access and open the System Settings pane to allow it. */
export async function requestAccessibilityAccess(): Promise<void> {
  if (!isInTauri()) return;
  try {
    await invoke("request_accessibility_access");
  } catch {
    // The dialog names the pane, so the user can still get there
  }
}

/** Call `handler` whenever this window gains focus, until the returned function is called. */
export function onWindowFocus(handler: () => void): () => void {
  if (!isInTauri()) return () => {};
  let disposed = false;
  let unlisten: (() => void) | null = null;
  getCurrentWindow()
    .onFocusChanged(({ payload: focused }) => {
      if (focused && !disposed) handler();
    })
    .then(
      (fn) => {
        if (disposed) fn();
        else unlisten = fn;
      },
      () => {
        // The dialog can still be closed by hand
      }
    );
  return () => {
    disposed = true;
    unlisten?.();
  };
}
