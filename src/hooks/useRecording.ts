import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { getCustomName, getSpeechTag } from "../lib/languages";
import { isOllamaEndpoint } from "../services/audioRecorderService";
import * as audioRecorderSvc from "../services/audioRecorderService";
import { describeSTTProblem, getSTTConfig, transcribeChunk } from "../services/sttService";
import type { STTConfig } from "../services/sttService";
import { useRecordingStore } from "../stores/recordingStore";
import { useSettingsStore } from "../stores/settingsStore";
import type { TranscriptionProvider } from "../stores/settingsStore";
import { useTranscriptStore } from "../stores/transcriptStore";
import { useSTTReadiness } from "./useSTTReadiness";

export type ChunkStatus = {
  index: number;
  status: "pending" | "done" | "error";
};

export type STTEngineLabel = "device" | TranscriptionProvider | "ollama-device";

/** Calls `listener` with the microphone level (0 to 1) every ~100 ms. Returns the unsubscribe. */
export type SubscribeToLevel = (listener: (level: number) => void) => () => void;

// ─── Module-level helpers ───

export function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  return globalThis.window?.SpeechRecognition ?? globalThis.window?.webkitSpeechRecognition ?? null;
}

/** Stop for good: once detached, a late `onend` can't start it again. */
export function endRecognition(recognition: SpeechRecognition): void {
  recognition.onresult = null;
  recognition.onerror = null;
  recognition.onend = null;
  recognition.abort();
}

export function deriveEngineLabel(
  sttEngine: "auto" | "device" | "openai",
  transcriptionProvider: TranscriptionProvider,
  customEndpoint: string
): STTEngineLabel {
  if (sttEngine === "device") return "device";
  if (transcriptionProvider === "local") return "local";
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
    setTranscriptionFailure,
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
  /** The start still waiting for the microphone, if any. */
  const startRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const durationRef = useRef(0);
  const sessionIdRef = useRef<string>("");

  // API STT
  const chunkPromisesRef = useRef<Promise<void>[]>([]);
  const completedTextsRef = useRef<Map<number, string>>(new Map());
  const nextToAppendRef = useRef(0);
  const isApiModeRef = useRef(false);

  // Microphone level. Not state: it changes ten times a second.
  const levelListenersRef = useRef(new Set<(level: number) => void>());
  const subscribeToLevel = useCallback<SubscribeToLevel>((listener) => {
    const listeners = levelListenersRef.current;
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  // UI state
  const [error, setError] = useState<string | null>(null);
  const [chunkStatuses, setChunkStatuses] = useState<ChunkStatus[]>([]);
  const [isPaused, setIsPaused] = useState(false);

  // ─── Derived from settings (reactive) ───

  const sttEngine = useSettingsStore((s) => s.sttEngine);
  const transcriptionProvider = useSettingsStore((s) => s.transcriptionProvider);
  const customEndpoint = useSettingsStore((s) => s.customTranscriptionEndpoint);
  const { problem: setupProblem, isChecking, models } = useSTTReadiness(language);

  const engineLabel = deriveEngineLabel(sttEngine, transcriptionProvider, customEndpoint);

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

  function getSessionLanguage() {
    const { languages } = useSettingsStore.getState();
    return { code: language, name: getCustomName(language, languages) };
  }

  // ─── Device STT (Web Speech API) ───

  function stopRecordingDevice() {
    shouldRecordRef.current = false;
    isPausedRef.current = false;
    setIsPaused(false);
    setIsRecording(false);
    stopTimer();
    clearInterim();

    if (recognitionRef.current) {
      endRecognition(recognitionRef.current);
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
    startSession(id, getSessionLanguage(), toneMode);
    shouldRecordRef.current = true;
    setIsRecording(true);
    isApiModeRef.current = false;
    startTimer();

    const recognition = new SR();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = getSpeechTag(language);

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
          // Already started or in the process of stopping: ignore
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

  async function startRecordingAPI(config: STTConfig, signal: AbortSignal) {
    // Reset state for new session
    chunkPromisesRef.current = [];
    completedTextsRef.current = new Map();
    nextToAppendRef.current = 0;
    setChunkStatuses([]);

    const id = crypto.randomUUID();
    sessionIdRef.current = id;
    startSession(id, getSessionLanguage(), toneMode);
    setIsRecording(true);
    isApiModeRef.current = true;
    startTimer();

    async function processChunk(blob: Blob, index: number): Promise<void> {
      if (sessionIdRef.current !== id) return;
      setChunkStatuses((prev) => [...prev, { index, status: "pending" }]);

      let text = "";
      let failure: string | null = null;
      try {
        text = await transcribeChunk(blob, config, index).catch(() =>
          transcribeChunk(blob, config, index)
        );
      } catch (err) {
        failure = err instanceof Error ? err.message : String(err);
      }
      if (sessionIdRef.current !== id) return;

      if (failure === null) {
        setChunkStatuses(markChunkDone(index));
      } else {
        // Contributes no text: the error and the chunk's status pill report it
        const message = `Part of the recording is missing from the transcript: ${failure}`;
        setChunkStatuses(markChunkError(index));
        setError((prev) => prev ?? message);
        // The transcript page opens next, where this hook's error is gone
        setTranscriptionFailure(id, failure);
      }
      completedTextsRef.current.set(index, text);
      tryFlushInOrder();
    }

    try {
      await audioRecorderSvc.startRecording(
        (blob, index) => {
          const promise = processChunk(blob, index);
          chunkPromisesRef.current.push(promise);
        },
        {
          signal,
          onVolumeLevel: (level) => {
            for (const listener of levelListenersRef.current) listener(level);
          },
        }
      );
    } catch (err) {
      // Cancelling already reset everything
      if (signal.aborted) return;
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
    if (startRef.current !== null) {
      // Nothing was recorded yet, so there is no transcript to open
      cancelRecording();
    } else if (isApiModeRef.current) {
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
    abortStart();
    isPausedRef.current = false;
    setIsPaused(false);
    if (isApiModeRef.current) {
      void audioRecorderSvc.stopRecording();
    } else {
      shouldRecordRef.current = false;
      if (recognitionRef.current) {
        endRecognition(recognitionRef.current);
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

  function abortStart() {
    startRef.current?.abort();
    startRef.current = null;
  }

  async function startRecording(signal: AbortSignal) {
    setError(null);
    setChunkStatuses([]);

    // Read settings at call time (not via React subscriptions)
    const settings = useSettingsStore.getState();
    const config = getSTTConfig(settings, language);

    // The problem is on screen already
    if (describeSTTProblem(config, models) !== null) return;

    if (config.provider === "device") {
      // Permission check for Web Speech API path
      try {
        await audioRecorderSvc.requestMicAccess();
      } catch {
        if (signal.aborted) return;
        setError(
          "Microphone access denied. On macOS open System Settings → Privacy & Security → Microphone and allow this app."
        );
        return;
      }
      if (!signal.aborted) startRecordingDevice();
    } else {
      await startRecordingAPI(config, signal);
    }
  }

  function toggleRecording() {
    if (isRecording) {
      stopRecording();
    } else if (startRef.current === null && !isChecking) {
      const start = new AbortController();
      startRef.current = start;
      void startRecording(start.signal).finally(() => {
        if (startRef.current === start) startRef.current = null;
      });
    }
  }

  // ─── Cleanup on unmount ───

  useEffect(() => {
    return () => {
      startRef.current?.abort();
      startRef.current = null;
      shouldRecordRef.current = false;
      // Lives in a store, so it would outlast the recording
      setIsRecording(false);
      if (recognitionRef.current) {
        endRecognition(recognitionRef.current);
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
  }, [setIsRecording]);

  return {
    toggleRecording,
    cancelRecording,
    pauseRecording,
    resumeRecording,
    error,
    isRecording,
    isPaused,
    chunkStatuses,
    subscribeToLevel,
    sttEngine: engineLabel,
    setupProblem,
    localModels: models,
  };
}
