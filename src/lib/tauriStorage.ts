import { invoke } from "@tauri-apps/api/core";
import { LazyStore } from "@tauri-apps/plugin-store";
import type { StateStorage } from "zustand/middleware";

/**
 * A store whose file is replaced in one step. The plugin writes over the old file, so a crash
 * halfway would lose both versions. `save` must be called after a change: nothing saves by itself.
 */
class SafeStore extends LazyStore {
  constructor(private readonly filename: string) {
    super(filename, { defaults: {}, autoSave: false });
  }

  override save(): Promise<void> {
    return invoke("save_store", { name: this.filename });
  }
}

/** Open a store file. Rust only saves the names in its `STORES` list. */
export function openStore(filename: string): LazyStore {
  return new SafeStore(filename);
}

/**
 * Creates a Zustand-compatible StateStorage backed by @tauri-apps/plugin-store.
 * Falls back to localStorage when running in a browser (no Tauri runtime).
 */
export function createTauriStorage(filename: string): StateStorage {
  const store = openStore(filename);

  return {
    getItem: async (key: string): Promise<string | null> => {
      try {
        return (await store.get<string>(key)) ?? null;
      } catch {
        // Tauri unavailable: fall back to localStorage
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
