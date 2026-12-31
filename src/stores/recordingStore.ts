import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { createTauriStorage } from "../lib/tauriStorage";
import type { ToneMode } from "../types/tone";

interface RecordingStore {
  isRecording: boolean;
  duration: number;
  language: string;
  toneMode: ToneMode;
  selectedActionIds: string[];
  setIsRecording: (val: boolean) => void;
  setDuration: (val: number) => void;
  setLanguage: (lang: string) => void;
  setToneMode: (tone: ToneMode) => void;
  setSelectedActionIds: (ids: string[]) => void;
}

export const useRecordingStore = create<RecordingStore>()(
  persist(
    (set) => ({
      isRecording: false,
      duration: 0,
      language: "auto",
      toneMode: "casual",
      selectedActionIds: ["text-cleanup"],
      setIsRecording: (val) => set({ isRecording: val }),
      setDuration: (val) => set({ duration: val }),
      setLanguage: (lang) => set({ language: lang }),
      setToneMode: (tone) => set({ toneMode: tone }),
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
