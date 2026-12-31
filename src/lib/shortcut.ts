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

/** Escape works alone here: Swor only takes the key while a recording runs. */
export function isValidCancelShortcut(shortcut: string): boolean {
  return shortcut === "Escape" || isValidShortcut(shortcut);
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
 * function keys work alone, but a letter would no longer type. `isValid` says what is allowed.
 */
export function keyboardEventToShortcut(
  e: KeyboardEvent,
  isValid: (shortcut: string) => boolean = isValidShortcut
): string | null {
  const key = getKeyName(e.code);
  if (key === null) return null;

  const modifiers: string[] = [];
  if (e.metaKey) modifiers.push(isMac() ? "CommandOrControl" : "Super");
  if (e.ctrlKey) modifiers.push(isMac() ? "Control" : "CommandOrControl");
  if (e.shiftKey) modifiers.push("Shift");
  if (e.altKey) modifiers.push("Alt");

  const shortcut = [...modifiers, key].join("+");
  return isValid(shortcut) ? shortcut : null;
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

/** Whether two shortcuts are the same keys, however they are written. */
export function isSameShortcut(a: string, b: string): boolean {
  const normalize = (shortcut: string) => shortcutToBadges(shortcut).sort().join("+");
  return normalize(a) === normalize(b);
}

/**
 * `shortcut` as the system sees it while the modifiers of `held` are down too. The system only
 * reports exact matches, so while Alt+D is held, Escape arrives as Alt+Escape.
 */
export function addModifiers(shortcut: string, held: string): string {
  const keys = shortcut.split("+");
  const extra = held.split("+").filter((key) => MODIFIERS.has(key) && !keys.includes(key));
  return [...extra, ...keys].join("+");
}
