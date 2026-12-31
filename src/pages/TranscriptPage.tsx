import { useNavigate, useParams } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, Copy, Loader2, Mic, Save, Settings } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { OPENAI_API_URL } from "../lib/constants";
import { formatDuration } from "../lib/formatters";
import { getLanguage } from "../lib/languages";
import { cleanText } from "../services/llmService";
import { getTranscriptById, saveTranscript } from "../services/storageService";
import { useRecordingStore } from "../stores/recordingStore";
import { useSettingsModalStore } from "../stores/settingsModalStore";
import { useSettingsStore } from "../stores/settingsStore";
import { useTranscriptStore } from "../stores/transcriptStore";
import type { TranscriptSession } from "../stores/transcriptStore";
import { TONE_OPTIONS } from "../types/tone";
import type { ToneMode } from "../types/tone";
import type { Transcript } from "../types/transcript";

async function runActionsInSequence(
  text: string,
  tone: ToneMode,
  lang: string,
  actions: { prompt: string }[],
  apiKey: string,
  model: string,
  baseUrl: string | undefined
): Promise<string> {
  let result = text;
  for (const action of actions) {
    result = await cleanText(result, tone, lang, apiKey, model, baseUrl, action.prompt);
  }
  return result;
}

function resolveIntelligenceConfig(
  provider: string,
  openaiKey: string,
  groqKey: string,
  customEndpoint: string,
  customKey: string,
  customModel: string,
  intelligenceModel: string
): { apiKey: string; model: string; baseUrl: string | undefined } {
  if (provider === "openai") {
    return { apiKey: openaiKey, model: intelligenceModel, baseUrl: OPENAI_API_URL };
  }
  if (provider === "custom") {
    return {
      apiKey: customKey,
      model: customModel || intelligenceModel,
      baseUrl: customEndpoint || undefined,
    };
  }
  return { apiKey: groqKey, model: intelligenceModel, baseUrl: undefined };
}

export function TranscriptPage() {
  const { id } = useParams({ strict: false });
  const navigate = useNavigate();
  const openSettings = useSettingsModalStore((s) => s.setOpen);

  const getSession = useTranscriptStore((s) => s.getSession);
  const setCleanText = useTranscriptStore((s) => s.setCleanText);
  const setSessionToneMode = useTranscriptStore((s) => s.setToneMode);
  const storeSession = id ? getSession(id) : undefined;

  const aiActions = useSettingsStore((s) => s.aiActions);
  const selectedActionIds = useRecordingStore((s) => s.selectedActionIds);
  const actionsToRun = selectedActionIds
    .map((id) => aiActions.find((a) => a.id === id))
    .filter((a): a is NonNullable<typeof a> => !!a && a.enabled);
  const cleanupEnabled = actionsToRun.length > 0;
  const intelligenceProvider = useSettingsStore((s) => s.intelligenceProvider);
  const intelligenceModel = useSettingsStore((s) => s.intelligenceModel);
  const openaiApiKey = useSettingsStore((s) => s.openaiApiKey);
  const groqApiKey = useSettingsStore((s) => s.groqApiKey);
  const customIntelligenceEndpoint = useSettingsStore((s) => s.customIntelligenceEndpoint);
  const customIntelligenceApiKey = useSettingsStore((s) => s.customIntelligenceApiKey);
  const customIntelligenceModel = useSettingsStore((s) => s.customIntelligenceModel);
  const {
    apiKey: activeApiKey,
    model: activeModel,
    baseUrl: activeBaseUrl,
  } = resolveIntelligenceConfig(
    intelligenceProvider,
    openaiApiKey,
    groqApiKey,
    customIntelligenceEndpoint,
    customIntelligenceApiKey,
    customIntelligenceModel,
    intelligenceModel
  );

  const hasConfig =
    intelligenceProvider === "custom" ? !!customIntelligenceEndpoint : !!activeApiKey;

  const [historySession, setHistorySession] = useState<TranscriptSession | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [isCleaningUp, setIsCleaningUp] = useState(false);
  const [cleanupError, setCleanupError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [isReprocessing, setIsReprocessing] = useState(false);

  const cleanupCalledRef = useRef(false);

  // Load from history storage if not in in-memory store
  useEffect(() => {
    if (storeSession || !id || loadingHistory || historySession) return;
    setLoadingHistory(true);
    getTranscriptById(id)
      .then((t) => {
        if (t) {
          setHistorySession({
            id: t.id,
            createdAt: t.createdAt,
            durationSeconds: t.durationSeconds,
            language: t.language,
            toneMode: t.toneMode,
            rawText: t.rawText,
            cleanText: t.cleanText,
          });
        }
      })
      .finally(() => setLoadingHistory(false));
  }, [id, storeSession, loadingHistory, historySession]);

  const session = storeSession ?? historySession ?? undefined;
  const isFromHistory = !storeSession && !!historySession;
  const alreadyCleaned =
    isFromHistory && !!session?.cleanText && session.cleanText !== session.rawText;

  useEffect(() => {
    if (!session?.rawText || session.cleanText) return;
    if (!cleanupEnabled) return;
    if (!hasConfig || cleanupCalledRef.current) return;
    if (alreadyCleaned) return;

    cleanupCalledRef.current = true;
    setIsCleaningUp(true);
    setCleanupError(null);

    runActionsInSequence(
      session.rawText,
      session.toneMode,
      session.language,
      actionsToRun,
      activeApiKey,
      activeModel,
      activeBaseUrl
    )
      .then((cleaned) => {
        setCleanText(session.id, cleaned);
      })
      .catch((err: unknown) => {
        setCleanupError(err instanceof Error ? err.message : "Cleanup failed. Check your API key.");
      })
      .finally(() => {
        setIsCleaningUp(false);
      });
  }, [
    session?.id,
    session?.rawText,
    session?.cleanText,
    session?.toneMode,
    session?.language,
    cleanupEnabled,
    hasConfig,
    activeApiKey,
    activeModel,
    activeBaseUrl,
    actionsToRun,
    setCleanText,
  ]);

  async function handleReprocess(newTone: ToneMode) {
    if (!session || !cleanupEnabled || !hasConfig || isReprocessing) return;
    if (newTone === session.toneMode) return;

    setSessionToneMode(session.id, newTone);
    setIsReprocessing(true);
    setCleanupError(null);

    try {
      const cleaned = await runActionsInSequence(
        session.rawText,
        newTone,
        session.language,
        actionsToRun,
        activeApiKey,
        activeModel,
        activeBaseUrl
      );
      setCleanText(session.id, cleaned);
    } catch (err: unknown) {
      setCleanupError(
        err instanceof Error ? err.message : "Re-processing failed. Check your API key."
      );
    } finally {
      setIsReprocessing(false);
    }
  }

  async function handleCopy() {
    const text = session?.cleanText || session?.rawText || "";
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleSave() {
    if (!session) return;
    const text = session.cleanText || session.rawText || "";
    const wc = text
      .trim()
      .split(/\s+/)
      .filter((w) => w.length > 0).length;

    const transcript: Transcript = {
      ...session,
      wordCount: wc,
      plan: "free",
    };
    await saveTranscript(transcript);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  if (loadingHistory) {
    return (
      <div className="flex flex-col h-full items-center justify-center p-6">
        <Loader2 size={20} className="animate-spin text-zinc-400" />
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex flex-col h-full items-center justify-center p-6">
        <p className="text-zinc-400 text-sm">No transcript found.</p>
      </div>
    );
  }

  const isRtl = getLanguage(session.language)?.rtl ?? false;
  const rtlDir = isRtl ? ("rtl" as const) : undefined;
  const rtlClass = isRtl ? " text-right" : "";

  const displayText = session.cleanText || session.rawText || "";
  const wordCount = displayText
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0).length;

  const chipContainer = { hidden: {}, show: { transition: { staggerChildren: 0.05 } } };
  const chipItem = {
    hidden: { opacity: 0, y: 8 },
    show: { opacity: 1, y: 0, transition: { duration: 0.2 } },
  };

  return (
    <div className="flex flex-col h-full p-6 gap-4 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
      >
        <h2 className="text-[16px] font-semibold text-zinc-900 dark:text-white">Transcript</h2>
        <p className="text-zinc-400 text-[10px] mt-0.5">
          {new Date(session.createdAt).toLocaleString()} · {formatDuration(session.durationSeconds)}{" "}
          · {session.toneMode}
        </p>
      </motion.div>

      {/* Raw transcript */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: 0.1 }}
        className="rounded-md border border-zinc-200 dark:border-zinc-800 p-3"
      >
        <p className="text-[9px] font-medium text-zinc-500 uppercase tracking-wide mb-1.5">Raw</p>
        <p
          dir={rtlDir}
          className={`text-zinc-600 dark:text-zinc-400 text-[13px] leading-[1.4]${rtlClass}`}
        >
          {session.rawText || "No speech was captured."}
        </p>
      </motion.div>

      {/* Tone re-process bar */}
      {cleanupEnabled && hasConfig && session.rawText && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.15 }}
          className="rounded-md border border-zinc-200 dark:border-zinc-800 p-3"
        >
          <p className="text-[11px] text-zinc-500 mb-2">Re-process as:</p>
          <motion.div
            variants={chipContainer}
            initial="hidden"
            animate="show"
            className="flex flex-wrap gap-1.5"
          >
            {TONE_OPTIONS.map(({ value, label }) => (
              <motion.button
                key={value}
                variants={chipItem}
                type="button"
                disabled={isReprocessing || isCleaningUp}
                onClick={() => void handleReprocess(value)}
                className={[
                  "px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap border transition-colors duration-[120ms] select-none",
                  "disabled:opacity-50 disabled:cursor-not-allowed",
                  session.toneMode === value
                    ? "bg-[#6366f1] text-white border-[#6366f1]"
                    : "bg-transparent text-zinc-500 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700 hover:text-zinc-700 dark:hover:text-zinc-300 hover:border-zinc-400 dark:hover:border-zinc-500",
                ].join(" ")}
              >
                {label}
              </motion.button>
            ))}
          </motion.div>
        </motion.div>
      )}

      {/* Clean transcript */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: isReprocessing ? 0.4 : 1, y: 0 }}
        transition={{ duration: 0.25, delay: 0.2 }}
        className="rounded-md border border-zinc-300 dark:border-zinc-700 p-3 flex-1 min-h-[120px] relative"
      >
        <p className="text-[9px] font-medium text-indigo-500 uppercase tracking-wide mb-1.5">
          {"Clean "}
          <span className="normal-case text-zinc-400 font-normal">&middot; {session.toneMode}</span>
        </p>

        {/* Cleanup disabled */}
        {!cleanupEnabled && (
          <>
            <p className="text-[10px] text-zinc-400 dark:text-zinc-500 mb-1.5">
              Cleanup disabled — enable in Settings → Intelligence
            </p>
            <p className="text-zinc-900 dark:text-white text-[13px] leading-[1.4]">
              {session.rawText || ""}
            </p>
          </>
        )}

        {/* No config banner */}
        {cleanupEnabled && !hasConfig && (
          <div className="flex items-start gap-3 rounded-lg bg-zinc-100 dark:bg-zinc-900 p-3">
            <AlertCircle size={16} className="text-amber-500 mt-0.5 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm text-zinc-700 dark:text-zinc-300">
                Configure an AI provider in Settings to enable cleanup
              </p>
              <button
                type="button"
                onClick={() => openSettings(true, "intelligence")}
                className="mt-2 inline-flex items-center gap-1 text-sm text-indigo-500 hover:text-indigo-400 font-medium"
              >
                <Settings size={13} />
                Go to Settings →
              </button>
            </div>
          </div>
        )}

        {/* Loading spinner */}
        <AnimatePresence>
          {cleanupEnabled && (isCleaningUp || isReprocessing) && (
            <motion.div
              key="spinner"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex items-center gap-2 text-zinc-400 text-sm"
            >
              <Loader2 size={16} className="animate-spin" />
              {isReprocessing ? "Re-processing tone…" : "Running AI cleanup…"}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Cleanup error */}
        {cleanupEnabled && cleanupError && !isCleaningUp && !isReprocessing && (
          <p className="text-sm text-red-500">{cleanupError}</p>
        )}

        {/* Clean text output — fades in on complete */}
        <AnimatePresence mode="wait">
          {cleanupEnabled && !isCleaningUp && !isReprocessing && !cleanupError && hasConfig && (
            <motion.p
              key={session.cleanText || "raw-fallback"}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.3 }}
              dir={rtlDir}
              className={`text-zinc-900 dark:text-white text-[13px] leading-[1.4]${rtlClass}`}
            >
              {session.cleanText || session.rawText || ""}
            </motion.p>
          )}
        </AnimatePresence>

        {/* Fallback when no config */}
        {cleanupEnabled && !isCleaningUp && !cleanupError && !hasConfig && session.rawText && (
          <p className="text-zinc-500 dark:text-zinc-400 text-[13px] leading-[1.4] mt-2">
            {session.rawText}
          </p>
        )}
      </motion.div>

      {/* Footer: word count */}
      <p className="text-xs text-zinc-400 text-right">
        {wordCount} {wordCount === 1 ? "word" : "words"}
      </p>

      {/* Action buttons — staggered */}
      <div className="flex gap-2 flex-wrap">
        <motion.button
          type="button"
          onClick={() => void handleCopy()}
          animate={copied ? { scale: [1, 1.12, 1] } : { scale: 1 }}
          transition={{ duration: 0.2 }}
          initial={{ opacity: 0, y: 8 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          style={{ originX: 0.5, originY: 0.5 }}
          className="flex items-center gap-1.5 rounded-md border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-[12px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors duration-[120ms]"
        >
          <Copy size={13} />
          {copied ? "Copied!" : "Copy"}
        </motion.button>

        <motion.button
          type="button"
          onClick={() => void handleSave()}
          initial={{ opacity: 0, y: 8 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ delay: 0.05 }}
          className="flex items-center gap-1.5 rounded-md border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-[12px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors duration-[120ms]"
        >
          <Save size={13} />
          {saved ? "Saved!" : "Save"}
        </motion.button>

        <motion.button
          type="button"
          onClick={() => void navigate({ to: "/" })}
          initial={{ opacity: 0, y: 8 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ delay: 0.1 }}
          className="flex items-center gap-1.5 ml-auto rounded-md bg-indigo-600 hover:bg-indigo-700 px-3 py-1.5 text-[12px] font-medium text-white transition-colors duration-[120ms]"
        >
          <Mic size={13} />
          New Recording
        </motion.button>
      </div>
    </div>
  );
}
