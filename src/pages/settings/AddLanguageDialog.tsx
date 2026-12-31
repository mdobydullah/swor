import { ArrowLeft, Check, X } from "lucide-react";
import { type FormEvent, type RefObject, useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { LanguageName } from "../../components/LanguageName";
import { Button, IconButton } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { Field, TextInput, problemProps } from "../../components/ui/Field";
import { SearchList, type SearchOption } from "../../components/ui/SearchList";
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
  const results = searchLanguages(query);
  const options: SearchOption[] = results.map((language) => {
    const isAdded = hasLanguage(languages, language.code);
    return {
      id: language.code,
      disabled: isAdded,
      onChoose: () => onAdd({ code: language.code }),
      content: (
        <>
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
        </>
      ),
    };
  });
  options.push({
    id: "custom code",
    separated: true,
    onChoose: onCustom,
    content: <span className="font-medium">Use a custom code</span>,
  });

  return (
    <SearchList
      inputRef={inputRef}
      label="Search languages"
      listLabel="Languages"
      placeholder="Search by name or code"
      query={query}
      onQueryChange={onQueryChange}
      options={options}
      note={
        models &&
        models.length > 0 && (
          <p className="mt-2 text-label text-ink-3">
            On-device models cover{" "}
            {new Intl.ListFormat("en-GB").format(
              models.flatMap((model) => model.languages).map((code) => getLanguageLabel(code))
            )}
            . Other languages need another provider.
          </p>
        )
      }
      empty={
        results.length === 0 && (
          <p className="px-2.5 pt-2.5 pb-3 text-body text-ink-3 [overflow-wrap:anywhere]">
            No language matches &ldquo;{query.trim()}&rdquo;. If your transcription service has its
            own code for it, add that instead.
          </p>
        )
      }
    />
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
