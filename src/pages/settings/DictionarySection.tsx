import { ArrowRight, Search, Trash2, X } from "lucide-react";
import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { Button, IconButton } from "../../components/ui/Button";
import { Field, TextInput, problemProps } from "../../components/ui/Field";
import {
  MAX_REPLACEMENTS,
  MAX_TERMS,
  MAX_WRITE_LENGTH,
  type ReplacementProblem,
  describeReplacementProblem,
  describeTermsProblem,
  splitPhrases,
} from "../../lib/dictionary";
import { getRequestHintTerms, getSTTConfig } from "../../services/sttService";
import { useSettingsStore } from "../../stores/settingsStore";
import type { Replacement } from "../../types/dictionary";
import { EditableList } from "./EditableList";

/** From here on looking for an entry takes longer than typing it. */
const SEARCH_FROM = 12;

export function DictionarySection() {
  const count = useSettingsStore((s) => s.dictionaryTerms.length + s.dictionaryReplacements.length);
  const [query, setQuery] = useState("");
  const showsSearch = count >= SEARCH_FROM;
  const search = showsSearch ? query.trim().toLowerCase() : "";

  return (
    <>
      {showsSearch && (
        <TextInput
          aria-label="Search the dictionary"
          placeholder="Search terms and replacements"
          icon={<Search size={14} aria-hidden="true" />}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      <TermsGroup search={search} />
      <ReplacementsGroup search={search} />
    </>
  );
}

function Group({
  title,
  description,
  children,
}: Readonly<{ title: string; description: string; children: ReactNode }>) {
  return (
    <section>
      <h3 className="text-body font-semibold text-ink">{title}</h3>
      <p className="mt-0.5 max-w-[64ch] text-label text-ink-3">{description}</p>
      <div className="mt-2.5 flex flex-col gap-2.5">{children}</div>
    </section>
  );
}

/** What stands in for a list without anything to show. */
function EmptyList({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <p className="rounded-card border border-dashed border-line-strong px-3.5 py-3 text-body text-ink-3">
      {children}
    </p>
  );
}

function NoMatch() {
  return <EmptyList>Nothing here matches your search.</EmptyList>;
}

const Example = ({ children }: Readonly<{ children: ReactNode }>) => (
  <span className="font-medium text-ink-2">“{children}”</span>
);

// ─── Terms ───

/** How many of the terms the speech model gets, if not all of them. */
function describeHint(inHint: number, count: number): string | null {
  if (count === 0 || inHint === count) return null;
  return inHint === 0
    ? "Your transcription model takes no terms. Cleanup still uses them."
    : `Your transcription model gets the newest ${inHint}, as there is no room for more. Cleanup uses them all.`;
}

function TermsGroup({ search }: Readonly<{ search: string }>) {
  const id = useId();
  const terms = useSettingsStore((s) => s.dictionaryTerms);
  const setTerms = useSettingsStore((s) => s.setDictionaryTerms);
  const inHint = useSettingsStore((s) => {
    const { provider, model } = getSTTConfig(s, s.defaultLanguage);
    return getRequestHintTerms(provider, model, s.dictionaryTerms).length;
  });
  const [input, setInput] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const shown = terms.filter((term) => term.toLowerCase().includes(search));

  function add(e: FormEvent) {
    e.preventDefault();
    const added = splitPhrases(input);
    const found = describeTermsProblem(added, terms);
    setProblem(found);
    inputRef.current?.focus();
    if (found) return;
    setTerms([...added, ...terms]);
    setInput("");
  }

  function remove(term: string) {
    const index = shown.indexOf(term);
    flushSync(() => setTerms(terms.filter((t) => t !== term)));
    // The pressed button is gone: carry on from its neighbour
    const buttons = listRef.current?.querySelectorAll<HTMLElement>("[data-remove]");
    (buttons?.[Math.min(index, buttons.length - 1)] ?? inputRef.current)?.focus();
  }

  function finishEditing(term: string, next: string | null) {
    if (next !== null) setTerms(terms.map((t) => (t === term ? next : t)));
    setEditing(null);
  }

  return (
    <Group
      title="Terms"
      description="Names and jargon to spell like this. Swor passes them on to your transcription model and to AI cleanup. That often helps but isn’t certain. Add a replacement for what still comes out wrong."
    >
      <form onSubmit={add}>
        <div className="flex gap-2">
          <TextInput
            ref={inputRef}
            id={id}
            dir="auto"
            aria-label="New terms"
            placeholder="Add a term or several with commas"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setProblem(null);
            }}
            {...problemProps(id, problem)}
          />
          <Button type="submit" disabled={input.trim() === ""}>
            Add
          </Button>
        </div>
        {problem && <Problem id={id}>{problem}</Problem>}
      </form>

      {terms.length === 0 && (
        <EmptyList>
          No terms yet. For example, add <Example>Tauri</Example> if you often talk about it and it
          comes out as <Example>Tory</Example>.
        </EmptyList>
      )}
      {terms.length > 0 && shown.length === 0 && <NoMatch />}
      {shown.length > 0 && (
        <ul ref={listRef} aria-label="Your terms" className="flex flex-wrap gap-1.5">
          {shown.map((term) => (
            <li key={term} className="max-w-full">
              {editing === term ? (
                <TermEditor
                  term={term}
                  others={terms.filter((t) => t !== term)}
                  onDone={(next) => finishEditing(term, next)}
                />
              ) : (
                <span className="flex h-control-sm items-center rounded-control border border-line bg-field pr-0.5">
                  <button
                    type="button"
                    title="Edit"
                    onClick={() => setEditing(term)}
                    className="h-full min-w-0 truncate rounded-control pr-1 pl-2.5 text-label font-medium text-ink"
                  >
                    <bdi>{term}</bdi>
                  </button>
                  <IconButton
                    data-remove
                    size="sm"
                    label={`Delete ${term}`}
                    icon={<X size={12} />}
                    onClick={() => remove(term)}
                  />
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <Count count={terms.length} max={MAX_TERMS} note={describeHint(inHint, terms.length)} />
    </Group>
  );
}

/** Saves on Enter and when left. `onDone` gets null when the term stays as it was. */
function TermEditor({
  term,
  others,
  onDone,
}: Readonly<{ term: string; others: readonly string[]; onDone: (next: string | null) => void }>) {
  const id = useId();
  const [value, setValue] = useState(term);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => inputRef.current?.select(), []);

  const phrases = splitPhrases(value);
  const problem =
    phrases.length > 1 ? "Terms can’t have commas." : describeTermsProblem(phrases, others);

  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Enter" && e.key !== "Escape") return;
    // Escape would also close Settings
    e.stopPropagation();
    if (e.key === "Escape") onDone(null);
    else if (!problem) onDone(phrases[0]);
  }

  return (
    <div>
      <TextInput
        ref={inputRef}
        id={id}
        dir="auto"
        aria-label={`Edit ${term}`}
        className="w-52"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={onKeyDown}
        onBlur={() => onDone(problem ? null : phrases[0])}
        {...problemProps(id, problem)}
      />
      {problem && <Problem id={id}>{problem}</Problem>}
    </div>
  );
}

// ─── Replacements ───

type Draft = { heard: string; write: string };

const NO_DRAFT: Draft = { heard: "", write: "" };

function toReplacement(id: string, { heard, write }: Draft): Replacement {
  return { id, heard: splitPhrases(heard), write: write.trim() };
}

function ReplacementsGroup({ search }: Readonly<{ search: string }>) {
  const id = useId();
  const replacements = useSettingsStore((s) => s.dictionaryReplacements);
  const setReplacements = useSettingsStore((s) => s.setDictionaryReplacements);
  const [draft, setDraft] = useState(NO_DRAFT);
  const [problem, setProblem] = useState<ReplacementProblem | null>(null);
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const listRef = useRef<HTMLUListElement>(null);
  const heardRef = useRef<HTMLInputElement>(null);
  const writeRef = useRef<HTMLInputElement>(null);

  const shown = replacements.filter(({ heard, write }) =>
    [...heard, write].some((phrase) => phrase.toLowerCase().includes(search))
  );

  function change(updates: Partial<Draft>) {
    setDraft({ ...draft, ...updates });
    setProblem(null);
  }

  function add(e: FormEvent) {
    e.preventDefault();
    const added = toReplacement(crypto.randomUUID(), draft);
    const found = describeReplacementProblem(added, replacements);
    setProblem(found);
    (found?.field === "write" ? writeRef : heardRef).current?.focus();
    if (found) return;
    setReplacements([added, ...replacements]);
    setDraft(NO_DRAFT);
  }

  function remove(target: Replacement) {
    const index = shown.indexOf(target);
    flushSync(() => setReplacements(replacements.filter((r) => r.id !== target.id)));
    // The pressed button is gone: carry on from its neighbour
    const rows = listRef.current?.querySelectorAll<HTMLElement>("[data-toggle-row]");
    (rows?.[Math.min(index, rows.length - 1)] ?? heardRef.current)?.focus();
  }

  return (
    <Group
      title="Replacements"
      description="Swor makes these changes itself in every new transcript, before AI cleanup and also without it. It looks for whole words and ignores upper and lower case. In scripts without spaces between words, such as Chinese, Japanese and Thai, it also replaces parts of longer words."
    >
      <form onSubmit={add}>
        <div className="flex items-center gap-2">
          <TextInput
            ref={heardRef}
            id={`${id}-heard`}
            dir="auto"
            aria-label="Heard as"
            placeholder="Heard as"
            value={draft.heard}
            onChange={(e) => change({ heard: e.target.value })}
            {...problemProps(id, problem?.field === "heard" ? problem.message : null)}
          />
          <ArrowRight size={14} aria-hidden="true" className="shrink-0 text-ink-3" />
          <TextInput
            ref={writeRef}
            id={`${id}-write`}
            dir="auto"
            aria-label="Write as"
            placeholder="Write as"
            maxLength={MAX_WRITE_LENGTH}
            value={draft.write}
            onChange={(e) => change({ write: e.target.value })}
            {...problemProps(id, problem?.field === "write" ? problem.message : null)}
          />
          <Button type="submit" disabled={draft.heard.trim() === "" && draft.write.trim() === ""}>
            Add
          </Button>
        </div>
        {problem && <Problem id={id}>{problem.message}</Problem>}
      </form>

      {replacements.length === 0 && (
        <EmptyList>
          No replacements yet. For example, <Example>sword</Example> heard, <Example>Swor</Example>{" "}
          written. Separate several ways it is heard with commas.
        </EmptyList>
      )}
      {replacements.length > 0 && shown.length === 0 && <NoMatch />}
      {shown.length > 0 && (
        <EditableList
          ref={listRef}
          label="Your replacements"
          items={shown}
          describe={({ heard, write }) => ({ name: write, detail: `Heard as ${heard.join(", ")}` })}
          isExpanded={(r) => expandedIds.includes(r.id)}
          onToggleExpand={(r) =>
            setExpandedIds(
              expandedIds.includes(r.id)
                ? expandedIds.filter((x) => x !== r.id)
                : [...expandedIds, r.id]
            )
          }
          renderEditor={(r) => <ReplacementEditor replacement={r} onDelete={() => remove(r)} />}
        />
      )}
      <Count count={replacements.length} max={MAX_REPLACEMENTS} />
    </Group>
  );
}

/** Save what is typed if it can be used. Otherwise the old version stays. */
function saveReplacement(id: string, draft: Draft) {
  const { dictionaryReplacements: all, setDictionaryReplacements } = useSettingsStore.getState();
  const next = toReplacement(id, draft);
  // Also when it was just deleted
  if (!all.some((r) => r.id === id) || describeReplacementProblem(next, all)) return;
  setDictionaryReplacements(all.map((r) => (r.id === id ? next : r)));
}

function ReplacementEditor({
  replacement,
  onDelete,
}: Readonly<{ replacement: Replacement; onDelete: () => void }>) {
  const id = useId();
  const all = useSettingsStore((s) => s.dictionaryReplacements);
  const [draft, setDraft] = useState<Draft>({
    heard: replacement.heard.join(", "),
    write: replacement.write,
  });

  // Collapsing the row or closing Settings removes a focused field without a blur event
  const draftRef = useRef(draft);
  draftRef.current = draft;
  useEffect(() => () => saveReplacement(replacement.id, draftRef.current), [replacement.id]);

  const problem = describeReplacementProblem(toReplacement(replacement.id, draft), all);
  const problemOf = (field: ReplacementProblem["field"]) =>
    problem?.field === field ? `${problem.message} The old version is kept for now.` : null;
  const save = () => saveReplacement(replacement.id, draft);

  return (
    <div className="animate-enter space-y-3.5 border-t border-line px-3.5 pt-3 pb-3.5">
      <Field
        label="Heard as"
        htmlFor={`${id}-heard`}
        problem={problemOf("heard")}
        help="Separate several with commas."
      >
        <TextInput
          id={`${id}-heard`}
          dir="auto"
          value={draft.heard}
          onChange={(e) => setDraft({ ...draft, heard: e.target.value })}
          onBlur={save}
          {...problemProps(`${id}-heard`, problemOf("heard"))}
        />
      </Field>
      <Field label="Write as" htmlFor={`${id}-write`} problem={problemOf("write")}>
        <TextInput
          id={`${id}-write`}
          dir="auto"
          maxLength={MAX_WRITE_LENGTH}
          value={draft.write}
          onChange={(e) => setDraft({ ...draft, write: e.target.value })}
          onBlur={save}
          {...problemProps(`${id}-write`, problemOf("write"))}
        />
      </Field>
      <Button variant="danger-ghost" size="sm" onClick={onDelete} className="-ml-2.5">
        <Trash2 size={13} />
        Delete replacement
      </Button>
    </div>
  );
}

// ─── Shared ───

function Problem({ id, children }: Readonly<{ id: string; children: string }>) {
  return (
    <p
      id={`${id}-problem`}
      role="alert"
      className="mt-1.5 text-label text-warning-ink [overflow-wrap:anywhere]"
    >
      {children}
    </p>
  );
}

function Count({
  count,
  max,
  note,
}: Readonly<{ count: number; max: number; note?: string | null }>) {
  if (count === 0) return null;
  return (
    <p className="text-label text-ink-3">
      <span className="tabular-nums">
        {count} of {max}.
      </span>{" "}
      {note}
    </p>
  );
}
