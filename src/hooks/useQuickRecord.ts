import { useCallback, useEffect, useRef, useState } from "react";
import { OPENAI_API_URL } from "../lib/constants";
import * as audioRecorderSvc from "../services/audioRecorderService";
import {
  beginRecordingActivity,
  endRecordingActivity,
  enterRecordingKeepalive,
  exitRecordingKeepalive,
  hideVolumeFloat,
  saveFocus,
  showVolumeFloat,
} from "../services/floatWindowService";
import { cleanText } from "../services/llmService";
import { copyAndPaste } from "../services/shortcutService";
import { saveTranscript } from "../services/storageService";
import { getSTTConfig, transcribeChunk } from "../services/sttService";
import type { STTConfig } from "../services/sttService";
import { useRecordingStore } from "../stores/recordingStore";
import { useSettingsStore } from "../stores/settingsStore";

export type QuickRecordStatus = "idle" | "recording" | "paused" | "processing";
export type QuickRecordResult = "pasted" | "copied" | "failed" | "cancelled" | null;

const SILENCE_THRESHOLD = 0.01;
const AUTO_STOP_SILENCE_MS = 3_000;

export function resolveIntelligenceConfig(settings: ReturnType<typeof useSettingsStore.getState>): {
  apiKey: string;
  model: string;
  baseUrl: string | undefined;
} {
  const {
    intelligenceProvider,
    openaiApiKey,
    groqApiKey,
    intelligenceModel,
    customIntelligenceEndpoint,
    customIntelligenceApiKey,
    customIntelligenceModel,
  } = settings;

  if (intelligenceProvider === "openai") {
    return {
      apiKey: openaiApiKey,
      model: intelligenceModel,
      baseUrl: OPENAI_API_URL,
    };
  }
  if (intelligenceProvider === "custom") {
    return {
      apiKey: customIntelligenceApiKey,
      model: customIntelligenceModel || intelligenceModel,
      baseUrl: customIntelligenceEndpoint || undefined,
    };
  }
  return { apiKey: groqApiKey, model: intelligenceModel, baseUrl: undefined };
}

export async function runEnabledActions(
  text: string,
  tone: ReturnType<typeof useRecordingStore.getState>["toneMode"],
  lang: string,
  settings: ReturnType<typeof useSettingsStore.getState>
): Promise<string> {
  const { selectedActionIds } = useRecordingStore.getState();

  // Run only selected actions in selected order, skip disabled ones
  const actionsToRun = selectedActionIds
    .map((id) => settings.aiActions.find((a) => a.id === id))
    .filter((a): a is NonNullable<typeof a> => !!a && a.enabled);

  if (actionsToRun.length === 0) return text;
  if (text.trim().split(/\s+/).filter(Boolean).length < 5) return text;

  const { apiKey, model, baseUrl } = resolveIntelligenceConfig(settings);
  if (!apiKey && settings.intelligenceProvider !== "custom") return text;

  let result = text;
  for (const action of actionsToRun) {
    try {
      result = await cleanText(result, tone, lang, apiKey, model, baseUrl, action.prompt);
    } catch {
      // action failed — keep current text and continue
    }
  }
  return result;
}

async function emitFloatStatus(status: string) {
  try {
    const { emit } = await import("@tauri-apps/api/event");
    await emit("recording-status", { status });
  } catch {
    // Not in Tauri
  }
}

async function resetOrHideFloat() {
  if (useSettingsStore.getState().alwaysShowFloatWidget) {
    await emitFloatStatus("idle");
  } else {
    await hideVolumeFloat();
  }
}

async function emitFloatConfig(): Promise<void> {
  try {
    const { emit } = await import("@tauri-apps/api/event");
    const {
      floatWidgetBg: bg,
      floatWidgetOpacity: opacity,
      floatWidgetTextColor: textColor,
    } = useSettingsStore.getState();
    await emit("float-config", { bg, opacity, textColor });
  } catch {
    // Not in Tauri
  }
}

async function reshowFloatIfAlwaysOn() {
  if (useSettingsStore.getState().alwaysShowFloatWidget) {
    await showVolumeFloat();
    await emitFloatConfig();
    await emitFloatStatus("idle");
  }
}

/**
 * Insert text directly into a focused input/textarea/contenteditable.
 * Uses the native value setter + an `input` event so React controlled
 * components (e.g. the notes editor) pick up the change. Returns false if the
 * element can't accept text (caller should fall back to clipboard).
 */
function insertTextIntoFocusedEl(el: HTMLElement | null, text: string): boolean {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    el.focus();
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const next = el.value.slice(0, start) + text + el.value.slice(end);
    const proto =
      el instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (!setter) return false;
    setter.call(el, next);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    const caret = start + text.length;
    el.setSelectionRange(caret, caret);
    return true;
  }
  if (el.isContentEditable) {
    el.focus();
    return document.execCommand("insertText", false, text);
  }
  return false;
}

export function useQuickRecord() {
  const [status, setStatus] = useState<QuickRecordStatus>("idle");
  const [result, setResult] = useState<QuickRecordResult>(null);
  const alwaysShowFloatWidget = useSettingsStore((s) => s.alwaysShowFloatWidget);
  const floatWidgetBg = useSettingsStore((s) => s.floatWidgetBg);
  const floatWidgetOpacity = useSettingsStore((s) => s.floatWidgetOpacity);
  const floatWidgetTextColor = useSettingsStore((s) => s.floatWidgetTextColor);

  const chunkPromisesRef = useRef<Promise<void>[]>([]);
  const completedTextsRef = useRef<Map<number, string>>(new Map());
  const nextToAppendRef = useRef(0);
  const rawTextRef = useRef("");
  const durationRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sessionActiveRef = useRef(false);
  const isPausedRef = useRef(false);
  const lastActivityRef = useRef<number>(Date.now());
  const autoStopTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Stores all session-scoped Tauri event unlisteners
  const sessionListenersRef = useRef<Array<() => void>>([]);
  // True when recording started with Swor frontmost → insert into Swor's own field.
  const selfTargetRef = useRef(false);
  // The editable element focused at record start (paste-at-origin target).
  const focusedElRef = useRef<HTMLElement | null>(null);

  // Show/hide widget when always-show setting changes
  useEffect(() => {
    if (alwaysShowFloatWidget) {
      void showVolumeFloat();
      void emitFloatConfig();
      void emitFloatStatus("idle");
    } else if (!sessionActiveRef.current) {
      void hideVolumeFloat();
    }
  }, [alwaysShowFloatWidget]);

  // Push float config to float window whenever any visual setting changes
  useEffect(() => {
    void emitFloatConfig();
  }, [floatWidgetBg, floatWidgetOpacity, floatWidgetTextColor]);

  function stopTimer() {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (autoStopTimerRef.current !== null) {
      clearInterval(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
  }

  function cleanupSessionListeners() {
    for (const unlisten of sessionListenersRef.current) unlisten();
    sessionListenersRef.current = [];
  }

  function appendText(text: string) {
    rawTextRef.current = rawTextRef.current ? `${rawTextRef.current} ${text.trim()}` : text.trim();
  }

  const tryFlushInOrder = useCallback(() => {
    while (completedTextsRef.current.has(nextToAppendRef.current)) {
      const text = completedTextsRef.current.get(nextToAppendRef.current) ?? "";
      if (text) appendText(text);
      nextToAppendRef.current++;
    }
  }, []);

  async function processChunk(blob: Blob, index: number, config: STTConfig): Promise<void> {
    async function attempt(): Promise<string> {
      return transcribeChunk(blob, config, index);
    }
    try {
      const text = await attempt();
      completedTextsRef.current.set(index, text);
      tryFlushInOrder();
    } catch {
      try {
        const text = await attempt();
        completedTextsRef.current.set(index, text);
        tryFlushInOrder();
      } catch {
        completedTextsRef.current.set(index, `[chunk ${index + 1} unavailable]`);
        tryFlushInOrder();
      }
    }
  }

  const stop = useCallback(async (): Promise<void> => {
    if (!sessionActiveRef.current) return;
    sessionActiveRef.current = false;
    isPausedRef.current = false;

    setStatus("processing");
    stopTimer();
    cleanupSessionListeners();

    const duration = durationRef.current;

    await emitFloatStatus("processing");
    await audioRecorderSvc.stopRecording();
    await Promise.allSettled(chunkPromisesRef.current);
    tryFlushInOrder();

    const rawText = rawTextRef.current;

    if (!rawText.trim()) {
      await resetOrHideFloat();
      setStatus("idle");
      return;
    }

    try {
      const settings = useSettingsStore.getState();
      const lang = useRecordingStore.getState().language;
      const tone = useRecordingStore.getState().toneMode;

      const finalText = await runEnabledActions(rawText, tone, lang, settings);

      let pasteResult: QuickRecordResult;
      if (selfTargetRef.current) {
        // Paste-at-origin: insert straight into Swor's own focused field.
        // No clipboard round-trip, no app switch.
        await hideVolumeFloat();
        if (insertTextIntoFocusedEl(focusedElRef.current, finalText)) {
          pasteResult = "pasted";
        } else {
          // Field couldn't accept text — fall back to the clipboard.
          try {
            const { writeText } = await import("@tauri-apps/plugin-clipboard-manager");
            await writeText(finalText);
          } catch {
            // ignore
          }
          pasteResult = "copied";
        }
      } else {
        // External app: copyAndPaste writes to clipboard, then hide_and_paste
        // atomically hides float → restores focus → waits → Cmd+V (Rust-side).
        pasteResult = await copyAndPaste(finalText);

        // If keepInClipboard is off and paste succeeded, wipe the clipboard.
        if (!settings.keepInClipboard && pasteResult === "pasted") {
          try {
            const { writeText } = await import("@tauri-apps/plugin-clipboard-manager");
            await writeText("");
          } catch {
            // ignore
          }
        }
      }

      if (settings.autoSaveHistory) {
        await saveTranscript({
          id: crypto.randomUUID(),
          createdAt: new Date().toISOString(),
          durationSeconds: duration,
          language: lang,
          toneMode: tone,
          rawText,
          cleanText: finalText,
          wordCount: finalText
            .trim()
            .split(/\s+/)
            .filter((w) => w.length > 0).length,
          plan: "free",
        });
        globalThis.dispatchEvent(new CustomEvent("transcript-saved"));
      }

      setResult(pasteResult);
      await reshowFloatIfAlwaysOn();
    } catch {
      setResult("failed");
    }

    await exitRecordingKeepalive();
    await endRecordingActivity();
    setStatus("idle");
  }, [tryFlushInOrder]);

  const cancel = useCallback(async (): Promise<void> => {
    if (!sessionActiveRef.current) return;
    sessionActiveRef.current = false;
    isPausedRef.current = false;
    stopTimer();
    cleanupSessionListeners();
    await audioRecorderSvc.stopRecording();
    await resetOrHideFloat();
    await exitRecordingKeepalive();
    await endRecordingActivity();
    setResult("cancelled");
    setStatus("idle");
  }, []);

  const pause = useCallback(async (): Promise<void> => {
    if (!sessionActiveRef.current || isPausedRef.current) return;
    isPausedRef.current = true;
    audioRecorderSvc.pauseRecording();
    setStatus("paused");
    await emitFloatStatus("paused");
  }, []);

  const resume = useCallback(async (): Promise<void> => {
    if (!sessionActiveRef.current || !isPausedRef.current) return;
    isPausedRef.current = false;
    lastActivityRef.current = Date.now(); // Reset silence timer on resume
    audioRecorderSvc.resumeRecording();
    setStatus("recording");
    await emitFloatStatus("recording");
  }, []);

  const start = useCallback(async (): Promise<void> => {
    const settings = useSettingsStore.getState();
    const lang = useRecordingStore.getState().language;
    const config = getSTTConfig(settings, lang);

    if (config.provider === "device") {
      setResult("failed");
      return;
    }

    // Reset state
    chunkPromisesRef.current = [];
    completedTextsRef.current = new Map();
    nextToAppendRef.current = 0;
    rawTextRef.current = "";
    durationRef.current = 0;
    isPausedRef.current = false;
    lastActivityRef.current = Date.now();
    sessionActiveRef.current = true;

    setStatus("recording");
    setResult(null);

    // Keep background timers alive for the whole session (works even when Swor
    // is behind another app or hidden to tray).
    await beginRecordingActivity();

    // Capture the editable field focused right now (paste-at-origin for in-Swor
    // dictation). Done BEFORE showing the float, which may steal focus.
    const active = document.activeElement;
    focusedElRef.current = active instanceof HTMLElement ? active : null;

    // Save the frontmost app BEFORE showing float (which may steal focus).
    // Returns true when Swor itself is frontmost → paste into Swor's own field.
    selfTargetRef.current = await saveFocus();

    // When recording into ANOTHER app, Swor goes to the background and WebKit
    // would suspend its page (timer stuck at 00:00). Keep it alive with an
    // invisible floating overlay. Not needed when Swor is the foreground target.
    if (!selfTargetRef.current) {
      await enterRecordingKeepalive();
    }

    await showVolumeFloat();
    await emitFloatConfig();
    await emitFloatStatus("recording");

    // Register session-scoped float window event listeners
    try {
      const { listen } = await import("@tauri-apps/api/event");
      const [unlistenCancel, unlistenStop, unlistenPause, unlistenResume] = await Promise.all([
        listen("cancel-recording", () => void cancel()),
        listen("stop-recording", () => void stop()),
        listen("pause-recording", () => void pause()),
        listen("resume-recording", () => void resume()),
      ]);
      sessionListenersRef.current = [unlistenCancel, unlistenStop, unlistenPause, unlistenResume];
    } catch {
      // Not in Tauri — no float window events
    }

    // Duration timer — only ticks when not paused
    timerRef.current = setInterval(() => {
      if (!isPausedRef.current) durationRef.current += 1;
    }, 1_000);

    // Auto-stop on 3s silence — skipped while paused
    autoStopTimerRef.current = setInterval(() => {
      if (
        sessionActiveRef.current &&
        !isPausedRef.current &&
        Date.now() - lastActivityRef.current >= AUTO_STOP_SILENCE_MS
      ) {
        void stop();
      }
    }, 500);

    try {
      await audioRecorderSvc.startRecording(
        (blob, index) => {
          if (!sessionActiveRef.current) return;
          const promise = processChunk(blob, index, config);
          chunkPromisesRef.current.push(promise);
        },
        {
          onVolumeLevel: (level: number) => {
            if (!sessionActiveRef.current || isPausedRef.current) return;
            if (level > SILENCE_THRESHOLD) {
              lastActivityRef.current = Date.now();
            }
            void (async () => {
              try {
                const { emit } = await import("@tauri-apps/api/event");
                await emit("volume-level", {
                  level,
                  elapsed: durationRef.current,
                });
              } catch {
                // Not in Tauri — ignore
              }
            })();
          },
        }
      );
    } catch {
      sessionActiveRef.current = false;
      isPausedRef.current = false;
      stopTimer();
      cleanupSessionListeners();
      await resetOrHideFloat();
      setResult("failed");
      setStatus("idle");
    }
  }, [cancel, pause, resume, stop, tryFlushInOrder]);

  // Listen for mic-click start events from the float window (always-show mode)
  useEffect(() => {
    if (!alwaysShowFloatWidget) return;
    let unlisten: (() => void) | null = null;
    void (async () => {
      try {
        const { listen } = await import("@tauri-apps/api/event");
        unlisten = await listen("start-recording", () => {
          if (!sessionActiveRef.current) void start();
        });
      } catch {
        // Not in Tauri
      }
    })();
    return () => unlisten?.();
  }, [alwaysShowFloatWidget, start]);

  const clearResult = useCallback(() => setResult(null), []);

  return { start, stop, cancel, pause, resume, status, result, clearResult };
}
