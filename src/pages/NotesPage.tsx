import { cn } from "@/lib/utils";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronRight,
  FileText,
  FolderOpen,
  FolderPlus,
  GripVertical,
  Mic,
  MoreHorizontal,
  MoveRight,
  Pencil,
  Plus,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActionSelector } from "../components/ActionSelector";
import { LanguageSelector } from "../components/LanguageSelector";
import { ToneSelector } from "../components/ToneSelector";
import { useNoteRecording } from "../hooks/useNoteRecording";
import { useNotesStore } from "../stores/notesStore";
import type { NoteFolder } from "../types/note";

// ─── Helpers ───

function formatDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const diff = now.getTime() - d.getTime();
  if (diff < 60_000) return "now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: d.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
}

function formatFullDate(iso: string): string {
  const d = new Date(iso);
  return (
    d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }) +
    " \u00B7 " +
    d.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    })
  );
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
  const menuRef = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    if (!showMenu) return;
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowMenu(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [showMenu]);

  function handleRenameSubmit() {
    const trimmed = renameValue.trim();
    if (trimmed && trimmed !== folder.name) {
      onRename(folder.id, trimmed);
    }
    setIsRenaming(false);
  }

  return (
    <div>
      <div
        ref={rowRef}
        data-folder-id={folder.id}
        className={cn(
          "group flex items-center gap-1 px-2 py-[5px] rounded-sm cursor-pointer transition-colors text-[12px] font-medium relative select-none",
          isSelected
            ? "bg-[#e8e6e3] dark:bg-[#2e2e2e] text-zinc-900 dark:text-white"
            : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800",
          isDragging && "opacity-40",
          dropPos === "inside" &&
            "ring-2 ring-indigo-400 ring-inset bg-indigo-50 dark:bg-indigo-900/20",
          dropPos === "before" && "border-t-2 border-t-indigo-400",
          dropPos === "after" && "border-b-2 border-b-indigo-400"
        )}
        style={{ paddingLeft: `${8 + depth * 16}px` }}
        onClick={() => onSelect(folder.id)}
      >
        <button
          type="button"
          tabIndex={-1}
          className="shrink-0 opacity-0 group-hover:opacity-50 cursor-grab active:cursor-grabbing p-0 border-0 bg-transparent"
          onMouseDown={(e) => {
            if (!isRenaming && !showMenu) onGripMouseDown(e, folder.id);
          }}
        >
          <GripVertical size={10} />
        </button>

        {children.length > 0 ? (
          <button
            type="button"
            className="p-0 shrink-0"
            onClick={(e) => {
              e.stopPropagation();
              toggleExpanded(folder.id);
            }}
          >
            <ChevronRight
              size={12}
              className={cn("transition-transform duration-150", expanded && "rotate-90")}
            />
          </button>
        ) : (
          <span className="w-3 shrink-0" />
        )}

        <span
          className={cn(
            "shrink-0",
            isSelected ? "text-indigo-500" : "text-zinc-400 dark:text-zinc-500"
          )}
        >
          <FolderOpen size={14} />
        </span>

        {isRenaming ? (
          <input
            ref={renameRef}
            className="flex-1 bg-white dark:bg-zinc-800 border border-indigo-400 rounded px-1 py-0 text-[12px] outline-none"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onBlur={handleRenameSubmit}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleRenameSubmit();
              if (e.key === "Escape") setIsRenaming(false);
            }}
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <span className="flex-1 truncate">{folder.name}</span>
        )}

        {!isRenaming && noteCount > 0 && (
          <span className="text-[10px] text-zinc-400 dark:text-zinc-500 tabular-nums">
            {noteCount}
          </span>
        )}

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            className={cn(
              "p-0.5 rounded transition-opacity",
              showMenu ? "opacity-100" : "opacity-0 group-hover:opacity-100"
            )}
            onClick={(e) => {
              e.stopPropagation();
              setShowMenu(!showMenu);
            }}
          >
            <MoreHorizontal size={12} />
          </button>

          {showMenu && (
            <div
              className="absolute right-0 top-6 z-50 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg shadow-xl py-1 min-w-[140px]"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="w-full flex items-center gap-2 px-3 py-1.5 text-[12px] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowMenu(false);
                  onCreateSubfolder(folder.id);
                }}
              >
                <FolderPlus size={12} /> Add subfolder
              </button>
              <button
                type="button"
                className="w-full flex items-center gap-2 px-3 py-1.5 text-[12px] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700"
                onClick={(e) => {
                  e.stopPropagation();
                  setRenameValue(folder.name);
                  setIsRenaming(true);
                  setShowMenu(false);
                }}
              >
                <Pencil size={12} /> Rename
              </button>
              <button
                type="button"
                className="w-full flex items-center gap-2 px-3 py-1.5 text-[12px] text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowMenu(false);
                  onDelete(folder.id);
                }}
              >
                <Trash2 size={12} /> Delete
              </button>
            </div>
          )}
        </div>
      </div>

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
    <div className="flex items-center gap-1 px-2 py-1">
      <FolderOpen size={14} className="text-indigo-500 shrink-0" />
      <input
        ref={ref}
        className="flex-1 bg-white dark:bg-zinc-800 border border-indigo-400 rounded px-1.5 py-0.5 text-[12px] outline-none"
        placeholder="Folder name..."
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

interface NoteEditorProps {
  readonly noteId: string;
}

function NoteEditor({ noteId }: NoteEditorProps) {
  const note = useNotesStore((s) => s.notes.find((n) => n.id === noteId));
  const updateNote = useNotesStore((s) => s.updateNote);
  const [title, setTitle] = useState(note?.title ?? "");
  const [content, setContent] = useState(note?.content ?? "");
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const contentValueRef = useRef(content);
  contentValueRef.current = content;

  useEffect(() => {
    if (note) {
      setTitle(note.title);
      setContent(note.content);
    }
  }, [note?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const debouncedSave = useCallback(
    (updates: { title?: string; content?: string }) => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        void updateNote(noteId, updates);
      }, 400);
    },
    [noteId, updateNote]
  );

  const handleVoiceText = useCallback(
    (text: string) => {
      const cur = contentValueRef.current;
      const newContent = cur + (cur ? " " : "") + text;
      setContent(newContent);
      debouncedSave({ content: newContent });
    },
    [debouncedSave]
  );

  const { toggleRecording, isRecording, error, sttEngine, apiKeyMissing } =
    useNoteRecording(handleVoiceText);

  if (!note) return null;

  return (
    <div className="flex flex-col h-full">
      <div className="px-6 pt-6 pb-2">
        <div className="flex items-center gap-2">
          <input
            className="flex-1 text-[20px] font-semibold text-zinc-900 dark:text-white bg-transparent outline-none placeholder:text-zinc-300 dark:placeholder:text-zinc-600"
            placeholder="Untitled Note"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              debouncedSave({ title: e.target.value });
            }}
          />
          <span className="text-[10px] font-medium text-indigo-500 bg-indigo-500/10 px-1.5 py-0.5 rounded shrink-0 uppercase">
            {sttEngine} STT
          </span>
        </div>
        <p className="text-[12px] text-zinc-400 dark:text-zinc-500 mt-1">
          {formatFullDate(note.updatedAt)}
        </p>
      </div>

      <div className="flex-1 px-6 pb-4 overflow-y-auto">
        <textarea
          className="w-full h-full min-h-[200px] text-[14px] text-zinc-700 dark:text-zinc-300 bg-transparent outline-none resize-none placeholder:text-zinc-300 dark:placeholder:text-zinc-600 leading-relaxed"
          placeholder="Start writing..."
          value={content}
          onChange={(e) => {
            setContent(e.target.value);
            debouncedSave({ content: e.target.value });
          }}
        />
      </div>

      {error && (
        <div className="px-6 pb-2">
          <p className="text-[11px] text-red-500 truncate">{error}</p>
        </div>
      )}
      {apiKeyMissing && (
        <div className="px-6 pb-2">
          <p className="text-[11px] text-amber-500">API key missing — check Settings</p>
        </div>
      )}

      <div className="px-6 py-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center gap-2">
        <LanguageSelector />
        <ToneSelector />
        <ActionSelector />
        <div className="flex-1" />
        <motion.button
          type="button"
          whileTap={{ scale: 0.92 }}
          className={cn(
            "w-9 h-9 rounded-full flex items-center justify-center shadow-lg transition-colors",
            isRecording
              ? "bg-red-500 text-white shadow-red-500/30"
              : "bg-indigo-500 text-white shadow-indigo-500/30 hover:bg-indigo-600"
          )}
          onClick={toggleRecording}
          title={isRecording ? "Stop recording" : "Record voice"}
        >
          {isRecording ? <Square size={14} /> : <Mic size={16} />}
        </motion.button>
      </div>
    </div>
  );
}

// ─── Note context menu ───

interface NoteContextMenuProps {
  readonly noteId: string;
  readonly noteTitle: string;
  readonly position: { x: number; y: number };
  readonly folders: NoteFolder[];
  readonly currentFolderId: string;
  readonly onMove: (noteId: string, folderId: string) => void;
  readonly onDelete: (noteId: string, title: string) => void;
  readonly onClose: () => void;
}

function NoteContextMenu({
  noteId,
  noteTitle,
  position,
  folders,
  currentFolderId,
  onMove,
  onDelete,
  onClose,
}: NoteContextMenuProps) {
  const [showMoveSubmenu, setShowMoveSubmenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [onClose]);

  const otherFolders = folders.filter((f) => f.id !== currentFolderId);

  return (
    <motion.div
      ref={menuRef}
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.1 }}
      className="fixed z-[100] bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg shadow-xl py-1 min-w-[160px]"
      style={{ left: position.x, top: position.y }}
    >
      <div className="relative">
        <button
          type="button"
          className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-[12px] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700"
          onMouseEnter={() => setShowMoveSubmenu(true)}
          onMouseLeave={() => setShowMoveSubmenu(false)}
        >
          <span className="flex items-center gap-2">
            <MoveRight size={12} /> Move to folder
          </span>
          <ChevronRight size={10} />
        </button>

        <AnimatePresence>
          {showMoveSubmenu && (
            <motion.div
              initial={{ opacity: 0, x: -4 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -4 }}
              transition={{ duration: 0.1 }}
              className="absolute left-full top-0 ml-1 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg shadow-xl py-1 min-w-[140px] max-h-[200px] overflow-y-auto"
              onMouseEnter={() => setShowMoveSubmenu(true)}
              onMouseLeave={() => setShowMoveSubmenu(false)}
            >
              {otherFolders.length === 0 ? (
                <p className="px-3 py-1.5 text-[11px] text-zinc-400">No other folders</p>
              ) : (
                otherFolders.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className="w-full flex items-center gap-2 px-3 py-1.5 text-[12px] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700"
                    onClick={() => {
                      onMove(noteId, f.id);
                      onClose();
                    }}
                  >
                    <FolderOpen size={12} className="text-zinc-400 shrink-0" />
                    <span className="truncate">{f.name}</span>
                  </button>
                ))
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <button
        type="button"
        className="w-full flex items-center gap-2 px-3 py-1.5 text-[12px] text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20"
        onClick={() => {
          onDelete(noteId, noteTitle);
          onClose();
        }}
      >
        <Trash2 size={12} /> Delete
      </button>
    </motion.div>
  );
}

// ─── Empty states ───

function EmptyFolderState({ onCreateNote }: { readonly onCreateNote: () => void }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center px-8">
      <div className="w-16 h-16 rounded-2xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center mb-4">
        <FileText size={28} className="text-zinc-300 dark:text-zinc-600" />
      </div>
      <h3 className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
        No notes here yet
      </h3>
      <p className="text-[12px] text-zinc-400 dark:text-zinc-500 mb-4">
        Create your first note to start writing
      </p>
      <button
        type="button"
        onClick={onCreateNote}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-500 text-white text-[12px] font-medium hover:bg-indigo-600 transition-colors"
      >
        <Plus size={14} /> Create note
      </button>
    </div>
  );
}

function NoFolderSelectedState({ onCreateFolder }: { readonly onCreateFolder: () => void }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center px-8">
      <div className="w-16 h-16 rounded-2xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center mb-4">
        <FolderOpen size={28} className="text-zinc-300 dark:text-zinc-600" />
      </div>
      <h3 className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
        Select a folder
      </h3>
      <p className="text-[12px] text-zinc-400 dark:text-zinc-500 mb-4">
        Choose a folder from the sidebar or create one
      </p>
      <button
        type="button"
        onClick={onCreateFolder}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-500 text-white text-[12px] font-medium hover:bg-indigo-600 transition-colors"
      >
        <FolderPlus size={14} /> Create folder
      </button>
    </div>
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
  const [noteContextMenu, setNoteContextMenu] = useState<{
    noteId: string;
    noteTitle: string;
    position: { x: number; y: number };
  } | null>(null);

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
      if (current.parentId === ancestorId) return true;
      current = current.parentId ? folders.find((f) => f.id === current!.parentId) : undefined;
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
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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

  return (
    <div className="flex h-full">
      {/* ─── Left panel: Folders + Notes list ─── */}
      <div className="w-[220px] border-r border-zinc-200 dark:border-zinc-800 flex flex-col shrink-0 bg-white dark:bg-zinc-950">
        {/* Folders section */}
        <div className="px-3 pt-4 pb-2">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">
              Folders
            </span>
            <div className="flex items-center gap-0.5">
              {folders.length > 0 && (
                <button
                  type="button"
                  onClick={() => setAllFoldersExpanded(collapsedFolderIds.length > 0)}
                  className="p-0.5 rounded text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors"
                  title={collapsedFolderIds.length > 0 ? "Expand all" : "Collapse all"}
                >
                  <ChevronRight
                    size={14}
                    className={cn(
                      "transition-transform duration-150",
                      collapsedFolderIds.length === 0 && "rotate-90"
                    )}
                  />
                </button>
              )}
              <button
                type="button"
                onClick={() => setCreatingFolder({ parentId: null })}
                className="p-0.5 rounded text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors"
                title="New folder"
              >
                <Plus size={14} />
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-0.5">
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
          <div className="flex-1 flex flex-col overflow-hidden border-t border-zinc-200 dark:border-zinc-800 mt-2">
            <div className="flex items-center justify-between px-3 pt-3 pb-2">
              <span className="text-[10px] font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">
                Notes
              </span>
              <button
                type="button"
                onClick={handleCreateNote}
                className="p-0.5 rounded text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors"
                title="New note"
              >
                <Plus size={14} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-1">
              {notes.length === 0 && (
                <div className="px-3 py-6 text-center">
                  <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mb-2">
                    No notes in this folder
                  </p>
                  <button
                    type="button"
                    onClick={handleCreateNote}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-500 text-white text-[11px] font-medium hover:bg-indigo-600 transition-colors"
                  >
                    <Plus size={12} /> Create note
                  </button>
                </div>
              )}

              {notes.map((note) => (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => selectNote(note.id)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setNoteContextMenu({
                      noteId: note.id,
                      noteTitle: note.title || "Untitled Note",
                      position: { x: e.clientX, y: e.clientY },
                    });
                  }}
                  className={cn(
                    "w-full text-left px-3 py-2 rounded-md mb-0.5 transition-colors group",
                    selectedNoteId === note.id
                      ? "bg-indigo-500/10 border-l-2 border-indigo-500"
                      : "hover:bg-zinc-100 dark:hover:bg-zinc-800 border-l-2 border-transparent"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={cn(
                        "text-[12px] font-medium truncate",
                        selectedNoteId === note.id
                          ? "text-indigo-600 dark:text-indigo-400"
                          : "text-zinc-700 dark:text-zinc-300"
                      )}
                    >
                      {note.title || "Untitled Note"}
                    </span>
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] text-zinc-400 dark:text-zinc-500">
                        {formatDate(note.updatedAt)}
                      </span>
                      <button
                        type="button"
                        className="p-0.5 rounded opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-all"
                        onClick={(e) => {
                          e.stopPropagation();
                          const rect = e.currentTarget.getBoundingClientRect();
                          setNoteContextMenu({
                            noteId: note.id,
                            noteTitle: note.title || "Untitled Note",
                            position: { x: rect.right, y: rect.top },
                          });
                        }}
                      >
                        <MoreHorizontal size={11} />
                      </button>
                    </div>
                  </div>
                  {note.content && (
                    <p className="text-[11px] text-zinc-400 dark:text-zinc-500 truncate mt-0.5">
                      {note.content.slice(0, 60)}
                    </p>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ─── Right panel: Note editor ─── */}
      <div className="flex-1 flex flex-col relative overflow-hidden">
        {selectedNote ? (
          <NoteEditor noteId={selectedNote.id} />
        ) : selectedFolderId ? (
          <EmptyFolderState onCreateNote={handleCreateNote} />
        ) : (
          <NoFolderSelectedState onCreateFolder={() => setCreatingFolder({ parentId: null })} />
        )}
      </div>

      {/* ─── Note context menu ─── */}
      <AnimatePresence>
        {noteContextMenu && selectedFolderId && (
          <NoteContextMenu
            noteId={noteContextMenu.noteId}
            noteTitle={noteContextMenu.noteTitle}
            position={noteContextMenu.position}
            folders={folders}
            currentFolderId={selectedFolderId}
            onMove={(nId, fId) => void moveNote(nId, fId)}
            onDelete={(nId, title) => setDeleteConfirm({ type: "note", id: nId, name: title })}
            onClose={() => setNoteContextMenu(null)}
          />
        )}
      </AnimatePresence>

      {/* ─── Delete confirmation modal ─── */}
      <AnimatePresence>
        {deleteConfirm && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/50"
              onClick={() => setDeleteConfirm(null)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ type: "spring", stiffness: 320, damping: 28 }}
              className="relative bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl p-5 max-w-[320px] mx-4 shadow-2xl"
            >
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-[14px] font-semibold text-zinc-900 dark:text-white">
                  Delete {deleteConfirm.type}
                </h3>
                <button
                  type="button"
                  onClick={() => setDeleteConfirm(null)}
                  className="p-1 rounded text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
                >
                  <X size={14} />
                </button>
              </div>
              <p className="text-[12px] text-zinc-500 dark:text-zinc-400 mb-4">
                Are you sure you want to delete{" "}
                <span className="font-medium text-zinc-700 dark:text-zinc-200">
                  &quot;{deleteConfirm.name}&quot;
                </span>
                ?
                {deleteConfirm.type === "folder" &&
                  " All notes and subfolders inside will also be deleted."}
              </p>
              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setDeleteConfirm(null)}
                  className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 text-[12px] font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (deleteConfirm.type === "folder") {
                      await deleteFolder(deleteConfirm.id);
                    } else {
                      await deleteNote(deleteConfirm.id);
                    }
                    setDeleteConfirm(null);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-red-500 text-white text-[12px] font-medium hover:bg-red-600 transition-colors"
                >
                  Delete
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
