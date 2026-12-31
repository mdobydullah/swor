import { ChevronDown } from "lucide-react";
import { type ReactNode, type Ref, useId, useImperativeHandle, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { MoveButtons } from "../../components/ui/MoveButtons";
import { Switch } from "../../components/ui/Switch";
import { type MoveDirection, focusMoveButton, moveItem } from "../../lib/reorder";
import { cn } from "../../lib/utils";

interface RowText {
  name: string;
  detail: string;
  /** Something to know about this item before opening it. */
  note?: string;
}

interface EditableItem {
  id: string;
  /** Only with `onEnabledChange`. */
  enabled?: boolean;
}

interface EditableListProps<T extends EditableItem> {
  ref?: Ref<HTMLUListElement | null>;
  label: string;
  items: readonly T[];
  describe: (item: T) => RowText;
  isExpanded: (item: T) => boolean;
  onToggleExpand: (item: T) => void;
  /** Without it the order is fixed. */
  onReorder?: (items: T[]) => void;
  /** Without it items can't be switched off. */
  onEnabledChange?: (item: T, enabled: boolean) => void;
  renderEditor: (item: T) => ReactNode;
}

/** A list the user edits in place, such as actions, tones and replacements. */
export function EditableList<T extends EditableItem>({
  ref,
  label,
  items,
  describe,
  isExpanded,
  onToggleExpand,
  onReorder,
  onEnabledChange,
  renderEditor,
}: Readonly<EditableListProps<T>>) {
  const listRef = useRef<HTMLUListElement>(null);
  useImperativeHandle<HTMLUListElement | null, HTMLUListElement | null>(ref, () => listRef.current);
  const [announcement, setAnnouncement] = useState("");
  const baseId = useId();

  function move(index: number, direction: MoveDirection, reorder: (items: T[]) => void) {
    const target = index + direction;
    flushSync(() => {
      reorder(moveItem(items, index, direction));
      setAnnouncement(`${describe(items[index]).name} moved to ${target + 1} of ${items.length}`);
    });
    focusMoveButton(listRef.current?.children[target], direction);
  }

  return (
    <div>
      <ul
        ref={listRef}
        aria-label={label}
        className="divide-y divide-line rounded-card border border-line bg-field"
      >
        {items.map((item, index) => {
          const { name, detail, note } = describe(item);
          const expanded = isExpanded(item);
          const editorId = `${baseId}-${item.id}`;
          return (
            <li key={item.id}>
              <div className="flex items-center gap-2 py-2 pr-3.5 pl-2">
                {onReorder && (
                  <MoveButtons
                    name={name}
                    index={index}
                    count={items.length}
                    onMove={(direction) => move(index, direction, onReorder)}
                  />
                )}

                <button
                  type="button"
                  data-toggle-row
                  onClick={() => onToggleExpand(item)}
                  aria-expanded={expanded}
                  aria-controls={editorId}
                  className="group flex min-w-0 flex-1 items-center gap-3 rounded-control px-1.5 py-0.5 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-medium text-ink">
                      <bdi>{name}</bdi>
                    </span>
                    <span className="block truncate text-label text-ink-3">
                      <bdi>{detail}</bdi>
                    </span>
                  </span>
                  {note && <span className="shrink-0 text-label text-ink-3">{note}</span>}
                  <ChevronDown
                    size={14}
                    aria-hidden="true"
                    className={cn(
                      "shrink-0 text-ink-3 transition group-hover:text-ink",
                      expanded && "rotate-180"
                    )}
                  />
                </button>

                {onEnabledChange && (
                  <Switch
                    label={`Enable ${name}`}
                    checked={item.enabled ?? false}
                    onChange={(enabled) => onEnabledChange(item, enabled)}
                  />
                )}
              </div>

              {expanded && <div id={editorId}>{renderEditor(item)}</div>}
            </li>
          );
        })}
      </ul>
      <output className="sr-only">{announcement}</output>
    </div>
  );
}
