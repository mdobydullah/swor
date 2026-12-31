import { moveFocus } from "../../lib/moveFocus";
import { cn } from "../../lib/utils";

interface SegmentedControlProps<T extends string> {
  label: string;
  options: readonly { value: T; label: string; disabled?: boolean }[];
  value: T;
  onChange: (value: T) => void;
}

/** One choice out of a few. Arrow keys move the choice, as in a native radio group. */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
}: Readonly<SegmentedControlProps<T>>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex rounded-control bg-pressed p-0.5"
      onKeyDown={(e) => {
        const next = moveFocus(e, "[role=radio]:not(:disabled)", "both");
        next?.click();
      }}
    >
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            // biome-ignore lint/a11y/useSemanticElements: a focused <input> would become quick record's paste target
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              "h-control-sm rounded-[5px] px-3 text-label font-medium transition-colors disabled:pointer-events-none disabled:opacity-45",
              checked
                ? "bg-raised text-ink shadow-control dark:bg-line-strong"
                : "text-ink-2 hover:text-ink"
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
