import { LazyStore } from "@tauri-apps/plugin-store";
import type { StateStorage } from "zustand/middleware";

/**
 * Creates a Zustand-compatible StateStorage backed by @tauri-apps/plugin-store.
 * Falls back to localStorage when running in a browser (no Tauri runtime).
 */
export function createTauriStorage(filename: string): StateStorage {
  const store = new LazyStore(filename);

  return {
    getItem: async (key: string): Promise<string | null> => {
      try {
        return (await store.get<string>(key)) ?? null;
      } catch {
        // Tauri unavailable — fall back to localStorage
        return localStorage.getItem(key);
      }
    },

    setItem: async (key: string, value: string): Promise<void> => {
      try {
        await store.set(key, value);
        await store.save();
      } catch {
        localStorage.setItem(key, value);
      }
    },

    removeItem: async (key: string): Promise<void> => {
      try {
        await store.delete(key);
        await store.save();
      } catch {
        localStorage.removeItem(key);
      }
    },
  };
}
