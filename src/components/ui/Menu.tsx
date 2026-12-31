import { AnimatePresence, motion } from "framer-motion";
import { Check } from "lucide-react";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { moveFocus } from "../../lib/moveFocus";
import { cn } from "../../lib/utils";
import { overlayMotion } from "./overlay";

const ITEM = "[data-menu-item]:not(:disabled)";
const GAP = 6;
const MARGIN = 8;

/** The control the menu belongs to or a point for context menus. */
export type MenuAnchor = HTMLElement | { x: number; y: number } | null;

interface MenuProps {
  open: boolean;
  onClose: () => void;
  anchor: MenuAnchor;
  label: string;
  /** Which edge of the anchor to line up with. */
  align?: "start" | "end";
  className?: string;
  children: ReactNode;
}

/** A floating list of choices or commands. Rendered above everything, so nothing clips it. */
export function Menu({ open, ...props }: Readonly<MenuProps>) {
  return createPortal(
    <AnimatePresence>{open && <MenuPanel key="menu" {...props} />}</AnimatePresence>,
    document.body
  );
}

function place(anchor: MenuAnchor, panel: HTMLElement, align: "start" | "end") {
  const rect =
    anchor instanceof HTMLElement
      ? anchor.getBoundingClientRect()
      : new DOMRect(anchor?.x ?? 0, anchor?.y ?? 0, 0, 0);
  const gap = anchor instanceof HTMLElement ? GAP : 0;
  // offsetWidth/Height ignore the enter animation's scale
  const { offsetWidth: width, offsetHeight: height } = panel;

  const wantedLeft = align === "end" ? rect.right - width : rect.left;
  const left = Math.max(MARGIN, Math.min(wantedLeft, window.innerWidth - width - MARGIN));
  const below = rect.bottom + gap;
  const above = rect.top - gap - height;
  const fitsBelow = below + height <= window.innerHeight - MARGIN;
  const top = fitsBelow || above < MARGIN ? below : above;
  return { left, top: Math.max(MARGIN, Math.min(top, window.innerHeight - height - MARGIN)) };
}

function MenuPanel({
  onClose,
  anchor,
  label,
  align = "start",
  className,
  children,
}: Readonly<Omit<MenuProps, "open">>) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Content can change while open (e.g. picking a folder to move to), so measure every time
  // biome-ignore lint/correctness/useExhaustiveDependencies: children stand for the panel's size
  useLayoutEffect(() => {
    if (!ref.current) return;
    const next = place(anchor, ref.current, align);
    setPosition((prev) => (prev.left === next.left && prev.top === next.top ? prev : next));
  }, [anchor, align, children]);

  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    const previous = document.activeElement;
    const target =
      panel.querySelector<HTMLElement>(`${ITEM}[aria-checked=true]`) ??
      panel.querySelector<HTMLElement>(ITEM) ??
      panel;
    target.focus({ preventScroll: true });
    return () => {
      const active = document.activeElement;
      if (active !== document.body && !panel.contains(active)) return;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  useEffect(() => {
    const close = () => onCloseRef.current();
    function onPointerDown(e: PointerEvent) {
      const target = e.target as Node;
      if (ref.current?.contains(target)) return;
      // The trigger closes the menu itself
      if (anchor instanceof HTMLElement && anchor.contains(target)) return;
      close();
    }
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", close);
    };
  }, [anchor]);

  return (
    <motion.div
      ref={ref}
      {...overlayMotion}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      style={position}
      className={cn(
        "fixed z-[210] max-h-[min(320px,calc(100vh-16px))] min-w-[168px] max-w-[280px] overflow-y-auto rounded-card border border-line bg-raised p-1 shadow-overlay outline-none dark:border-line-strong",
        className
      )}
      onKeyDown={(e) => {
        if (e.key === "Escape" || e.key === "Tab") {
          e.preventDefault();
          e.stopPropagation();
          onClose();
          return;
        }
        moveFocus(e, ITEM, "vertical");
      }}
    >
      {children}
    </motion.div>
  );
}

/** Explains the choices above or below it. */
export function MenuNote({
  warning = false,
  children,
}: Readonly<{ warning?: boolean; children: ReactNode }>) {
  return (
    <p
      className={cn(
        "max-w-[240px] px-2 py-1.5 text-label [overflow-wrap:anywhere]",
        warning ? "text-warning-ink" : "text-ink-3"
      )}
    >
      {children}
    </p>
  );
}

/** Stays in view while the choices above it scroll. */
export function MenuFooter({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="sticky -bottom-1 -mx-1 -mb-1 mt-1 border-t border-line bg-raised p-1">
      {children}
    </div>
  );
}

interface MenuItemProps {
  onSelect: () => void;
  icon?: ReactNode;
  /** Secondary text at the end of the row. */
  detail?: ReactNode;
  /** Set for choices; leave out for commands. */
  checked?: boolean;
  /** Several choices can be on at once. */
  multiple?: boolean;
  danger?: boolean;
  /** A second line that explains the choice, such as why it is disabled. */
  note?: string;
  /** Still reachable with the keyboard, so the note can be read. */
  disabled?: boolean;
  children: ReactNode;
}

export function MenuItem({
  onSelect,
  icon,
  detail,
  checked,
  multiple = false,
  danger = false,
  note,
  disabled = false,
  children,
}: Readonly<MenuItemProps>) {
  let role = "menuitem";
  if (checked !== undefined) role = multiple ? "menuitemcheckbox" : "menuitemradio";
  return (
    <button
      type="button"
      data-menu-item
      role={role}
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      tabIndex={-1}
      onClick={disabled ? undefined : onSelect}
      className={cn(
        "flex min-h-7 w-full items-center gap-2 rounded-[6px] px-2 py-1 text-left text-body transition-colors focus-visible:-outline-offset-2",
        danger
          ? "text-danger-ink hover:bg-danger-subtle focus:bg-danger-subtle"
          : "text-ink hover:bg-hover focus:bg-hover active:bg-pressed",
        disabled && "text-ink-3 hover:bg-transparent active:bg-transparent"
      )}
    >
      {icon && <span className={cn("shrink-0", !danger && "text-ink-3")}>{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{children}</span>
        {note && <span className="block text-label text-ink-3">{note}</span>}
      </span>
      {detail && <span className="shrink-0 text-label text-ink-3">{detail}</span>}
      {checked !== undefined && (
        <Check
          size={14}
          aria-hidden="true"
          className={cn("shrink-0 text-accent-ink", !checked && "invisible")}
        />
      )}
    </button>
  );
}
