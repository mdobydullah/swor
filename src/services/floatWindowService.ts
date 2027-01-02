import { invoke } from "@tauri-apps/api/core";
import { emitTo, listen } from "@tauri-apps/api/event";

const FLOAT_LABEL = "volume-float";

// ─── Contract between the main window and the float (src/volume-float.ts) ───

export type FloatStatus = "idle" | "recording" | "paused" | "processing";

export interface FloatNotice {
  kind: "error" | "info";
  message: string;
}

export interface FloatConfig {
  /** "" = default dark, "transparent" or #rrggbb */
  bg: string;
  /** 0 to 100, ignored for "transparent" */
  opacity: number;
  /** "" = automatic or #rrggbb */
  textColor: string;
  /** Keys that start a recording, ready to display. Empty when no shortcut is set. */
  shortcut: string[];
  /** Whether those keys are held while speaking. */
  holds: boolean;
  /** Whether the float stays on screen when idle. */
  alwaysShow: boolean;
  /** Whether stopping pastes the text rather than only copying it. */
  pastes: boolean;
}

/** Events sent to the float. */
export interface FloatEvents {
  "recording-status": { status: FloatStatus };
  /** Whether dictated text couldn't be pasted yet. Ends by itself with the recording. */
  "text-waiting": { isWaiting: boolean };
  "volume-level": { level: number; elapsed: number };
  "float-config": FloatConfig;
  "float-notice": FloatNotice;
}

/** Events the float sends back. "float-ready" asks for the current state. */
export type FloatRequest =
  | "float-ready"
  | "start-recording"
  | "pause-recording"
  | "resume-recording"
  | "stop-recording"
  | "cancel-recording";

export async function sendToFloat<K extends keyof FloatEvents>(
  event: K,
  payload: FloatEvents[K]
): Promise<void> {
  if (!isInTauri()) return;
  try {
    await emitTo(FLOAT_LABEL, event, payload);
  } catch {
    // The float is display only: never let it break a recording
  }
}

/**
 * Listen for a float request until the returned function is called.
 * `onListening` runs once the listener is registered.
 */
export function onFloatRequest(
  request: FloatRequest,
  handler: () => void,
  onListening?: () => void
): () => void {
  if (!isInTauri()) return () => {};
  let disposed = false;
  let unlisten: (() => void) | null = null;
  listen(request, () => {
    if (!disposed) handler();
  }).then(
    (fn) => {
      if (disposed) return fn();
      unlisten = fn;
      onListening?.();
    },
    () => {
      // Float buttons won't respond; the shortcut still works
    }
  );
  return () => {
    disposed = true;
    unlisten?.();
  };
}

/**
 * Show a message in the float, even if it was hidden. The float dismisses it by
 * itself: this window's timers may be suspended once a recording has ended.
 */
export async function showFloatNotice(notice: FloatNotice): Promise<void> {
  await showVolumeFloat();
  await sendToFloat("float-notice", notice);
}

// ─── Commands ───

function isInTauri(): boolean {
  const w = globalThis.window as unknown as Record<string, unknown> | undefined;
  if (!w) return false;
  return w.__TAURI_INTERNALS__ !== undefined || w.__TAURI__ !== undefined;
}

/** Hold a latency-critical activity so background timers keep firing while recording. */
export async function beginRecordingActivity(): Promise<void> {
  if (!isInTauri()) return;
  try {
    await invoke("begin_recording_activity");
  } catch {
    // ignore
  }
}

/** Release the recording activity started by beginRecordingActivity. */
export async function endRecordingActivity(): Promise<void> {
  if (!isInTauri()) return;
  try {
    await invoke("end_recording_activity");
  } catch {
    // ignore
  }
}

/**
 * Make the main window an invisible, click-through, floating overlay so WebKit
 * doesn't suspend its page while recording in the background. Use only when
 * recording into another app (not when Swor is the foreground target).
 */
export async function enterRecordingKeepalive(): Promise<void> {
  if (!isInTauri()) return;
  try {
    await invoke("enter_recording_keepalive");
  } catch {
    // ignore
  }
}

/** Restore the main window after enterRecordingKeepalive. */
export async function exitRecordingKeepalive(): Promise<void> {
  if (!isInTauri()) return;
  try {
    await invoke("exit_recording_keepalive");
  } catch {
    // ignore
  }
}

/**
 * Choose where the dictated text goes. Returns true for Swor's own focused field,
 * false for another app.
 */
export async function saveFocus(origin: {
  /** Started with the float's mic button rather than the shortcut. */
  fromFloat: boolean;
  /** A text field is focused in this page. */
  inTextField: boolean;
}): Promise<boolean> {
  if (!isInTauri()) return false;
  try {
    return (await invoke<boolean>("save_focus", origin)) ?? false;
  } catch {
    return false;
  }
}

/** Bring Swor's main window in front of the active app, also when hidden to the tray. */
export async function showMainWindow(): Promise<void> {
  if (!isInTauri()) return;
  try {
    await invoke("show_main_window");
  } catch {
    // ignore
  }
}

export async function showVolumeFloat(): Promise<void> {
  if (!isInTauri()) return;
  try {
    await invoke("show_float_window");
  } catch {
    // Not in Tauri or command unavailable
  }
}

export async function hideVolumeFloat(): Promise<void> {
  if (!isInTauri()) return;
  try {
    await invoke("hide_float_window");
  } catch {
    // ignore
  }
}
