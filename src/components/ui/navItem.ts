import { cn } from "../../lib/utils";

/** A row in a navigation sidebar: the app's own and the one in Settings. */
export function navItemCls(active: boolean): string {
  return cn(
    "flex h-control w-full items-center gap-2.5 rounded-control px-2.5 text-left text-body font-medium transition-colors",
    active
      ? "bg-pressed text-ink [&>svg]:text-accent-ink"
      : "text-ink-2 hover:bg-hover hover:text-ink active:bg-pressed [&>svg]:text-ink-3"
  );
}
