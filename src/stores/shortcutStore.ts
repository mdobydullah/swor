import { create } from "zustand";

interface ShortcutStore {
  /** Why the dictation shortcut doesn't work, written for the user. Null while it does. */
  problem: string | null;
  setProblem: (problem: string | null) => void;
}

export const useShortcutStore = create<ShortcutStore>()((set) => ({
  problem: null,
  setProblem: (problem) => set({ problem }),
}));
