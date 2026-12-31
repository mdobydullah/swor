import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useRecordingStore } from "../stores/recordingStore";
import { TONE_OPTIONS } from "../types/tone";

export function ToneSelector() {
  const toneMode = useRecordingStore((s) => s.toneMode);
  const setToneMode = useRecordingStore((s) => s.setToneMode);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const selectedLabel = TONE_OPTIONS.find((t) => t.value === toneMode)?.label ?? "Casual";

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      {/* Trigger */}
      <motion.button
        type="button"
        onClick={() => setOpen((v) => !v)}
        whileTap={{ scale: 0.97 }}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[12px] font-medium text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-zinc-500 transition-colors duration-[120ms] select-none"
      >
        <span className="text-zinc-400 dark:text-zinc-500 text-[11px]">Tone</span>
        <span className="text-[#6366f1] font-semibold">{selectedLabel}</span>
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: 0.15 }}
          className="flex items-center"
        >
          <ChevronDown size={13} className="text-zinc-400 dark:text-zinc-500" />
        </motion.span>
      </motion.button>

      {/* Dropdown panel */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.15, ease: "easeOut" }}
            className="absolute bottom-[calc(100%+8px)] left-1/2 -translate-x-1/2 z-50 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl shadow-lg p-2 w-52"
          >
            <div className="grid grid-cols-2 gap-1">
              {TONE_OPTIONS.map(({ value, label }) => {
                const active = toneMode === value;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setToneMode(value);
                      setOpen(false);
                    }}
                    className={[
                      "flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-left transition-colors duration-[100ms]",
                      active
                        ? "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
                        : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800",
                    ].join(" ")}
                  >
                    {label}
                    {active && <Check size={11} className="shrink-0" />}
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
