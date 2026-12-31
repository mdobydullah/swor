import type { LazyStore } from "@tauri-apps/plugin-store";
import { openStore } from "../lib/tauriStorage";
import type { Note, NoteFolder } from "../types/note";

const FOLDERS_KEY = "folders";
const NOTES_KEY = "notes";

let store: LazyStore | null = null;

function getStore(): LazyStore {
  store ??= openStore("notes.json");
  return store;
}

function isTauriAvailable(): boolean {
  return globalThis.window !== undefined && "__TAURI_INTERNALS__" in globalThis;
}

// ─── Folders ───

function getLocalFolders(): NoteFolder[] {
  try {
    const raw = localStorage.getItem(FOLDERS_KEY);
    return raw ? (JSON.parse(raw) as NoteFolder[]) : [];
  } catch {
    return [];
  }
}

function setLocalFolders(folders: NoteFolder[]): void {
  localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
}

async function loadAllFolders(): Promise<NoteFolder[]> {
  if (isTauriAvailable()) {
    try {
      const data = await getStore().get<NoteFolder[]>(FOLDERS_KEY);
      return data ?? [];
    } catch {
      return getLocalFolders();
    }
  }
  return getLocalFolders();
}

async function persistAllFolders(folders: NoteFolder[]): Promise<void> {
  if (isTauriAvailable()) {
    try {
      const s = getStore();
      await s.set(FOLDERS_KEY, folders);
      await s.save();
      return;
    } catch {
      // fall through
    }
  }
  setLocalFolders(folders);
}

export async function getFolders(): Promise<NoteFolder[]> {
  return loadAllFolders();
}

export async function saveFolder(folder: NoteFolder): Promise<void> {
  const all = await loadAllFolders();
  const idx = all.findIndex((f) => f.id === folder.id);
  if (idx >= 0) {
    all[idx] = folder;
  } else {
    all.push(folder);
  }
  await persistAllFolders(all);
}

export async function saveFolders(folders: NoteFolder[]): Promise<void> {
  await persistAllFolders(folders);
}

export async function deleteFolder(id: string): Promise<void> {
  const allFolders = await loadAllFolders();
  // Collect all descendant folder IDs
  const idsToDelete = new Set<string>([id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of allFolders) {
      if (f.parentId && idsToDelete.has(f.parentId) && !idsToDelete.has(f.id)) {
        idsToDelete.add(f.id);
        changed = true;
      }
    }
  }
  const filtered = allFolders.filter((f) => !idsToDelete.has(f.id));
  await persistAllFolders(filtered);

  // Delete all notes in deleted folders
  const allNotes = await loadAllNotes();
  const filteredNotes = allNotes.filter((n) => !idsToDelete.has(n.folderId));
  await persistAllNotes(filteredNotes);
}

// ─── Notes ───

function getLocalNotes(): Note[] {
  try {
    const raw = localStorage.getItem(NOTES_KEY);
    return raw ? (JSON.parse(raw) as Note[]) : [];
  } catch {
    return [];
  }
}

function setLocalNotes(notes: Note[]): void {
  localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
}

async function loadAllNotes(): Promise<Note[]> {
  if (isTauriAvailable()) {
    try {
      const data = await getStore().get<Note[]>(NOTES_KEY);
      return data ?? [];
    } catch {
      return getLocalNotes();
    }
  }
  return getLocalNotes();
}

async function persistAllNotes(notes: Note[]): Promise<void> {
  if (isTauriAvailable()) {
    try {
      const s = getStore();
      await s.set(NOTES_KEY, notes);
      await s.save();
      return;
    } catch {
      // fall through
    }
  }
  setLocalNotes(notes);
}

export async function getNotesByFolder(folderId: string): Promise<Note[]> {
  const all = await loadAllNotes();
  return all
    .filter((n) => n.folderId === folderId)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export async function getNoteById(id: string): Promise<Note | null> {
  const all = await loadAllNotes();
  return all.find((n) => n.id === id) ?? null;
}

export async function saveNote(note: Note): Promise<void> {
  const all = await loadAllNotes();
  const idx = all.findIndex((n) => n.id === note.id);
  if (idx >= 0) {
    all[idx] = note;
  } else {
    all.unshift(note);
  }
  await persistAllNotes(all);
}

export async function getAllNotes(): Promise<Note[]> {
  return loadAllNotes();
}

export async function deleteNote(id: string): Promise<void> {
  const all = await loadAllNotes();
  const filtered = all.filter((n) => n.id !== id);
  await persistAllNotes(filtered);
}
