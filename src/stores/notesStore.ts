import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { createTauriStorage } from "../lib/tauriStorage";
import {
  getAllNotes,
  getFolders,
  getNotesByFolder,
  deleteFolder as persistDeleteFolder,
  deleteNote as persistDeleteNote,
  saveFolder as persistFolder,
  saveFolders as persistFolders,
  saveNote as persistNote,
} from "../services/notesStorageService";
import type { Note, NoteFolder } from "../types/note";

interface NotesStore {
  folders: NoteFolder[];
  notes: Note[];
  noteCounts: Record<string, number>;
  collapsedFolderIds: string[];
  selectedFolderId: string | null;
  selectedNoteId: string | null;
  isLoading: boolean;

  loadFolders: () => Promise<void>;
  loadNotes: (folderId: string) => Promise<void>;
  loadNoteCounts: () => Promise<void>;
  selectFolder: (folderId: string) => void;
  selectNote: (noteId: string | null) => void;

  toggleFolderExpanded: (folderId: string) => void;
  setAllFoldersExpanded: (expanded: boolean) => void;

  createFolder: (name: string, parentId: string | null) => Promise<NoteFolder>;
  renameFolder: (id: string, name: string) => Promise<void>;
  deleteFolder: (id: string) => Promise<void>;
  reorderFolders: (reordered: NoteFolder[]) => Promise<void>;

  createNote: (folderId: string) => Promise<Note>;
  updateNote: (id: string, updates: Partial<Pick<Note, "title" | "content">>) => Promise<void>;
  deleteNote: (id: string) => Promise<void>;
  moveNote: (noteId: string, targetFolderId: string) => Promise<void>;
}

function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function getDescendantIds(folders: NoteFolder[], parentId: string): Set<string> {
  const ids = new Set<string>([parentId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of folders) {
      if (f.parentId && ids.has(f.parentId) && !ids.has(f.id)) {
        ids.add(f.id);
        changed = true;
      }
    }
  }
  return ids;
}

export const useNotesStore = create<NotesStore>()(
  persist(
    (set, get) => ({
      folders: [],
      notes: [],
      noteCounts: {},
      collapsedFolderIds: [],
      selectedFolderId: null,
      selectedNoteId: null,
      isLoading: false,

      loadFolders: async () => {
        const folders = await getFolders();
        set({ folders });
      },

      loadNotes: async (folderId: string) => {
        set({ isLoading: true });
        const notes = await getNotesByFolder(folderId);
        set({ notes, isLoading: false });
      },

      loadNoteCounts: async () => {
        const allNotes = await getAllNotes();
        const counts: Record<string, number> = {};
        for (const note of allNotes) {
          counts[note.folderId] = (counts[note.folderId] ?? 0) + 1;
        }
        set({ noteCounts: counts });
      },

      selectFolder: (folderId: string) => {
        set({ selectedFolderId: folderId, selectedNoteId: null, notes: [] });
        void get().loadNotes(folderId);
      },

      selectNote: (noteId: string | null) => {
        set({ selectedNoteId: noteId });
      },

      toggleFolderExpanded: (folderId: string) => {
        const { collapsedFolderIds } = get();
        if (collapsedFolderIds.includes(folderId)) {
          set({ collapsedFolderIds: collapsedFolderIds.filter((id) => id !== folderId) });
        } else {
          set({ collapsedFolderIds: [...collapsedFolderIds, folderId] });
        }
      },

      setAllFoldersExpanded: (expanded: boolean) => {
        if (expanded) {
          set({ collapsedFolderIds: [] });
        } else {
          set({ collapsedFolderIds: get().folders.map((f) => f.id) });
        }
      },

      createFolder: async (name: string, parentId: string | null) => {
        const { folders } = get();
        const siblings = folders.filter((f) => f.parentId === parentId);
        const maxOrder = siblings.reduce((max, f) => Math.max(max, f.sortOrder ?? 0), 0);
        const now = new Date().toISOString();
        const folder: NoteFolder = {
          id: generateId(),
          name,
          parentId,
          sortOrder: maxOrder + 1,
          createdAt: now,
          updatedAt: now,
        };
        await persistFolder(folder);
        await get().loadFolders();
        return folder;
      },

      renameFolder: async (id: string, name: string) => {
        const folder = get().folders.find((f) => f.id === id);
        if (!folder) return;
        const updated = { ...folder, name, updatedAt: new Date().toISOString() };
        await persistFolder(updated);
        await get().loadFolders();
      },

      deleteFolder: async (id: string) => {
        const { selectedFolderId, folders } = get();
        const deletedIds = getDescendantIds(folders, id);

        // Optimistically remove from UI first
        const remainingFolders = folders.filter((f) => !deletedIds.has(f.id));
        set({ folders: remainingFolders });

        // Clear selection if it was inside deleted tree
        if (selectedFolderId && deletedIds.has(selectedFolderId)) {
          set({ selectedFolderId: null, selectedNoteId: null, notes: [] });
        }

        // Persist deletion
        await persistDeleteFolder(id);
      },

      reorderFolders: async (reordered: NoteFolder[]) => {
        set({ folders: reordered });
        await persistFolders(reordered);
      },

      createNote: async (folderId: string) => {
        const now = new Date().toISOString();
        const note: Note = {
          id: generateId(),
          title: "Untitled Note",
          content: "",
          folderId,
          createdAt: now,
          updatedAt: now,
        };
        await persistNote(note);
        const notes = await getNotesByFolder(folderId);
        set({ notes, selectedNoteId: note.id });
        void get().loadNoteCounts();
        return note;
      },

      updateNote: async (id: string, updates) => {
        const note = get().notes.find((n) => n.id === id);
        if (!note) return;
        const updated = { ...note, ...updates, updatedAt: new Date().toISOString() };
        // Before saving, so another update in the meantime builds on this one
        set({
          notes: get().notes.map((n) => (n.id === id ? updated : n)),
        });
        await persistNote(updated);
      },

      deleteNote: async (id: string) => {
        const { selectedFolderId, selectedNoteId } = get();
        await persistDeleteNote(id);
        if (selectedFolderId) {
          const notes = await getNotesByFolder(selectedFolderId);
          set({
            notes,
            selectedNoteId: selectedNoteId === id ? null : selectedNoteId,
          });
        }
        void get().loadNoteCounts();
      },

      moveNote: async (noteId: string, targetFolderId: string) => {
        const note = get().notes.find((n) => n.id === noteId);
        if (!note || note.folderId === targetFolderId) return;
        const updated = { ...note, folderId: targetFolderId, updatedAt: new Date().toISOString() };
        await persistNote(updated);
        const { selectedFolderId } = get();
        if (selectedFolderId) {
          const notes = await getNotesByFolder(selectedFolderId);
          set({ notes, selectedNoteId: null });
        }
        void get().loadNoteCounts();
      },
    }),
    {
      name: "notes-ui",
      storage: createJSONStorage(() => createTauriStorage("notes-ui.json")),
      partialize: (state) => ({
        selectedFolderId: state.selectedFolderId,
        selectedNoteId: state.selectedNoteId,
        collapsedFolderIds: state.collapsedFolderIds,
      }),
    }
  )
);
