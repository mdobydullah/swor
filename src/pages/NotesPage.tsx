import {
  ChevronLeft,
  ChevronRight,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  GripVertical,
  Mic,
  MoreHorizontal,
  Pencil,
  Plus,
  Square,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActionSelector } from "../components/ActionSelector";
import { LanguageSelector } from "../components/LanguageSelector";
import { ToneSelector } from "../components/ToneSelector";
import { Button, IconButton } from "../components/ui/Button";
import { Callout } from "../components/ui/Callout";
import { ConfirmDialog } from "../components/ui/Dialog";
import { EmptyState } from "../components/ui/EmptyState";
import { Menu, type MenuAnchor, MenuItem } from "../components/ui/Menu";
import { selectorTriggerCls } from "../components/ui/Selector";
import { useNoteRecording } from "../hooks/useNoteRecording";
import { ENGINE_NAMES } from "../lib/engines";
import { formatDateTime } from "../lib/formatters";
import { cn } from "../lib/utils";
import { useNotesStore } from "../stores/notesStore";
import { useSettingsModalStore } from "../stores/settingsModalStore";
import type { NoteFolder } from "../types/note";

// ─── Helpers ───

function formatDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const diff = now.getTime() - d.getTime();
  if (diff < 60_000) return "now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: d.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
}

// ─── Mouse-based drag-and-drop for folder tree ───

type DropPosition = "before" | "inside" | "after";

interface DragInfo {
  draggedId: string;
  overId: string | null;
  position: DropPosition | null;
}

interface FolderItemProps {
  readonly folder: NoteFolder;
  readonly folders: NoteFolder[];
  readonly selectedFolderId: string | null;
  readonly depth: number;
  readonly onSelect: (id: string) => void;
  readonly onCreateSubfolder: (parentId: string) => void;
  readonly onRename: (id: string, name: string) => void;
  readonly onDelete: (id: string) => void;
  readonly dragInfo: DragInfo | null;
  readonly registerRow: (id: string, el: HTMLDivElement | null) => void;
  readonly onGripMouseDown: (e: React.MouseEvent, folderId: string) => void;
}

function FolderItem({
  folder,
  folders,
  selectedFolderId,
  depth,
  onSelect,
  onCreateSubfolder,
  onRename,
  onDelete,
  dragInfo,
  registerRow,
  onGripMouseDown,
}: FolderItemProps) {
  const expanded = useNotesStore((s) => !s.collapsedFolderIds.includes(folder.id));
  const toggleExpanded = useNotesStore((s) => s.toggleFolderExpanded);
  const [showMenu, setShowMenu] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(folder.name);
  const renameRef = useRef<HTMLInputElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    registerRow(folder.id, rowRef.current);
    return () => registerRow(folder.id, null);
  }, [folder.id, registerRow]);

  const children = folders
    .filter((f) => f.parentId === folder.id)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const isSelected = selectedFolderId === folder.id;
  const isDragging = dragInfo?.draggedId === folder.id;
  const isOver = dragInfo?.overId === folder.id;
  const dropPos = isOver ? dragInfo?.position : null;
  const noteCount = useNotesStore((s) => s.noteCounts[folder.id] ?? 0);

  useEffect(() => {
    if (isRenaming && renameRef.current) {
      renameRef.current.focus();
      renameRef.current.select();
    }
  }, [isRenaming]);

  function handleRenameSubmit() {
    const trimmed = renameValue.trim();
    if (trimmed && trimmed !== folder.name) {
      onRename(folder.id, trimmed);
    }
    setIsRenaming(false);
  }

  const FolderIcon = isSelected ? FolderOpen : Folder;

  return (
    <div>
      <div
        ref={rowRef}
        data-folder-id={folder.id}
        className={cn(
          "group relative flex h-7 items-center rounded-control pr-1 text-body transition-colors",
          isSelected ? "bg-pressed text-ink" : "text-ink-2 hover:bg-hover hover:text-ink",
          isDragging && "opacity-40",
          dropPos === "inside" && "bg-accent-subtle ring-2 ring-ring ring-inset"
        )}
        style={{ paddingLeft: `${14 + depth * 14}px` }}
      >
        {(dropPos === "before" || dropPos === "after") && (
          <span
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-x-1 h-0.5 rounded-full bg-ring",
              dropPos === "before" ? "-top-0.5" : "-bottom-0.5"
            )}
          />
        )}

        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          className="absolute inset-y-0 left-0 flex w-3.5 cursor-grab items-center justify-center text-ink-3 opacity-0 active:cursor-grabbing group-hover:opacity-100"
          onMouseDown={(e) => {
            if (!isRenaming && !showMenu) onGripMouseDown(e, folder.id);
          }}
        >
          <GripVertical size={11} />
        </button>

        {children.length > 0 ? (
          <button
            type="button"
            aria-label={expanded ? `Collapse ${folder.name}` : `Expand ${folder.name}`}
            aria-expanded={expanded}
            className="flex h-full w-4 shrink-0 items-center justify-center rounded-[4px] text-ink-3 hover:text-ink"
            onClick={() => toggleExpanded(folder.id)}
          >
            <ChevronRight
              size={13}
              className={cn("transition-transform", expanded && "rotate-90")}
            />
          </button>
        ) : (
          <span className="w-4 shrink-0" />
        )}

        {isRenaming ? (
          <input
            ref={renameRef}
            aria-label="Folder name"
            className="h-6 min-w-0 flex-1 rounded-[5px] border border-ring bg-field px-1.5 text-body text-ink outline-none"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onBlur={handleRenameSubmit}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleRenameSubmit();
              if (e.key === "Escape") setIsRenaming(false);
            }}
          />
        ) : (
          <button
            type="button"
            aria-current={isSelected ? "true" : undefined}
            title={folder.name}
            onClick={() => onSelect(folder.id)}
            className="flex h-full min-w-0 flex-1 items-center gap-1.5 rounded-control pl-0.5 text-left"
          >
            <FolderIcon
              size={14}
              aria-hidden="true"
              className={cn("shrink-0", isSelected ? "text-accent-ink" : "text-ink-3")}
            />
            <span className="truncate font-medium">{folder.name}</span>
          </button>
        )}

        {/* The count gives way to the menu button, so names keep their width */}
        {!isRenaming && (
          <div className="relative flex h-6 min-w-6 shrink-0 items-center justify-center">
            {noteCount > 0 && (
              <span
                className={cn(
                  "text-label tabular-nums text-ink-3 group-focus-within:invisible group-hover:invisible",
                  showMenu && "invisible"
                )}
              >
                {noteCount}
              </span>
            )}
            <IconButton
              ref={menuButtonRef}
              size="sm"
              label={`Options for ${folder.name}`}
              icon={<MoreHorizontal size={14} />}
              aria-haspopup="menu"
              aria-expanded={showMenu}
              onClick={() => setShowMenu((v) => !v)}
              className={cn(
                "absolute inset-0 focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100",
                !showMenu && "opacity-0"
              )}
            />
          </div>
        )}
      </div>

      <Menu
        open={showMenu}
        onClose={() => setShowMenu(false)}
        anchor={menuButtonRef.current}
        label={`Options for ${folder.name}`}
      >
        <MenuItem
          icon={<FolderPlus size={14} />}
          onSelect={() => {
            setShowMenu(false);
            onCreateSubfolder(folder.id);
          }}
        >
          Add subfolder
        </MenuItem>
        <MenuItem
          icon={<Pencil size={14} />}
          onSelect={() => {
            setRenameValue(folder.name);
            setIsRenaming(true);
            setShowMenu(false);
          }}
        >
          Rename
        </MenuItem>
        <MenuItem
          danger
          icon={<Trash2 size={14} />}
          onSelect={() => {
            setShowMenu(false);
            onDelete(folder.id);
          }}
        >
          Delete
        </MenuItem>
      </Menu>

      {expanded && children.length > 0 && (
        <div>
          {children.map((child) => (
            <FolderItem
              key={child.id}
              folder={child}
              folders={folders}
              selectedFolderId={selectedFolderId}
              depth={depth + 1}
              onSelect={onSelect}
              onCreateSubfolder={onCreateSubfolder}
              onRename={onRename}
              onDelete={onDelete}
              dragInfo={dragInfo}
              registerRow={registerRow}
              onGripMouseDown={onGripMouseDown}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── New folder inline input ───

interface NewFolderInputProps {
  readonly onSubmit: (name: string) => void;
  readonly onCancel: () => void;
}

function NewFolderInput({ onSubmit, onCancel }: NewFolderInputProps) {
  const [value, setValue] = useState("");
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  return (
    <div className="flex h-7 items-center gap-1.5 pr-1 pl-[34px]">
      <input
        ref={ref}
        aria-label="New folder name"
        className="h-6 min-w-0 flex-1 rounded-[5px] border border-ring bg-field px-1.5 text-body text-ink outline-none"
        placeholder="Folder name"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => {
          if (value.trim()) onSubmit(value.trim());
          else onCancel();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && value.trim()) onSubmit(value.trim());
          if (e.key === "Escape") onCancel();
        }}
      />
    </div>
  );
}

// ─── Note editor ───

type NoteUpdates = { title?: string; content?: string };

interface PendingSave {
  noteId: string;
  updates: NoteUpdates;
  timer: ReturnType<typeof setTimeout>;
}

const SAVE_DELAY_MS = 400;

interface NoteEditorProps {
  readonly noteId: string;
}

function NoteEditor({ noteId }: NoteEditorProps) {
  const note = useNotesStore((s) => s.notes.find((n) => n.id === noteId));
  const updateNote = useNotesStore((s) => s.updateNote);
  const openSettings = useSettingsModalStore((s) => s.setOpen);
  const [title, setTitle] = useState(note?.title ?? "");
  const [content, setContent] = useState(note?.content ?? "");
  /** What is typed but not saved yet, with the note it belongs to. */
  const pendingRef = useRef<PendingSave | null>(null);
  const contentValueRef = useRef(content);
  contentValueRef.current = content;

  // Only when another note opens: a save changes the note too and must not undo newer typing
  const openedId = note?.id;
  useEffect(() => {
    const opened = useNotesStore.getState().notes.find((n) => n.id === openedId);
    if (opened) {
      setTitle(opened.title);
      setContent(opened.content);
    }
  }, [openedId]);

  const saveNow = useCallback(() => {
    const pending = pendingRef.current;
    if (!pending) return;
    pendingRef.current = null;
    clearTimeout(pending.timer);
    void updateNote(pending.noteId, pending.updates);
  }, [updateNote]);

  // Title and text are saved together, so editing one never drops the other
  const debouncedSave = useCallback(
    (updates: NoteUpdates) => {
      const pending = pendingRef.current;
      clearTimeout(pending?.timer);
      pendingRef.current = {
        noteId,
        updates: { ...pending?.updates, ...updates },
        timer: setTimeout(saveNow, SAVE_DELAY_MS),
      };
    },
    [noteId, saveNow]
  );

  // Another note opens or the editor closes
  // biome-ignore lint/correctness/useExhaustiveDependencies: noteId is what triggers it
  useEffect(() => saveNow, [noteId, saveNow]);

  const handleVoiceText = useCallback(
    (text: string) => {
      const cur = contentValueRef.current;
      const newContent = cur + (cur ? " " : "") + text;
      setContent(newContent);
      debouncedSave({ content: newContent });
      saveNow();
    },
    [debouncedSave, saveNow]
  );

  const { toggleRecording, isRecording, error, notice, engine, setupProblem } =
    useNoteRecording(handleVoiceText);

  if (!note) return null;

  return (
    <div className="flex h-full flex-col">
      <div className="px-7 pt-2 pb-3">
        <input
          aria-label="Note title"
          dir="auto"
          className="writing-surface -mx-1 w-full rounded-[5px] bg-transparent px-1 text-[20px] font-semibold leading-8 tracking-[-0.01em] text-ink"
          placeholder="Untitled Note"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            debouncedSave({ title: e.target.value });
          }}
          onBlur={saveNow}
        />
        <p className="text-label tabular-nums text-ink-3">
          Edited {formatDateTime(note.updatedAt)}
        </p>
      </div>

      <div className="min-h-0 flex-1 px-7 pb-3">
        <textarea
          aria-label="Note text"
          dir="auto"
          className="writing-surface prose-text -mx-1 size-full max-w-[680px] resize-none rounded-[5px] bg-transparent px-1 text-ink"
          placeholder="Write or press the microphone and speak"
          value={content}
          onChange={(e) => {
            setContent(e.target.value);
            debouncedSave({ content: e.target.value });
          }}
          onBlur={saveNow}
        />
      </div>

      {notice && !error && (
        <div className="px-5 pb-3">
          <Callout tone="warning">{notice}</Callout>
        </div>
      )}
      {(error || setupProblem) && (
        <div className="px-5 pb-3">
          {error ? (
            <Callout tone="danger">{error}</Callout>
          ) : (
            <Callout
              tone="warning"
              action={
                <Button size="sm" onClick={() => openSettings(true, setupProblem?.section)}>
                  Open Settings
                </Button>
              }
            >
              {setupProblem?.message}
            </Callout>
          )}
        </div>
      )}

      <div className="flex h-[52px] shrink-0 items-center gap-1 border-t border-line bg-panel pr-4 pl-3">
        <button
          type="button"
          title="Engine"
          aria-label={`Engine: ${ENGINE_NAMES[engine]}. Change in Settings`}
          onClick={() => openSettings(true, "transcription")}
          className={cn(selectorTriggerCls.compact, "max-lg:hidden")}
        >
          {ENGINE_NAMES[engine]}
        </button>
        <LanguageSelector variant="compact" />
        <ToneSelector variant="compact" />
        <ActionSelector variant="compact" />
        <div className="flex-1" />
        {isRecording && (
          <output className="mr-1.5 flex items-center gap-1.5 text-label font-medium text-ink">
            <span className="size-2 rounded-full bg-danger dark:bg-danger-ink" aria-hidden="true" />
            <span className="max-lg:sr-only">Recording</span>
          </output>
        )}
        <button
          type="button"
          aria-label={isRecording ? "Stop recording" : "Record voice"}
          title={isRecording ? "Stop recording" : "Record voice"}
          onClick={toggleRecording}
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-full text-on-accent shadow-control transition-colors",
            isRecording
              ? "bg-danger hover:bg-danger-hover active:bg-danger-active"
              : "bg-accent hover:bg-accent-hover active:bg-accent-active"
          )}
        >
          {isRecording ? <Square size={13} fill="currentColor" /> : <Mic size={16} />}
        </button>
      </div>
    </div>
  );
}

// ─── Note menu ───

interface NoteMenuTarget {
  noteId: string;
  noteTitle: string;
  anchor: MenuAnchor;
}

interface NoteMenuProps {
  readonly target: NoteMenuTarget;
  readonly open: boolean;
  readonly folders: NoteFolder[];
  readonly currentFolderId: string | null;
  readonly onMove: (noteId: string, folderId: string) => void;
  readonly onDelete: (noteId: string, title: string) => void;
  readonly onClose: () => void;
}

function NoteMenu({
  target,
  open,
  folders,
  currentFolderId,
  onMove,
  onDelete,
  onClose,
}: NoteMenuProps) {
  const [isMoving, setIsMoving] = useState(false);
  const otherFolders = folders.filter((f) => f.id !== currentFolderId);

  // biome-ignore lint/correctness/useExhaustiveDependencies: every opening starts at the first level
  useEffect(() => {
    if (open) setIsMoving(false);
  }, [open, target]);

  return (
    <Menu
      open={open}
      onClose={onClose}
      anchor={target.anchor}
      label={`Options for ${target.noteTitle}`}
    >
      {isMoving ? (
        <>
          <MenuItem icon={<ChevronLeft size={14} />} onSelect={() => setIsMoving(false)}>
            Back
          </MenuItem>
          <div className="my-1 border-t border-line" />
          {otherFolders.map((f) => (
            <MenuItem
              key={f.id}
              icon={<Folder size={14} />}
              onSelect={() => {
                onMove(target.noteId, f.id);
                onClose();
              }}
            >
              {f.name}
            </MenuItem>
          ))}
          {otherFolders.length === 0 && (
            <p className="px-2 py-1.5 text-label text-ink-3">No other folders</p>
          )}
        </>
      ) : (
        <>
          <MenuItem
            icon={<FolderInput size={14} />}
            detail={<ChevronRight size={13} />}
            onSelect={() => setIsMoving(true)}
          >
            Move to folder
          </MenuItem>
          <MenuItem
            danger
            icon={<Trash2 size={14} />}
            onSelect={() => {
              onClose();
              onDelete(target.noteId, target.noteTitle);
            }}
          >
            Delete
          </MenuItem>
        </>
      )}
    </Menu>
  );
}

// ─── Main NotesPage ───

export function NotesPage() {
  const {
    folders,
    notes,
    selectedFolderId,
    selectedNoteId,
    loadFolders,
    loadNoteCounts,
    selectFolder,
    selectNote,
    createFolder,
    renameFolder,
    deleteFolder,
    reorderFolders,
    createNote,
    deleteNote,
    moveNote,
    collapsedFolderIds,
    setAllFoldersExpanded,
  } = useNotesStore();

  const [creatingFolder, setCreatingFolder] = useState<{ parentId: string | null } | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{
    type: "folder" | "note";
    id: string;
    name: string;
  } | null>(null);
  // The target outlives the menu so its closing animation keeps its content
  const [noteMenu, setNoteMenu] = useState<NoteMenuTarget | null>(null);
  const [noteMenuOpen, setNoteMenuOpen] = useState(false);

  function openNoteMenu(target: NoteMenuTarget) {
    setNoteMenu(target);
    setNoteMenuOpen(true);
  }

  // ─── Mouse-based drag-and-drop ───
  const [dragInfo, setDragInfo] = useState<DragInfo | null>(null);
  const rowMapRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const dragRef = useRef<{ startY: number; folderId: string; active: boolean } | null>(null);

  const registerRow = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) rowMapRef.current.set(id, el);
    else rowMapRef.current.delete(id);
  }, []);

  function hitTest(clientY: number): { id: string; position: DropPosition } | null {
    for (const [id, el] of rowMapRef.current) {
      const rect = el.getBoundingClientRect();
      if (clientY >= rect.top && clientY <= rect.bottom) {
        const y = clientY - rect.top;
        const h = rect.height;
        let position: DropPosition;
        if (y < h * 0.25) position = "before";
        else if (y > h * 0.75) position = "after";
        else position = "inside";
        return { id, position };
      }
    }
    return null;
  }

  function isDescendant(folderId: string, ancestorId: string): boolean {
    let current = folders.find((f) => f.id === folderId);
    while (current) {
      const { parentId } = current;
      if (parentId === ancestorId) return true;
      current = parentId ? folders.find((f) => f.id === parentId) : undefined;
    }
    return false;
  }

  function handleGripMouseDown(e: React.MouseEvent, folderId: string) {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = { startY: e.clientY, folderId, active: false };

    function onMouseMove(ev: MouseEvent) {
      if (!dragRef.current) return;
      if (!dragRef.current.active) {
        if (Math.abs(ev.clientY - dragRef.current.startY) < 4) return;
        dragRef.current.active = true;
      }
      const hit = hitTest(ev.clientY);
      if (hit && hit.id !== dragRef.current.folderId) {
        setDragInfo({
          draggedId: dragRef.current.folderId,
          overId: hit.id,
          position: hit.position,
        });
      } else {
        setDragInfo({ draggedId: dragRef.current.folderId, overId: null, position: null });
      }
    }

    function onMouseUp(ev: MouseEvent) {
      globalThis.removeEventListener("mousemove", onMouseMove);
      globalThis.removeEventListener("mouseup", onMouseUp);
      const ref = dragRef.current;
      dragRef.current = null;
      if (!ref?.active) {
        setDragInfo(null);
        return;
      }
      const hit = hitTest(ev.clientY);
      if (hit && hit.id !== ref.folderId) {
        void executeDrop(ref.folderId, hit.id, hit.position);
      }
      setDragInfo(null);
    }

    globalThis.addEventListener("mousemove", onMouseMove);
    globalThis.addEventListener("mouseup", onMouseUp);
  }

  async function executeDrop(srcId: string, targetId: string, position: DropPosition) {
    if (srcId === targetId) return;
    if (isDescendant(targetId, srcId)) return;

    const draggedFolder = folders.find((f) => f.id === srcId);
    const targetFolder = folders.find((f) => f.id === targetId);
    if (!draggedFolder || !targetFolder) return;

    const newParentId = position === "inside" ? targetId : targetFolder.parentId;

    const siblings = folders
      .filter((f) => f.parentId === newParentId && f.id !== srcId)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

    let insertIndex: number;
    if (position === "inside") {
      insertIndex = siblings.length;
    } else if (position === "before") {
      const idx = siblings.findIndex((f) => f.id === targetId);
      insertIndex = Math.max(idx, 0);
    } else {
      const idx = siblings.findIndex((f) => f.id === targetId);
      insertIndex = idx >= 0 ? idx + 1 : siblings.length;
    }

    siblings.splice(insertIndex, 0, draggedFolder);

    const updated = folders.map((f) => {
      const siblingIdx = siblings.findIndex((s) => s.id === f.id);
      if (f.id === srcId) {
        return {
          ...f,
          parentId: newParentId,
          sortOrder: Math.max(siblingIdx, 0),
          updatedAt: new Date().toISOString(),
        };
      }
      if (siblingIdx >= 0) {
        return { ...f, sortOrder: siblingIdx };
      }
      return f;
    });

    await reorderFolders(updated);
  }

  useEffect(() => {
    void loadFolders();
    void loadNoteCounts();
  }, [loadFolders, loadNoteCounts]);

  useEffect(() => {
    if (selectedFolderId) {
      void useNotesStore.getState().loadNotes(selectedFolderId);
    }
  }, [selectedFolderId]);

  const rootFolders = folders
    .filter((f) => f.parentId === null)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const selectedNote = notes.find((n) => n.id === selectedNoteId) ?? null;

  async function handleCreateFolder(name: string, parentId: string | null) {
    const folder = await createFolder(name, parentId);
    setCreatingFolder(null);
    selectFolder(folder.id);
  }

  async function handleCreateNote() {
    if (!selectedFolderId) return;
    await createNote(selectedFolderId);
  }

  let detail = (
    <EmptyState
      title="Notes live in folders"
      action={
        <Button variant="primary" onClick={() => setCreatingFolder({ parentId: null })}>
          <FolderPlus size={14} />
          Create folder
        </Button>
      }
    >
      {folders.length > 0
        ? "Choose a folder to see its notes or create a new one."
        : "Create one, then write or dictate your first note."}
    </EmptyState>
  );
  if (selectedNote) {
    detail = <NoteEditor noteId={selectedNote.id} />;
  } else if (selectedFolderId) {
    detail = (
      <EmptyState
        title={notes.length > 0 ? "No note selected" : "This folder is empty"}
        action={
          <Button variant="primary" onClick={handleCreateNote}>
            <Plus size={14} />
            Create note
          </Button>
        }
      >
        {notes.length > 0
          ? "Choose a note from the list or start a new one."
          : "Write or dictate a note and it is saved as you go."}
      </EmptyState>
    );
  }

  return (
    <div className="flex h-full border-t border-line">
      {/* ─── Left panel: Folders + Notes list ─── */}
      <div className="flex w-[228px] shrink-0 flex-col border-r border-line">
        <div className="flex max-h-[50%] shrink-0 flex-col pt-2 pb-2">
          <PanelHeading title="Folders">
            {folders.length > 0 && (
              <IconButton
                size="sm"
                label={collapsedFolderIds.length > 0 ? "Expand all" : "Collapse all"}
                icon={
                  <ChevronRight
                    size={14}
                    className={cn(
                      "transition-transform",
                      collapsedFolderIds.length === 0 && "rotate-90"
                    )}
                  />
                }
                onClick={() => setAllFoldersExpanded(collapsedFolderIds.length > 0)}
              />
            )}
            <IconButton
              size="sm"
              label="New folder"
              icon={<Plus size={15} />}
              onClick={() => setCreatingFolder({ parentId: null })}
            />
          </PanelHeading>

          <div className="flex min-h-0 flex-col gap-px overflow-y-auto px-2 py-0.5">
            {rootFolders.map((folder) => (
              <FolderItem
                key={folder.id}
                folder={folder}
                folders={folders}
                selectedFolderId={selectedFolderId}
                depth={0}
                onSelect={selectFolder}
                onCreateSubfolder={(parentId) => setCreatingFolder({ parentId })}
                onRename={renameFolder}
                onDelete={(id) => {
                  const matched = folders.find((fl) => fl.id === id);
                  if (matched) setDeleteConfirm({ type: "folder", id, name: matched.name });
                }}
                dragInfo={dragInfo}
                registerRow={registerRow}
                onGripMouseDown={handleGripMouseDown}
              />
            ))}

            {creatingFolder && (
              <NewFolderInput
                onSubmit={(name) => handleCreateFolder(name, creatingFolder.parentId)}
                onCancel={() => setCreatingFolder(null)}
              />
            )}
          </div>
        </div>

        {/* Notes list for selected folder */}
        {selectedFolderId && (
          <div className="flex min-h-0 flex-1 flex-col border-t border-line pt-2">
            <PanelHeading title="Notes">
              <IconButton
                size="sm"
                label="New note"
                icon={<Plus size={15} />}
                onClick={handleCreateNote}
              />
            </PanelHeading>

            <ul className="min-h-0 flex-1 overflow-y-auto px-2 py-0.5 pb-2">
              {notes.length === 0 && (
                <li className="px-2 py-1 text-label text-ink-3">No notes in this folder</li>
              )}
              {notes.map((note) => {
                const noteTitle = note.title || "Untitled Note";
                const isSelected = selectedNoteId === note.id;
                return (
                  <li
                    key={note.id}
                    className="group relative"
                    onContextMenu={(e) => {
                      e.preventDefault();
                      openNoteMenu({
                        noteId: note.id,
                        noteTitle,
                        anchor: { x: e.clientX, y: e.clientY },
                      });
                    }}
                  >
                    <button
                      type="button"
                      aria-current={isSelected ? "true" : undefined}
                      onClick={() => selectNote(note.id)}
                      className={cn(
                        "mb-px block w-full rounded-control px-2.5 py-1.5 text-left transition-colors focus-visible:-outline-offset-2",
                        isSelected ? "bg-pressed" : "hover:bg-hover"
                      )}
                    >
                      <span className="block truncate pr-5 text-body font-medium text-ink">
                        {noteTitle}
                      </span>
                      <span className="flex gap-1.5 text-label text-ink-3">
                        <span className="shrink-0 whitespace-nowrap tabular-nums text-ink-2">
                          {formatDate(note.updatedAt)}
                        </span>
                        <span className="truncate">{note.content.slice(0, 60) || "Empty"}</span>
                      </span>
                    </button>
                    <IconButton
                      size="sm"
                      label={`Options for ${noteTitle}`}
                      icon={<MoreHorizontal size={14} />}
                      aria-haspopup="menu"
                      onClick={(e) =>
                        openNoteMenu({ noteId: note.id, noteTitle, anchor: e.currentTarget })
                      }
                      className="absolute top-0.5 right-0.5 opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
                    />
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      {/* ─── Right panel: Note editor ─── */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">{detail}</div>

      {noteMenu && (
        <NoteMenu
          target={noteMenu}
          open={noteMenuOpen}
          folders={folders}
          currentFolderId={selectedFolderId}
          onMove={(noteId, folderId) => void moveNote(noteId, folderId)}
          onDelete={(id, name) => setDeleteConfirm({ type: "note", id, name })}
          onClose={() => setNoteMenuOpen(false)}
        />
      )}

      <ConfirmDialog
        open={deleteConfirm !== null}
        title={deleteConfirm?.type === "folder" ? "Delete folder?" : "Delete note?"}
        confirmLabel="Delete"
        onCancel={() => setDeleteConfirm(null)}
        onConfirm={() => {
          if (deleteConfirm?.type === "folder") void deleteFolder(deleteConfirm.id);
          else if (deleteConfirm) void deleteNote(deleteConfirm.id);
          setDeleteConfirm(null);
        }}
      >
        &ldquo;{deleteConfirm?.name}&rdquo; will be permanently deleted
        {deleteConfirm?.type === "folder" && ", along with all notes and subfolders inside"}. This
        can&apos;t be undone.
      </ConfirmDialog>
    </div>
  );
}

function PanelHeading({ title, children }: Readonly<{ title: string; children: React.ReactNode }>) {
  return (
    <div className="mb-0.5 flex h-7 shrink-0 items-center justify-between pr-2 pl-4">
      <h2 className="text-body font-semibold text-ink">{title}</h2>
      <div className="flex items-center gap-0.5">{children}</div>
    </div>
  );
}
