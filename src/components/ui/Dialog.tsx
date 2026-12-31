import { AnimatePresence, motion } from "framer-motion";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { cn } from "../../lib/utils";
import { Button } from "./Button";
import { overlayMotion } from "./overlay";

const FOCUSABLE =
  "a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)";

/** Open dialogs, topmost last. Only the topmost reacts to the keyboard. */
const openDialogs: HTMLElement[] = [];

interface DialogProps {
  open: boolean;
  onClose: () => void;
  /** Accessible name, for dialogs without a visible heading of their own. */
  label?: string;
  labelledBy?: string;
  className?: string;
  children: ReactNode;
}

export function Dialog({ open, ...props }: Readonly<DialogProps>) {
  return createPortal(
    <AnimatePresence>{open && <DialogPanel key="dialog" {...props} />}</AnimatePresence>,
    document.body
  );
}

function DialogPanel({
  onClose,
  label,
  labelledBy,
  className,
  children,
}: Readonly<Omit<DialogProps, "open">>) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const previous = document.activeElement;
    openDialogs.push(panel);
    (panel.querySelector<HTMLElement>("[data-autofocus]") ?? panel).focus();

    function onKeyDown(e: KeyboardEvent) {
      if (!panel || openDialogs.at(-1) !== panel) return;
      if (e.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => el.tabIndex >= 0 && el.offsetParent !== null
      );
      const first = items[0];
      const last = items.at(-1);
      if (!first || !last) return;
      const active = document.activeElement;
      const outside = !panel.contains(active) || active === panel;
      if (e.shiftKey ? outside || active === first : !panel.contains(active) || active === last) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      openDialogs.splice(openDialogs.indexOf(panel), 1);
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center">
      <motion.div
        aria-hidden="true"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={overlayMotion.transition}
        className="absolute inset-0 bg-scrim"
        onClick={onClose}
      />
      <motion.div
        ref={panelRef}
        {...overlayMotion}
        // biome-ignore lint/a11y/useSemanticElements: <dialog> cannot animate out and its top layer would cover menus
        role="dialog"
        aria-modal="true"
        aria-label={label}
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className={cn(
          "relative overflow-hidden rounded-modal border border-line bg-canvas shadow-modal outline-none dark:border-line-strong",
          className
        )}
      >
        {children}
      </motion.div>
    </div>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Asks before something that can't be undone. */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  onConfirm,
  onCancel,
}: Readonly<ConfirmDialogProps>) {
  const titleId = useId();
  return (
    <Dialog open={open} onClose={onCancel} labelledBy={titleId} className="mx-4 w-[360px] p-5">
      <h2 id={titleId} className="text-[15px] font-semibold leading-snug text-ink">
        {title}
      </h2>
      <p className="mt-1 text-body text-ink-2 [overflow-wrap:anywhere]">{children}</p>
      <div className="mt-5 flex justify-end gap-2">
        <Button data-autofocus onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="danger" onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}
