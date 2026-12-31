import { ChevronDown, TriangleAlert } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { Menu } from "./Menu";

/** `cell` spells out label and value for the Record screen; `compact` shows the value only. */
export type SelectorVariant = "cell" | "compact";

export const selectorTriggerCls: Record<SelectorVariant, string> = {
  cell: "flex h-12 w-full min-w-0 items-center gap-1 px-2.5 text-left transition-colors hover:bg-hover aria-expanded:bg-hover active:bg-pressed focus-visible:-outline-offset-2",
  compact:
    "inline-flex h-control min-w-0 items-center gap-1 rounded-control px-2 text-label font-medium text-ink-2 transition-colors hover:bg-hover hover:text-ink aria-expanded:bg-pressed aria-expanded:text-ink active:bg-pressed",
};

export function SelectorCell({
  label,
  value,
  icon,
}: Readonly<{ label: string; value: string; icon: ReactNode }>) {
  return (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-caption text-ink-3">{label}</span>
        <span className="block truncate text-body font-medium text-ink">{value}</span>
      </span>
      <span className="shrink-0 text-ink-3">{icon}</span>
    </>
  );
}

interface SelectorProps {
  label: string;
  value: string;
  variant?: SelectorVariant;
  /** Set when the value has no effect yet. The menu says why. */
  attention?: boolean;
  /** Which edge of the trigger the menu lines up with. */
  align?: "start" | "end";
  children: (close: () => void) => ReactNode;
}

/** A labelled value that opens a menu to change it. */
export function Selector({
  label,
  value,
  variant = "cell",
  attention = false,
  align,
  children,
}: Readonly<SelectorProps>) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  const icon = (
    <span className="flex items-center gap-1">
      {attention && <TriangleAlert size={13} aria-hidden="true" className="text-warning-ink" />}
      <ChevronDown size={14} aria-hidden="true" />
    </span>
  );

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${label}: ${value}${attention ? ", not set up" : ""}`}
        title={variant === "compact" ? label : undefined}
        onClick={() => setOpen((v) => !v)}
        className={selectorTriggerCls[variant]}
      >
        {variant === "cell" ? (
          <SelectorCell label={label} value={value} icon={icon} />
        ) : (
          <>
            <span className="truncate">{value}</span>
            <span className="shrink-0 text-ink-3">{icon}</span>
          </>
        )}
      </button>
      <Menu open={open} onClose={close} anchor={triggerRef.current} label={label} align={align}>
        {children(close)}
      </Menu>
    </>
  );
}
