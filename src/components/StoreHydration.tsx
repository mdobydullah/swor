import { type ReactNode, useSyncExternalStore } from "react";
import { useSystemSettings } from "../hooks/useSystemSettings";
import { useNotesStore } from "../stores/notesStore";
import { useRecordingStore } from "../stores/recordingStore";
import { useSettingsStore } from "../stores/settingsStore";

function useStoreHydrated(
  subscribe: (cb: () => void) => () => void,
  getHydrated: () => boolean
): boolean {
  return useSyncExternalStore(subscribe, getHydrated, () => false);
}

export function StoreHydration({ children }: { children: ReactNode }) {
  const settingsReady = useStoreHydrated(useSettingsStore.persist.onFinishHydration, () =>
    useSettingsStore.persist.hasHydrated()
  );
  const recordingReady = useStoreHydrated(useRecordingStore.persist.onFinishHydration, () =>
    useRecordingStore.persist.hasHydrated()
  );
  const notesReady = useStoreHydrated(useNotesStore.persist.onFinishHydration, () =>
    useNotesStore.persist.hasHydrated()
  );

  if (!settingsReady || !recordingReady || !notesReady) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <>
      <SystemSettingsSync />
      {children}
    </>
  );
}

function SystemSettingsSync() {
  useSystemSettings();
  return null;
}
