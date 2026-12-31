import { AnimatePresence, motion } from "framer-motion";
import { createPortal } from "react-dom";
import { overlayMotion } from "./ui/overlay";

export function Toast({ message, show }: Readonly<{ message: string; show: boolean }>) {
  return createPortal(
    <output className="pointer-events-none fixed right-4 bottom-16 z-[150] md:bottom-4">
      <AnimatePresence>
        {show && (
          <motion.div
            key="toast"
            {...overlayMotion}
            className="whitespace-nowrap rounded-card border border-line bg-raised px-3 py-2 text-body text-ink shadow-overlay dark:border-line-strong"
          >
            {message}
          </motion.div>
        )}
      </AnimatePresence>
    </output>,
    document.body
  );
}
