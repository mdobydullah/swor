import { useCallback, useEffect, useRef, useState } from "react";
import { getWebSpeechCode } from "../lib/languages";
import * as audioRecorderSvc from "../services/audioRecorderService";
import { getSTTConfig, transcribeChunk } from "../services/sttService";
import type { STTConfig } from "../services/sttService";
import { useRecordingStore } from "../stores/recordingStore";
import { useSettingsStore } from "../stores/settingsStore";
import { runEnabledActions } from "./useQuickRecord";
import { type STTEngineLabel, deriveEngineLabel, getSpeechRecognitionCtor } from "./useRecording";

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
  const openaiKey = useSettingsStore((s) => s.openaiApiKey);
  const groqKey = useSettingsStore((s) => s.groqApiKey);

  const engineLabel: STTEngineLabel = deriveEngineLabel(
    sttEngine,
    transcriptionProvider,
    customEndpoint
  );

  const apiKeyMissing =
    sttEngine !== "device" &&
    ((transcriptionProvider === "openai" && !openaiKey) ||
      (transcriptionProvider === "groq" && !groqKey));

  // Refs
  const onTextRef = useRef(onText);
  onTextRef.current = onText;
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const shouldRecordRef = useRef(false);
  const isApiModeRef = useRef(false);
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
    recognition.lang = language === "auto" ? "" : getWebSpeechCode(language);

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
      setIsRecording(false);
    };

    recognition.onend = () => {
      if (shouldRecordRef.current) {
        try {
          recognition.start();
        } catch {
          // Already started or stopping — ignore
        }
      }
    };

    recognitionRef.current = recognition;
    recognition.start();
  }

  function stopDeviceSTT() {
    shouldRecordRef.current = false;
    recognitionRef.current?.abort();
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
    }
  }

  async function stopAPISTT() {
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

    setError(null);
    const settings = useSettingsStore.getState();
    const config = getSTTConfig(settings, language);

    if ((config.provider === "openai" || config.provider === "groq") && !config.apiKey) return;

    if (config.provider === "device") {
      startDeviceSTT();
    } else {
      void startAPISTT(config);
    }
  }

  // ─── Cleanup ───

  useEffect(() => {
    return () => {
      shouldRecordRef.current = false;
      recognitionRef.current?.abort();
      recognitionRef.current = null;
      if (isApiModeRef.current) void audioRecorderSvc.stopRecording();
    };
  }, []);

  return { toggleRecording, isRecording, error, sttEngine: engineLabel, apiKeyMissing };
}
