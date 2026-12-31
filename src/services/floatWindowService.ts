function isInTauri(): boolean {
  const w = globalThis.window as unknown as Record<string, unknown> | undefined;
  if (!w) return false;
  return w["__TAURI_INTERNALS__"] !== undefined || w["__TAURI__"] !== undefined;
}

/** Hold a latency-critical activity so background timers keep firing while recording. */
export async function beginRecordingActivity(): Promise<void> {
  if (!isInTauri()) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("begin_recording_activity");
  } catch {
    // ignore
  }
}

/** Release the recording activity started by beginRecordingActivity. */
export async function endRecordingActivity(): Promise<void> {
  if (!isInTauri()) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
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
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("enter_recording_keepalive");
  } catch {
    // ignore
  }
}

/** Restore the main window after enterRecordingKeepalive. */
export async function exitRecordingKeepalive(): Promise<void> {
  if (!isInTauri()) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("exit_recording_keepalive");
  } catch {
    // ignore
  }
}

/** Returns true if Swor itself was frontmost (paste into Swor's own field). */
export async function saveFocus(): Promise<boolean> {
  if (!isInTauri()) return false;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    return (await invoke<boolean>("save_focus")) ?? false;
  } catch {
    return false;
  }
}

export async function restoreFocus(): Promise<void> {
  if (!isInTauri()) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("restore_focus");
  } catch {
    // ignore
  }
}

export async function showVolumeFloat(): Promise<void> {
  if (!isInTauri()) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("show_float_window");
  } catch {
    // Not in Tauri or command unavailable
  }
}

export async function hideVolumeFloat(): Promise<void> {
  if (!isInTauri()) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("hide_float_window");
  } catch {
    // ignore
  }
}
