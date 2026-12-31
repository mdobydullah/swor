import { ChevronDown, ChevronUp, Plus, X } from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { LanguageName } from "../../components/LanguageName";
import { Button, IconButton } from "../../components/ui/Button";
import { SettingsGroup } from "../../components/ui/SettingsGroup";
import { useSTTReadiness } from "../../hooks/useSTTReadiness";
import {
  AUTO,
  type SavedLanguage,
  getLanguage,
  getLanguageStatus,
  isSameCode,
} from "../../lib/languages";
import { useSettingsStore } from "../../stores/settingsStore";
import { AddLanguageDialog } from "./AddLanguageDialog";

/** The user's own short list, which every language menu in the app offers. */
export function LanguagesGroup() {
  const languages = useSettingsStore((s) => s.languages);
  const setLanguages = useSettingsStore((s) => s.setLanguages);
  const { engine, models } = useSTTReadiness(AUTO);
  const [adding, setAdding] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const listRef = useRef<HTMLUListElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);

  function add(language: SavedLanguage) {
    setLanguages([...languages, language]);
    setAnnouncement(`${getLanguage(language).label} added`);
    setAdding(false);
  }

  function remove(index: number) {
    const { code } = languages[index];
    flushSync(() => {
      setLanguages(languages.filter((l) => !isSameCode(l.code, code)));
      setAnnouncement(`${getLanguage(languages[index]).label} removed`);
    });
    // The pressed button is gone: carry on from its neighbour
    const buttons = listRef.current?.querySelectorAll<HTMLElement>("[data-remove]:not(:disabled)");
    (buttons?.[Math.min(index, buttons.length - 1)] ?? addRef.current)?.focus();
  }

  function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    const reordered = [...languages];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    flushSync(() => {
      setLanguages(reordered);
      setAnnouncement(
        `${getLanguage(languages[index]).label} moved to ${target + 1} of ${languages.length}`
      );
    });
    // At either end the pressed button is disabled and loses focus: offer the way back
    const row = listRef.current?.children[target];
    const buttons = row?.querySelectorAll<HTMLButtonElement>("[data-move]");
    [...(buttons ?? [])]
      .sort(
        (a, b) =>
          Number(b.dataset.move === `${direction}`) - Number(a.dataset.move === `${direction}`)
      )
      .find((button) => !button.disabled)
      ?.focus();
  }

  return (
    <SettingsGroup
      title="Languages"
      description="The languages you dictate in. On-device, Auto-detect chooses between the ones with a downloaded model."
    >
      <ul ref={listRef} aria-label="Your languages" className="divide-y divide-line">
        {languages.map((saved, index) => {
          const language = getLanguage(saved);
          const status = getLanguageStatus(saved.code, engine, languages, models);
          return (
            <li key={saved.code} className="flex items-center gap-2 py-1.5 pr-3.5 pl-2">
              <div className="flex shrink-0 flex-col">
                {([-1, 1] as const).map((direction) => (
                  <button
                    key={direction}
                    type="button"
                    data-move={direction}
                    onClick={() => move(index, direction)}
                    disabled={direction === -1 ? index === 0 : index === languages.length - 1}
                    aria-label={`Move ${language.label} ${direction === -1 ? "up" : "down"}`}
                    className="flex h-4 w-6 items-center justify-center rounded-[4px] text-ink-3 transition-colors hover:bg-hover hover:text-ink active:bg-pressed disabled:opacity-30"
                  >
                    {direction === -1 ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  </button>
                ))}
              </div>
              <p className="min-w-0 flex-1 truncate px-1.5 text-body font-medium text-ink">
                <LanguageName language={language} />
              </p>
              {(status.kind === "needs-download" || status.kind === "unavailable") && (
                <span className="shrink-0 text-label text-ink-3">
                  {status.kind === "unavailable" ? status.reason : "Needs download"}
                </span>
              )}
              <IconButton
                data-remove
                label={
                  languages.length === 1
                    ? "You need at least one language"
                    : `Remove ${language.label}`
                }
                icon={<X size={14} />}
                onClick={() => remove(index)}
                disabled={languages.length === 1}
              />
            </li>
          );
        })}
      </ul>
      <div className="px-3.5 py-2.5">
        <Button ref={addRef} size="sm" onClick={() => setAdding(true)}>
          <Plus size={13} />
          Add language
        </Button>
        <output className="sr-only">{announcement}</output>
      </div>

      <AddLanguageDialog
        open={adding}
        languages={languages}
        models={models}
        onAdd={add}
        onClose={() => setAdding(false)}
      />
    </SettingsGroup>
  );
}
