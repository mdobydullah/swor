import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  describeMicError,
  isRecorderBusy,
  monitorMicrophone,
  onRecorderBusyChange,
} from "../services/audioRecorderService";
import { listMicrophones, onMicrophonesChange } from "../services/microphoneService";
import { useSettingsStore } from "../stores/settingsStore";
import type { Microphone } from "../types/microphone";

type LevelListener = (level: number, threshold: number) => void;
/** Like `SubscribeToLevel`, with the level below which it is silence. */
export type SubscribeToThreshold = (listener: LevelListener) => () => void;

function onWindowFocusChange(listener: () => void): () => void {
  window.addEventListener("focus", listener);
  window.addEventListener("blur", listener);
  return () => {
    window.removeEventListener("focus", listener);
    window.removeEventListener("blur", listener);
  };
}

function haveSameDevices(a: readonly Microphone[], b: readonly Microphone[]): boolean {
  return a.length === b.length && a.every((m) => b.some((n) => n.deviceId === m.deviceId));
}

/**
 * The microphones to choose from and the level of the chosen one. While mounted it keeps the
 * microphone open, but only when the user has allowed that before or calls `check`, while the
 * window is in use and while nothing is being recorded.
 */
export function useMicrophoneCheck() {
  const selectedId = useSettingsStore((s) => s.microphone?.deviceId ?? null);

  /** Null while the system doesn't name them. */
  const [microphones, setMicrophones] = useState<Microphone[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  /** 0 until asked for. Every change opens the microphone again. */
  const [attempt, setAttempt] = useState(0);

  const isBusy = useSyncExternalStore(onRecorderBusyChange, isRecorderBusy);
  const isFocused = useSyncExternalStore(onWindowFocusChange, () => document.hasFocus());

  const listenersRef = useRef(new Set<LevelListener>());
  const subscribeToLevel = useCallback<SubscribeToThreshold>((listener) => {
    const listeners = listenersRef.current;
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  // ─── The list ───

  const knownRef = useRef<Microphone[] | null>(null);
  const refresh = useCallback(async () => {
    const next = await listMicrophones().catch(() => null);
    const known = knownRef.current;
    knownRef.current = next;
    setMicrophones(next);
    // The chosen one may be back or gone and the system may have a new default
    if (known && next && !haveSameDevices(known, next)) setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    void refresh();
    return onMicrophonesChange(() => void refresh());
  }, [refresh]);

  // ─── The level ───

  // Never the reason macOS asks for permission without the user having pressed anything
  const mayOpen = microphones !== null || selectedId !== null || attempt > 0;
  const shouldOpen = mayOpen && isFocused && !isBusy;

  // biome-ignore lint/correctness/useExhaustiveDependencies: another choice or attempt opens it again
  useEffect(() => {
    if (!shouldOpen) return;
    const controller = new AbortController();
    const { signal } = controller;

    monitorMicrophone((level, threshold) => {
      for (const listener of listenersRef.current) listener(level, threshold);
    }, signal).then(
      () => {
        if (signal.aborted) return;
        setError(null);
        setIsOpen(true);
        // Now that it is allowed, the system names them
        void refresh();
      },
      (err: unknown) => {
        if (!signal.aborted) setError(describeMicError(err));
      }
    );

    // At once and not with the next render: two open microphones can disturb each other
    const release = () => controller.abort();
    const unsubscribe = onRecorderBusyChange(release);
    return () => {
      unsubscribe();
      release();
      setIsOpen(false);
    };
  }, [shouldOpen, selectedId, attempt, refresh]);

  return {
    microphones,
    error,
    /** Whether levels are coming in. */
    isOpen,
    isRecording: isBusy,
    subscribeToLevel,
    /** Open the microphone, which makes the system ask for permission the first time. */
    check: () => setAttempt((n) => n + 1),
  };
}
