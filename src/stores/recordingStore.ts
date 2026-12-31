import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { createTauriStorage } from "../lib/tauriStorage";
import { DEFAULT_TONE_ID } from "../lib/tones";

interface RecordingStore {
  isRecording: boolean;
  duration: number;
  language: string;
  /** The id of the chosen tone, which may be off or deleted. Use it through `getToneInUse`. */
  toneMode: string;
  selectedActionIds: string[];
  setIsRecording: (val: boolean) => void;
  setDuration: (val: number) => void;
  setLanguage: (lang: string) => void;
  setToneMode: (id: string) => void;
  setSelectedActionIds: (ids: string[]) => void;
}

export const useRecordingStore = create<RecordingStore>()(
  persist(
    (set) => ({
      isRecording: false,
      duration: 0,
      language: "auto",
      toneMode: DEFAULT_TONE_ID,
      selectedActionIds: ["text-cleanup"],
      setIsRecording: (val) => set({ isRecording: val }),
      setDuration: (val) => set({ duration: val }),
      setLanguage: (lang) => set({ language: lang }),
      setToneMode: (id) => set({ toneMode: id }),
      setSelectedActionIds: (ids) => set({ selectedActionIds: ids }),
    }),
    {
      name: "recording-prefs",
      storage: createJSONStorage(() => createTauriStorage("recording.json")),
      partialize: (state) => ({
        language: state.language,
        toneMode: state.toneMode,
        selectedActionIds: state.selectedActionIds,
      }),
    }
  )
);
