import { useSettingsStore } from "../stores/settingsStore";
import type { Microphone } from "../types/microphone";

export function releaseStream(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

/** The only place that decides which microphone is asked for. */
function getConstraints(microphone: Microphone | null): MediaStreamConstraints {
  // "exact", because with "ideal" another microphone would be used without a word
  return { audio: microphone ? { deviceId: { exact: microphone.deviceId } } : true };
}

/** Whether the asked for device doesn't exist. OverconstrainedError isn't an Error everywhere. */
function isDeviceMissing(err: unknown): boolean {
  const name = typeof err === "object" && err !== null && "name" in err ? err.name : null;
  return name === "OverconstrainedError" || name === "NotFoundError";
}

export interface OpenedMicrophone {
  stream: MediaStream;
  /** The chosen microphone, if the system default had to be used instead. */
  missing: Microphone | null;
}

/** Open the microphone chosen in Settings or the system default while that one isn't connected. */
export async function openMicrophone(): Promise<OpenedMicrophone> {
  const { microphone } = useSettingsStore.getState();
  if (microphone !== null) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(getConstraints(microphone));
      return { stream, missing: null };
    } catch (err) {
      if (!isDeviceMissing(err)) throw err;
    }
  }
  const stream = await navigator.mediaDevices.getUserMedia(getConstraints(null));
  return { stream, missing: microphone };
}

/**
 * The connected microphones. Null when the system doesn't name them, which it only does once this
 * page has been allowed to use one.
 */
export async function listMicrophones(): Promise<Microphone[] | null> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  const named = devices.filter((d) => d.kind === "audioinput" && d.label !== "" && d.deviceId);
  if (named.length === 0) return null;
  return (
    named
      // Chromium lists the system's choices a second time under these ids
      .filter((d) => d.deviceId !== "default" && d.deviceId !== "communications")
      .map(({ deviceId, label }) => ({ deviceId, label }))
  );
}

/** Call `handler` when a device is connected or removed, until the returned function is called. */
export function onMicrophonesChange(handler: () => void): () => void {
  navigator.mediaDevices.addEventListener("devicechange", handler);
  return () => navigator.mediaDevices.removeEventListener("devicechange", handler);
}

/** Written for the user, during a recording as well as after it. */
export function describeMissingMicrophone({ label }: Microphone): string {
  return `“${label}” isn't connected, so the system default microphone is used.`;
}
