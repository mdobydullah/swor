function runsOn(system: RegExp): boolean {
  return typeof navigator !== "undefined" && system.test(navigator.userAgent);
}

export function isMac(): boolean {
  return runsOn(/mac/i);
}

export function isWindows(): boolean {
  return runsOn(/windows/i);
}

/** Whether closing the window keeps Swor running behind its tray icon. Elsewhere closing quits. */
export function staysInTray(): boolean {
  return isMac() || isWindows();
}

/** What this system calls the place of Swor's tray icon. */
export function trayName(): string {
  return isMac() ? "menu bar" : "system tray";
}
