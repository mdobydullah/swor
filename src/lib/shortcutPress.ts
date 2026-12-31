/** "hold" records while the keys are down. */
export type ShortcutMode = "toggle" | "hold";

/** A shorter press in hold mode is an accident: nobody can say anything in that time. */
export const MIN_HOLD_MS = 300;

/** Keys that stay down can report more presses. They come faster than this. */
const REPEAT_WINDOW_MS = 1_000;

/** Turns presses and releases of the dictation shortcut into what they mean for the recording. */
export function createShortcutPress() {
  let lastDownAt: number | null = null;
  /** When the press that started a held recording began. */
  let heldSince: number | null = null;

  return {
    /** `status` is that of quick record. */
    down(mode: ShortcutMode, status: string, now: number): "start" | "stop" | null {
      const isRepeat = lastDownAt !== null && now - lastDownAt < REPEAT_WINDOW_MS;
      lastDownAt = now;
      if (isRepeat) return null;

      // The release went missing. That of this press ends the recording
      if (heldSince !== null && status !== "idle") return null;
      heldSince = null;

      if (status === "recording") return "stop";
      if (status !== "idle") return null;
      if (mode === "hold") heldSince = now;
      return "start";
    },

    up(now: number): "finish" | "discard" | null {
      lastDownAt = null;
      if (heldSince === null) return null;
      const heldFor = now - heldSince;
      heldSince = null;
      return heldFor < MIN_HOLD_MS ? "discard" : "finish";
    },
  };
}
