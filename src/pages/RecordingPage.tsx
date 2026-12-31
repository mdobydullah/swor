import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, Info, Mic, MicOff, Pause, Play, Settings, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ActionSelector } from "../components/ActionSelector";
import { LanguageSelector } from "../components/LanguageSelector";
import { Toast } from "../components/Toast";
import { ToneSelector } from "../components/ToneSelector";
import { useRecording } from "../hooks/useRecording";
import type { ChunkStatus, STTEngineLabel } from "../hooks/useRecording";
import { formatDuration } from "../lib/formatters";
import { getLanguage } from "../lib/languages";
import { useRecordingStore } from "../stores/recordingStore";
import { useSettingsModalStore } from "../stores/settingsModalStore";
import { useSettingsStore } from "../stores/settingsStore";
import { useTranscriptStore } from "../stores/transcriptStore";

// ─── STT Engine Badge ───

const ENGINE_BADGE: Record<STTEngineLabel, { label: string; cls: string }> = {
  device: {
    label: "Device STT",
    cls: "bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400",
  },
  openai: {
    label: "OpenAI STT",
    cls: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
  },
  groq: {
    label: "Groq STT",
    cls: "bg-orange-500/10 text-orange-600 dark:text-orange-400",
  },
  custom: {
    label: "Custom STT",
    cls: "bg-purple-500/10 text-purple-600 dark:text-purple-400",
  },
  "ollama-device": {
    label: "Ollama → Device STT",
    cls: "bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400",
  },
};

function EngineBadge({ engine }: Readonly<{ engine: STTEngineLabel }>) {
  const { label, cls } = ENGINE_BADGE[engine];
  const isOllamaFallback = engine === "ollama-device";
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${cls}`}
    >
      {isOllamaFallback && <Info size={10} />}
      {label}
    </span>
  );
}

// ─── Chunk Status Pills ───

const pillSpring = { type: "spring", stiffness: 400, damping: 20 } as const;

function ChunkPills({ statuses }: Readonly<{ statuses: ChunkStatus[] }>) {
  if (statuses.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5 justify-center max-w-xs">
      <AnimatePresence initial={false} mode="popLayout">
        {statuses.map(({ index, status }) => {
          const label = `Chunk ${index + 1}`;
          const sharedMotion = {
            initial: { opacity: 0, scale: 0.8 },
            animate: { opacity: 1, scale: 1 },
            exit: { opacity: 0, scale: 0.8 },
            transition: pillSpring,
          };
          if (status === "pending") {
            return (
              <motion.span
                key={`${index}-pending`}
                {...sharedMotion}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-400 dark:text-zinc-500"
              >
                <motion.span
                  animate={{ opacity: [1, 0.3, 1] }}
                  transition={{ duration: 1.2, repeat: Number.POSITIVE_INFINITY }}
                  className="inline-block w-1.5 h-1.5 rounded-full bg-zinc-400 dark:bg-zinc-500"
                />
                {label}…
              </motion.span>
            );
          }
          if (status === "done") {
            return (
              <motion.span
                key={`${index}-done`}
                {...sharedMotion}
                className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
              >
                {label} ✓
              </motion.span>
            );
          }
          return (
            <motion.span
              key={`${index}-error`}
              {...sharedMotion}
              className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-red-500/10 text-red-600 dark:text-red-400"
            >
              {label} ✗
            </motion.span>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

// ─── Page ───

export function RecordingPage() {
  const { isRecording, duration, language, setLanguage, setToneMode } = useRecordingStore();
  const defaultLanguage = useSettingsStore((s) => s.defaultLanguage);
  const defaultToneMode = useSettingsStore((s) => s.defaultToneMode);
  const setSettingsOpen = useSettingsModalStore((s) => s.setOpen);

  // Apply defaults from settings on first mount
  const defaultsApplied = useRef(false);
  useEffect(() => {
    if (defaultsApplied.current) return;
    defaultsApplied.current = true;
    setLanguage(defaultLanguage);
    setToneMode(defaultToneMode);
  }, [defaultLanguage, defaultToneMode, setLanguage, setToneMode]);

  const { interimText, sessions, currentId } = useTranscriptStore();
  const {
    toggleRecording,
    cancelRecording,
    pauseRecording,
    resumeRecording,
    error,
    chunkStatuses,
    sttEngine,
    apiKeyMissing,
    isPaused,
  } = useRecording();

  const [cancelToast, setCancelToast] = useState(false);

  function statusText() {
    if (isRecording && isPaused) return "Paused";
    if (isRecording) return "Listening…";
    return "Tap the mic to start recording";
  }

  function handleCancel() {
    cancelRecording();
    setCancelToast(true);
    setTimeout(() => setCancelToast(false), 2000);
  }

  const scrollRef = useRef<HTMLDivElement>(null);

  const rawText = sessions.find((s) => s.id === currentId)?.rawText ?? "";

  // Auto-scroll transcript area as text grows
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [rawText, interimText]);

  return (
    <div className="flex flex-col h-full">
      {/* Main content */}
      <div className="flex flex-col items-center justify-center flex-1 gap-5 p-6">
        <div className="text-center">
          <h1 className="text-[15px] font-semibold text-zinc-900 dark:text-white mb-1">Swor</h1>
          <p className="text-zinc-400 text-[11px]">{statusText()}</p>
        </div>

        {/* Mic button with pulse animation */}
        <div className="relative flex items-center justify-center">
          {/* Ripple rings — always mounted, driven by isRecording */}
          {([0, 0.6, 1.2] as const).map((delay) => (
            <motion.span
              key={`ring-${delay}`}
              className="absolute w-20 h-20 rounded-full bg-red-500"
              animate={
                isRecording ? { scale: [1, 2.4], opacity: [0, 0.4, 0] } : { scale: 1, opacity: 0 }
              }
              transition={
                isRecording
                  ? {
                      duration: 1.8,
                      repeat: Number.POSITIVE_INFINITY,
                      ease: "easeOut",
                      delay,
                      repeatDelay: 0,
                    }
                  : { duration: 0.15 }
              }
            />
          ))}
          {/* Soft inner glow halo */}
          <motion.span
            className="absolute w-20 h-20 rounded-full bg-red-500"
            animate={
              isRecording
                ? { scale: [1, 1.15, 1], opacity: [0.2, 0.05, 0.2] }
                : { scale: 1, opacity: 0 }
            }
            transition={
              isRecording
                ? { duration: 1.6, repeat: Number.POSITIVE_INFINITY, ease: "easeInOut" }
                : { duration: 0.15 }
            }
          />

          <motion.button
            type="button"
            onClick={toggleRecording}
            whileTap={{ scale: 0.92 }}
            animate={isRecording ? { scale: 1 } : { scale: [1, 1.03, 1] }}
            transition={
              isRecording
                ? { duration: 0.2 }
                : { scale: { duration: 2, repeat: Number.POSITIVE_INFINITY, ease: "easeInOut" } }
            }
            className={`relative z-10 w-20 h-20 rounded-full flex items-center justify-center shadow-lg transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
              isRecording
                ? "bg-red-500 hover:bg-red-600 focus-visible:ring-red-500"
                : "bg-[#6366f1] hover:bg-indigo-500 focus-visible:ring-indigo-500"
            }`}
            aria-label={isRecording ? "Stop recording" : "Start recording"}
          >
            <AnimatePresence mode="wait" initial={false}>
              {isRecording ? (
                <motion.span
                  key="mic-off"
                  initial={{ scale: 0.7, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.7, opacity: 0 }}
                  transition={{ duration: 0.15 }}
                >
                  <MicOff size={22} className="text-white" />
                </motion.span>
              ) : (
                <motion.span
                  key="mic-on"
                  initial={{ scale: 0.7, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.7, opacity: 0 }}
                  transition={{ duration: 0.15 }}
                >
                  <Mic size={22} className="text-white" />
                </motion.span>
              )}
            </AnimatePresence>
          </motion.button>
        </div>

        {/* Timer */}
        <AnimatePresence mode="wait" initial={false}>
          <motion.p
            key={isRecording ? "timer-active" : "timer-idle"}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className={`text-[13px] font-mono tabular-nums ${
              isRecording ? "text-red-500" : "text-zinc-400 dark:text-zinc-600"
            }`}
          >
            {formatDuration(duration)}
          </motion.p>
        </AnimatePresence>

        {/* Pause/Resume + Cancel buttons */}
        <AnimatePresence>
          {isRecording && (
            <motion.div
              key="recording-controls"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.15 }}
              className="flex items-center gap-2"
            >
              <button
                type="button"
                onClick={isPaused ? resumeRecording : pauseRecording}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] border transition-colors duration-[120ms] text-amber-500 border-amber-300 dark:border-amber-700 hover:bg-amber-50 dark:hover:bg-amber-900/20"
              >
                {isPaused ? <Play size={12} /> : <Pause size={12} />}
                {isPaused ? "Resume" : "Pause"}
              </button>
              <button
                type="button"
                onClick={handleCancel}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] text-zinc-400 dark:text-zinc-500 border border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-500 hover:text-zinc-500 dark:hover:text-zinc-400 transition-colors duration-[120ms]"
              >
                <X size={12} />
                Cancel
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* STT engine badge */}
        <EngineBadge engine={sttEngine} />

        {/* Ollama fallback notice */}
        <AnimatePresence>
          {sttEngine === "ollama-device" && (
            <motion.div
              key="ollama-notice"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex items-start gap-2 max-w-xs rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-[11px] text-zinc-500 dark:text-zinc-400"
            >
              <Info size={12} className="shrink-0 mt-0.5 text-zinc-400" />
              Ollama doesn't support audio transcription. Using device Speech API instead.
            </motion.div>
          )}
        </AnimatePresence>

        {/* API key missing banner */}
        <AnimatePresence>
          {apiKeyMissing && (
            <motion.div
              key="api-key-missing"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex items-start gap-2 max-w-xs rounded-md border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-900/20 px-3 py-2"
            >
              <AlertCircle size={12} className="shrink-0 mt-0.5 text-amber-500" />
              <div className="flex-1 min-w-0">
                <p className="text-[11px] text-amber-700 dark:text-amber-400 leading-snug">
                  Add API key in Settings → Transcription to use AI transcription
                </p>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true, "transcription")}
                  className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  <Settings size={10} />
                  Open Settings
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Chunk status pills */}
        <AnimatePresence>
          {chunkStatuses.length > 0 && (
            <motion.div
              key="chunk-pills"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              <ChunkPills statuses={chunkStatuses} />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Error message */}
        <AnimatePresence>
          {error && (
            <motion.p
              key="error"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              role="alert"
              className="text-red-500 text-sm text-center max-w-xs"
            >
              {error}
            </motion.p>
          )}
        </AnimatePresence>

        {/* Live transcript panel */}
        <AnimatePresence>
          {(isRecording || rawText) && (
            <motion.div
              key="transcript-panel"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: 0.3, ease: "easeOut" }}
              className="w-full max-w-md rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 p-3"
            >
              <p className="text-[9px] font-medium text-zinc-500 uppercase tracking-wide mb-1.5">
                {isRecording ? "Listening…" : "Captured"}
              </p>
              <div ref={scrollRef} className="max-h-32 overflow-y-auto text-[12px] leading-[1.4]">
                {rawText && (
                  <span className="text-zinc-900 dark:text-white">
                    {rawText}
                    {interimText && " "}
                  </span>
                )}
                {interimText && (
                  <span className="text-zinc-400 dark:text-zinc-500 italic">{interimText}</span>
                )}
                {!rawText && !interimText && (
                  <span className="text-zinc-400 italic">Start speaking…</span>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Selectors — part of centered content flow */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, delay: 0.05 }}
          className="flex flex-col items-center gap-2"
        >
          <div className="flex items-center gap-2">
            <LanguageSelector />
            <ToneSelector />
            <ActionSelector />
          </div>

          {/* Device STT language warnings */}
          {(sttEngine === "device" || sttEngine === "ollama-device") && (
            <>
              {language === "auto" && (
                <p className="text-[10px] text-amber-600 dark:text-amber-500 bg-amber-50 dark:bg-amber-500/10 px-2.5 py-1 rounded-md text-center max-w-[260px]">
                  ⓘ Auto detect uses English for device STT. Select your language for best accuracy.
                </p>
              )}
              {language !== "auto" && getLanguage(language)?.webSpeechSupported === false && (
                <p className="text-[10px] text-amber-600 dark:text-amber-500 bg-amber-50 dark:bg-amber-500/10 px-2.5 py-1 rounded-md text-center max-w-[260px]">
                  ⓘ {getLanguage(language)?.label} works best with AI transcription (Groq or
                  OpenAI). Device STT may be inaccurate.
                </p>
              )}
            </>
          )}
        </motion.div>
      </div>

      {/* Cancel toast */}
      <Toast message="Recording cancelled" show={cancelToast} />
    </div>
  );
}
