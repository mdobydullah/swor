import { invoke } from "@tauri-apps/api/core";

function isInTauri(): boolean {
  const w = globalThis.window as unknown as Record<string, unknown> | undefined;
  if (!w) return false;
  return w.__TAURI_INTERNALS__ !== undefined || w.__TAURI__ !== undefined;
}

// ─── Global shortcut ───

/** Registering and unregistering in the order they were asked for, one at a time. */
let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(run: () => Promise<T>): Promise<T> {
  const result = queue.then(run);
  queue = result.catch(() => {});
  return result;
}

/** Why the system won't listen for a shortcut, written for the user. */
function describeShortcutError(err: unknown): string {
  const reason = err instanceof Error ? err.message : String(err);
  if (/RegisterEventHotKey|already registered/i.test(reason)) {
    return "This shortcut isn't active. The system refused it, probably because something else uses it. Choose a different one.";
  }
  if (/scancode|recognize|unsupported|hotkey (?:string )?format|empty token/i.test(reason)) {
    return "This shortcut isn't active. Swor can't listen for this key on your system. Choose a different one.";
  }
  return `This shortcut isn't active: ${reason}. Try again or choose a different one.`;
}

interface ShortcutHandlers {
  /** Keys that stay down may report more presses. */
  onPress: () => void;
  onRelease?: () => void;
}

/** Listen for a shortcut in every app. Rejects with a user-facing reason if that isn't possible. */
export async function registerShortcut(
  shortcut: string,
  { onPress, onRelease }: ShortcutHandlers
): Promise<void> {
  if (!isInTauri()) return;
  await enqueue(async () => {
    try {
      const { register, unregister } = await import("@tauri-apps/plugin-global-shortcut");
      // Left over when this page was reloaded
      await unregister(shortcut).catch(() => {});
      await register(shortcut, (event: { state: string }) => {
        if (event.state === "Pressed") onPress();
        else onRelease?.();
      });
    } catch (err) {
      throw new Error(describeShortcutError(err));
    }
  });
}

export async function unregisterShortcut(shortcut: string): Promise<void> {
  if (!isInTauri()) return;
  await enqueue(async () => {
    const { unregister } = await import("@tauri-apps/plugin-global-shortcut");
    await unregister(shortcut);
  }).catch(() => {
    // It wasn't registered
  });
}

// ─── Pasting ───

/** Slow apps read the clipboard some time after the keystroke. */
const CLIPBOARD_RESTORE_DELAY_MS = 1_000;

/** Wait until the app has read what was pasted, so that the clipboard may change. */
export function waitForPaste(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, CLIPBOARD_RESTORE_DELAY_MS));
}

/** "copied" means the text is on the clipboard but the paste failed, for `reason`. */
export type PasteOutcome = { result: "pasted" } | { result: "copied"; reason: string };

/** Put text on the clipboard. Rejects if that fails. */
export async function copyText(text: string): Promise<void> {
  const { writeText } = await import("@tauri-apps/plugin-clipboard-manager");
  await writeText(text);
}

/** Null when there is no text on the clipboard or it can't be read. */
export async function readClipboardText(): Promise<string | null> {
  try {
    const { readText } = await import("@tauri-apps/plugin-clipboard-manager");
    return (await readText()) || null;
  } catch {
    return null;
  }
}

/**
 * Replace the pasted text on the clipboard, usually with what the user had copied. Does nothing if
 * they copied something else in the meantime.
 */
export async function restoreClipboard(previous: string, pasted: string): Promise<void> {
  await waitForPaste();
  if ((await readClipboardText()) !== pasted) return;
  // On failure the dictated text stays, which loses nothing more
  await copyText(previous).catch(() => {});
}

/**
 * Paste text into the app chosen when the recording started. Afterwards it stays on the clipboard
 * if the paste failed, if `keepInClipboard` is set or if there was no text to put back.
 * Rejects if the text could not even be put on the clipboard.
 */
export async function copyAndPaste(text: string, keepInClipboard: boolean): Promise<PasteOutcome> {
  if (!isInTauri()) {
    await navigator.clipboard.writeText(text);
    return { result: "copied", reason: "Automatic pasting needs the desktop app." };
  }
  const previous = keepInClipboard ? null : await readClipboardText();
  await copyText(text);
  try {
    // Atomically: hide float → restore focus → wait → Cmd+V (all Rust-side)
    await invoke("hide_and_paste");
  } catch (err) {
    return { result: "copied", reason: err instanceof Error ? err.message : String(err) };
  }
  if (previous !== null) await restoreClipboard(previous, text);
  return { result: "pasted" };
}

/**
 * Paste text during a recording, if the app chosen when it started is in front. Resolves to false
 * if it isn't, without touching the clipboard. Otherwise the text stays on the clipboard: read it
 * before and use `restoreClipboard` once at the end. Await `waitForPaste` before the next piece, or
 * that one replaces this one before a slow app has read it. Rejects if the paste failed.
 */
export async function pasteIfFrontmost(text: string): Promise<boolean> {
  if (!isInTauri()) return false;
  return invoke<boolean>("paste_if_frontmost", { text });
}
