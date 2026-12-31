import { create } from "zustand";

type SettingsSection =
  | "account"
  | "preferences"
  | "transcription"
  | "intelligence"
  | "actions"
  | "data"
  | "system";

interface SettingsModalStore {
  open: boolean;
  section: SettingsSection;
  setOpen: (open: boolean, section?: SettingsSection) => void;
}

export const useSettingsModalStore = create<SettingsModalStore>()((set) => ({
  open: false,
  section: "preferences",
  setOpen: (open, section) => set({ open, ...(section ? { section } : {}) }),
}));
