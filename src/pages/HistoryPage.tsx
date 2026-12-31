import { useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import { Mic, Search, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button, IconButton } from "../components/ui/Button";
import { ConfirmDialog } from "../components/ui/Dialog";
import { EmptyState } from "../components/ui/EmptyState";
import { TextInput } from "../components/ui/Field";
import { PageHeader } from "../components/ui/PageHeader";
import {
  countWords,
  formatDay,
  formatShortDuration,
  formatTime,
  formatWordCount,
} from "../lib/formatters";
import { getSpokenLanguage } from "../lib/historyMarkdown";
import { getToneLabel } from "../lib/tones";
import {
  clearAllTranscripts,
  deleteTranscript,
  getTranscripts,
  searchTranscripts,
} from "../services/storageService";
import { useSettingsStore } from "../stores/settingsStore";
import type { Transcript } from "../types/transcript";

/** How many are on screen at first and with every "Show older". */
const PAGE_SIZE = 100;

/** Transcripts arrive newest first, so each day is one run of neighbours. */
function groupByDay(transcripts: Transcript[]): { day: string; items: Transcript[] }[] {
  const groups: { day: string; items: Transcript[] }[] = [];
  for (const transcript of transcripts) {
    const day = formatDay(transcript.createdAt);
    const last = groups.at(-1);
    if (last?.day === day) last.items.push(transcript);
    else groups.push({ day, items: [transcript] });
  }
  return groups;
}

export function HistoryPage() {
  const navigate = useNavigate();
  const tones = useSettingsStore((s) => s.tones);
  const historyLimit = useSettingsStore((s) => s.historyLimit);

  const [transcripts, setTranscripts] = useState<Transcript[]>([]);
  // Only the first load shows placeholders; later refreshes swap the list in place
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [query, setQuery] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Transcript | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const loadTranscripts = useCallback(async () => {
    const search = query.trim();
    const results = search ? await searchTranscripts(search) : await getTranscripts();
    setTranscripts(results);
    if (!search) setTotal(results.length);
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

  const isFull = historyLimit !== "all" && total >= historyLimit;
  const isEmpty = !loading && transcripts.length === 0;

  return (
    <div className="flex h-full flex-col gap-3 px-6 pt-2">
      <PageHeader
        title="History"
        meta={
          isFull
            ? `Your last ${historyLimit.toLocaleString()} transcripts. Older ones are removed.`
            : "Your past transcripts"
        }
        actions={
          transcripts.length > 0 && (
            <Button variant="danger-ghost" onClick={() => setConfirmClearAll(true)}>
              <Trash2 size={14} />
              Clear all
            </Button>
          )
        }
      />

      {!(isEmpty && !query) && (
        <TextInput
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setVisibleCount(PAGE_SIZE);
          }}
          aria-label="Search transcripts"
          placeholder="Search transcripts"
          icon={<Search size={14} />}
          trailing={
            query && (
              <IconButton
                size="sm"
                label="Clear search"
                icon={<X size={14} />}
                onClick={() => setQuery("")}
              />
            )
          }
        />
      )}

      {loading && (
        <output aria-label="Loading transcripts" className="block animate-skeleton pt-8">
          {["w-[62%]", "w-[48%]", "w-[70%]"].map((width) => (
            <div key={width} className="border-b border-line py-3.5 last:border-0">
              <div className={`h-3 rounded-full bg-pressed ${width}`} />
              <div className="mt-2.5 h-2.5 w-40 rounded-full bg-pressed" />
            </div>
          ))}
        </output>
      )}

      {isEmpty && !query && (
        <EmptyState
          title="No transcripts yet"
          action={
            <Button variant="primary" onClick={() => void navigate({ to: "/" })}>
              <Mic size={14} />
              New recording
            </Button>
          }
        >
          Transcripts you save and shortcut recordings are kept here.
        </EmptyState>
      )}

      {isEmpty && query && (
        <EmptyState
          title="No matches"
          action={<Button onClick={() => setQuery("")}>Clear search</Button>}
        >
          No transcript contains &ldquo;{query}&rdquo;.
        </EmptyState>
      )}

      {transcripts.length > 0 && (
        <div className="-mx-6 min-h-0 flex-1 overflow-y-auto px-6 pb-6">
          {groupByDay(transcripts.slice(0, visibleCount)).map(({ day, items }) => (
            <section key={day}>
              <h2 className="sticky top-0 z-10 bg-canvas pt-3 pb-1.5 text-label font-semibold text-ink-2">
                {day}
              </h2>
              <ul>
                <AnimatePresence initial={false}>
                  {items.map((t) => {
                    const text = t.cleanText || t.rawText;
                    return (
                      <motion.li
                        key={t.id}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.18 }}
                        className="group relative -mx-3 overflow-hidden rounded-control transition-colors hover:bg-hover"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            void navigate({ to: "/transcript/$id", params: { id: t.id } })
                          }
                          className="block w-full rounded-control py-2 pr-12 pl-3 text-left transition-colors focus-visible:-outline-offset-2 active:bg-pressed"
                        >
                          <span
                            dir="auto"
                            className="block truncate text-[14px] leading-[22px] text-ink"
                          >
                            {text}
                          </span>
                          <span className="block text-label tabular-nums text-ink-3">
                            {[
                              formatTime(t.createdAt),
                              formatShortDuration(t.durationSeconds),
                              formatWordCount(countWords(text)),
                              ...getSpokenLanguage(t),
                              getToneLabel(t.toneMode, tones, t.toneName),
                            ].join(" · ")}
                          </span>
                        </button>
                        <IconButton
                          label="Delete transcript"
                          tone="danger"
                          icon={<Trash2 size={14} />}
                          onClick={() => setDeleteTarget(t)}
                          className="absolute top-1/2 right-2 -translate-y-1/2 opacity-60 focus-visible:opacity-100 group-hover:opacity-100"
                        />
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            </section>
          ))}
          {transcripts.length > visibleCount && (
            <Button
              variant="ghost"
              className="mx-auto mt-3 flex"
              onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
            >
              Show older
            </Button>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmClearAll}
        title="Clear all history?"
        confirmLabel="Clear all"
        onConfirm={() => void handleClearAll()}
        onCancel={() => setConfirmClearAll(false)}
      >
        {query.trim()
          ? "This permanently deletes every transcript, not only the ones matching your search. It can't be undone."
          : `This permanently deletes ${
              transcripts.length === 1 ? "1 transcript" : `all ${transcripts.length} transcripts`
            }. It can't be undone.`}
      </ConfirmDialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete transcript?"
        confirmLabel="Delete"
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      >
        This permanently deletes the transcript. It can&apos;t be undone.
      </ConfirmDialog>
    </div>
  );
}
