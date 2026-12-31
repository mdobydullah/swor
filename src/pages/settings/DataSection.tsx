import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../components/ui/Button";
import { Callout } from "../../components/ui/Callout";
import { SettingsGroup, SettingsRow } from "../../components/ui/SettingsGroup";
import {
  exportHistory,
  exportNotes,
  exportSettings,
  importNotes,
  importSettings,
} from "../../services/exportImportService";
import { useNotesStore } from "../../stores/notesStore";
import { useSettingsStore } from "../../stores/settingsStore";
import { HistoryGroup } from "./HistoryGroup";

interface Status {
  tone: "info" | "warning" | "danger";
  message: string;
}

export function DataSection() {
  const [status, setStatus] = useState<Status | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const { setTheme: setNextTheme } = useTheme();

  useEffect(() => () => clearTimeout(timer.current), []);

  function showDone(message: string) {
    clearTimeout(timer.current);
    setStatus({ tone: "info", message });
    timer.current = setTimeout(() => setStatus(null), 3000);
  }

  /** Stays until the next attempt, so there is time to read it. */
  function showLasting(next: Status) {
    clearTimeout(timer.current);
    setStatus(next);
  }

  function showFailure(message = "Import failed") {
    if (message === "No file selected") clearTimeout(timer.current);
    else showLasting({ tone: "danger", message });
  }

  async function handleExportSettings() {
    if (await exportSettings()) showDone("Settings exported");
  }

  async function handleImportSettings() {
    const result = await importSettings();
    if (!result.success) return showFailure(result.error);
    // Sync theme to next-themes (it manages its own state outside Zustand)
    setNextTheme(useSettingsStore.getState().theme);
    if (result.skipped) {
      showLasting({ tone: "warning", message: `Settings imported. ${result.skipped}` });
    } else {
      showDone("Settings imported");
    }
  }

  async function handleExportNotes() {
    if (await exportNotes()) showDone("Notes exported");
  }

  async function handleImportNotes() {
    const result = await importNotes();
    if (!result.success) return showFailure(result.error);
    // Reload notes store so UI reflects imported data without restart
    await useNotesStore.getState().loadFolders();
    await useNotesStore.getState().loadNoteCounts();
    showDone(
      `Imported ${result.imported?.folders ?? 0} folders, ${result.imported?.notes ?? 0} notes`
    );
  }

  async function handleExportHistory(format: "json" | "markdown") {
    try {
      if (await exportHistory(format)) showDone("History exported");
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      showFailure(`Couldn't save the file: ${reason}`);
    }
  }

  return (
    <>
      <SettingsGroup title="Settings">
        <SettingsRow label="Export settings" help="Save all settings as JSON, API keys included">
          <Button size="sm" onClick={handleExportSettings} aria-label="Export settings">
            Export
          </Button>
        </SettingsRow>
        <SettingsRow label="Import settings" help="Restore settings from a JSON file">
          <Button size="sm" onClick={handleImportSettings} aria-label="Import settings">
            Import
          </Button>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title="Notes">
        <SettingsRow label="Export notes" help="Save all folders and notes as JSON">
          <Button size="sm" onClick={handleExportNotes} aria-label="Export notes">
            Export
          </Button>
        </SettingsRow>
        <SettingsRow label="Import notes" help="Merge notes from a JSON file, skipping duplicates">
          <Button size="sm" onClick={handleImportNotes} aria-label="Import notes">
            Import
          </Button>
        </SettingsRow>
      </SettingsGroup>

      <HistoryGroup onExport={handleExportHistory} />

      <output className="block">
        {status ? (
          <Callout tone={status.tone}>{status.message}</Callout>
        ) : (
          <p className="text-label text-ink-3">
            Settings, API keys, notes and history are stored on this device.
          </p>
        )}
      </output>
    </>
  );
}
