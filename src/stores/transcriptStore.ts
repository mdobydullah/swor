import { create } from "zustand";
import type { SavedLanguage } from "../lib/languages";
import type { ToneMode } from "../types/tone";

export interface TranscriptSession {
  id: string;
  createdAt: string;
  durationSeconds: number;
  language: string;
  /** Set for custom languages, whose name is lost once the user removes them. */
  languageName?: string;
  toneMode: ToneMode;
  rawText: string;
  cleanText: string;
  /** Why audio is missing from `rawText`: the first failure. Never saved to History. */
  transcriptionFailure?: string;
}

interface TranscriptStore {
  sessions: TranscriptSession[];
  currentId: string | null;
  interimText: string;
  startSession: (id: string, language: SavedLanguage, toneMode: ToneMode) => void;
  appendFinalText: (text: string) => void;
  setTranscriptionFailure: (id: string, reason: string) => void;
  setInterimText: (text: string) => void;
  clearInterim: () => void;
  finalizeSession: (durationSeconds: number) => void;
  setCleanText: (id: string, cleanText: string) => void;
  setToneMode: (id: string, toneMode: ToneMode) => void;
  getSession: (id: string) => TranscriptSession | undefined;
  cancelSession: (id: string) => void;
}

export const useTranscriptStore = create<TranscriptStore>()((set, get) => ({
  sessions: [],
  currentId: null,
  interimText: "",

  startSession: (id, language, toneMode) => {
    const session: TranscriptSession = {
      id,
      createdAt: new Date().toISOString(),
      durationSeconds: 0,
      language: language.code,
      languageName: language.name,
      toneMode,
      rawText: "",
      cleanText: "",
    };
    set((state) => ({
      sessions: [...state.sessions, session],
      currentId: id,
      interimText: "",
    }));
  },

  appendFinalText: (text) => {
    const { currentId } = get();
    if (!currentId) return;
    set((state) => ({
      sessions: state.sessions.map((s) =>
        s.id === currentId
          ? {
              ...s,
              rawText: s.rawText ? `${s.rawText} ${text.trim()}` : text.trim(),
            }
          : s
      ),
    }));
  },

  setTranscriptionFailure: (id, reason) => {
    set((state) => ({
      sessions: state.sessions.map((s) =>
        s.id === id ? { ...s, transcriptionFailure: s.transcriptionFailure ?? reason } : s
      ),
    }));
  },

  setInterimText: (text) => set({ interimText: text }),

  clearInterim: () => set({ interimText: "" }),

  finalizeSession: (durationSeconds) => {
    const { currentId } = get();
    if (!currentId) return;
    set((state) => ({
      sessions: state.sessions.map((s) => (s.id === currentId ? { ...s, durationSeconds } : s)),
    }));
  },

  setCleanText: (id, cleanText) => {
    set((state) => ({
      sessions: state.sessions.map((s) => (s.id === id ? { ...s, cleanText } : s)),
    }));
  },

  setToneMode: (id, toneMode) => {
    set((state) => ({
      sessions: state.sessions.map((s) => (s.id === id ? { ...s, toneMode } : s)),
    }));
  },

  getSession: (id) => get().sessions.find((s) => s.id === id),

  cancelSession: (id) => {
    set((state) => ({
      sessions: state.sessions.filter((s) => s.id !== id),
      currentId: state.currentId === id ? null : state.currentId,
      interimText: "",
    }));
  },
}));
