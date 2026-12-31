import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useRecordingStore } from "../stores/recordingStore";
import { useSettingsModalStore } from "../stores/settingsModalStore";
import { useSettingsStore } from "../stores/settingsStore";

export function ActionSelector() {
  const selectedActionIds = useRecordingStore((s) => s.selectedActionIds);
  const setSelectedActionIds = useRecordingStore((s) => s.setSelectedActionIds);
  const aiActions = useSettingsStore((s) => s.aiActions);
  const openSettings = useSettingsModalStore((s) => s.setOpen);

  const enabledActions = aiActions.filter((a) => a.enabled);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Filter to only valid enabled action IDs, preserving order
  const validSelectedIds = selectedActionIds.filter((id) =>
    enabledActions.some((a) => a.id === id)
  );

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

  function toggle(id: string) {
    if (validSelectedIds.includes(id)) {
      setSelectedActionIds(validSelectedIds.filter((x) => x !== id));
    } else {
      setSelectedActionIds([...validSelectedIds, id]);
    }
  }

  const count = validSelectedIds.length;
  const countLabel = count > 0 ? String(count) : "Off";

  return (
    <div ref={ref} className="relative">
      {/* Trigger */}
      <motion.button
        type="button"
        onClick={() => setOpen((v) => !v)}
        whileTap={{ scale: 0.97 }}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[12px] font-medium text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-zinc-500 transition-colors duration-[120ms] select-none"
      >
        <Zap size={11} className="text-zinc-400 dark:text-zinc-500" />
        <span className="text-zinc-400 dark:text-zinc-500 text-[11px]">Actions</span>
        <span
          className={`font-semibold ${count > 0 ? "text-[#6366f1]" : "text-zinc-400 dark:text-zinc-500"}`}
        >
          {countLabel}
        </span>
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
            {enabledActions.length === 0 ? (
              <div className="px-2 py-3 text-center space-y-2">
                <p className="text-[11px] text-zinc-400 dark:text-zinc-500">No actions enabled</p>
                <button
                  type="button"
                  onClick={() => {
                    openSettings(true, "actions");
                    setOpen(false);
                  }}
                  className="text-[11px] text-indigo-500 hover:text-indigo-400 transition-colors"
                >
                  Open Settings → Actions
                </button>
              </div>
            ) : (
              <div className="space-y-0.5">
                <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-400 dark:text-zinc-500">
                  Run in order
                </p>
                {enabledActions.map((action) => {
                  const orderIdx = validSelectedIds.indexOf(action.id);
                  const isSelected = orderIdx !== -1;
                  return (
                    <button
                      key={action.id}
                      type="button"
                      onClick={() => toggle(action.id)}
                      className={[
                        "w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[12px] font-medium text-left transition-colors duration-[100ms]",
                        isSelected
                          ? "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
                          : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800",
                      ].join(" ")}
                    >
                      {/* Order badge */}
                      <span
                        className={`shrink-0 w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center ${
                          isSelected
                            ? "bg-indigo-500 text-white"
                            : "bg-zinc-200 dark:bg-zinc-700 text-zinc-400 dark:text-zinc-500"
                        }`}
                      >
                        {isSelected ? orderIdx + 1 : ""}
                      </span>
                      <span className="flex-1 truncate">{action.title}</span>
                      {isSelected && <Check size={11} className="shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
