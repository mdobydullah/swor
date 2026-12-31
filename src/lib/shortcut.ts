export const DEFAULT_SHORTCUT = "Alt+D";

function isMac(): boolean {
  return typeof navigator !== "undefined" && /mac/i.test(navigator.userAgent);
}

/** Names of modifier keys in saved shortcuts. `CommandOrControl` is Command on macOS. */
const MODIFIERS = new Set(["CommandOrControl", "Command", "Control", "Super", "Shift", "Alt"]);

const FUNCTION_KEY = /^F([1-9]|1\d|2[0-4])$/;

/** Whether a saved shortcut has the right form. The system may still refuse to register it. */
export function isValidShortcut(shortcut: string): boolean {
  const modifiers = shortcut.split("+");
  const key = modifiers.pop() ?? "";
  if (!/^\w+$/.test(key) || MODIFIERS.has(key)) return false;
  if (!modifiers.every((modifier) => MODIFIERS.has(modifier))) return false;
  return modifiers.length > 0 || FUNCTION_KEY.test(key);
}

const KEY_NAMES: Record<string, string> = {
  Space: "Space",
  Enter: "Enter",
  Tab: "Tab",
  Backspace: "Backspace",
  Escape: "Escape",
  ArrowUp: "Up",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
};

function getKeyName(code: string): string | null {
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  if (FUNCTION_KEY.test(code)) return code;
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return `Num${code.slice(6)}`;
  return null;
}

/**
 * Convert a keyboard event to a shortcut the global-shortcut plugin reads, e.g.
 * "CommandOrControl+Shift+Space". Null while only modifiers are held and for keys that need one:
 * function keys work alone, but a letter would no longer type.
 */
export function keyboardEventToShortcut(e: KeyboardEvent): string | null {
  const key = getKeyName(e.code);
  if (key === null) return null;

  const modifiers: string[] = [];
  if (e.metaKey) modifiers.push(isMac() ? "CommandOrControl" : "Super");
  if (e.ctrlKey) modifiers.push(isMac() ? "Control" : "CommandOrControl");
  if (e.shiftKey) modifiers.push("Shift");
  if (e.altKey) modifiers.push("Alt");

  const shortcut = [...modifiers, key].join("+");
  return isValidShortcut(shortcut) ? shortcut : null;
}

const MAC_BADGES: Record<string, string> = {
  CommandOrControl: "⌘",
  Command: "⌘",
  Super: "⌘",
  Control: "⌃",
  Shift: "⇧",
  Alt: "⌥",
  Enter: "↵",
  Backspace: "⌫",
};

const OTHER_BADGES: Record<string, string> = {
  CommandOrControl: "Ctrl",
  Command: "Win",
  Super: "Win",
  Control: "Ctrl",
  Backspace: "⌫",
};

/** The keys of a shortcut as they are printed on the user's keyboard. */
export function shortcutToBadges(shortcut: string): string[] {
  const badges = isMac() ? MAC_BADGES : OTHER_BADGES;
  return shortcut.split("+").map((key) => badges[key] ?? key);
}
