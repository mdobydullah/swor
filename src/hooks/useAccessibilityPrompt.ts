import { useCallback, useEffect, useState } from "react";
import { showMainWindow } from "../services/floatWindowService";
import {
  getAccessibilityStatus,
  onWindowFocus,
  requestAccessibilityAccess,
} from "../services/permissionService";
import { useSettingsStore } from "../stores/settingsStore";

const GRANTED_VISIBLE_MS = 2_500;

export interface AccessibilityPrompt {
  /**
   * "explain": why access is needed. "steps": System Settings was opened.
   * "still-missing": the user came back without access. "granted": done.
   */
  phase: "explain" | "steps" | "still-missing" | "granted";
  /** System Settings pane that controls the access. */
  pane: string;
}

const isMac = typeof navigator !== "undefined" && /mac/i.test(navigator.userAgent);

/** Explains, once, the macOS permission that pasting into other apps needs. */
export function useAccessibilityPrompt() {
  const [prompt, setPrompt] = useState<AccessibilityPrompt | null>(null);

  /**
   * Whether a quick record may start. If not, the explanation is on screen instead.
   * Once the user has been told, recording always starts: the text is then copied
   * and the float says why it wasn't pasted.
   */
  const allowRecording = useCallback(async (): Promise<boolean> => {
    const { accessibilityExplained, afterDictation } = useSettingsStore.getState();
    // Copying needs no permission
    if (!isMac || accessibilityExplained || afterDictation === "copy") return true;
    const { granted, pane } = await getAccessibilityStatus();
    if (granted) {
      setPrompt((p) => p && { ...p, phase: "granted" });
      return true;
    }
    setPrompt((p) => p ?? { phase: "explain", pane });
    await showMainWindow();
    return false;
  }, []);

  const dismiss = useCallback(() => {
    setPrompt(null);
    useSettingsStore.getState().setAccessibilityExplained(true);
  }, []);

  const openSettings = useCallback(() => {
    setPrompt((p) => p && { ...p, phase: "steps" });
    void requestAccessibilityAccess();
  }, []);

  const phase = prompt?.phase;
  const waiting = phase !== undefined && phase !== "granted";

  // The user comes back from System Settings
  useEffect(() => {
    if (!waiting) return;
    return onWindowFocus(async () => {
      const { granted } = await getAccessibilityStatus();
      setPrompt((p) => {
        if (!p) return p;
        if (granted) return { ...p, phase: "granted" };
        return p.phase === "steps" ? { ...p, phase: "still-missing" } : p;
      });
    });
  }, [waiting]);

  useEffect(() => {
    if (phase !== "granted") return;
    const timer = setTimeout(dismiss, GRANTED_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [phase, dismiss]);

  return { prompt, allowRecording, openSettings, dismiss };
}
