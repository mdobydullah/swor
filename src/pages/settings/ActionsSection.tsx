import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "../../components/ui/Button";
import { ConfirmDialog } from "../../components/ui/Dialog";
import { Field, TextArea, TextInput } from "../../components/ui/Field";
import { DEFAULT_CLEANUP_PROMPT } from "../../lib/constants";
import { usesTone } from "../../lib/tones";
import { useSettingsStore } from "../../stores/settingsStore";
import type { AIAction } from "../../types/aiAction";
import { ActionOptions } from "./ActionOptions";
import { EditableList } from "./EditableList";

function ActionEditor({
  action,
  onUpdate,
  onDelete,
}: Readonly<{
  action: AIAction;
  onUpdate: (updates: Partial<AIAction>) => void;
  onDelete: () => void;
}>) {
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
            <code className="font-mono text-ink-2">{"{toneMode}"}</code> becomes the tone&apos;s
            name and instruction. <code className="font-mono text-ink-2">{"{language}"}</code>{" "}
            becomes the language.
            {!usesTone(prompt) && (
              <span className="block text-ink-2">
                This prompt has no {"{toneMode}"}, so the selected tone doesn&apos;t change the
                result.
              </span>
            )}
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

      <ActionOptions action={action} onUpdate={onUpdate} />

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

  return (
    <>
      {aiActions.length > 0 && (
        <EditableList
          label="Your actions"
          items={aiActions}
          describe={(action) => ({
            name: action.title,
            detail: action.description || "No description",
            note: usesTone(action.prompt) ? undefined : "Doesn't use the tone",
          })}
          isExpanded={(action) => expandedId === action.id}
          onToggleExpand={({ id }) => setExpandedId(expandedId === id ? null : id)}
          onReorder={setAiActions}
          onEnabledChange={(action, enabled) => updateAction(action.id, { enabled })}
          renderEditor={(action) => (
            <ActionEditor
              action={action}
              onUpdate={(updates) => updateAction(action.id, updates)}
              onDelete={() => setDeleteTarget(action)}
            />
          )}
        />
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
