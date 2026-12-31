import { ChevronDown, ChevronUp, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "../../components/ui/Button";
import { ConfirmDialog } from "../../components/ui/Dialog";
import { Field, TextArea, TextInput } from "../../components/ui/Field";
import { Switch } from "../../components/ui/Switch";
import { DEFAULT_CLEANUP_PROMPT } from "../../lib/constants";
import { cn } from "../../lib/utils";
import { useSettingsStore } from "../../stores/settingsStore";
import type { AIAction } from "../../types/aiAction";

interface ActionItemProps {
  readonly action: AIAction;
  readonly isExpanded: boolean;
  readonly isFirst: boolean;
  readonly isLast: boolean;
  readonly onToggleExpand: () => void;
  readonly onUpdate: (updates: Partial<AIAction>) => void;
  readonly onDelete: () => void;
  readonly onMove: (direction: -1 | 1) => void;
}

function ActionItem({
  action,
  isExpanded,
  isFirst,
  isLast,
  onToggleExpand,
  onUpdate,
  onDelete,
  onMove,
}: ActionItemProps) {
  const editorId = useId();

  return (
    <li>
      <div className="flex items-center gap-2 py-2 pr-3.5 pl-2">
        <div className="flex shrink-0 flex-col">
          {([-1, 1] as const).map((direction) => (
            <button
              key={direction}
              type="button"
              onClick={() => onMove(direction)}
              disabled={direction === -1 ? isFirst : isLast}
              aria-label={`Move ${action.title} ${direction === -1 ? "up" : "down"}`}
              className="flex h-4 w-6 items-center justify-center rounded-[4px] text-ink-3 transition-colors hover:bg-hover hover:text-ink active:bg-pressed disabled:opacity-30"
            >
              {direction === -1 ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={isExpanded}
          aria-controls={editorId}
          className="group flex min-w-0 flex-1 items-center gap-3 rounded-control px-1.5 py-0.5 text-left"
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate text-body font-medium text-ink">{action.title}</span>
            <span className="block truncate text-label text-ink-3">
              {action.description || "No description"}
            </span>
          </span>
          <ChevronDown
            size={14}
            aria-hidden="true"
            className={cn(
              "shrink-0 text-ink-3 transition group-hover:text-ink",
              isExpanded && "rotate-180"
            )}
          />
        </button>

        <Switch
          label={`Enable ${action.title}`}
          checked={action.enabled}
          onChange={(enabled) => onUpdate({ enabled })}
        />
      </div>

      {isExpanded && (
        <div id={editorId}>
          <ActionEditor action={action} onUpdate={onUpdate} onDelete={onDelete} />
        </div>
      )}
    </li>
  );
}

function ActionEditor({
  action,
  onUpdate,
  onDelete,
}: Pick<ActionItemProps, "action" | "onUpdate" | "onDelete">) {
  const id = useId();
  const [title, setTitle] = useState(action.title);
  const [description, setDescription] = useState(action.description);
  const [prompt, setPrompt] = useState(action.prompt);

  useEffect(() => setTitle(action.title), [action.title]);
  useEffect(() => setDescription(action.description), [action.description]);
  useEffect(() => setPrompt(action.prompt), [action.prompt]);

  return (
    <div className="animate-enter space-y-3.5 border-t border-line px-3.5 pt-3 pb-3.5">
      <Field label="Title" htmlFor={`${id}-title`}>
        <TextInput
          id={`${id}-title`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => {
            if (title.trim()) onUpdate({ title: title.trim() });
          }}
        />
      </Field>

      <Field label="Description" htmlFor={`${id}-description`}>
        <TextInput
          id={`${id}-description`}
          value={description}
          placeholder="Short description of what this action does"
          onChange={(e) => setDescription(e.target.value)}
          onBlur={() => onUpdate({ description: description.trim() })}
        />
      </Field>

      <Field
        label="Prompt"
        htmlFor={`${id}-prompt`}
        help={
          <>
            Use <code className="font-mono text-ink-2">{"{toneMode}"}</code> and{" "}
            <code className="font-mono text-ink-2">{"{language}"}</code> as placeholders.
          </>
        }
        trailing={
          action.isBuiltIn && (
            <Button
              size="sm"
              variant="ghost"
              className="-my-1"
              onClick={() => {
                setPrompt(DEFAULT_CLEANUP_PROMPT);
                onUpdate({ prompt: DEFAULT_CLEANUP_PROMPT });
              }}
            >
              <RotateCcw size={12} />
              Reset to default
            </Button>
          )
        }
      >
        <TextArea
          id={`${id}-prompt`}
          rows={8}
          className="font-mono text-label"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onBlur={() => {
            if (prompt.trim()) onUpdate({ prompt: prompt.trim() });
          }}
        />
      </Field>

      {!action.isBuiltIn && (
        <Button variant="danger-ghost" size="sm" onClick={onDelete} className="-ml-2.5">
          <Trash2 size={13} />
          Delete action
        </Button>
      )}
    </div>
  );
}

export function ActionsSection() {
  const aiActions = useSettingsStore((s) => s.aiActions);
  const setAiActions = useSettingsStore((s) => s.setAiActions);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AIAction | null>(null);

  function updateAction(id: string, updates: Partial<AIAction>) {
    setAiActions(aiActions.map((a) => (a.id === id ? { ...a, ...updates } : a)));
  }

  function deleteAction(id: string) {
    setAiActions(aiActions.filter((a) => a.id !== id));
    if (expandedId === id) setExpandedId(null);
  }

  function addAction() {
    const newAction: AIAction = {
      id: crypto.randomUUID(),
      title: "New Action",
      description: "",
      prompt:
        "Process the following dictated text.\n\nCurrent tone: {toneMode}\nLanguage hint: {language}\n\nOutput ONLY the processed text.",
      enabled: false,
      isBuiltIn: false,
    };
    setAiActions([...aiActions, newAction]);
    setExpandedId(newAction.id);
  }

  function moveAction(id: string, direction: -1 | 1) {
    const idx = aiActions.findIndex((a) => a.id === id);
    const newIdx = idx + direction;
    if (newIdx < 0 || newIdx >= aiActions.length) return;
    const reordered = [...aiActions];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(newIdx, 0, moved);
    setAiActions(reordered);
  }

  return (
    <>
      {aiActions.length > 0 && (
        <ul className="divide-y divide-line rounded-card border border-line bg-field">
          {aiActions.map((action, idx) => (
            <ActionItem
              key={action.id}
              action={action}
              isExpanded={expandedId === action.id}
              isFirst={idx === 0}
              isLast={idx === aiActions.length - 1}
              onToggleExpand={() => setExpandedId(expandedId === action.id ? null : action.id)}
              onUpdate={(updates) => updateAction(action.id, updates)}
              onDelete={() => setDeleteTarget(action)}
              onMove={(direction) => moveAction(action.id, direction)}
            />
          ))}
        </ul>
      )}

      <div>
        <Button onClick={addAction}>
          <Plus size={14} />
          Add action
        </Button>
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete action?"
        confirmLabel="Delete"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteAction(deleteTarget.id);
          setDeleteTarget(null);
        }}
      >
        &ldquo;{deleteTarget?.title}&rdquo; and its prompt will be permanently deleted. This
        can&apos;t be undone.
      </ConfirmDialog>
    </>
  );
}
