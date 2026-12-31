import { useEffect, useRef } from "react";
import { addModifiers, isSameShortcut } from "../lib/shortcut";
import { createShortcutPress } from "../lib/shortcutPress";
import { registerShortcut, unregisterShortcut } from "../services/shortcutService";
import { useSettingsStore } from "../stores/settingsStore";
import { useShortcutStore } from "../stores/shortcutStore";
import type { useQuickRecord } from "./useQuickRecord";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Start, stop and cancel a quick record with the keyboard, in every app. */
export function useQuickRecordShortcuts(
  quickRecord: ReturnType<typeof useQuickRecord>,
  allowRecording: () => Promise<boolean>
): void {
  const dictationShortcut = useSettingsStore((s) => s.dictationShortcut);
  const cancelShortcut = useSettingsStore((s) => s.cancelShortcut);

  // The handlers are registered once but always need the latest status and actions
  const quickRecordRef = useRef(quickRecord);
  quickRecordRef.current = quickRecord;
  // Outlives a re-registration, so a recording held at that moment can still be ended
  const pressRef = useRef(createShortcutPress());

  // ─── Dictation shortcut ───

  useEffect(() => {
    if (!dictationShortcut) return;

    /** Let go of the recording that was held last, also while it is still starting. */
    let release = () => {};

    async function start(isHeld: boolean) {
      let isReleased = false;
      release = () => {
        isReleased = true;
      };
      if (!(await allowRecording()) || isReleased) return;
      const hold = isHeld ? { isReleased: () => isReleased } : undefined;
      await quickRecordRef.current.start("shortcut", hold);
    }

    function onPress() {
      const { shortcutMode } = useSettingsStore.getState();
      const { status, stop } = quickRecordRef.current;
      const action = pressRef.current.down(shortcutMode, status, Date.now());
      if (action === "start") void start(shortcutMode === "hold");
      if (action === "stop") void stop();
    }

    function onRelease() {
      const action = pressRef.current.up(Date.now());
      if (action === null) return;
      release();
      const { stop, cancel } = quickRecordRef.current;
      void (action === "finish" ? stop() : cancel());
    }

    const { setProblem } = useShortcutStore.getState();
    let isCurrent = true;
    registerShortcut(dictationShortcut, { onPress, onRelease }).then(
      () => {
        if (isCurrent) setProblem(null);
      },
      (err: unknown) => {
        if (isCurrent) setProblem(errorMessage(err));
      }
    );

    return () => {
      isCurrent = false;
      void unregisterShortcut(dictationShortcut);
    };
  }, [dictationShortcut, allowRecording]);

  // ─── Cancel shortcut ───

  // Find out right away whether the system takes it, not at the next recording
  useEffect(() => {
    const { setCancelProblem } = useShortcutStore.getState();
    setCancelProblem(null);
    if (!cancelShortcut) return;
    let isCurrent = true;
    registerShortcut(cancelShortcut, { onPress: () => {} }).then(
      () => unregisterShortcut(cancelShortcut),
      (err: unknown) => {
        if (isCurrent) setCancelProblem(errorMessage(err));
      }
    );
    return () => {
      isCurrent = false;
    };
  }, [cancelShortcut]);

  // Taken only while there is something to cancel: other apps need keys such as Escape
  const isActive = quickRecord.status === "recording" || quickRecord.status === "paused";
  useEffect(() => {
    if (!isActive || !cancelShortcut || isSameShortcut(cancelShortcut, dictationShortcut)) return;

    const onPress = () => void quickRecordRef.current.cancel();
    // The second one is what arrives while the dictation shortcut is held
    const whileHeld = addModifiers(cancelShortcut, dictationShortcut);
    const shortcuts = [cancelShortcut, whileHeld].filter(
      (shortcut, i, all) =>
        all.indexOf(shortcut) === i && !isSameShortcut(shortcut, dictationShortcut)
    );
    // The widget's button still cancels if one is refused
    for (const shortcut of shortcuts) registerShortcut(shortcut, { onPress }).catch(() => {});

    return () => {
      for (const shortcut of shortcuts) void unregisterShortcut(shortcut);
    };
  }, [isActive, cancelShortcut, dictationShortcut]);
}
