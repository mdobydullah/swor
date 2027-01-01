import { invoke } from "@tauri-apps/api/core";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import { isMac } from "../lib/platform";
import { useSettingsStore } from "../stores/settingsStore";
import { isInTauri } from "./sttService";

/** From Rust, see `commands/login_item.rs`. */
interface LoginItemReport {
  blocked: boolean;
  outdated: boolean;
  debugBuild: boolean;
}

export interface LoginItem {
  /** What happens at the next login. "blocked": switched off in System Settings. */
  state: "on" | "off" | "blocked";
  /** It starts Swor from a place where this copy isn't. */
  outdated: boolean;
  /** A development build, which must never be added to the login items. */
  debugBuild: boolean;
}

const ADD_FAILED = isMac()
  ? "Swor couldn't be added to your login items. Check that you can write to the folder ~/Library/LaunchAgents."
  : "Swor couldn't be added to the apps that start with your computer.";

const REMOVE_FAILED = isMac()
  ? "Swor couldn't be removed from your login items. You can switch it off in System Settings → General → Login Items."
  : "Swor couldn't be removed from the apps that start with your computer. On Windows you can switch it off in Settings → Apps → Startup.";

/** A message written for the user. */
class LoginItemError extends Error {}

export function describeLoginItemError(err: unknown): string {
  return err instanceof LoginItemError ? err.message : "Swor couldn't change your login items.";
}

/** What macOS will do, whatever the settings say. */
export async function getLoginItem(): Promise<LoginItem> {
  if (!isInTauri()) {
    const { launchAtLogin } = useSettingsStore.getState();
    return { state: launchAtLogin ? "on" : "off", outdated: false, debugBuild: false };
  }
  const [enabled, { blocked, outdated, debugBuild }] = await Promise.all([
    isEnabled(),
    invoke<LoginItemReport>("check_login_item"),
  ]);
  const existing = blocked ? "blocked" : "on";
  return { state: enabled ? existing : "off", outdated, debugBuild };
}

/** Add Swor to the login items or remove it. The setting only changes if that worked. */
export async function setLoginItem(on: boolean): Promise<void> {
  if (isInTauri()) {
    if (on && (await getLoginItem()).debugBuild) {
      throw new LoginItemError("A development build can't be added to your login items.");
    }
    try {
      await (on ? enable() : disable());
    } catch {
      throw new LoginItemError(on ? ADD_FAILED : REMOVE_FAILED);
    }
  }
  useSettingsStore.setState({ launchAtLogin: on, loginItemSynced: true });
}

/**
 * Call it once at startup. The first time, macOS gets the setting. After that the setting follows
 * macOS, so a login item the user removed or switched off there never comes back by itself.
 */
export async function syncLoginItem(): Promise<void> {
  if (!isInTauri()) return;
  const item = await getLoginItem();
  // It shares its settings with the installed app, which does this itself
  if (item.debugBuild) return;

  const { launchAtLogin, loginItemSynced } = useSettingsStore.getState();
  if (!loginItemSynced) return setLoginItem(launchAtLogin);

  const isOn = item.state === "on";
  if (launchAtLogin !== isOn) useSettingsStore.setState({ launchAtLogin: isOn });
  if (isOn && item.outdated) await enable();
}
