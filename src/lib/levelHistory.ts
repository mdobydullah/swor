/**
 * levelHistory.ts
 *
 * Draws microphone levels as a short scrolling history, one bar per sample. Shared by the
 * floating pill (volume-float.ts) and the Record screen (LevelMeter.tsx), so it is plain DOM.
 *
 * A bar gets its height once, when its sample arrives; after that only the strip moves, one
 * transform per frame. No frames are requested while nothing visible would change.
 *
 * The caller styles the elements: `strip` is zero-width at the right edge of a clipping box.
 * Each bar is 2px wide, full height, hanging off the strip's left (`left: -2px`).
 */

export const BAR_PITCH_PX = 3;
const SAMPLE_INTERVAL_MS = 100;
/** Levels below this are background noise and draw as resting dots. */
const NOISE_FLOOR = 0.02;
const MIN_SCALE = 0.09;

interface LevelHistoryOptions {
  strip: HTMLElement;
  /** At least 3 more than fit in the box, so bars are only reused once out of sight. */
  bars: readonly HTMLElement[];
  /** How many bars fit in the box. */
  countVisible: () => number;
}

export interface LevelHistory {
  /** Add a sample, 0 to 1. Expected every 100 ms. */
  push: (level: number) => void;
  /** Stop moving and keep what is drawn. The next sample continues from there. */
  stop: () => void;
  /** Stop and go back to a row of resting dots. */
  reset: () => void;
}

function levelToScale(level: number): number {
  if (level <= NOISE_FLOOR) return MIN_SCALE;
  // Compressed, so quiet speech is visible and loud speech doesn't pin the bars
  return Math.max(MIN_SCALE, Math.min(1, ((level - NOISE_FLOOR) / 0.7) ** 0.6));
}

export function createLevelHistory({
  strip,
  bars,
  countVisible,
}: LevelHistoryOptions): LevelHistory {
  const barCount = bars.length;
  const reducedMotion = globalThis.matchMedia("(prefers-reduced-motion: reduce)");

  /** Index of the newest sample. */
  let newest = 0;
  /** Sample index currently at the right edge; chases `newest` smoothly. */
  let position = 0;
  /** Index of the last sample that was above the noise floor. */
  let lastLoud = -barCount;
  let frame = 0;
  let lastFrameAt = 0;

  function placeBar(index: number, scale: number) {
    const bar = bars[((index % barCount) + barCount) % barCount];
    bar.style.transform = `translateX(${index * BAR_PITCH_PX}px) scaleY(${scale})`;
  }

  function placeStrip() {
    strip.style.transform = `translateX(${-position * BAR_PITCH_PX}px)`;
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  function scroll(now: number) {
    position += Math.max(0, now - lastFrameAt) / SAMPLE_INTERVAL_MS;
    lastFrameAt = now;
    // Never fall far behind, e.g. after the window was covered
    position = Math.min(newest, Math.max(position, newest - 2));
    placeStrip();
    frame = position < newest ? requestAnimationFrame(scroll) : 0;
  }

  function reset() {
    stop();
    newest = 0;
    position = 0;
    lastLoud = -barCount;
    for (let i = 0; i < barCount; i++) {
      placeBar(-i, MIN_SCALE);
      bars[i].style.opacity = "";
    }
    placeStrip();
  }

  /** Without motion: a fixed row of bars that lights up with the level. */
  function showStillLevel(level: number) {
    const visible = countVisible();
    const lit = level <= NOISE_FLOOR ? 0 : Math.ceil(levelToScale(level) * visible);
    for (let i = 0; i < visible && i < barCount; i++) {
      placeBar(-i, 0.4);
      bars[(barCount - i) % barCount].style.opacity = visible - i <= lit ? "1" : "0.3";
    }
  }

  function push(level: number) {
    if (reducedMotion.matches) return showStillLevel(level);

    if (level > NOISE_FLOOR) lastLoud = newest + 1;
    // A row of resting dots looks the same wherever it is, so silence needs no motion
    else if (newest - lastLoud >= barCount) return;

    newest++;
    placeBar(newest, levelToScale(level));
    if (frame === 0) {
      lastFrameAt = performance.now();
      frame = requestAnimationFrame(scroll);
    }
  }

  return { push, stop, reset };
}
