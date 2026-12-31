import { Search } from "lucide-react";
import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  memo,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { cn } from "../../lib/utils";
import { TextInput } from "./Field";

export interface SearchOption {
  /** Unique in the list. The highlight follows it when the list changes. */
  id: string;
  content: ReactNode;
  onChoose: () => void;
  /** Can be highlighted but not chosen. */
  disabled?: boolean;
  /** Starts a new group with a line above it. */
  separated?: boolean;
}

interface SearchListProps {
  /** Names the search field. */
  label: string;
  /** Names the list. */
  listLabel: string;
  placeholder: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  query: string;
  onQueryChange: (query: string) => void;
  /** Keep the array between renders that don't change it: long lists rely on that. */
  options: readonly SearchOption[];
  /** Shown under the search field. */
  note?: ReactNode;
  /** Shown above the options, for when nothing matches. */
  empty?: ReactNode;
}

/** The search field keeps the focus; the arrow keys move through the list below it. */
export function SearchList({
  label,
  listLabel,
  placeholder,
  inputRef,
  query,
  onQueryChange,
  options,
  note,
  empty,
}: Readonly<SearchListProps>) {
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [activeId, setActiveId] = useState<string | null>(null);

  const found = options.findIndex((option) => option.id === activeId);
  const active = Math.max(found, 0);

  function reset() {
    setActiveId(null);
    listRef.current?.scrollTo({ top: 0 });
  }

  // The highlighted option is gone, so start again at the top
  const isGone = activeId !== null && found === -1;
  useLayoutEffect(() => {
    if (!isGone) return;
    setActiveId(null);
    listRef.current?.scrollTo({ top: 0 });
  }, [isGone]);

  function moveTo(index: number) {
    if (options.length === 0) return;
    setActiveId(options[index].id);
    listRef.current?.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
  }

  function handleKeyDown(e: KeyboardEvent) {
    // Enter and the arrows belong to the input method while it is composing
    if (e.nativeEvent.isComposing) return;
    const count = options.length;
    if (e.key === "ArrowDown") moveTo((active + 1) % count);
    else if (e.key === "ArrowUp") moveTo((active - 1 + count) % count);
    else if (e.key === "PageDown") moveTo(Math.min(active + 8, count - 1));
    else if (e.key === "PageUp") moveTo(Math.max(active - 8, 0));
    else if (e.key === "Enter") {
      const option = options[active];
      if (option && !option.disabled) option.onChoose();
    } else return;
    e.preventDefault();
  }

  return (
    <>
      <div className="shrink-0 border-b border-line px-4 pb-3">
        <TextInput
          ref={inputRef}
          data-autofocus
          role="combobox"
          aria-label={label}
          aria-expanded
          aria-autocomplete="list"
          aria-controls={listId}
          aria-activedescendant={options.length > 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={placeholder}
          icon={<Search size={14} />}
          value={query}
          onChange={(e) => {
            onQueryChange(e.target.value);
            reset();
          }}
          onKeyDown={handleKeyDown}
        />
        {note}
      </div>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto p-1.5">
        {empty}
        <div
          id={listId}
          // biome-ignore lint/a11y/useSemanticElements: a <select> can't hold these rows
          role="listbox"
          tabIndex={-1}
          aria-label={listLabel}
        >
          {options.map((option, index) => (
            <Row
              key={option.id}
              id={`${listId}-${index}`}
              index={index}
              option={option}
              active={index === active}
              onActivate={setActiveId}
            />
          ))}
        </div>
      </div>
    </>
  );
}

/** Memoised so that moving the highlight redraws two rows, not hundreds. */
const Row = memo(function Row({
  id,
  index,
  option,
  active,
  onActivate,
}: Readonly<{
  id: string;
  index: number;
  option: SearchOption;
  active: boolean;
  onActivate: (id: string) => void;
}>) {
  return (
    <div className={cn(option.separated && index > 0 && "mt-1.5 border-t border-line pt-1.5")}>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the search field handles the keys */}
      <div
        id={id}
        data-index={index}
        // biome-ignore lint/a11y/useSemanticElements: <option> can't hold more than text
        role="option"
        tabIndex={-1}
        aria-selected={active}
        aria-disabled={option.disabled}
        onPointerMove={() => onActivate(option.id)}
        onMouseDown={(e) => e.preventDefault()}
        onClick={option.disabled ? undefined : option.onChoose}
        className={cn(
          "flex min-h-8 cursor-default items-center gap-2 rounded-[6px] px-2.5 py-1 text-body text-ink",
          active && "bg-pressed"
        )}
      >
        {option.content}
      </div>
    </div>
  );
});
