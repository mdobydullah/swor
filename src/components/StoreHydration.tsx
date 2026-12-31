import { type ReactNode, useSyncExternalStore } from "react";
import { useRecordingDefaults } from "../hooks/useRecordingDefaults";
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
    // Settings load in a moment: hold the window's shape instead of flashing a spinner
    return (
      <div aria-busy="true" className="flex h-screen bg-canvas">
        <div className="hidden w-[196px] border-r border-line bg-panel md:block" />
      </div>
    );
  }

  return (
    <>
      <SettingsSync />
      {children}
    </>
  );
}

function SettingsSync() {
  useRecordingDefaults();
  useSystemSettings();
  return null;
}
