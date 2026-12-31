import { useLayoutEffect } from "react";
import { useRecordingStore } from "../stores/recordingStore";
import { useSettingsStore } from "../stores/settingsStore";

/**
 * Start with the default language and tone when the app launches and whenever a default changes.
 * In between, the last choice on the Record screen or in Notes stays. Mount once, after hydration.
 */
export function useRecordingDefaults() {
  const defaultLanguage = useSettingsStore((s) => s.defaultLanguage);
  const defaultToneMode = useSettingsStore((s) => s.defaultToneMode);
  const setLanguage = useRecordingStore((s) => s.setLanguage);
  const setToneMode = useRecordingStore((s) => s.setToneMode);

  // Two effects: changing one default leaves the other choice alone
  useLayoutEffect(() => {
    setLanguage(defaultLanguage);
  }, [defaultLanguage, setLanguage]);
  useLayoutEffect(() => {
    setToneMode(defaultToneMode);
  }, [defaultToneMode, setToneMode]);
}
