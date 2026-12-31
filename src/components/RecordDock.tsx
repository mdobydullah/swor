import { Loader2, Mic, Pause, Play, Square, X } from "lucide-react";
import { type HandoffRef, useHandoff } from "../hooks/useHandoff";
import type { SubscribeToLevel } from "../hooks/useRecording";
import { formatShortDuration } from "../lib/formatters";
import { cn } from "../lib/utils";
import { LevelMeter } from "./LevelMeter";
import { IconButton } from "./ui/Button";

interface RecordDockProps {
  phase: "recording" | "paused" | "transcribing";
  duration: number;
  subscribeToLevel: SubscribeToLevel;
  handoff: HandoffRef;
  onCancel: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
}

/**
 * The controls of a running recording. Dark in both themes, like the floating pill, whose
 * parts it shares: state, level, time and round buttons with stop as the solid one.
 */
export function RecordDock({
  phase,
  duration,
  subscribeToLevel,
  handoff,
  onCancel,
  onPause,
  onResume,
  onStop,
}: Readonly<RecordDockProps>) {
  const { groupRef, controlRef } = useHandoff<HTMLDivElement>(handoff);
  const isPaused = phase === "paused";

  return (
    <div ref={groupRef} data-record-dock className="relative h-[52px] w-[352px] shrink-0">
      {/* Fades in on its own, so the stop button is solid on its way here */}
      <span
        aria-hidden="true"
        className="absolute inset-0 animate-enter rounded-full shadow-overlay"
      >
        <span className="dark block size-full rounded-full border border-line-strong bg-raised" />
      </span>

      <div className="dark relative flex size-full items-center px-2 text-ink">
        {phase === "transcribing" ? (
          <>
            <span aria-hidden="true" className="flex size-9 items-center justify-center">
              <Loader2 size={16} className="animate-spin text-ink-2" />
            </span>
            <span aria-hidden="true" className="flex-1 pl-1 text-body font-medium">
              Transcribing
            </span>
          </>
        ) : (
          <>
            <IconButton
              label="Cancel recording"
              icon={<X size={16} />}
              onClick={onCancel}
              className="size-9 animate-enter rounded-full text-ink-2"
            />
            <span aria-hidden="true" className="mr-3 ml-2 flex size-3 items-center justify-center">
              {isPaused ? (
                <Pause size={12} fill="currentColor" strokeWidth={0} className="text-ink-2" />
              ) : (
                <span className="size-2.5 rounded-full bg-danger-ink" />
              )}
            </span>
            <LevelMeter subscribe={subscribeToLevel} paused={isPaused} />
          </>
        )}

        <p
          role="timer"
          aria-label="Recording length"
          className={cn(
            "ml-auto min-w-12 pr-2.5 text-right text-[15px] font-medium tabular-nums",
            phase !== "recording" && "text-ink-2"
          )}
        >
          {formatShortDuration(duration)}
        </p>

        {phase !== "transcribing" && (
          <>
            <IconButton
              label={isPaused ? "Resume recording" : "Pause recording"}
              icon={
                isPaused ? (
                  <Play size={15} fill="currentColor" strokeWidth={0} />
                ) : (
                  <Pause size={15} fill="currentColor" strokeWidth={0} />
                )
              }
              onClick={isPaused ? onResume : onPause}
              className={cn(
                "mr-1.5 size-9 animate-enter rounded-full",
                isPaused ? "bg-pressed text-ink" : "text-ink-2"
              )}
            />
            <button
              ref={controlRef}
              type="button"
              aria-label="Stop recording"
              aria-keyshortcuts="Space"
              title="Stop and transcribe (Space)"
              onClick={onStop}
              className="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-ink text-canvas hover:bg-white active:opacity-80"
            >
              <Square size={12} fill="currentColor" strokeWidth={0} />
              {/* The start button it turns out of */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex animate-dissolve items-center justify-center rounded-full bg-accent text-on-accent"
              >
                <Mic size={14} />
              </span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
