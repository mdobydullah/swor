import { useSettingsStore } from "../stores/settingsStore";
import type { TranscriptionProvider } from "../stores/settingsStore";
import { AUTO, type SavedLanguage, hasLanguage, sanitizeLanguages } from "../lib/languages";
import {
  getAllNotes,
  getFolders,
  saveFolders,
  saveNote,
} from "./notesStorageService";
import type { Note, NoteFolder } from "../types/note";
import type { AIAction } from "../types/aiAction";
import type { ToneMode } from "../types/tone";

// ─── Export types ───

interface SettingsExport {
  _type: "swor-settings";
  _version: 1;
  exportedAt: string;
  settings: {
    defaultLanguage: string;
    /** Missing from files exported before languages could be added. */
    languages?: SavedLanguage[];
    defaultToneMode: ToneMode;
    sttEngine: "auto" | "device" | "openai";
    theme: "dark" | "light" | "system";
    groqApiKey: string;
    groqModel: string;
    openaiApiKey: string;
    transcriptionProvider: TranscriptionProvider;
    transcriptionModel: string;
    intelligenceProvider: "openai" | "groq" | "custom";
    intelligenceModel: string;
    aiActions: AIAction[];
    customTranscriptionEndpoint: string;
    customTranscriptionApiKey: string;
    customTranscriptionModel: string;
    customIntelligenceEndpoint: string;
    customIntelligenceApiKey: string;
    customIntelligenceModel: string;
    dictationShortcut: string;
    autoSaveHistory: boolean;
    alwaysShowFloatWidget: boolean;
    floatWidgetBg: string;
    floatWidgetOpacity: number;
    floatWidgetTextColor: string;
    launchAtLogin: boolean;
    runInBackground: boolean;
    keepInClipboard: boolean;
  };
}

interface NotesExport {
  _type: "swor-notes";
  _version: 1;
  exportedAt: string;
  folders: NoteFolder[];
  notes: Note[];
}

// ─── Platform detection ───

function isTauriAvailable(): boolean {
  return "__TAURI_INTERNALS__" in globalThis;
}

// ─── Helpers: save file ───

async function saveJsonFile(data: unknown, defaultName: string): Promise<boolean> {
  const json = JSON.stringify(data, null, 2);

  if (isTauriAvailable()) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const { writeTextFile } = await import("@tauri-apps/plugin-fs");

    const path = await save({
      defaultPath: defaultName,
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (!path) return false;

    await writeTextFile(path, json);
    return true;
  }

  // Browser fallback
  const blob = new Blob([json], { type: "application/json" });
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
      if (!file) { resolve(null); return; }
      const text = await file.text();
      resolve(text);
    };
    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });
}

// ─── Export settings ───

export async function exportSettings(): Promise<boolean> {
  const state = useSettingsStore.getState();

  const data: SettingsExport = {
    _type: "swor-settings",
    _version: 1,
    exportedAt: new Date().toISOString(),
    settings: {
      defaultLanguage: state.defaultLanguage,
      languages: state.languages,
      defaultToneMode: state.defaultToneMode,
      sttEngine: state.sttEngine,
      theme: state.theme,
      groqApiKey: state.groqApiKey,
      groqModel: state.groqModel,
      openaiApiKey: state.openaiApiKey,
      transcriptionProvider: state.transcriptionProvider,
      transcriptionModel: state.transcriptionModel,
      intelligenceProvider: state.intelligenceProvider,
      intelligenceModel: state.intelligenceModel,
      aiActions: state.aiActions,
      customTranscriptionEndpoint: state.customTranscriptionEndpoint,
      customTranscriptionApiKey: state.customTranscriptionApiKey,
      customTranscriptionModel: state.customTranscriptionModel,
      customIntelligenceEndpoint: state.customIntelligenceEndpoint,
      customIntelligenceApiKey: state.customIntelligenceApiKey,
      customIntelligenceModel: state.customIntelligenceModel,
      dictationShortcut: state.dictationShortcut,
      autoSaveHistory: state.autoSaveHistory,
      alwaysShowFloatWidget: state.alwaysShowFloatWidget,
      floatWidgetBg: state.floatWidgetBg,
      floatWidgetOpacity: state.floatWidgetOpacity,
      floatWidgetTextColor: state.floatWidgetTextColor,
      launchAtLogin: state.launchAtLogin,
      runInBackground: state.runInBackground,
      keepInClipboard: state.keepInClipboard,
    },
  };

  return saveJsonFile(data, `swor-settings-${new Date().toISOString().slice(0, 10)}.json`);
}

// ─── Import settings ───

/**
 * The languages to use after an import. A file without a usable list keeps the current one, plus
 * the file's default language: that one was available where the file came from.
 */
function getImportedLanguages(settings: SettingsExport["settings"]): SavedLanguage[] {
  const imported = sanitizeLanguages(settings.languages);
  if (imported.length > 0) return imported;

  const { languages } = useSettingsStore.getState();
  const { defaultLanguage } = settings;
  if (defaultLanguage === AUTO || hasLanguage(languages, String(defaultLanguage))) return languages;
  return [...languages, ...sanitizeLanguages([{ code: defaultLanguage }])];
}

export async function importSettings(): Promise<{ success: boolean; error?: string }> {
  const text = await openJsonFile();
  if (!text) return { success: false, error: "No file selected" };

  try {
    const data = JSON.parse(text) as SettingsExport;

    if (data._type !== "swor-settings" || data._version !== 1) {
      return { success: false, error: "Invalid settings file format" };
    }

    // Force-apply all settings in a single batch update
    useSettingsStore.setState({
      ...data.settings,
      languages: getImportedLanguages(data.settings),
    });

    return { success: true };
  } catch {
    return { success: false, error: "Failed to parse settings file" };
  }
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

  return saveJsonFile(data, `swor-notes-${new Date().toISOString().slice(0, 10)}.json`);
}

// ─── Import notes ───

export async function importNotes(): Promise<{ success: boolean; imported?: { folders: number; notes: number }; error?: string }> {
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
