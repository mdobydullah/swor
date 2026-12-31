/** What counts as silence. "auto" follows the noise in the room. */
export type Sensitivity = "auto" | "low" | "medium" | "high";

/** Loudness (RMS amplitude) below which sound counts as silence. Each step is 8 dB. */
const THRESHOLDS = { low: 0.025, medium: 0.01, high: 0.004 } as const;

/** Samples that "auto" looks back on: 10 seconds. */
const WINDOW = 100;
/** Before this many samples nothing is known about the room, so "auto" is "medium". */
const WARM_UP = 10;
/** The part of recent samples taken to be the room alone. People pause, also while they talk. */
const ROOM_SHARE = 0.2;
/** How far above the room something has to be to count as sound: 8 dB. */
const ABOVE_ROOM = 2.5;

function estimateRoom(recent: readonly number[]): number {
  const sorted = [...recent].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * ROOM_SHARE)];
}

/**
 * Decides what counts as silence during one recording. Give it the loudness of every sample, one
 * each 100 ms. It returns the loudness below which that sample is silence.
 *
 * "auto" stays between "high" and "low", however quiet or loud the room is. So speech at a normal
 * volume is always sound and a silent room is always silence. The price is that a room louder than
 * "low" never counts as silence.
 */
export function createSilenceThreshold(): (loudness: number, sensitivity: Sensitivity) => number {
  const recent: number[] = [];
  return (loudness, sensitivity) => {
    recent.push(loudness);
    if (recent.length > WINDOW) recent.shift();
    if (sensitivity !== "auto") return THRESHOLDS[sensitivity];
    if (recent.length < WARM_UP) return THRESHOLDS.medium;
    const threshold = estimateRoom(recent) * ABOVE_ROOM;
    return Math.min(THRESHOLDS.low, Math.max(THRESHOLDS.high, threshold));
  };
}
