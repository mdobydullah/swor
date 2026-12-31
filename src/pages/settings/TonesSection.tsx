import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "../../components/ui/Button";
import { ConfirmDialog } from "../../components/ui/Dialog";
import { Field, TextArea, TextInput, problemProps } from "../../components/ui/Field";
import {
  MAX_TONE_INSTRUCTION_LENGTH,
  MAX_TONE_NAME_LENGTH,
  describeReplacedTone,
  describeToneNameProblem,
  findTone,
  getDefaultTone,
  getToneInUse,
  makeToneNameUnique,
} from "../../lib/tones";
import { useRecordingStore } from "../../stores/recordingStore";
import { useSettingsStore } from "../../stores/settingsStore";
import type { Tone } from "../../types/tone";
import { EditableList } from "./EditableList";

type ToneDraft = Pick<Tone, "name" | "instruction">;

/** Reads the store itself: an editor can save after the list around it changed. */
function updateTone(id: string, updates: Partial<Tone>) {
  const { tones, setTones } = useSettingsStore.getState();
  setTones(tones.map((t) => (t.id === id ? { ...t, ...updates } : t)));
}

/** Save what can be saved. An unusable name keeps the old one. */
function saveDraft(id: string, draft: ToneDraft) {
  const { tones } = useSettingsStore.getState();
  const saved = findTone(id, tones);
  if (!saved) return;
  const typedName = draft.name.trim();
  const name = describeToneNameProblem(typedName, id, tones) ? saved.name : typedName;
  const instruction = draft.instruction.trim();
  if (name === saved.name && instruction === saved.instruction) return;
  updateTone(id, { name, instruction });
}

function ToneEditor({
  tone,
  tones,
  onDelete,
}: Readonly<{
  tone: Tone;
  tones: readonly Tone[];
  onDelete: () => void;
}>) {
  const id = useId();
  const [draft, setDraft] = useState<ToneDraft>({ name: tone.name, instruction: tone.instruction });
  const nameRef = useRef<HTMLInputElement>(null);

  // Collapsing the row or closing Settings removes a focused field without a blur event
  const draftRef = useRef(draft);
  draftRef.current = draft;
  useEffect(() => () => saveDraft(tone.id, draftRef.current), [tone.id]);

  const save = () => saveDraft(tone.id, draft);
  const problem = describeToneNameProblem(draft.name.trim(), tone.id, tones);
  const instructionProblem =
    draft.instruction.trim() === "" ? "Without an instruction the model only gets the name." : null;
  const original = getDefaultTone(tone.id);
  const isChanged =
    original !== undefined &&
    (draft.name.trim() !== original.name || draft.instruction.trim() !== original.instruction);

  function reset() {
    if (!original) return;
    const { name, instruction } = original;
    setDraft({ name, instruction });
    updateTone(tone.id, { name, instruction });
    // The pressed button goes away
    nameRef.current?.focus();
  }

  return (
    <div className="animate-enter space-y-3.5 border-t border-line px-3.5 pt-3 pb-3.5">
      <Field
        label="Name"
        htmlFor={`${id}-name`}
        problem={problem && `${problem} “${tone.name}” is kept for now.`}
      >
        <TextInput
          ref={nameRef}
          id={`${id}-name`}
          dir="auto"
          maxLength={MAX_TONE_NAME_LENGTH}
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          onBlur={save}
          {...problemProps(`${id}-name`, problem)}
        />
      </Field>

      <Field
        label="Instruction"
        htmlFor={`${id}-instruction`}
        problem={instructionProblem}
        help={
          <>
            Say what the text should look like. The name and instruction replace{" "}
            <code className="font-mono text-ink-2">{"{toneMode}"}</code> in the action&apos;s
            prompt.
          </>
        }
        trailing={
          <span className="text-label tabular-nums text-ink-3">
            {draft.instruction.length} / {MAX_TONE_INSTRUCTION_LENGTH}
          </span>
        }
      >
        <TextArea
          id={`${id}-instruction`}
          dir="auto"
          rows={3}
          className="block"
          maxLength={MAX_TONE_INSTRUCTION_LENGTH}
          placeholder="For example: Write short, upbeat sentences for a social media post."
          value={draft.instruction}
          aria-describedby={instructionProblem ? `${id}-instruction-problem` : undefined}
          onChange={(e) => setDraft({ ...draft, instruction: e.target.value })}
          onBlur={save}
        />
      </Field>

      {/* As tall with and without the button, so saving a field never moves the rows below */}
      <div className="flex min-h-control-sm items-center justify-between gap-3">
        {tone.isBuiltIn ? (
          <>
            <p className="text-label text-ink-3">
              Built-in tones can be turned off but not deleted.
            </p>
            {isChanged && (
              <Button size="sm" variant="ghost" onClick={reset} className="-mr-2.5">
                <RotateCcw size={12} />
                Reset to default
              </Button>
            )}
          </>
        ) : (
          <Button variant="danger-ghost" size="sm" onClick={onDelete} className="-ml-2.5">
            <Trash2 size={13} />
            Delete tone
          </Button>
        )}
      </div>
    </div>
  );
}

export function TonesSection() {
  const tones = useSettingsStore((s) => s.tones);
  const setTones = useSettingsStore((s) => s.setTones);
  const defaultToneMode = useSettingsStore((s) => s.defaultToneMode);
  const selectedToneMode = useRecordingStore((s) => s.toneMode);
  // Several can be open: closing one by itself would move the row that was just clicked
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<Tone | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);

  const replacedChoices = [
    describeReplacedTone(selectedToneMode, tones, "selected"),
    selectedToneMode === defaultToneMode
      ? null
      : describeReplacedTone(defaultToneMode, tones, "default"),
  ].filter((message) => message !== null);

  function addTone() {
    const id = crypto.randomUUID();
    const tone: Tone = {
      id,
      name: makeToneNameUnique("New tone", id, tones),
      instruction: "",
      enabled: false,
      isBuiltIn: false,
    };
    flushSync(() => {
      setTones([...tones, tone]);
      setExpandedIds([...expandedIds, id]);
    });
    const row = listRef.current?.lastElementChild;
    row?.scrollIntoView({ block: "nearest" });
    row?.querySelector("input")?.select();
  }

  function deleteTone(tone: Tone) {
    const index = tones.findIndex((t) => t.id === tone.id);
    flushSync(() => {
      setTones(tones.filter((t) => t.id !== tone.id));
      setExpandedIds(expandedIds.filter((id) => id !== tone.id));
      setDeleteTarget(null);
    });
    // The pressed button is gone: carry on from its neighbour
    const rows = listRef.current?.querySelectorAll<HTMLElement>("[data-toggle-row]");
    (rows?.[Math.min(index, rows.length - 1)] ?? addRef.current)?.focus();
  }

  const isDeletingChoice =
    deleteTarget?.enabled &&
    (deleteTarget.id === selectedToneMode || deleteTarget.id === defaultToneMode);
  const replacement =
    deleteTarget &&
    getToneInUse(
      deleteTarget.id,
      tones.filter((t) => t.id !== deleteTarget.id)
    );

  return (
    <>
      <EditableList
        ref={listRef}
        label="Your tones"
        items={tones}
        describe={(tone) => ({ name: tone.name, detail: tone.instruction || "No instruction" })}
        isExpanded={(tone) => expandedIds.includes(tone.id)}
        onToggleExpand={({ id }) =>
          setExpandedIds(
            expandedIds.includes(id) ? expandedIds.filter((x) => x !== id) : [...expandedIds, id]
          )
        }
        onReorder={setTones}
        onEnabledChange={(tone, enabled) => updateTone(tone.id, { enabled })}
        renderEditor={(tone) => (
          <ToneEditor tone={tone} tones={tones} onDelete={() => setDeleteTarget(tone)} />
        )}
      />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button ref={addRef} onClick={addTone}>
          <Plus size={14} />
          Add tone
        </Button>
        <output className="min-w-0 flex-1 text-label text-ink-3 [overflow-wrap:anywhere]">
          {replacedChoices.map((message) => (
            <span key={message} className="block text-warning-ink">
              {message}
            </span>
          ))}
        </output>
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete tone?"
        confirmLabel="Delete"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteTone(deleteTarget);
        }}
      >
        &ldquo;{deleteTarget?.name}&rdquo; and its instruction will be permanently deleted. This
        can&apos;t be undone.
        {isDeletingChoice && (
          <> You use this tone now. Swor will use “{replacement?.name}” instead.</>
        )}
      </ConfirmDialog>
    </>
  );
}
