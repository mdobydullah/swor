import { useEffect, useRef } from "react";
import type { SubscribeToThreshold } from "../hooks/useMicrophoneCheck";

/** The level at the left end. The right end is 1. */
const QUIETEST = 0.008;

/** Logarithmic, like hearing. Otherwise a quiet room and a limit would both be at the left end. */
function toPosition(level: number): number {
  return Math.max(0, 1 - Math.log(Math.max(level, QUIETEST)) / Math.log(QUIETEST));
}

/**
 * How loud the microphone is right now next to the level that counts as sound. Drawn straight to
 * the DOM like `LevelMeter` and hidden from assistive technology for the same reason.
 */
export function SensitivityMeter({ subscribe }: Readonly<{ subscribe: SubscribeToThreshold }>) {
  const fillRef = useRef<HTMLSpanElement>(null);
  const limitRef = useRef<HTMLSpanElement>(null);

  useEffect(
    () =>
      subscribe((level, threshold) => {
        const fill = fillRef.current;
        const limit = limitRef.current;
        if (!fill || !limit) return;
        fill.style.transform = `scaleX(${toPosition(level)})`;
        fill.toggleAttribute("data-sound", level >= threshold);
        limit.style.left = `${toPosition(threshold) * 100}%`;
        limit.hidden = false;
      }),
    [subscribe]
  );

  return (
    <span aria-hidden="true" className="relative block h-3.5">
      <span className="absolute inset-x-0 top-1 h-1.5 overflow-hidden rounded-full bg-pressed">
        <span
          ref={fillRef}
          style={{ transform: "scaleX(0)" }}
          className="block size-full origin-left rounded-full bg-ink-3 transition-transform duration-100 ease-linear data-sound:bg-ring"
        />
      </span>
      <span
        ref={limitRef}
        hidden
        className="absolute inset-y-0 -ml-px w-0.5 rounded-full bg-ink transition-[left]"
      />
    </span>
  );
}
