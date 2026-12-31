import { ChevronDown, ChevronUp } from "lucide-react";
import type { MoveDirection } from "../../lib/reorder";

interface MoveButtonsProps {
  name: string;
  index: number;
  count: number;
  onMove: (direction: MoveDirection) => void;
}

/** Moves a row of a list up or down. */
export function MoveButtons({ name, index, count, onMove }: Readonly<MoveButtonsProps>) {
  return (
    <div className="flex shrink-0 flex-col">
      {([-1, 1] as const).map((direction) => (
        <button
          key={direction}
          type="button"
          data-move={direction}
          onClick={() => onMove(direction)}
          disabled={direction === -1 ? index === 0 : index === count - 1}
          aria-label={`Move ${name} ${direction === -1 ? "up" : "down"}`}
          className="flex h-4 w-6 items-center justify-center rounded-[4px] text-ink-3 transition-colors hover:bg-hover hover:text-ink active:bg-pressed disabled:opacity-30"
        >
          {direction === -1 ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
      ))}
    </div>
  );
}
