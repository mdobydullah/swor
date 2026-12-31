import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { getWebSpeechCode } from "../lib/languages";
import { isOllamaEndpoint } from "../services/audioRecorderService";
import * as audioRecorderSvc from "../services/audioRecorderService";
import { getSTTConfig, transcribeChunk } from "../services/sttService";
import type { STTConfig } from "../services/sttService";
import { useRecordingStore } from "../stores/recordingStore";
import { useSettingsStore } from "../stores/settingsStore";
import { useTranscriptStore } from "../stores/transcriptStore";

export type ChunkStatus = {
  index: number;
  status: "pending" | "done" | "error";
};

export type STTEngineLabel = "device" | "openai" | "groq" | "custom" | "ollama-device";

// ─── Module-level helpers ───

export function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  return globalThis.window?.SpeechRecognition ?? globalThis.window?.webkitSpeechRecognition ?? null;
}

export function deriveEngineLabel(
  sttEngine: "auto" | "device" | "openai",
  transcriptionProvider: "openai" | "groq" | "custom",
  customEndpoint: string
): STTEngineLabel {
  if (sttEngine === "device") return "device";
  if (transcriptionProvider === "openai") return "openai";
  if (transcriptionProvider === "groq") return "groq";
  if (isOllamaEndpoint(customEndpoint)) return "ollama-device";
  return "custom";
}

/** Updater: mark a chunk as done. */
function markChunkDone(idx: number): (prev: ChunkStatus[]) => ChunkStatus[] {
  return (prev) => prev.map((c) => (c.index === idx ? { ...c, status: "done" as const } : c));
}

/** Updater: mark a chunk as errored. */
function markChunkError(idx: number): (prev: ChunkStatus[]) => ChunkStatus[] {
  return (prev) => prev.map((c) => (c.index === idx ? { ...c, status: "error" as const } : c));
}

// ─── Hook ───

export function useRecording() {
  const { isRecording, language, toneMode, setIsRecording, setDuration } = useRecordingStore();
  const {
    startSession,
    appendFinalText,
    setInterimText,
    clearInterim,
    finalizeSession,
    cancelSession,
  } = useTranscriptStore();
  const navigate = useNavigate();

  // Web Speech API
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const shouldRecordRef = useRef(false);

  // Shared
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const durationRef = useRef(0);
  const sessionIdRef = useRef<string>("");

  // API STT
  const chunkPromisesRef = useRef<Promise<void>[]>([]);
  const completedTextsRef = useRef<Map<number, string>>(new Map());
  const nextToAppendRef = useRef(0);
  const isApiModeRef = useRef(false);

  // UI state
  const [error, setError] = useState<string | null>(null);
  const [chunkStatuses, setChunkStatuses] = useState<ChunkStatus[]>([]);
  const [isPaused, setIsPaused] = useState(false);

  // ─── Derived from settings (reactive) ───

  const sttEngine = useSettingsStore((s) => s.sttEngine);
  const transcriptionProvider = useSettingsStore((s) => s.transcriptionProvider);
  const customEndpoint = useSettingsStore((s) => s.customTranscriptionEndpoint);
  const openaiKey = useSettingsStore((s) => s.openaiApiKey);
  const groqKey = useSettingsStore((s) => s.groqApiKey);

  const engineLabel = deriveEngineLabel(sttEngine, transcriptionProvider, customEndpoint);

  const apiKeyMissing =
    sttEngine !== "device" &&
    ((transcriptionProvider === "openai" && !openaiKey) ||
      (transcriptionProvider === "groq" && !groqKey));

  // ─── Timer ───

  function stopTimer() {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  const isPausedRef = useRef(false);

  function startTimer() {
    durationRef.current = 0;
    setDuration(0);
    timerRef.current = setInterval(() => {
      if (!isPausedRef.current) {
        durationRef.current += 1;
        setDuration(durationRef.current);
      }
    }, 1000);
  }

  // ─── In-order flush ───

  const tryFlushInOrder = useCallback(() => {
    while (completedTextsRef.current.has(nextToAppendRef.current)) {
      const text = completedTextsRef.current.get(nextToAppendRef.current) ?? "";
      if (text) appendFinalText(text);
      nextToAppendRef.current++;
    }
  }, [appendFinalText]);

  // ─── Device STT (Web Speech API) ───

  function stopRecordingDevice() {
    shouldRecordRef.current = false;
    isPausedRef.current = false;
    setIsPaused(false);
    setIsRecording(false);
    stopTimer();
    clearInterim();

    if (recognitionRef.current) {
      recognitionRef.current.abort();
      recognitionRef.current = null;
    }

    finalizeSession(durationRef.current);
    const id = sessionIdRef.current;
    void navigate({ to: "/transcript/$id", params: { id } });
  }

  function startRecordingDevice() {
    const SR = getSpeechRecognitionCtor();
    if (!SR) {
      setError("Your browser doesn't support voice recording. Please use Chrome or Edge.");
      return;
    }

    const id = crypto.randomUUID();
    sessionIdRef.current = id;
    startSession(id, language, toneMode);
    shouldRecordRef.current = true;
    setIsRecording(true);
    isApiModeRef.current = false;
    startTimer();

    const recognition = new SR();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = language === "auto" ? "" : getWebSpeechCode(language);

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          appendFinalText(result[0].transcript);
        } else {
          interim += result[0].transcript;
        }
      }
      setInterimText(interim);
    };

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      if (event.error === "no-speech" || event.error === "aborted") return;
      setError(`Speech recognition error: ${event.error}`);
      stopRecordingDevice();
    };

    recognition.onend = () => {
      if (shouldRecordRef.current) {
        try {
          recognition.start();
        } catch {
          // Already started or in the process of stopping — ignore
        }
      }
    };

    recognitionRef.current = recognition;
    recognition.start();
  }

  // ─── API STT (OpenAI / Groq / Custom) ───

  async function stopRecordingAPI() {
    isPausedRef.current = false;
    setIsPaused(false);
    setIsRecording(false);
    stopTimer();
    clearInterim();

    // stopRecording() resolves after the final ondataavailable fires,
    // so all chunks have been emitted to onChunkReady before we continue.
    await audioRecorderSvc.stopRecording();

    // Wait for all in-flight transcriptions (including the final chunk)
    await Promise.allSettled(chunkPromisesRef.current);

    // Flush remaining in-order chunks
    tryFlushInOrder();

    finalizeSession(durationRef.current);
    const id = sessionIdRef.current;
    void navigate({ to: "/transcript/$id", params: { id } });
  }

  async function startRecordingAPI(config: STTConfig) {
    // Reset state for new session
    chunkPromisesRef.current = [];
    completedTextsRef.current = new Map();
    nextToAppendRef.current = 0;
    setChunkStatuses([]);

    const id = crypto.randomUUID();
    sessionIdRef.current = id;
    startSession(id, language, toneMode);
    setIsRecording(true);
    isApiModeRef.current = true;
    startTimer();

    async function processChunk(blob: Blob, index: number): Promise<void> {
      if (sessionIdRef.current !== id) return;
      setChunkStatuses((prev) => [...prev, { index, status: "pending" }]);

      async function attempt(): Promise<string> {
        return transcribeChunk(blob, config, index);
      }

      async function runWithRetry(): Promise<void> {
        try {
          const text = await attempt();
          if (sessionIdRef.current !== id) return;
          completedTextsRef.current.set(index, text);
          setChunkStatuses(markChunkDone(index));
          tryFlushInOrder();
        } catch {
          // Auto-retry once
          try {
            const text = await attempt();
            if (sessionIdRef.current !== id) return;
            completedTextsRef.current.set(index, text);
            setChunkStatuses(markChunkDone(index));
            tryFlushInOrder();
          } catch (retryErr) {
            if (sessionIdRef.current !== id) return;
            const errMsg = retryErr instanceof Error ? retryErr.message : String(retryErr);
            completedTextsRef.current.set(index, `[chunk ${index + 1} unavailable]`);
            setChunkStatuses(markChunkError(index));
            setError(`Chunk ${index + 1} failed: ${errMsg}`);
            tryFlushInOrder();
          }
        }
      }

      await runWithRetry();
    }

    try {
      await audioRecorderSvc.startRecording((blob, index) => {
        const promise = processChunk(blob, index);
        chunkPromisesRef.current.push(promise);
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isDenied =
        msg.toLowerCase().includes("permission") ||
        msg.toLowerCase().includes("denied") ||
        msg.toLowerCase().includes("notallowed");
      setError(
        isDenied
          ? "Microphone access denied. On macOS open System Settings → Privacy & Security → Microphone and allow this app."
          : `Failed to start recording: ${msg}`
      );
      setIsRecording(false);
      stopTimer();
    }
  }

  // ─── Unified stop ───

  function stopRecording() {
    if (isApiModeRef.current) {
      void stopRecordingAPI();
    } else {
      stopRecordingDevice();
    }
  }

  // ─── Pause / Resume ───

  function pauseRecording() {
    if (!isRecording || isPausedRef.current || !isApiModeRef.current) return;
    isPausedRef.current = true;
    setIsPaused(true);
    audioRecorderSvc.pauseRecording();
  }

  function resumeRecording() {
    if (!isRecording || !isPausedRef.current || !isApiModeRef.current) return;
    isPausedRef.current = false;
    setIsPaused(false);
    audioRecorderSvc.resumeRecording();
  }

  // ─── Cancel (discard, no navigation) ───

  function cancelRecording() {
    isPausedRef.current = false;
    setIsPaused(false);
    if (isApiModeRef.current) {
      void audioRecorderSvc.stopRecording();
    } else {
      shouldRecordRef.current = false;
      if (recognitionRef.current) {
        recognitionRef.current.abort();
        recognitionRef.current = null;
      }
    }
    setIsRecording(false);
    stopTimer();
    setDuration(0);
    clearInterim();
    setChunkStatuses([]);
    if (sessionIdRef.current) {
      cancelSession(sessionIdRef.current);
      sessionIdRef.current = "";
    }
  }

  // ─── Start ───

  async function startRecording() {
    setError(null);
    setChunkStatuses([]);

    // Read settings at call time (not via React subscriptions)
    const settings = useSettingsStore.getState();
    const config = getSTTConfig(settings, language);

    // Guard: API key required but missing
    if ((config.provider === "openai" || config.provider === "groq") && !config.apiKey) {
      // apiKeyMissing is already derived and shown in the UI — just bail
      return;
    }

    if (config.provider === "device") {
      // Permission check for Web Speech API path
      try {
        await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        setError(
          "Microphone access denied. On macOS open System Settings → Privacy & Security → Microphone and allow this app."
        );
        return;
      }
      startRecordingDevice();
    } else {
      await startRecordingAPI(config);
    }
  }

  function toggleRecording() {
    if (isRecording) {
      stopRecording();
    } else {
      void startRecording();
    }
  }

  // ─── Cleanup on unmount ───

  useEffect(() => {
    return () => {
      shouldRecordRef.current = false;
      if (recognitionRef.current) {
        recognitionRef.current.abort();
        recognitionRef.current = null;
      }
      if (timerRef.current !== null) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (isApiModeRef.current) {
        void audioRecorderSvc.stopRecording();
      }
    };
  }, []);

  return {
    toggleRecording,
    cancelRecording,
    pauseRecording,
    resumeRecording,
    error,
    isRecording,
    isPaused,
    chunkStatuses,
    sttEngine: engineLabel,
    apiKeyMissing,
  };
}
