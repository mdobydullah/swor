# Notes Feature

A built-in note-taking system with folder organization, a plain text editor and voice input.

---

## Overview

The Notes feature provides a three-panel layout:

1. **Left panel**: Folder tree + notes list for the selected folder
2. **Middle panel** (notes list): Scrollable list of notes in the selected folder
3. **Right panel** (editor): Title + content editor with auto-save and voice input

---

## Data Model

Defined in `src/types/note.ts`:

```typescript
interface NoteFolder {
  id: string;
  name: string;
  parentId: string | null;   // null = root folder
  sortOrder: number;
  createdAt: string;         // ISO 8601
  updatedAt: string;
}

interface Note {
  id: string;
  title: string;
  content: string;
  folderId: string;
  createdAt: string;
  updatedAt: string;
}
```

---

## Storage

**Service:** `src/services/notesStorageService.ts`

Uses a single `LazyStore` (`notes.json`) with `localStorage` fallback, the same pattern as the rest of the app.

| Key | Value |
|-----|-------|
| `folders` | `NoteFolder[]` |
| `notes` | `Note[]` |

Key functions:

| Function | Description |
|----------|-------------|
| `getFolders()` | Load all folders |
| `saveFolder(folder)` | Upsert a folder |
| `saveFolders(folders)` | Bulk save (used for reordering) |
| `deleteFolder(id)` | Delete folder + all descendants + their notes (cascading) |
| `getNotesByFolder(folderId)` | Load notes for a folder, sorted by `updatedAt` desc |
| `saveNote(note)` | Upsert a note |
| `deleteNote(id)` | Delete a note by id |

---

## State Management

**Store:** `src/stores/notesStore.ts` (Zustand + persist middleware)

Persisted keys (survive restart): `selectedFolderId`, `selectedNoteId`, `collapsedFolderIds`

Non-persisted: `folders`, `notes`, `noteCounts`, `isLoading`. They are reloaded from storage on mount.

Key actions:

| Action | Description |
|--------|-------------|
| `loadFolders()` | Fetch all folders from storage |
| `loadNotes(folderId)` | Fetch notes for a folder |
| `loadNoteCounts()` | Count notes per folder (all folders, not just selected) |
| `selectFolder(folderId)` | Set active folder + load its notes |
| `toggleFolderExpanded(id)` | Toggle a folder's collapsed state (persisted) |
| `setAllFoldersExpanded(expanded)` | Expand or collapse all folders at once |
| `createFolder(name, parentId)` | Create folder under parent (or root if `null`) |
| `renameFolder(id, name)` | Rename a folder |
| `deleteFolder(id)` | Optimistic delete: removes from state immediately, then persists |
| `reorderFolders(folders)` | Bulk update for drag-and-drop reordering |
| `createNote(folderId)` | Create "Untitled Note" and select it |
| `updateNote(id, updates)` | Update title/content with new `updatedAt` |
| `deleteNote(id)` | Delete and refresh notes list |
| `moveNote(noteId, targetFolderId)` | Move note to another folder |

---

## Folder Tree

Folders support unlimited nesting via `parentId`. The tree is rendered recursively via the `FolderItem` component.

Each folder row supports:
- **Click**: select folder and load its notes
- **Expand/collapse**: toggle subtree visibility (chevron button); state persisted across restarts via `collapsedFolderIds`
- **Note count**: shown even when the folder is not selected; gives way to the menu button on hover; loaded via `loadNoteCounts()` on mount and refreshed after note create/delete/move
- **Context menu (`...`)**: Add subfolder / Rename / Delete
- **Inline rename**: triggered from context menu, confirmed on Enter/blur
- **Drag-and-drop**: reorder and re-nest (see below)

The **Folders** header includes a global expand/collapse toggle button (chevron icon) that expands or collapses all folders at once.

---

## Drag-and-Drop

Because `dragDropEnabled: true` in `tauri.conf.json` intercepts all HTML5 drag events, folder reordering uses **mouse events** instead.

**Implementation** (in `NotesPage.tsx`):

- `onMouseDown` on the grip handle (`⠿`) starts tracking
- Global `mousemove` on `globalThis` updates a hit-test against registered row `getBoundingClientRect()` values
- A 4px dead zone prevents accidental drags from clicks
- `onMouseUp` executes the drop

**Drop zones** (determined by mouse Y position within the target row):

| Zone | Position | Action |
|------|----------|--------|
| Top 25% | `before` | Insert above as sibling |
| Middle 50% | `inside` | Move into folder as child |
| Bottom 25% | `after` | Insert below as sibling |

Dropping a folder into its own descendant is blocked (`isDescendant` check).

---

## Note Editor

- **Title**: single-line input, auto-focuses on note creation
- **Content**: `<textarea>` that grows with content
- **Auto-save**: 400ms debounce after any title or content change
- **Last edited** timestamp shown in the header
- **Bottom bar**: active engine (hidden in narrow windows), then a compact row with LanguageSelector, ToneSelector, ActionSelector and mic button (same components as Recording page)

---

## Voice Input

The note editor's bottom bar includes a mic button powered by `useNoteRecording` hook (`src/hooks/useNoteRecording.ts`).

This hook **reuses the same services** as the Recording page (`audioRecorderService`, `sttService`, `getSTTConfig`), so there is no duplicate recording logic.

**Two STT modes** (auto-selected based on settings):

1. **Device STT**: Web Speech API (`SpeechRecognition`), the [fallback engine](00-recording-and-stt.md#device-stt-web-speech-api)
2. **On-device and API STT**: `audioRecorderService` chunks → `sttService.transcribeChunk()` → in-order flush

**Behavior:**
- Appends transcript to existing note content (does not overwrite)
- Mic button turns red while recording; click again to stop
- Language/Tone/Actions selectors read from `useRecordingStore` (shared with Recording page)
- Error messages and setup warnings are shown inline above the bottom bar
- Supports every STT provider: on-device, OpenAI, Groq and custom

---

## Note Context Menu

Right-click or the `...` button on a note row opens a context menu with:

- **Move to folder**: replaces the menu with the list of other folders
- **Delete**: triggers a confirmation modal before deleting

---

## Navigation

Route: `/notes`

Added to `AppLayout.tsx` nav bar between Record and History with a `FileText` icon.

The page is wrapped in the standard `StoreHydration` gate, which waits for `notesStore` to finish hydrating before rendering.
