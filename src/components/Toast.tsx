import { AnimatePresence, motion } from "framer-motion";

export function Toast({ message, show }: Readonly<{ message: string; show: boolean }>) {
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="toast"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.15 }}
          className="fixed top-4 right-4 px-2.5 py-1 rounded-full bg-zinc-900 dark:bg-zinc-100 text-zinc-100 dark:text-zinc-900 text-[11px] font-medium whitespace-nowrap pointer-events-none z-50"
        >
          {message}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
