/** Shared enter/exit for anything that floats above the page. */
export const overlayMotion = {
  initial: { opacity: 0, y: 4, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: 4, scale: 0.98 },
  transition: { duration: 0.16, ease: [0.2, 0.8, 0.2, 1] },
} as const;
