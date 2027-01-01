import { create } from "zustand";

export type UpdateState =
  | { status: "idle" }
  | { status: "checking" }
  /** The newest version is running. */
  | { status: "current" }
  | { status: "available"; version: string }
  /** `progress` is 0 to 1 or null while the size isn't known. */
  | { status: "installing"; version: string; progress: number | null }
  /** `message` is written for the user. With a `version`, installing it can be tried again. */
  | { status: "failed"; message: string; version?: string };

interface UpdateStore {
  state: UpdateState;
  setState: (state: UpdateState) => void;
}

/** Where an update stands. Only `updateService` changes it. */
export const useUpdateStore = create<UpdateStore>()((set) => ({
  state: { status: "idle" },
  setState: (state) => set({ state }),
}));
