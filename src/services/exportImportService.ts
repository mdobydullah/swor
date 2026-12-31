import { z } from "zod";
import { historyToMarkdown } from "../lib/historyMarkdown";
import { AUTO, type SavedLanguage, hasLanguage, sanitizeLanguages } from "../lib/languages";
import { migrateSettings } from "../lib/settingsMigration";
import { type ExportedSettings, getExportedSettings, parseSettings } from "../lib/settingsSchema";
import { isSameShortcut } from "../lib/shortcut";
import { useSettingsStore } from "../stores/settingsStore";
import type { Note, NoteFolder } from "../types/note";
import type { Transcript } from "../types/transcript";
import { describeLoginItemError, setLoginItem } from "./loginItemService";
import { getAllNotes, getFolders, saveFolders, saveNote } from "./notesStorageService";
import { countOverLimit, getTranscriptCount, getTranscripts } from "./storageService";

// ─── Export types ───

interface SettingsExport {
  _type: "swor-settings";
  _version: 1;
  exportedAt: string;
  settings: ExportedSettings;
}

const settingsFileSchema = z.object({
  _type: z.literal("swor-settings"),
  _version: z.literal(1),
  settings: z.record(z.unknown()),
});

interface NotesExport {
  _type: "swor-notes";
  _version: 1;
  exportedAt: string;
  folders: NoteFolder[];
  notes: Note[];
}

interface HistoryExport {
  _type: "swor-history";
  _version: 1;
  exportedAt: string;
  /** Newest first. */
  transcripts: Transcript[];
}

// ─── Platform detection ───

function isTauriAvailable(): boolean {
  return "__TAURI_INTERNALS__" in globalThis;
}

// ─── Helpers: save file ───

interface FileKind {
  name: string;
  extension: string;
  mimeType: string;
}

const JSON_FILE: FileKind = { name: "JSON", extension: "json", mimeType: "application/json" };
const MARKDOWN_FILE: FileKind = { name: "Markdown", extension: "md", mimeType: "text/markdown" };

/** Resolves to false when the user cancels. */
async function saveTextFile(text: string, baseName: string, kind: FileKind): Promise<boolean> {
  const defaultName = `${baseName}-${new Date().toISOString().slice(0, 10)}.${kind.extension}`;

  if (isTauriAvailable()) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const { writeTextFile } = await import("@tauri-apps/plugin-fs");

    const path = await save({
      defaultPath: defaultName,
      filters: [{ name: kind.name, extensions: [kind.extension] }],
    });
    if (!path) return false;

    await writeTextFile(path, text);
    return true;
  }

  // Browser fallback
  const blob = new Blob([text], { type: kind.mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = defaultName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return true;
}

function saveJsonFile(data: unknown, baseName: string): Promise<boolean> {
  return saveTextFile(JSON.stringify(data, null, 2), baseName, JSON_FILE);
}

// ─── Helpers: open file ───

async function openJsonFile(): Promise<string | null> {
  if (isTauriAvailable()) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const { readTextFile } = await import("@tauri-apps/plugin-fs");

    const path = await open({
      multiple: false,
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (!path) return null;

    return readTextFile(path);
  }

  // Browser fallback
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      const text = await file.text();
      resolve(text);
    };
    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });
}

// ─── Export settings ───

export async function exportSettings(): Promise<boolean> {
  const data: SettingsExport = {
    _type: "swor-settings",
    _version: 1,
    exportedAt: new Date().toISOString(),
    settings: getExportedSettings(useSettingsStore.getState()),
  };

  return saveJsonFile(data, "swor-settings");
}

// ─── Import settings ───

/**
 * The languages to use after importing a file without a usable list: the current ones, plus the
 * file's default language. That one was available where the file came from.
 */
function getLanguagesWithDefault(defaultLanguage = AUTO): SavedLanguage[] {
  const { languages } = useSettingsStore.getState();
  if (defaultLanguage === AUTO || hasLanguage(languages, defaultLanguage)) return languages;
  return [...languages, ...sanitizeLanguages([{ code: defaultLanguage }])];
}

function describeSkipped(dropped: string[], shortened: string[]): string[] {
  const sentences: string[] = [];
  if (dropped.length > 0) {
    sentences.push(`These weren't valid, so your current ones were kept: ${dropped.join(", ")}.`);
  }
  if (shortened.length > 0) {
    sentences.push(`Some entries weren't valid and were left out of: ${shortened.join(", ")}.`);
  }
  return sentences;
}

/** Unlike the other settings, this one changes something in macOS. Resolves to what went wrong. */
async function importLaunchAtLogin(on: boolean | undefined): Promise<string | null> {
  if (on === undefined || on === useSettingsStore.getState().launchAtLogin) return null;
  try {
    await setLoginItem(on);
    return null;
  } catch (err) {
    return describeLoginItemError(err);
  }
}

/** `skipped` says what in the file couldn't be used, written for the user. */
export async function importSettings(): Promise<{
  success: boolean;
  skipped?: string;
  error?: string;
}> {
  const text = await openJsonFile();
  if (!text) return { success: false, error: "No file selected" };

  let content: unknown;
  try {
    content = JSON.parse(text);
  } catch {
    return { success: false, error: "Failed to parse settings file" };
  }
  const file = settingsFileSchema.safeParse(content);
  if (!file.success) return { success: false, error: "Invalid settings file format" };

  const current = useSettingsStore.getState();
  const { settings, dropped, shortened } = parseSettings(
    migrateSettings(file.data.settings, current)
  );
  const { historyLimit, launchAtLogin, ...others } = settings;
  const count = await getTranscriptCount();
  // A lower limit would remove transcripts at the next save and nobody was asked
  const removesHistory = historyLimit !== undefined && countOverLimit(count, historyLimit) > 0;

  const cancelShortcut = others.cancelShortcut ?? current.cancelShortcut;
  const hasShortcutConflict =
    cancelShortcut !== "" &&
    isSameShortcut(cancelShortcut, others.dictationShortcut ?? current.dictationShortcut);

  // In a single batch. A default tone that isn't in the list is kept: Preferences and Record say
  // which one is used instead.
  useSettingsStore.setState({
    ...others,
    ...(historyLimit !== undefined && !removesHistory && { historyLimit }),
    ...(hasShortcutConflict && { cancelShortcut: "" }),
    languages: settings.languages ?? getLanguagesWithDefault(settings.defaultLanguage),
  });
  const loginProblem = await importLaunchAtLogin(launchAtLogin);

  const skipped = [
    ...describeSkipped(dropped, shortened),
    ...(removesHistory
      ? [
          `Keep history wasn't changed, because that would remove some of your ${count} transcripts.`,
        ]
      : []),
    ...(hasShortcutConflict
      ? ["The cancel shortcut was removed, because it is the same as the dictation shortcut."]
      : []),
    ...(loginProblem === null ? [] : [loginProblem]),
  ];
  return { success: true, skipped: skipped.length > 0 ? skipped.join(" ") : undefined };
}

// ─── Export history ───

/** JSON has every field. Markdown is for reading. Resolves to false when the user cancels. */
export async function exportHistory(format: "json" | "markdown"): Promise<boolean> {
  const transcripts = await getTranscripts();
  if (format === "markdown") {
    const text = historyToMarkdown(transcripts, useSettingsStore.getState().tones);
    return saveTextFile(text, "swor-history", MARKDOWN_FILE);
  }
  const data: HistoryExport = {
    _type: "swor-history",
    _version: 1,
    exportedAt: new Date().toISOString(),
    transcripts,
  };
  return saveJsonFile(data, "swor-history");
}

// ─── Export notes ───

export async function exportNotes(): Promise<boolean> {
  const folders = await getFolders();
  const notes = await getAllNotes();

  const data: NotesExport = {
    _type: "swor-notes",
    _version: 1,
    exportedAt: new Date().toISOString(),
    folders,
    notes,
  };

  return saveJsonFile(data, "swor-notes");
}

// ─── Import notes ───

export async function importNotes(): Promise<{
  success: boolean;
  imported?: { folders: number; notes: number };
  error?: string;
}> {
  const text = await openJsonFile();
  if (!text) return { success: false, error: "No file selected" };

  try {
    const data = JSON.parse(text) as NotesExport;

    if (data._type !== "swor-notes" || data._version !== 1) {
      return { success: false, error: "Invalid notes file format" };
    }

    if (!Array.isArray(data.folders) || !Array.isArray(data.notes)) {
      return { success: false, error: "Invalid notes data structure" };
    }

    // Merge: add new folders/notes, skip existing by ID
    const existingFolders = await getFolders();
    const existingFolderIds = new Set(existingFolders.map((f) => f.id));
    const newFolders = data.folders.filter((f) => !existingFolderIds.has(f.id));
    await saveFolders([...existingFolders, ...newFolders]);

    const existingNotes = await getAllNotes();
    const existingNoteIds = new Set(existingNotes.map((n) => n.id));
    let importedNoteCount = 0;
    for (const note of data.notes) {
      if (!existingNoteIds.has(note.id)) {
        await saveNote(note);
        importedNoteCount++;
      }
    }

    return {
      success: true,
      imported: { folders: newFolders.length, notes: importedNoteCount },
    };
  } catch {
    return { success: false, error: "Failed to parse notes file" };
  }
}
