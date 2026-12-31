import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { openMicrophone, releaseStream } from "./microphoneService";
import { isInTauri } from "./sttService";

export interface AccessibilityStatus {
  /** Whether Swor may paste into other apps. Always true outside macOS. */
  granted: boolean;
  /** Name of the pane under System Settings → Privacy & Security that controls it. */
  pane: string;
}

/** "unknown": macOS can't tell right now. */
export type Permission = "granted" | "denied" | "restricted" | "not-determined" | "unknown";

export interface PermissionReport {
  microphone: Permission;
  accessibility: AccessibilityStatus;
  /** Controlling System Events, which presses the keys that paste. */
  automation: Permission;
  /** The answers are about the terminal or IDE that started this development build. */
  debugBuild: boolean;
}

/**
 * Look at every permission without asking for any. macOS only knows about System Events while that
 * is running: `startSystemEvents` starts it in the background.
 */
export function getPermissions(startSystemEvents: boolean): Promise<PermissionReport> {
  return invoke<PermissionReport>("check_permissions", { startSystemEvents });
}

/** Make macOS ask for the microphone. Rejects like opening it does. Nothing is recorded. */
export async function requestMicrophoneAccess(): Promise<void> {
  releaseStream((await openMicrophone()).stream);
}

/** Make macOS ask for control of System Events. Nothing is typed. Resolves after the answer. */
export async function requestAutomationAccess(): Promise<void> {
  await invoke("request_automation_access");
}

/** Open a pane of System Settings → Privacy & Security. */
export async function openPrivacySettings(pane: "microphone" | "automation"): Promise<void> {
  await invoke("open_privacy_settings", { pane });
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
