import { Languages } from "lucide-react";
import { useSTTReadiness } from "../hooks/useSTTReadiness";
import {
  AUTO,
  AUTO_LABEL,
  type LanguageStatus,
  describeLanguageProblem,
  getLanguage,
  getLanguageLabel,
  getLanguageStatus,
  hasLanguage,
} from "../lib/languages";
import { useRecordingStore } from "../stores/recordingStore";
import { useSettingsModalStore } from "../stores/settingsModalStore";
import { useSettingsStore } from "../stores/settingsStore";
import { LanguageName } from "./LanguageName";
import { MenuItem } from "./ui/Menu";
import { Selector, type SelectorVariant } from "./ui/Selector";

function describeStatus(status: LanguageStatus): string | undefined {
  if (status.kind === "needs-download") return "Needs download";
  if (status.kind === "unavailable") return status.reason;
  return undefined;
}

export function LanguageSelector({ variant }: Readonly<{ variant?: SelectorVariant }>) {
  const language = useRecordingStore((s) => s.language);
  const setLanguage = useRecordingStore((s) => s.setLanguage);
  const languages = useSettingsStore((s) => s.languages);
  const openSettings = useSettingsModalStore((s) => s.setOpen);
  const { engine, models } = useSTTReadiness(language);

  const problem = describeLanguageProblem(language, engine, languages, models);
  // Never drop what the user is dictating in from the menu, only say what is wrong with it
  const isMissing = language !== AUTO && !hasLanguage(languages, language);
  const choices = isMissing ? [{ code: language }, ...languages] : languages;

  return (
    <Selector
      label="Language"
      value={getLanguageLabel(language, languages)}
      variant={variant}
      attention={language !== AUTO && problem !== null}
    >
      {(close) => {
        function select(code: string) {
          setLanguage(code);
          close();
        }
        const autoStatus = getLanguageStatus(AUTO, engine, languages, models);
        return (
          <>
            <MenuItem
              checked={language === AUTO}
              note={describeStatus(autoStatus)}
              onSelect={() => select(AUTO)}
            >
              {AUTO_LABEL}
            </MenuItem>
            {choices.map((choice) => {
              const status = getLanguageStatus(choice.code, engine, languages, models);
              const missing = isMissing && choice.code === language;
              return (
                <MenuItem
                  key={choice.code}
                  checked={language === choice.code}
                  note={missing ? "Not in your languages" : describeStatus(status)}
                  disabled={missing || status.kind === "unavailable"}
                  onSelect={() => select(choice.code)}
                >
                  <LanguageName language={getLanguage(choice)} />
                </MenuItem>
              );
            })}
            <div className="sticky -bottom-1 -mx-1 -mb-1 mt-1 border-t border-line bg-raised p-1">
              <MenuItem
                icon={<Languages size={14} />}
                onSelect={() => {
                  close();
                  openSettings(true, "preferences");
                }}
              >
                Manage languages
              </MenuItem>
            </div>
          </>
        );
      }}
    </Selector>
  );
}
