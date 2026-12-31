import type { KeyboardEvent } from "react";

const STEPS: Record<"vertical" | "both", Record<string, number>> = {
  vertical: { ArrowUp: -1, ArrowDown: 1 },
  both: { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 },
};

/**
 * Arrow/Home/End navigation between the matching elements inside `event.currentTarget`.
 * Returns the element that received focus or null if the key wasn't for us.
 */
export function moveFocus(
  event: KeyboardEvent<HTMLElement>,
  selector: string,
  axis: "vertical" | "both"
): HTMLElement | null {
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>(selector)];
  if (items.length === 0) return null;

  const current = items.findIndex((item) => item === document.activeElement);
  const step = STEPS[axis][event.key];
  let next: number;
  if (event.key === "Home") next = 0;
  else if (event.key === "End") next = items.length - 1;
  else if (step === undefined) return null;
  else if (current === -1) next = step > 0 ? 0 : items.length - 1;
  else next = (current + step + items.length) % items.length;

  event.preventDefault();
  items[next].focus();
  return items[next];
}
