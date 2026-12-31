import { useEffect, useLayoutEffect, useRef } from "react";
import type { SubscribeToLevel } from "../hooks/useRecording";
import { BAR_PITCH_PX, type LevelHistory, createLevelHistory } from "../lib/levelHistory";
import { cn } from "../lib/utils";

/** 4.5 seconds of history, plus the spare bars createLevelHistory asks for. */
const VISIBLE_BARS = 45;
const BARS = Array.from({ length: VISIBLE_BARS + 3 }, (_, i) => (
  <span
    // biome-ignore lint/suspicious/noArrayIndexKey: a fixed set that never reorders
    key={i}
    className="absolute top-0 -left-0.5 h-full w-0.5 rounded-[1px] bg-current will-change-transform"
  />
));

interface LevelMeterProps {
  subscribe: SubscribeToLevel;
  /** Holds the history still, dimmed. */
  paused: boolean;
}

/**
 * Microphone level while recording. Mount it for one recording: it starts out flat.
 * Levels are drawn straight to the DOM and never cause a render. Hidden from assistive
 * technology, because the state next to it already says what is happening.
 */
export function LevelMeter({ subscribe, paused }: Readonly<LevelMeterProps>) {
  const stripRef = useRef<HTMLSpanElement>(null);
  const historyRef = useRef<LevelHistory | null>(null);

  // Before paint, as the bars are full height until placed
  useLayoutEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const history = createLevelHistory({
      strip,
      bars: Array.from(strip.children) as HTMLElement[],
      countVisible: () => VISIBLE_BARS,
    });
    history.reset();
    historyRef.current = history;
    return history.stop;
  }, []);

  useEffect(() => {
    const history = historyRef.current;
    if (paused || !history) return;

    const unsubscribe = subscribe((level) => {
      if (!document.hidden) history.push(level);
    });
    const stopWhenHidden = () => {
      if (document.hidden) history.stop();
    };
    document.addEventListener("visibilitychange", stopWhenHidden);
    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", stopWhenHidden);
      history.stop();
    };
  }, [subscribe, paused]);

  return (
    <span
      aria-hidden="true"
      style={{ width: VISIBLE_BARS * BAR_PITCH_PX }}
      className={cn(
        "relative block h-6 shrink-0 animate-enter overflow-hidden",
        paused ? "text-ink-3 opacity-50" : "text-danger dark:text-danger-ink"
      )}
    >
      <span ref={stripRef} className="absolute top-0 right-0 h-full w-0 will-change-transform">
        {BARS}
      </span>
    </span>
  );
}
