import { useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronRight, Mic, Search, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { formatDateTime, formatShortDuration } from "../lib/formatters";
import {
  clearAllTranscripts,
  deleteTranscript,
  getTranscripts,
  searchTranscripts,
} from "../services/storageService";
import type { Transcript } from "../types/transcript";

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}…`;
}

function wordCount(text: string): number {
  return text
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0).length;
}

export function HistoryPage() {
  const navigate = useNavigate();

  const [transcripts, setTranscripts] = useState<Transcript[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Transcript | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const loadTranscripts = useCallback(async () => {
    setLoading(true);
    const results = query.trim() ? await searchTranscripts(query.trim()) : await getTranscripts();
    setTranscripts(results);
    setLoading(false);
  }, [query]);

  useEffect(() => {
    void loadTranscripts();
  }, [loadTranscripts]);

  // Auto-refresh when a new transcript is saved or the app regains focus
  useEffect(() => {
    const refresh = () => void loadTranscripts();
    window.addEventListener("focus", refresh);
    window.addEventListener("transcript-saved", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("transcript-saved", refresh);
    };
  }, [loadTranscripts]);

  async function handleDelete() {
    if (!deleteTarget) return;
    await deleteTranscript(deleteTarget.id);
    setDeleteTarget(null);
    await loadTranscripts();
  }

  async function handleClearAll() {
    await clearAllTranscripts();
    setConfirmClearAll(false);
    await loadTranscripts();
  }

  return (
    <div className="flex flex-col h-full p-6 gap-4">
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-[16px] font-semibold text-zinc-900 dark:text-white">History</h2>
          <p className="text-zinc-400 text-[11px] mt-0.5">Your past transcripts</p>
        </div>
        {transcripts.length > 0 && (
          <button
            type="button"
            onClick={() => setConfirmClearAll(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium text-zinc-400 dark:text-zinc-500 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors duration-[120ms]"
          >
            <Trash2 size={12} />
            Clear all
          </button>
        )}
      </div>

      {/* Search bar */}
      <div className="relative">
        <Search
          size={13}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 dark:text-zinc-500"
        />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search transcripts…"
          className="w-full h-8 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 pl-8 pr-8 text-[12px] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-colors duration-[120ms]"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
            aria-label="Clear search"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {/* Loading skeletons */}
      {loading && (
        <div className="flex flex-col gap-2">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-[72px] rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 animate-pulse"
            />
          ))}
        </div>
      )}

      {/* Empty state */}
      {!loading && transcripts.length === 0 && !query && (
        <div className="flex flex-col items-center justify-center flex-1 gap-3">
          <div className="w-12 h-12 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center">
            <Mic size={20} className="text-zinc-400 dark:text-zinc-600" />
          </div>
          <p className="text-zinc-500 text-sm">No recordings yet</p>
          <p className="text-zinc-400 dark:text-zinc-600 text-xs text-center max-w-[220px]">
            Tap the mic to start recording and your transcripts will appear here
          </p>
        </div>
      )}

      {/* No search results */}
      {!loading && transcripts.length === 0 && query && (
        <div className="flex flex-col items-center justify-center flex-1 gap-2">
          <p className="text-zinc-500 text-sm">No results for &ldquo;{query}&rdquo;</p>
        </div>
      )}

      {/* Transcript list */}
      {!loading && transcripts.length > 0 && (
        <div className="flex flex-col gap-2 overflow-y-auto flex-1">
          <AnimatePresence initial={false}>
            {transcripts.map((t, idx) => (
              <motion.div
                key={t.id}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 16, height: 0, marginBottom: 0 }}
                transition={{ duration: 0.2, delay: idx * 0.05, ease: "easeOut" }}
                className="flex items-center rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors duration-[120ms] group overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => void navigate({ to: "/transcript/$id", params: { id: t.id } })}
                  className="flex-1 min-w-0 flex items-center gap-3 px-3 py-[10px] text-left"
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-medium text-zinc-900 dark:text-zinc-100 truncate">
                      {truncate(t.cleanText || t.rawText, 60)}
                    </p>
                    <div className="flex items-center gap-2 mt-1 text-[11px] text-zinc-400 dark:text-zinc-500">
                      <span>{formatDateTime(t.createdAt)}</span>
                      <span>·</span>
                      <span>{formatShortDuration(t.durationSeconds)}</span>
                      <span>·</span>
                      <span>{wordCount(t.cleanText || t.rawText)} words</span>
                      <span className="inline-flex px-1.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 text-[10px] font-medium">
                        {t.toneMode}
                      </span>
                    </div>
                  </div>
                  <ChevronRight
                    size={16}
                    className="text-zinc-300 dark:text-zinc-700 group-hover:text-zinc-400 shrink-0"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(t)}
                  className="shrink-0 px-3 py-[10px] text-zinc-300 dark:text-zinc-700 hover:text-red-500 dark:hover:text-red-500 transition-colors duration-[120ms]"
                  aria-label="Delete transcript"
                >
                  <Trash2 size={14} />
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* Clear all confirmation dialog */}
      <AnimatePresence>
        {confirmClearAll && (
          <motion.div
            key="clear-all-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
              className="bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 p-6 max-w-sm mx-4 shadow-xl"
            >
              <h3 className="text-base font-semibold text-zinc-900 dark:text-white">
                Clear all history?
              </h3>
              <p className="text-sm text-zinc-500 mt-2">
                This will permanently delete all {transcripts.length} transcript
                {transcripts.length === 1 ? "" : "s"}. This action cannot be undone.
              </p>
              <div className="flex justify-end gap-2 mt-4">
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="px-3 py-1.5 rounded-md text-sm font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleClearAll()}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium text-white bg-red-600 hover:bg-red-700 transition-colors"
                >
                  <Trash2 size={14} />
                  Clear all
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete confirmation dialog */}
      <AnimatePresence>
        {deleteTarget && (
          <motion.div
            key="delete-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
              className="bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 p-6 max-w-sm mx-4 shadow-xl"
            >
              <h3 className="text-base font-semibold text-zinc-900 dark:text-white">
                Delete transcript?
              </h3>
              <p className="text-sm text-zinc-500 mt-2">
                This will permanently delete this transcript. This action cannot be undone.
              </p>
              <div className="flex justify-end gap-2 mt-4">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="px-3 py-1.5 rounded-md text-sm font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium text-white bg-red-600 hover:bg-red-700 transition-colors"
                >
                  <Trash2 size={14} />
                  Delete
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
