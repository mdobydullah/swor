import { ArrowLeft, Check, Search, X } from "lucide-react";
import {
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { LanguageName } from "../../components/LanguageName";
import { Button, IconButton } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { Field, TextInput, problemProps } from "../../components/ui/Field";
import {
  MAX_NAME_LENGTH,
  type SavedLanguage,
  describeCodeProblem,
  getLanguageLabel,
  hasLanguage,
  isValidCode,
  searchLanguages,
} from "../../lib/languages";
import { cn } from "../../lib/utils";
import type { LocalModel } from "../../services/localSttService";

interface AddLanguageDialogProps {
  open: boolean;
  /** The user's languages, which can't be added again. */
  languages: readonly SavedLanguage[];
  /** The on-device models, if that engine is in use. */
  models: readonly LocalModel[] | undefined;
  onAdd: (language: SavedLanguage) => void;
  onClose: () => void;
}

export function AddLanguageDialog({ open, ...props }: Readonly<AddLanguageDialogProps>) {
  const titleId = useId();
  return (
    <Dialog
      open={open}
      onClose={props.onClose}
      labelledBy={titleId}
      className="mx-4 flex h-[min(460px,calc(100vh-32px))] w-[400px] flex-col"
    >
      <Content titleId={titleId} {...props} />
    </Dialog>
  );
}

function Content({
  titleId,
  languages,
  models,
  onAdd,
  onClose,
}: Readonly<Omit<AddLanguageDialogProps, "open"> & { titleId: string }>) {
  const [query, setQuery] = useState("");
  const [isCustom, setIsCustom] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  function goBack() {
    flushSync(() => setIsCustom(false));
    searchRef.current?.focus();
  }

  return (
    <>
      <div className="flex shrink-0 items-center gap-1 px-4 pt-3.5 pb-2.5">
        {isCustom && (
          <IconButton
            label="Back to the list"
            icon={<ArrowLeft size={15} />}
            onClick={goBack}
            className="-ml-1.5"
          />
        )}
        <h2 id={titleId} className="mr-auto text-[15px] font-semibold leading-snug text-ink">
          {isCustom ? "Custom code" : "Add language"}
        </h2>
        <IconButton label="Close" icon={<X size={16} />} onClick={onClose} className="-mr-1.5" />
      </div>
      {isCustom ? (
        <CustomLanguageForm query={query} languages={languages} onAdd={onAdd} />
      ) : (
        <LanguageSearch
          inputRef={searchRef}
          query={query}
          onQueryChange={setQuery}
          languages={languages}
          models={models}
          onAdd={onAdd}
          onCustom={() => setIsCustom(true)}
        />
      )}
    </>
  );
}

// ─── Catalog ───

const optionCls = (active: boolean) =>
  cn(
    "flex min-h-8 cursor-default items-center gap-2 rounded-[6px] px-2.5 py-1 text-body text-ink",
    active && "bg-pressed"
  );

/** The search field keeps the focus; the arrow keys move through the list below it. */
function LanguageSearch({
  inputRef,
  query,
  onQueryChange,
  languages,
  models,
  onAdd,
  onCustom,
}: Readonly<{
  inputRef: RefObject<HTMLInputElement | null>;
  query: string;
  onQueryChange: (query: string) => void;
  languages: readonly SavedLanguage[];
  models: readonly LocalModel[] | undefined;
  onAdd: (language: SavedLanguage) => void;
  onCustom: () => void;
}>) {
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  const results = searchLanguages(query);
  /** The custom code option comes after the languages. */
  const customIndex = results.length;
  const optionId = (index: number) => `${listId}-${index}`;

  function moveTo(index: number) {
    setActive(index);
    listRef.current?.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
  }

  function choose(index: number) {
    if (index === customIndex) onCustom();
    else if (!hasLanguage(languages, results[index].code)) onAdd({ code: results[index].code });
  }

  function handleKeyDown(e: KeyboardEvent) {
    // Enter and the arrows belong to the input method while it is composing
    if (e.nativeEvent.isComposing) return;
    const count = customIndex + 1;
    if (e.key === "ArrowDown") moveTo((active + 1) % count);
    else if (e.key === "ArrowUp") moveTo((active - 1 + count) % count);
    else if (e.key === "PageDown") moveTo(Math.min(active + 8, count - 1));
    else if (e.key === "PageUp") moveTo(Math.max(active - 8, 0));
    else if (e.key === "Enter") choose(active);
    else return;
    e.preventDefault();
  }

  return (
    <>
      <div className="shrink-0 border-b border-line px-4 pb-3">
        <TextInput
          ref={inputRef}
          data-autofocus
          role="combobox"
          aria-label="Search languages"
          aria-expanded
          aria-autocomplete="list"
          aria-controls={listId}
          aria-activedescendant={optionId(active)}
          autoComplete="off"
          spellCheck={false}
          placeholder="Search by name or code"
          icon={<Search size={14} />}
          value={query}
          onChange={(e) => {
            onQueryChange(e.target.value);
            setActive(0);
            listRef.current?.scrollTo({ top: 0 });
          }}
          onKeyDown={handleKeyDown}
        />
        {models && models.length > 0 && (
          <p className="mt-2 text-label text-ink-3">
            On-device models cover{" "}
            {new Intl.ListFormat("en-GB").format(
              models.flatMap((model) => model.languages).map((code) => getLanguageLabel(code))
            )}
            . Other languages need another provider.
          </p>
        )}
      </div>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto p-1.5">
        {results.length === 0 && (
          <p className="px-2.5 pt-2.5 pb-3 text-body text-ink-3 [overflow-wrap:anywhere]">
            No language matches &ldquo;{query.trim()}&rdquo;. If your transcription service has its
            own code for it, add that instead.
          </p>
        )}
        <div
          id={listId}
          // biome-ignore lint/a11y/useSemanticElements: a <select> can't hold these rows
          role="listbox"
          tabIndex={-1}
          aria-label="Languages"
        >
          {results.map((language, index) => {
            const isAdded = hasLanguage(languages, language.code);
            return (
              // biome-ignore lint/a11y/useKeyWithClickEvents: the search field handles the keys
              <div
                key={language.code}
                id={optionId(index)}
                data-index={index}
                // biome-ignore lint/a11y/useSemanticElements: <option> can't hold two languages
                role="option"
                tabIndex={-1}
                aria-selected={index === active}
                aria-disabled={isAdded}
                onPointerMove={() => setActive(index)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(index)}
                className={optionCls(index === active)}
              >
                <span className={cn("min-w-0 flex-1 truncate", isAdded && "text-ink-3")}>
                  <LanguageName language={language} />
                </span>
                {isAdded ? (
                  <span className="flex shrink-0 items-center gap-1 text-label text-ink-3">
                    <Check size={13} aria-hidden="true" />
                    Added
                  </span>
                ) : (
                  <span className="shrink-0 text-label text-ink-3">{language.code}</span>
                )}
              </div>
            );
          })}
          <div className={cn(results.length > 0 && "mt-1.5 border-t border-line pt-1.5")}>
            {/* biome-ignore lint/a11y/useKeyWithClickEvents: the search field handles the keys */}
            <div
              id={optionId(customIndex)}
              data-index={customIndex}
              // biome-ignore lint/a11y/useSemanticElements: same kind of option as the ones above
              role="option"
              tabIndex={-1}
              aria-selected={active === customIndex}
              onPointerMove={() => setActive(customIndex)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={onCustom}
              className={cn(optionCls(active === customIndex), "font-medium")}
            >
              Use a custom code
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

// ─── Custom code ───

function CustomLanguageForm({
  query,
  languages,
  onAdd,
}: Readonly<{
  /** What was searched for: a starting point for the code or the name. */
  query: string;
  languages: readonly SavedLanguage[];
  onAdd: (language: SavedLanguage) => void;
}>) {
  const id = useId();
  const searched = query.trim();
  const looksLikeCode = isValidCode(searched);
  const [code, setCode] = useState(looksLikeCode ? searched : "");
  const [name, setName] = useState(looksLikeCode ? "" : searched.slice(0, MAX_NAME_LENGTH));
  // Problems wait for the first attempt, then follow the typing
  const [submitted, setSubmitted] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const language = { code: code.trim(), name: name.trim() };
  const codeProblem = describeCodeProblem(language.code, languages);
  const nameProblem = language.name === "" ? "Enter a name to show in Swor." : null;

  useEffect(() => codeRef.current?.focus(), []);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    if (codeProblem) codeRef.current?.focus();
    else if (nameProblem) nameRef.current?.focus();
    else onAdd(language);
  }

  const shownCodeProblem = submitted ? codeProblem : null;
  const shownNameProblem = submitted ? nameProblem : null;

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto border-t border-line px-4 pt-3.5 pb-4"
    >
      <p className="text-body text-ink-2">
        For a language or variant that isn&apos;t in the list. The code is passed to your
        transcription service as-is, so it has to be one the service knows.
      </p>
      <Field
        label="Code"
        htmlFor={`${id}-code`}
        problem={shownCodeProblem}
        help="For example yue, bn-IN or sr-Latn"
      >
        <TextInput
          ref={codeRef}
          id={`${id}-code`}
          value={code}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          onChange={(e) => setCode(e.target.value)}
          {...problemProps(`${id}-code`, shownCodeProblem)}
        />
      </Field>
      <Field
        label="Name"
        htmlFor={`${id}-name`}
        problem={shownNameProblem}
        help="Shown in Swor and given to AI actions as the language"
      >
        <TextInput
          ref={nameRef}
          id={`${id}-name`}
          value={name}
          dir="auto"
          autoComplete="off"
          maxLength={MAX_NAME_LENGTH}
          onChange={(e) => setName(e.target.value)}
          {...problemProps(`${id}-name`, shownNameProblem)}
        />
      </Field>
      <div className="mt-auto flex justify-end pt-1">
        <Button type="submit" variant="primary">
          Add language
        </Button>
      </div>
    </form>
  );
}
