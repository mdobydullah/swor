import { relaunch } from "@tauri-apps/plugin-process";
import { type Update, check } from "@tauri-apps/plugin-updater";
import { useSettingsStore } from "../stores/settingsStore";
import { type UpdateState, useUpdateStore } from "../stores/updateStore";
import { isInTauri } from "./sttService";

/** Where every version can be downloaded by hand. */
export const RELEASES_URL = "https://github.com/mdobydullah/swor/releases/latest";

const CHECK_FAILED = "Swor couldn't check for updates. Check your internet connection.";
const INSTALL_FAILED =
  "Swor couldn't install the update. Try again or download it from the releases page.";

/** The update `checkForUpdate` found. The plugin needs the same object to install it. */
let found: Update | null = null;

/** A development build is not an installed app: there is nothing to replace. */
export function canUpdate(): boolean {
  return isInTauri() && !import.meta.env.DEV;
}

function setState(state: UpdateState) {
  useUpdateStore.getState().setState(state);
}

/**
 * Ask the release page on GitHub whether there is a newer version. The only request Swor makes
 * that doesn't go to a provider the user selected. `quiet`: a failure is not shown, for the check
 * at startup, when the computer may not be online yet.
 */
export async function checkForUpdate({ quiet = false } = {}): Promise<void> {
  if (!canUpdate()) return;
  const { status } = useUpdateStore.getState().state;
  if (status === "checking" || status === "installing") return;

  setState({ status: "checking" });
  try {
    found = await check();
    setState(found ? { status: "available", version: found.version } : { status: "current" });
  } catch {
    setState(quiet ? { status: "idle" } : { status: "failed", message: CHECK_FAILED });
  }
}

/** Call it once at startup. Does nothing if the user turned the setting off. */
export async function checkForUpdateAtStartup(): Promise<void> {
  if (useSettingsStore.getState().autoUpdate) await checkForUpdate({ quiet: true });
}

/**
 * Download the update that was found, check its signature, install it and start Swor again. On
 * Windows the installer closes Swor and starts the new version itself.
 */
export async function installUpdate(): Promise<void> {
  const update = found;
  if (!update || useUpdateStore.getState().state.status === "installing") return;

  const { version } = update;
  let total: number | null = null;
  let loaded = 0;
  setState({ status: "installing", version, progress: null });
  try {
    await update.downloadAndInstall((event) => {
      if (event.event === "Started") total = event.data.contentLength ?? null;
      if (event.event === "Progress") loaded += event.data.chunkLength;
      if (event.event !== "Finished" && total) {
        setState({ status: "installing", version, progress: Math.min(loaded / total, 1) });
      }
    });
    await relaunch();
  } catch {
    setState({ status: "failed", message: INSTALL_FAILED, version });
  }
}
