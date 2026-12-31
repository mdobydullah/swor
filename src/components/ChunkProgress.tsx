import type { ChunkStatus } from "../hooks/useRecording";
import { cn } from "../lib/utils";

const PART_CLS: Record<ChunkStatus["status"], string> = {
  pending: "animate-skeleton bg-track",
  done: "bg-accent",
  error: "bg-danger",
};

/** Recordings are transcribed in parts, cut at pauses. Shows how far along they are. */
export function ChunkProgress({ statuses }: Readonly<{ statuses: ChunkStatus[] }>) {
  const done = statuses.filter((s) => s.status === "done").length;
  const failed = statuses.filter((s) => s.status === "error").length;
  const total = statuses.length;

  return (
    <div className="flex items-center gap-3">
      <div aria-hidden="true" className="flex min-w-0 max-w-40 gap-0.5">
        {statuses.map(({ index, status }) => (
          <span key={index} className={cn("h-1 w-6 min-w-0 rounded-full", PART_CLS[status])} />
        ))}
      </div>
      <p className="shrink-0 text-label tabular-nums text-ink-3">
        {done} of {total} {total === 1 ? "part" : "parts"} transcribed
        {failed > 0 && <span className="font-medium text-danger-ink">, {failed} failed</span>}
      </p>
    </div>
  );
}
