import { create } from "zustand";
import type { SavedLanguage } from "../lib/languages";
import type { Tone } from "../types/tone";

export interface TranscriptSession {
  id: string;
  createdAt: string;
  durationSeconds: number;
  language: string;
  /** Set for custom languages, whose name is lost once the user removes them. */
  languageName?: string;
  /** The id of the tone. */
  toneMode: string;
  /** Kept because the tone can be deleted. Missing from transcripts saved before tones could be. */
  toneName?: string;
  rawText: string;
  cleanText: string;
  /** Why audio is missing from `rawText`: the first failure. Never saved to History. */
  transcriptionFailure?: string;
  /** Missing until the transcript was opened. Never saved to History. */
  cleanup?: SessionCleanup;
}

/**
 * How the first cleanup of a session went. It runs once, when the transcript opens after recording.
 * "skipped" means it couldn't run then.
 */
export type SessionCleanup =
  | { status: "running" | "done" | "skipped" }
  | { status: "failed"; reason: string };

interface TranscriptStore {
  sessions: TranscriptSession[];
  currentId: string | null;
  startSession: (id: string, language: SavedLanguage, tone: Tone) => void;
  appendFinalText: (text: string) => void;
  setTranscriptionFailure: (id: string, reason: string) => void;
  finalizeSession: (durationSeconds: number) => void;
  setCleanText: (id: string, cleanText: string) => void;
  setCleanup: (id: string, cleanup: SessionCleanup) => void;
  setTone: (id: string, tone: Tone) => void;
  getSession: (id: string) => TranscriptSession | undefined;
  cancelSession: (id: string) => void;
}

export const useTranscriptStore = create<TranscriptStore>()((set, get) => ({
  sessions: [],
  currentId: null,

  startSession: (id, language, tone) => {
    const session: TranscriptSession = {
      id,
      createdAt: new Date().toISOString(),
      durationSeconds: 0,
      language: language.code,
      languageName: language.name,
      toneMode: tone.id,
      toneName: tone.name,
      rawText: "",
      cleanText: "",
    };
    set((state) => ({
      sessions: [...state.sessions, session],
      currentId: id,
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

  setCleanup: (id, cleanup) => {
    set((state) => ({
      sessions: state.sessions.map((s) => (s.id === id ? { ...s, cleanup } : s)),
    }));
  },

  setTone: (id, tone) => {
    set((state) => ({
      sessions: state.sessions.map((s) =>
        s.id === id ? { ...s, toneMode: tone.id, toneName: tone.name } : s
      ),
    }));
  },

  getSession: (id) => get().sessions.find((s) => s.id === id),

  cancelSession: (id) => {
    set((state) => ({
      sessions: state.sessions.filter((s) => s.id !== id),
      currentId: state.currentId === id ? null : state.currentId,
    }));
  },
}));
