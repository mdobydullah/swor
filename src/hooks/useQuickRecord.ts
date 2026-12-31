import { useCallback, useEffect, useRef, useState } from "react";
import { countWords } from "../lib/formatters";
import { getCustomName } from "../lib/languages";
import { shortcutToBadges } from "../lib/shortcut";
import { getToneInUse } from "../lib/tones";
import * as audioRecorderSvc from "../services/audioRecorderService";
import {
  type FloatNotice,
  beginRecordingActivity,
  endRecordingActivity,
  enterRecordingKeepalive,
  exitRecordingKeepalive,
  hideVolumeFloat,
  onFloatRequest,
  saveFocus,
  sendToFloat,
  showFloatNotice,
  showVolumeFloat,
} from "../services/floatWindowService";
import { cleanText, resolveIntelligence } from "../services/llmService";
import { describeMissingMicrophone } from "../services/microphoneService";
import { type PasteOutcome, copyAndPaste, copyText } from "../services/shortcutService";
import { type Cue, playCue } from "../services/soundService";
import { saveTranscript } from "../services/storageService";
import { checkBackgroundSTTReady, getSTTConfig, transcribeChunk } from "../services/sttService";
import type { STTConfig } from "../services/sttService";
import { useRecordingStore } from "../stores/recordingStore";
import { type Settings, type TextEnding, useSettingsStore } from "../stores/settingsStore";
import type { Tone } from "../types/tone";

export type QuickRecordStatus = "idle" | "recording" | "paused" | "processing";
export type QuickRecordResult = "pasted" | "copied" | "failed" | "cancelled" | null;
/** Why a quick record didn't go as expected, written for the user. */
export type QuickRecordNotice = FloatNotice;

interface SessionOutcome {
  result: QuickRecordResult;
  notice: QuickRecordNotice | null;
}

/** A recording started by holding the shortcut. */
export interface Hold {
  /** Whether the keys were let go. */
  isReleased: () => boolean;
}

/**
 * The silence that ends a recording while the shortcut is held. Holding means "still talking", so
 * the user's own limit doesn't apply. But the system may not report that the keys were let go.
 */
const HELD_SILENCE_STOP_SECONDS = 60;

/** The sound for an ending that isn't the usual one. */
const ENDING_CUES: Partial<Record<NonNullable<QuickRecordResult>, Cue>> = {
  cancelled: "cancel",
  failed: "error",
};

const TEXT_ENDINGS: Record<TextEnding, string> = { none: "", space: " ", newline: "\n" };

/**
 * Run the selected actions on dictated text. Without a usable Intelligence provider the text
 * comes back unedited and `onError` stays silent: Settings and the action picker explain it.
 */
export async function runEnabledActions(
  text: string,
  tone: Tone,
  lang: string,
  settings: ReturnType<typeof useSettingsStore.getState>,
  onError?: (err: unknown) => void
): Promise<string> {
  const { selectedActionIds } = useRecordingStore.getState();

  // Run only selected actions in selected order, skip disabled ones
  const actionsToRun = selectedActionIds
    .map((id) => settings.aiActions.find((a) => a.id === id))
    .filter((a): a is NonNullable<typeof a> => !!a && a.enabled);

  if (actionsToRun.length === 0) return text;

  const intelligence = resolveIntelligence(settings);
  if (!intelligence.ready) return text;

  const language = { code: lang, name: getCustomName(lang, settings.languages) };
  const dictionary = {
    terms: settings.dictionaryTerms,
    replacements: settings.dictionaryReplacements,
  };
  let result = text;
  for (const action of actionsToRun) {
    try {
      result = await cleanText(result, tone, language, intelligence.config, dictionary, action);
    } catch (err) {
      // Action failed: keep current text and continue
      onError?.(err);
    }
  }
  return result;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function sendFloatConfig(): Promise<void> {
  const settings = useSettingsStore.getState();
  return sendToFloat("float-config", {
    bg: settings.floatWidgetBg,
    opacity: settings.floatWidgetOpacity,
    textColor: settings.floatWidgetTextColor,
    shortcut: settings.dictationShortcut ? shortcutToBadges(settings.dictationShortcut) : [],
    holds: settings.shortcutMode === "hold",
    alwaysShow: settings.alwaysShowFloatWidget,
    pastes: settings.afterDictation === "paste",
  });
}

/** Return the float to its resting state: idle when it is always shown, else hidden. */
async function restFloat(): Promise<void> {
  if (!useSettingsStore.getState().alwaysShowFloatWidget) return hideVolumeFloat();
  await sendToFloat("recording-status", { status: "idle" });
  await showVolumeFloat();
}

/** Paste shortcut as the user sees it on their keyboard. */
function pasteKeys(): string {
  const badges = shortcutToBadges("CommandOrControl+V");
  return badges.join(badges[0] === "⌘" ? "" : "+");
}

/** Whether the user can type into this element. */
function isTextField(el: HTMLElement | null): boolean {
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) {
    // Only text-like inputs have a selection
    return el.selectionStart !== null && !el.readOnly && !el.disabled;
  }
  return el?.isContentEditable ?? false;
}

/**
 * Insert text directly into a focused input/textarea/contenteditable.
 * Uses the native value setter + an `input` event so React controlled
 * components (e.g. the notes editor) pick up the change. Returns false if the
 * element can't accept text (caller should fall back to clipboard).
 */
function insertTextIntoFocusedEl(el: HTMLElement | null, text: string): boolean {
  // Also when its page was left during the recording
  if (!el?.isConnected || !isTextField(el)) return false;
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
  const [notice, setNotice] = useState<QuickRecordNotice | null>(null);
  const alwaysShowFloatWidget = useSettingsStore((s) => s.alwaysShowFloatWidget);
  const floatWidgetBg = useSettingsStore((s) => s.floatWidgetBg);
  const floatWidgetOpacity = useSettingsStore((s) => s.floatWidgetOpacity);
  const floatWidgetTextColor = useSettingsStore((s) => s.floatWidgetTextColor);
  const dictationShortcut = useSettingsStore((s) => s.dictationShortcut);
  const shortcutMode = useSettingsStore((s) => s.shortcutMode);
  const afterDictation = useSettingsStore((s) => s.afterDictation);

  const chunkPromisesRef = useRef<Promise<void>[]>([]);
  const completedTextsRef = useRef<Map<number, string>>(new Map());
  const nextToAppendRef = useRef(0);
  const rawTextRef = useRef("");
  const durationRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // True from start() until the session has been fully cleaned up.
  const busyRef = useRef(false);
  // True while audio is wanted, i.e. until stop() or cancel().
  const sessionActiveRef = useRef(false);
  const cancelledRef = useRef(false);
  // Settles once the current session's recorder is running or failed to start.
  const setupRef = useRef<Promise<void>>(Promise.resolve());
  // First thing that went wrong in this session.
  const failureRef = useRef<string | null>(null);
  // Set when the system default had to stand in for the chosen microphone.
  const missingMicRef = useRef<string | null>(null);
  const isPausedRef = useRef(false);
  const isHeldRef = useRef(false);
  const lastActivityRef = useRef<number>(Date.now());
  const autoStopTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Stores all session-scoped float event unlisteners
  const sessionListenersRef = useRef<Array<() => void>>([]);
  // True when the text goes into Swor's own field rather than another app.
  const selfTargetRef = useRef(false);
  // The editable element focused at record start (paste-at-origin target).
  const focusedElRef = useRef<HTMLElement | null>(null);

  const statusRef = useRef(status);
  statusRef.current = status;

  // Show/hide widget when always-show setting changes
  useEffect(() => {
    if (alwaysShowFloatWidget) void showVolumeFloat();
    else if (!busyRef.current) void hideVolumeFloat();
  }, [alwaysShowFloatWidget]);

  // Push float config whenever a setting it displays changes
  // biome-ignore lint/correctness/useExhaustiveDependencies: sendFloatConfig reads these from the store
  useEffect(() => {
    void sendFloatConfig();
  }, [
    afterDictation,
    alwaysShowFloatWidget,
    dictationShortcut,
    floatWidgetBg,
    floatWidgetOpacity,
    floatWidgetTextColor,
    shortcutMode,
  ]);

  // The float's page can load after the pushes above or reload, so it asks when ready
  useEffect(() => {
    const sendState = () => {
      void sendFloatConfig();
      void sendToFloat("recording-status", { status: statusRef.current });
    };
    return onFloatRequest("float-ready", sendState, sendState);
  }, []);

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (autoStopTimerRef.current !== null) {
      clearInterval(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
  }, []);

  const cleanupSessionListeners = useCallback(() => {
    for (const unlisten of sessionListenersRef.current) unlisten();
    sessionListenersRef.current = [];
  }, []);

  const appendText = useCallback((text: string) => {
    rawTextRef.current = rawTextRef.current ? `${rawTextRef.current} ${text.trim()}` : text.trim();
  }, []);

  const tryFlushInOrder = useCallback(() => {
    while (completedTextsRef.current.has(nextToAppendRef.current)) {
      const text = completedTextsRef.current.get(nextToAppendRef.current) ?? "";
      if (text) appendText(text);
      nextToAppendRef.current++;
    }
  }, [appendText]);

  async function processChunk(
    chunk: audioRecorderSvc.AudioChunk,
    config: STTConfig
  ): Promise<void> {
    let text = "";
    try {
      text = await transcribeChunk(chunk, config);
    } catch (err) {
      // Contributes no text: the failure is reported when the session ends
      failureRef.current ??= errorMessage(err);
    }
    completedTextsRef.current.set(chunk.index, text);
    tryFlushInOrder();
  }

  /** The only way a session ends, so nothing acquired by start() can stay behind. */
  const endSession = useCallback(
    async (outcome: SessionOutcome): Promise<void> => {
      sessionActiveRef.current = false;
      isPausedRef.current = false;
      stopTimer();
      cleanupSessionListeners();
      const cue = outcome.result && ENDING_CUES[outcome.result];
      const played = cue ? playCue(cue) : Promise.resolve();
      try {
        // Before releasing the activity: this page may be suspended right after
        if (outcome.notice) await showFloatNotice(outcome.notice);
        else await restFloat();
        await played;
      } finally {
        await Promise.all([exitRecordingKeepalive(), endRecordingActivity()]);
        setResult(outcome.result);
        setNotice(outcome.notice);
        setStatus("idle");
        busyRef.current = false;
      }
    },
    [cleanupSessionListeners, stopTimer]
  );

  /** Put the text where the cursor was at record start. Rejects if it ended up nowhere. */
  async function pasteText(text: string, keepInClipboard: boolean): Promise<PasteOutcome> {
    if (selfTargetRef.current) {
      // Paste-at-origin: insert straight into Swor's own focused field.
      // No clipboard round-trip, no app switch.
      await hideVolumeFloat();
      if (insertTextIntoFocusedEl(focusedElRef.current, text)) return { result: "pasted" };
      await copyText(text);
      return { result: "copied", reason: "No text field was selected in Swor." };
    }

    return copyAndPaste(text, keepInClipboard);
  }

  /** Paste or copy the text, as the user chose. Rejects if it ended up nowhere. */
  async function deliverText(
    text: string,
    { afterDictation, textEnding, keepInClipboard }: Settings
  ): Promise<{ result: PasteOutcome["result"]; message: string | null }> {
    if (afterDictation === "copy") {
      await copyText(text);
      const message = `The text is on your clipboard. Press ${pasteKeys()} to paste it.`;
      return { result: "copied", message };
    }
    const outcome = await pasteText(text + TEXT_ENDINGS[textEnding], keepInClipboard);
    if (outcome.result === "pasted") return { result: "pasted", message: null };
    const message = `Couldn't paste. The text is on your clipboard: press ${pasteKeys()} to paste it. ${outcome.reason}`;
    return { result: "copied", message };
  }

  /** Clean up, deliver and save what was transcribed. */
  async function finishDictation(): Promise<SessionOutcome> {
    const rawText = rawTextRef.current;
    const failure = failureRef.current;
    const missingMic = missingMicRef.current;

    if (!rawText.trim()) {
      if (failure !== null) {
        const message = [failure, missingMic].filter(Boolean).join("\n");
        return { result: "failed", notice: { kind: "error", message } };
      }
      // Possibly why nothing was heard
      return { result: null, notice: missingMic ? { kind: "info", message: missingMic } : null };
    }

    const settings = useSettingsStore.getState();
    const { language: lang, toneMode } = useRecordingStore.getState();
    const tone = getToneInUse(toneMode, settings.tones);

    let kind: QuickRecordNotice["kind"] = "info";
    const messages: string[] = [];
    if (failure !== null) {
      kind = "error";
      messages.push(`Part of the recording couldn't be transcribed: ${failure}`);
    }

    const cleanupFailures: string[] = [];
    const finalText = await runEnabledActions(rawText, tone, lang, settings, (err) => {
      cleanupFailures.push(errorMessage(err));
    });
    if (cleanupFailures.length > 0) {
      messages.push(`AI cleanup didn't finish, so the text may be unedited: ${cleanupFailures[0]}`);
    }

    let result: QuickRecordResult;
    try {
      const outcome = await deliverText(finalText, settings);
      result = outcome.result;
      if (outcome.message !== null) messages.unshift(outcome.message);
    } catch (err) {
      result = "failed";
      kind = "error";
      const action = settings.afterDictation === "copy" ? "copy" : "paste or copy";
      messages.unshift(`Couldn't ${action} the text: ${errorMessage(err)}`);
    }

    if (missingMic !== null) messages.push(missingMic);

    if (settings.autoSaveHistory) {
      try {
        await saveTranscript({
          id: crypto.randomUUID(),
          createdAt: new Date().toISOString(),
          durationSeconds: durationRef.current,
          language: lang,
          languageName: getCustomName(lang, settings.languages),
          toneMode: tone.id,
          toneName: tone.name,
          rawText,
          cleanText: finalText,
          wordCount: countWords(finalText),
        });
        globalThis.dispatchEvent(new CustomEvent("transcript-saved"));
        if (result === "failed") messages.push("It is saved in History.");
      } catch (err) {
        messages.push(`Couldn't save to History: ${errorMessage(err)}`);
      }
    }

    return {
      result,
      notice: messages.length > 0 ? { kind, message: messages.join("\n") } : null,
    };
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: finishDictation only reads refs and stores
  const stop = useCallback(async (): Promise<void> => {
    if (!sessionActiveRef.current) return;
    sessionActiveRef.current = false;
    isPausedRef.current = false;
    setStatus("processing");
    stopTimer();
    cleanupSessionListeners();

    let outcome: SessionOutcome;
    try {
      await sendToFloat("recording-status", { status: "processing" });
      // Stopping a recorder that is still starting would leave it running
      await setupRef.current;
      await audioRecorderSvc.stopRecording();
      // Only now that the microphone is released
      const played = playCue("stop");
      await Promise.allSettled(chunkPromisesRef.current);
      tryFlushInOrder();
      outcome = await finishDictation();
      await played;
    } catch (err) {
      outcome = { result: "failed", notice: { kind: "error", message: errorMessage(err) } };
    }
    await endSession(outcome);
  }, [cleanupSessionListeners, endSession, stopTimer, tryFlushInOrder]);

  const cancel = useCallback(async (): Promise<void> => {
    if (!sessionActiveRef.current) return;
    sessionActiveRef.current = false;
    cancelledRef.current = true;
    stopTimer();
    cleanupSessionListeners();
    try {
      await restFloat();
      await setupRef.current;
      await audioRecorderSvc.stopRecording();
    } finally {
      await endSession({ result: "cancelled", notice: null });
    }
  }, [cleanupSessionListeners, endSession, stopTimer]);

  const pause = useCallback(async (): Promise<void> => {
    if (!sessionActiveRef.current || isPausedRef.current) return;
    isPausedRef.current = true;
    audioRecorderSvc.pauseRecording();
    setStatus("paused");
    await sendToFloat("recording-status", { status: "paused" });
  }, []);

  const resume = useCallback(async (): Promise<void> => {
    if (!sessionActiveRef.current || !isPausedRef.current) return;
    isPausedRef.current = false;
    lastActivityRef.current = Date.now(); // Reset silence timer on resume
    audioRecorderSvc.resumeRecording();
    setStatus("recording");
    await sendToFloat("recording-status", { status: "recording" });
  }, []);

  /** Everything from taking focus to a running recorder. Rejects if the mic can't start. */
  async function setUpRecording(config: STTConfig, fromFloat: boolean): Promise<void> {
    // Keep background timers alive for the whole session (works even when Swor
    // is behind another app or hidden to tray).
    await beginRecordingActivity();
    const played = playCue("start");

    // Capture the editable field focused right now (paste-at-origin for in-Swor
    // dictation).
    const active = document.activeElement;
    focusedElRef.current = active instanceof HTMLElement ? active : null;

    // Choose the paste target BEFORE showing the float.
    selfTargetRef.current = await saveFocus({
      fromFloat,
      inTextField: isTextField(focusedElRef.current),
    });

    // When recording into ANOTHER app, Swor goes to the background and WebKit
    // would suspend its page (timer stuck at 00:00). Keep it alive with an
    // invisible floating overlay. Not needed when Swor is the foreground target.
    if (!selfTargetRef.current) {
      await enterRecordingKeepalive();
    }

    await showVolumeFloat();
    await sendFloatConfig();
    // stop() may already have moved the float on
    if (sessionActiveRef.current) {
      await sendToFloat("recording-status", { status: "recording" });
      sessionListenersRef.current = [
        onFloatRequest("cancel-recording", () => void cancel()),
        onFloatRequest("stop-recording", () => void stop()),
        onFloatRequest("pause-recording", () => void pause()),
        onFloatRequest("resume-recording", () => void resume()),
      ];
    }

    // Opening the microphone earlier would record the sound
    await played;
    const missing = await audioRecorderSvc.startRecording(
      (chunk) => {
        if (cancelledRef.current) return;
        // The last chunk arrives after stop(). When nothing was said since the
        // previous one, skip it: speech models invent text for silence.
        if (!chunk.hasSound) {
          completedTextsRef.current.set(chunk.index, "");
          return;
        }
        chunkPromisesRef.current.push(processChunk(chunk, config));
      },
      {
        onVolumeLevel: (level, isSilent) => {
          if (!sessionActiveRef.current || isPausedRef.current) return;
          if (!isSilent) lastActivityRef.current = Date.now();
          void sendToFloat("volume-level", { level, elapsed: durationRef.current });
        },
      }
    );

    if (missing) missingMicRef.current = describeMissingMicrophone(missing);
    if (!sessionActiveRef.current) return;

    // Only now: waiting for the microphone permission prompt is not silence
    lastActivityRef.current = Date.now();

    // Duration timer: only ticks when not paused
    timerRef.current = setInterval(() => {
      if (!isPausedRef.current) durationRef.current += 1;
    }, 1_000);

    // Auto-stop on silence, skipped while paused
    autoStopTimerRef.current = setInterval(() => {
      const silenceStop = isHeldRef.current
        ? HELD_SILENCE_STOP_SECONDS
        : useSettingsStore.getState().silenceStop;
      if (
        silenceStop > 0 &&
        sessionActiveRef.current &&
        !isPausedRef.current &&
        Date.now() - lastActivityRef.current >= silenceStop * 1_000
      ) {
        void stop();
      }
    }, 500);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: setUpRecording only uses refs and the callbacks below
  const start = useCallback(
    async (source: "shortcut" | "float" = "shortcut", hold?: Hold): Promise<void> => {
      if (busyRef.current) return;
      busyRef.current = true;
      setResult(null);
      setNotice(null);

      const config = getSTTConfig(
        useSettingsStore.getState(),
        useRecordingStore.getState().language
      );
      try {
        await checkBackgroundSTTReady(config);
      } catch (err) {
        await endSession({
          result: "failed",
          notice: { kind: "error", message: errorMessage(err) },
        });
        return;
      }

      // stop() and cancel() do nothing before this point
      if (hold?.isReleased()) {
        await endSession({ result: null, notice: null });
        return;
      }

      // Reset state
      chunkPromisesRef.current = [];
      completedTextsRef.current = new Map();
      nextToAppendRef.current = 0;
      rawTextRef.current = "";
      durationRef.current = 0;
      isPausedRef.current = false;
      isHeldRef.current = hold !== undefined;
      cancelledRef.current = false;
      failureRef.current = null;
      missingMicRef.current = null;
      sessionActiveRef.current = true;
      setStatus("recording");

      const setup = setUpRecording(config, source === "float").catch((err: unknown) => {
        failureRef.current = audioRecorderSvc.describeMicError(err);
      });
      setupRef.current = setup;
      await setup;

      // If stop() or cancel() came in meanwhile, it is waiting to end the session
      if (failureRef.current !== null && sessionActiveRef.current) {
        sessionActiveRef.current = false;
        await endSession({
          result: "failed",
          notice: { kind: "error", message: failureRef.current },
        });
      }
    },
    [cancel, endSession, pause, resume, stop]
  );

  // Listen for mic-click start events from the float window (always-show mode)
  useEffect(() => {
    if (!alwaysShowFloatWidget) return;
    return onFloatRequest("start-recording", () => void start("float"));
  }, [alwaysShowFloatWidget, start]);

  const clearResult = useCallback(() => {
    setResult(null);
    setNotice(null);
  }, []);

  return { start, stop, cancel, pause, resume, status, result, notice, clearResult };
}
