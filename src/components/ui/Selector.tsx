import { ChevronDown, TriangleAlert } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { Menu } from "./Menu";

/** `line` for the Record screen, where it is all there is around the button; `compact` for toolbars. */
export type SelectorVariant = "line" | "compact";

export const selectorTriggerCls: Record<SelectorVariant, string> = {
  line: "inline-flex h-control min-w-0 max-w-44 items-center gap-1 rounded-control px-2 text-body text-ink-2 transition-colors hover:bg-hover hover:text-ink aria-expanded:bg-pressed aria-expanded:text-ink active:bg-pressed",
  compact:
    "inline-flex h-control min-w-0 items-center gap-1 rounded-control px-2 text-label font-medium text-ink-2 transition-colors hover:bg-hover hover:text-ink aria-expanded:bg-pressed aria-expanded:text-ink active:bg-pressed",
};

interface SelectorProps {
  label: string;
  value: string;
  variant?: SelectorVariant;
  /**
   * Set when the value has no effect yet or a string when something else is wrong with it. The
   * menu says why.
   */
  attention?: boolean | string;
  /** Which edge of the trigger the menu lines up with. */
  align?: "start" | "end";
  children: (close: () => void) => ReactNode;
}

/** A labelled value that opens a menu to change it. */
export function Selector({
  label,
  value,
  variant = "line",
  attention = false,
  align,
  children,
}: Readonly<SelectorProps>) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  const attentionText = attention === true ? "not set up" : attention;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${label}: ${value}${attentionText ? `, ${attentionText}` : ""}`}
        title={label}
        onClick={() => setOpen((v) => !v)}
        className={selectorTriggerCls[variant]}
      >
        <span className="truncate">{value}</span>
        <span className="flex shrink-0 items-center gap-1 text-ink-3">
          {attention && <TriangleAlert size={13} aria-hidden="true" className="text-warning-ink" />}
          <ChevronDown size={14} aria-hidden="true" />
        </span>
      </button>
      <Menu open={open} onClose={close} anchor={triggerRef.current} label={label} align={align}>
        {children(close)}
      </Menu>
    </>
  );
}
