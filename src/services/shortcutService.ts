import { invoke } from "@tauri-apps/api/core";

export const DEFAULT_SHORTCUT = "Alt+D";

function isInTauri(): boolean {
  const w = globalThis.window as unknown as Record<string, unknown> | undefined;
  if (!w) return false;
  return w["__TAURI_INTERNALS__"] !== undefined || w["__TAURI__"] !== undefined;
}

export async function registerDictationShortcut(
  shortcut: string,
  onTrigger: () => void
): Promise<void> {
  if (!isInTauri()) return;
  try {
    const { register, unregister } = await import("@tauri-apps/plugin-global-shortcut");
    await unregister(shortcut).catch(() => {});
    await register(shortcut, (event: { state: string }) => {
      if (event.state === "Pressed") onTrigger();
    });
  } catch {
    // Plugin unavailable or shortcut already registered
  }
}

export async function unregisterDictationShortcut(shortcut: string): Promise<void> {
  if (!isInTauri()) return;
  try {
    const { unregister } = await import("@tauri-apps/plugin-global-shortcut");
    await unregister(shortcut).catch(() => {});
  } catch {
    // ignore
  }
}

/** "copied" means the text is on the clipboard but the paste failed, for `reason`. */
export type PasteOutcome = { result: "pasted" } | { result: "copied"; reason: string };

/** Rejects if the text could not even be put on the clipboard. */
export async function copyAndPaste(text: string): Promise<PasteOutcome> {
  if (!isInTauri()) {
    await navigator.clipboard.writeText(text);
    return { result: "copied", reason: "Automatic pasting needs the desktop app." };
  }
  const { writeText } = await import("@tauri-apps/plugin-clipboard-manager");
  await writeText(text);
  try {
    // Atomically: hide float → restore focus → wait → Cmd+V (all Rust-side)
    await invoke("hide_and_paste");
    return { result: "pasted" };
  } catch (err) {
    return { result: "copied", reason: err instanceof Error ? err.message : String(err) };
  }
}

/** Convert a keyboard event to Tauri shortcut format, e.g. "CommandOrControl+Shift+Space". */
export function keyboardEventToShortcut(e: KeyboardEvent): string | null {
  const modifierCodes = [
    "MetaLeft",
    "MetaRight",
    "ControlLeft",
    "ControlRight",
    "AltLeft",
    "AltRight",
    "ShiftLeft",
    "ShiftRight",
  ];
  if (modifierCodes.includes(e.code)) return null;

  const mods: string[] = [];
  if (e.metaKey || e.ctrlKey) mods.push("CommandOrControl");
  if (e.shiftKey) mods.push("Shift");
  if (e.altKey) mods.push("Alt");
  if (mods.length === 0) return null;

  const codeMap: Record<string, string> = {
    Space: "Space",
    Enter: "Return",
    Tab: "Tab",
    Backspace: "Backspace",
    Escape: "Escape",
    ArrowUp: "Up",
    ArrowDown: "Down",
    ArrowLeft: "Left",
    ArrowRight: "Right",
    F1: "F1",
    F2: "F2",
    F3: "F3",
    F4: "F4",
    F5: "F5",
    F6: "F6",
    F7: "F7",
    F8: "F8",
    F9: "F9",
    F10: "F10",
    F11: "F11",
    F12: "F12",
  };

  let key: string;
  if (codeMap[e.code]) {
    key = codeMap[e.code];
  } else if (e.code.startsWith("Key")) {
    key = e.code.slice(3).toUpperCase();
  } else if (e.code.startsWith("Digit")) {
    key = e.code.slice(5);
  } else if (e.code.startsWith("Numpad")) {
    key = `Num${e.code.slice(6)}`;
  } else {
    return null;
  }

  return [...mods, key].join("+");
}

/** Format a Tauri shortcut string into display key badges. */
export function shortcutToBadges(shortcut: string): string[] {
  const isMac = typeof navigator !== "undefined" && /mac/i.test(navigator.userAgent);

  return shortcut.split("+").map((key) => {
    const macMap: Record<string, string> = {
      CommandOrControl: "⌘",
      Command: "⌘",
      Control: "⌃",
      Shift: "⇧",
      Alt: "⌥",
      Option: "⌥",
      Meta: "⌘",
      Space: "Space",
      Return: "↵",
      Backspace: "⌫",
    };
    const winMap: Record<string, string> = {
      CommandOrControl: "Ctrl",
      Command: "Cmd",
      Control: "Ctrl",
      Shift: "Shift",
      Alt: "Alt",
      Option: "Alt",
      Meta: "Win",
      Space: "Space",
      Return: "Enter",
      Backspace: "⌫",
    };
    return (isMac ? macMap[key] : winMap[key]) ?? key;
  });
}
