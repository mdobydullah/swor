import { useCallback, useEffect, useRef, useState } from "react";
import { getSpeechTag } from "../lib/languages";
import * as audioRecorderSvc from "../services/audioRecorderService";
import { describeSTTProblem, getSTTConfig, transcribeChunk } from "../services/sttService";
import type { STTConfig } from "../services/sttService";
import { useRecordingStore } from "../stores/recordingStore";
import { useSettingsStore } from "../stores/settingsStore";
import { runEnabledActions } from "./useQuickRecord";
import {
  type STTEngineLabel,
  deriveEngineLabel,
  endRecognition,
  getSpeechRecognitionCtor,
} from "./useRecording";
import { useSTTReadiness } from "./useSTTReadiness";

/**
 * Lightweight recording hook for the Notes editor.
 * Reuses the same services as `useRecording` (audioRecorderService, sttService)
 * but appends transcribed text to a callback instead of navigating to a transcript page.
 */
export function useNoteRecording(onText: (text: string) => void) {
  const [isRecording, setIsRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const language = useRecordingStore((s) => s.language);

  const sttEngine = useSettingsStore((s) => s.sttEngine);
  const transcriptionProvider = useSettingsStore((s) => s.transcriptionProvider);
  const customEndpoint = useSettingsStore((s) => s.customTranscriptionEndpoint);
  const { problem: setupProblem, isChecking, models } = useSTTReadiness(language);

  const engineLabel: STTEngineLabel = deriveEngineLabel(
    sttEngine,
    transcriptionProvider,
    customEndpoint
  );

  // Refs
  const onTextRef = useRef(onText);
  onTextRef.current = onText;
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const shouldRecordRef = useRef(false);
  const isApiModeRef = useRef(false);
  /** The start still waiting for the microphone, if any. */
  const startRef = useRef<AbortController | null>(null);
  const chunkPromisesRef = useRef<Promise<void>[]>([]);
  const completedTextsRef = useRef<Map<number, string>>(new Map());
  const nextToAppendRef = useRef(0);
  const pendingActionsRef = useRef(0);

  const processAndEmit = useCallback(async (rawText: string) => {
    if (!rawText) return;
    pendingActionsRef.current++;
    try {
      const settings = useSettingsStore.getState();
      const { toneMode, language: lang } = useRecordingStore.getState();
      const cleaned = await runEnabledActions(rawText, toneMode, lang, settings);
      onTextRef.current(cleaned);
    } catch {
      // If actions fail, emit raw text
      onTextRef.current(rawText);
    } finally {
      pendingActionsRef.current--;
    }
  }, []);

  const tryFlushInOrder = useCallback(() => {
    while (completedTextsRef.current.has(nextToAppendRef.current)) {
      const text = completedTextsRef.current.get(nextToAppendRef.current) ?? "";
      if (text) void processAndEmit(text);
      nextToAppendRef.current++;
    }
  }, [processAndEmit]);

  // ─── Device STT (Web Speech API) ───

  function startDeviceSTT() {
    const SR = getSpeechRecognitionCtor();
    if (!SR) {
      setError("Your browser doesn't support voice recording. Please use Chrome or Edge.");
      return;
    }
    shouldRecordRef.current = true;
    isApiModeRef.current = false;
    setIsRecording(true);

    const recognition = new SR();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = getSpeechTag(language);

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          void processAndEmit(event.results[i][0].transcript);
        }
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      if (event.error === "no-speech" || event.error === "aborted") return;
      setError(`Speech recognition error: ${event.error}`);
      stopDeviceSTT();
    };

    recognition.onend = () => {
      if (shouldRecordRef.current) {
        try {
          recognition.start();
        } catch {
          // Already started or stopping: ignore
        }
      }
    };

    recognitionRef.current = recognition;
    recognition.start();
  }

  function stopDeviceSTT() {
    shouldRecordRef.current = false;
    if (recognitionRef.current) endRecognition(recognitionRef.current);
    recognitionRef.current = null;
    setIsRecording(false);
  }

  // ─── API STT (OpenAI / Groq / Custom) ───

  async function startAPISTT(config: STTConfig) {
    chunkPromisesRef.current = [];
    completedTextsRef.current = new Map();
    nextToAppendRef.current = 0;
    isApiModeRef.current = true;
    setIsRecording(true);
    const start = new AbortController();
    startRef.current = start;

    try {
      await audioRecorderSvc.startRecording((blob, index) => {
        const promise = (async () => {
          try {
            const text = await transcribeChunk(blob, config, index);
            completedTextsRef.current.set(index, text);
            tryFlushInOrder();
          } catch {
            // Auto-retry once
            try {
              const text = await transcribeChunk(blob, config, index);
              completedTextsRef.current.set(index, text);
              tryFlushInOrder();
            } catch (retryErr) {
              completedTextsRef.current.set(index, "");
              setError(retryErr instanceof Error ? retryErr.message : String(retryErr));
              tryFlushInOrder();
            }
          }
        })();
        chunkPromisesRef.current.push(promise);
      }, start);
    } catch (err) {
      // Stopping already reset everything
      if (start.signal.aborted) return;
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
    } finally {
      if (startRef.current === start) startRef.current = null;
    }
  }

  async function stopAPISTT() {
    startRef.current?.abort();
    startRef.current = null;
    setIsRecording(false);
    await audioRecorderSvc.stopRecording();
    await Promise.allSettled(chunkPromisesRef.current);
    tryFlushInOrder();
  }

  // ─── Toggle ───

  function toggleRecording() {
    if (isRecording) {
      if (isApiModeRef.current) void stopAPISTT();
      else stopDeviceSTT();
      return;
    }

    if (isChecking) return;
    setError(null);
    const settings = useSettingsStore.getState();
    const config = getSTTConfig(settings, language);

    // The problem is on screen already
    if (describeSTTProblem(config, models) !== null) return;

    if (config.provider === "device") {
      startDeviceSTT();
    } else {
      void startAPISTT(config);
    }
  }

  // ─── Cleanup ───

  useEffect(() => {
    return () => {
      startRef.current?.abort();
      shouldRecordRef.current = false;
      if (recognitionRef.current) endRecognition(recognitionRef.current);
      recognitionRef.current = null;
      if (isApiModeRef.current) void audioRecorderSvc.stopRecording();
    };
  }, []);

  return { toggleRecording, isRecording, error, sttEngine: engineLabel, setupProblem };
}
