import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../components/ui/Button";
import { Callout } from "../../components/ui/Callout";
import { SettingsGroup, SettingsRow } from "../../components/ui/SettingsGroup";
import {
  exportNotes,
  exportSettings,
  importNotes,
  importSettings,
} from "../../services/exportImportService";
import { useNotesStore } from "../../stores/notesStore";
import { useSettingsStore } from "../../stores/settingsStore";

interface Status {
  tone: "info" | "danger";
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
  function showFailure(message = "Import failed") {
    clearTimeout(timer.current);
    if (message === "No file selected") return;
    setStatus({ tone: "danger", message });
  }

  async function handleExportSettings() {
    if (await exportSettings()) showDone("Settings exported");
  }

  async function handleImportSettings() {
    const result = await importSettings();
    if (!result.success) return showFailure(result.error);
    // Sync theme to next-themes (it manages its own state outside Zustand)
    setNextTheme(useSettingsStore.getState().theme);
    showDone("Settings imported");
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

      <output className="block">
        {status ? (
          <Callout tone={status.tone}>{status.message}</Callout>
        ) : (
          <p className="text-label text-ink-3">Cloud sync for paid users coming soon.</p>
        )}
      </output>
    </>
  );
}
