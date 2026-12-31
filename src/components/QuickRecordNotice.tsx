import { AnimatePresence, motion } from "framer-motion";
import { CircleAlert, ClipboardCheck, X } from "lucide-react";
import type { QuickRecordNotice as Notice } from "../hooks/useQuickRecord";
import { IconButton } from "./ui/Button";
import { overlayMotion } from "./ui/overlay";

interface QuickRecordNoticeProps {
  notice: Notice | null;
  onDismiss: () => void;
}

/**
 * Keeps the reason a quick record went wrong readable after the floating window
 * has dismissed it. Never takes focus: the user may be typing elsewhere in Swor.
 */
export function QuickRecordNotice({ notice, onDismiss }: Readonly<QuickRecordNoticeProps>) {
  const isError = notice?.kind === "error";

  return (
    <AnimatePresence>
      {notice && (
        <motion.div
          {...overlayMotion}
          role={isError ? "alert" : "status"}
          className="fixed right-4 bottom-[72px] z-[150] flex w-[340px] max-w-[calc(100vw-2rem)] md:max-lg:w-[232px] items-start gap-2.5 rounded-card border border-line bg-raised p-3 shadow-overlay md:bottom-4 md:[body:has([data-record-dock])_&]:bottom-[84px] dark:border-line-strong"
        >
          {isError ? (
            <CircleAlert size={15} className="mt-0.5 shrink-0 text-danger-ink" aria-hidden="true" />
          ) : (
            <ClipboardCheck
              size={15}
              className="mt-0.5 shrink-0 text-accent-ink"
              aria-hidden="true"
            />
          )}
          <p className="max-h-40 min-w-0 flex-1 select-text overflow-y-auto whitespace-pre-line break-words text-body text-ink">
            {notice.message}
          </p>
          <IconButton
            size="sm"
            label="Dismiss"
            icon={<X size={14} />}
            onClick={onDismiss}
            className="-m-0.5"
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
