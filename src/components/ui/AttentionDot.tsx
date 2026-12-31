import { cn } from "../../lib/utils";

/** Marks a button that leads to something to fix. Say so in the button's accessible name too. */
export function AttentionDot({ className }: Readonly<{ className?: string }>) {
  return (
    <span
      aria-hidden="true"
      className={cn("size-1.5 shrink-0 rounded-full bg-warning-ink", className)}
    />
  );
}
