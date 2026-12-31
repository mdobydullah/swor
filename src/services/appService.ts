import { getVersion } from "@tauri-apps/api/app";
import { version } from "../../package.json";
import { isInTauri } from "./sttService";

/** The version of the running app. In the browser, the version in package.json. */
export async function getAppVersion(): Promise<string> {
  return isInTauri() ? getVersion() : version;
}
