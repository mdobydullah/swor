import { useCallback, useEffect, useRef, useState } from "react";
import { getToneInUse } from "../lib/tones";
import * as audioRecorderSvc from "../services/audioRecorderService";
import { describeSTTProblem, getSTTConfig, transcribeChunk } from "../services/sttService";
import type { STTConfig } from "../services/sttService";
import { useRecordingStore } from "../stores/recordingStore";
import { useSettingsStore } from "../stores/settingsStore";
import { runEnabledActions } from "./useQuickRecord";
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

  const { engine, problem: setupProblem, isChecking, models } = useSTTReadiness(language);

  // Refs
  const onTextRef = useRef(onText);
  onTextRef.current = onText;
  /** Whether this hook, not quick record, last started the shared recorder. */
  const ownsRecorderRef = useRef(false);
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
      const tone = getToneInUse(toneMode, settings.tones);
      const cleaned = await runEnabledActions(rawText, tone, lang, settings, (err) => {
        const reason = err instanceof Error ? err.message : String(err);
        setError(`AI cleanup didn't finish, so the text may be unedited: ${reason}`);
      });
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

  // ─── Record and transcribe ───

  async function startNoteRecording(config: STTConfig) {
    chunkPromisesRef.current = [];
    completedTextsRef.current = new Map();
    nextToAppendRef.current = 0;
    ownsRecorderRef.current = true;
    setIsRecording(true);
    const start = new AbortController();
    startRef.current = start;

    try {
      await audioRecorderSvc.startRecording((chunk) => {
        const transcribe = async () => {
          let text = "";
          try {
            text = await transcribeChunk(chunk, config);
          } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
          }
          completedTextsRef.current.set(chunk.index, text);
          tryFlushInOrder();
        };
        chunkPromisesRef.current.push(transcribe());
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

  async function stopNoteRecording() {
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
      void stopNoteRecording();
      return;
    }

    if (isChecking) return;
    setError(null);
    const settings = useSettingsStore.getState();
    const config = getSTTConfig(settings, language);

    // The problem is on screen already
    if (describeSTTProblem(config, models) !== null) return;

    void startNoteRecording(config);
  }

  // ─── Cleanup ───

  useEffect(() => {
    return () => {
      startRef.current?.abort();
      if (ownsRecorderRef.current) void audioRecorderSvc.stopRecording();
    };
  }, []);

  return { toggleRecording, isRecording, error, engine, setupProblem };
}
