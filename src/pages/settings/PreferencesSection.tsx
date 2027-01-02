import { useTheme } from "next-themes";
import { type ReactNode, useEffect, useState } from "react";
import { Button } from "../../components/ui/Button";
import { Select } from "../../components/ui/Field";
import { Keys } from "../../components/ui/Keys";
import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { SettingsGroup, SettingsRow, SwitchRow } from "../../components/ui/SettingsGroup";
import { useSTTReadiness } from "../../hooks/useSTTReadiness";
import {
  AUTO,
  AUTO_LABEL,
  type SavedLanguage,
  getLanguage,
  getLanguageLabel,
  getLanguageStatus,
  hasLanguage,
} from "../../lib/languages";
import {
  DEFAULT_SHORTCUT,
  isSameShortcut,
  isValidCancelShortcut,
  isValidShortcut,
  keyboardEventToShortcut,
} from "../../lib/shortcut";
import type { ShortcutMode } from "../../lib/shortcutPress";
import { describeReplacedTone, getSelectableTones, getToneLabel } from "../../lib/tones";
import { cn } from "../../lib/utils";
import {
  type AfterDictation,
  type SilenceStop,
  type TextEnding,
  useSettingsStore,
} from "../../stores/settingsStore";
import { useShortcutStore } from "../../stores/shortcutStore";
import { LanguagesGroup } from "./LanguagesGroup";
import { useFlash } from "./useFlash";

const THEMES = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
] as const;

export function PreferencesSection() {
  return (
    <>
      <DefaultsGroup />
      <LanguagesGroup />
      <ShortcutGroup />
      <FloatWidgetGroup />
      <TextGroup />
    </>
  );
}

function DefaultsGroup() {
  // next-themes holds the theme in effect; the store keeps a copy for export
  const { theme, setTheme: setNextTheme } = useTheme();
  const setTheme = useSettingsStore((s) => s.setTheme);

  const currentTheme = THEMES.find((t) => t.value === theme)?.value ?? "system";

  return (
    <SettingsGroup title="General">
      <SettingsRow label="Theme">
        <SegmentedControl
          label="Theme"
          options={THEMES}
          value={currentTheme}
          onChange={(value) => {
            setTheme(value);
            setNextTheme(value);
          }}
        />
      </SettingsRow>
      <DefaultLanguageRow />
      <DefaultToneRow />
    </SettingsGroup>
  );
}

function DefaultLanguageRow() {
  const defaultLanguage = useSettingsStore((s) => s.defaultLanguage);
  const setDefaultLanguage = useSettingsStore((s) => s.setDefaultLanguage);
  const languages = useSettingsStore((s) => s.languages);
  const setLanguages = useSettingsStore((s) => s.setLanguages);
  const { engine, models } = useSTTReadiness(defaultLanguage);
  const [saved, flashSaved] = useFlash();

  // Removing a language never changes the default behind the user's back
  const isMissing = defaultLanguage !== AUTO && !hasLanguage(languages, defaultLanguage);
  const label = getLanguageLabel(defaultLanguage, languages);

  function renderOption(language: SavedLanguage) {
    const status = getLanguageStatus(language.code, engine, languages, models);
    let note = "";
    if (status.kind === "needs-download") note = " (needs download)";
    if (status.kind === "unavailable") note = ` (${status.reason.toLowerCase()})`;
    return (
      <option key={language.code} value={language.code} disabled={status.kind === "unavailable"}>
        {getLanguage(language).label}
        {note}
      </option>
    );
  }

  return (
    <SettingsRow
      label="Default language"
      saved={saved}
      below={
        isMissing && (
          <div className="flex items-center justify-between gap-3">
            <p role="alert" className="text-label text-warning-ink">
              {label} isn&apos;t in your languages. Choose another or add it back.
            </p>
            <Button
              size="sm"
              onClick={() => setLanguages([...languages, { code: defaultLanguage }])}
            >
              Add {label}
            </Button>
          </div>
        )
      }
    >
      <Select
        aria-label="Default language"
        className="w-44"
        value={defaultLanguage}
        onChange={(e) => {
          setDefaultLanguage(e.target.value);
          flashSaved();
        }}
      >
        {isMissing && (
          <option value={defaultLanguage} disabled>
            {label}
          </option>
        )}
        <option value={AUTO}>{AUTO_LABEL}</option>
        {languages.map(renderOption)}
      </Select>
    </SettingsRow>
  );
}

function DefaultToneRow() {
  const defaultToneMode = useSettingsStore((s) => s.defaultToneMode);
  const setDefaultToneMode = useSettingsStore((s) => s.setDefaultToneMode);
  const tones = useSettingsStore((s) => s.tones);
  const [saved, flashSaved] = useFlash();

  // Turning a tone off never changes the default behind the user's back
  const replaced = describeReplacedTone(defaultToneMode, tones, "default");

  return (
    <SettingsRow
      label="Default tone"
      saved={saved}
      below={
        replaced && (
          <p role="alert" className="text-label text-warning-ink [overflow-wrap:anywhere]">
            {replaced}
          </p>
        )
      }
    >
      <Select
        aria-label="Default tone"
        className="w-44"
        value={defaultToneMode}
        onChange={(e) => {
          setDefaultToneMode(e.target.value);
          flashSaved();
        }}
      >
        {replaced && (
          <option value={defaultToneMode} disabled>
            {tones.some((t) => t.id === defaultToneMode)
              ? getToneLabel(defaultToneMode, tones)
              : "Deleted tone"}
          </option>
        )}
        {getSelectableTones(tones).map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </Select>
    </SettingsRow>
  );
}

// ─── Shortcut ───

const SHORTCUT_MODES: readonly { value: ShortcutMode; label: string }[] = [
  { value: "toggle", label: "Press to start and stop" },
  { value: "hold", label: "Hold to talk" },
];

function ShortcutGroup() {
  const dictationShortcut = useSettingsStore((s) => s.dictationShortcut);
  const setDictationShortcut = useSettingsStore((s) => s.setDictationShortcut);
  const shortcutMode = useSettingsStore((s) => s.shortcutMode);
  const setShortcutMode = useSettingsStore((s) => s.setShortcutMode);
  const cancelShortcut = useSettingsStore((s) => s.cancelShortcut);
  const setCancelShortcut = useSettingsStore((s) => s.setCancelShortcut);
  const problem = useShortcutStore((s) => s.problem);
  const cancelProblem = useShortcutStore((s) => s.cancelProblem);

  return (
    <SettingsGroup title="Shortcut">
      <ShortcutRow
        label="Dictation shortcut"
        help="Trigger background dictation from any app"
        captureHelp="Press a function key or a key together with a modifier"
        shortcut={dictationShortcut}
        onChange={setDictationShortcut}
        isValid={isValidShortcut}
        taken={{ shortcut: cancelShortcut, name: "cancel shortcut" }}
        problem={problem}
        reset={{ label: "Reset", shortcut: DEFAULT_SHORTCUT }}
      />
      <SettingsRow
        label="Shortcut mode"
        help={
          shortcutMode === "hold"
            ? "Records while you hold the keys and stops when you let go. Holding them for less than 0.3 seconds does nothing."
            : "Press the shortcut to start and press it again to stop"
        }
      >
        <Select
          aria-label="Shortcut mode"
          className="w-52"
          value={shortcutMode}
          onChange={(e) => {
            const next = SHORTCUT_MODES.find(({ value }) => value === e.target.value);
            if (next) setShortcutMode(next.value);
          }}
        >
          {SHORTCUT_MODES.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </SettingsRow>
      <ShortcutRow
        label="Cancel shortcut"
        help="Throws the running shortcut recording away. Other apps can use the key the rest of the time."
        captureHelp="Press Escape, a function key or a key together with a modifier"
        shortcut={cancelShortcut}
        onChange={setCancelShortcut}
        isValid={isValidCancelShortcut}
        taken={{ shortcut: dictationShortcut, name: "dictation shortcut" }}
        problem={cancelProblem}
        reset={{ label: "Remove", shortcut: "" }}
      />
      <SilenceStopRow />
      <SoundsRow />
    </SettingsGroup>
  );
}

function ShortcutRow({
  label,
  help,
  captureHelp,
  shortcut,
  onChange,
  isValid,
  taken,
  problem,
  reset,
}: Readonly<{
  label: string;
  help: string;
  /** Which keys it takes. */
  captureHelp: string;
  /** Empty for none. */
  shortcut: string;
  onChange: (shortcut: string) => void;
  isValid: (shortcut: string) => boolean;
  /** The other shortcut, which can't be used here. */
  taken: { shortcut: string; name: string };
  /** Why the saved shortcut doesn't work. */
  problem: string | null;
  reset: { label: string; shortcut: string };
}>) {
  const [capturing, setCapturing] = useState(false);
  const [captured, setCaptured] = useState<string | null>(null);
  const [saved, flashSaved] = useFlash();
  const isTaken =
    captured !== null && taken.shortcut !== "" && isSameShortcut(captured, taken.shortcut);

  function startCapture() {
    setCaptured(null);
    setCapturing(true);
  }

  function stopCapture() {
    setCaptured(null);
    setCapturing(false);
  }

  function save(next: string) {
    onChange(next);
    stopCapture();
    flashSaved();
  }

  useEffect(() => {
    if (!capturing) return;

    function onKeyDown(e: KeyboardEvent) {
      e.preventDefault();
      e.stopPropagation();
      const pressed = keyboardEventToShortcut(e, isValid);
      if (pressed) setCaptured(pressed);
    }

    globalThis.addEventListener("keydown", onKeyDown, true);
    return () => globalThis.removeEventListener("keydown", onKeyDown, true);
  }, [capturing, isValid]);

  let shownHelp = help;
  if (capturing) shownHelp = captured ? "Save it or press a different one" : captureHelp;
  const warning = isTaken ? `This is your ${taken.name}. Press a different one.` : problem;

  return (
    <SettingsRow
      label={label}
      help={shownHelp}
      saved={saved && problem === null}
      below={
        warning && (
          <p role="alert" className="text-label text-warning-ink [overflow-wrap:anywhere]">
            {warning}
          </p>
        )
      }
    >
      {capturing ? (
        <>
          {captured && <Keys shortcut={captured} />}
          <Button size="sm" onClick={stopCapture}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="primary"
            onClick={() => captured && save(captured)}
            disabled={!captured || isTaken}
          >
            Save
          </Button>
        </>
      ) : (
        <>
          {shortcut && <Keys shortcut={shortcut} />}
          {shortcut !== reset.shortcut && (
            <Button size="sm" variant="ghost" onClick={() => save(reset.shortcut)}>
              {reset.label}
            </Button>
          )}
          <Button size="sm" onClick={startCapture}>
            {shortcut ? "Change" : "Set"}
          </Button>
        </>
      )}
    </SettingsRow>
  );
}

const SILENCE_STOPS: readonly SilenceStop[] = [0, 2, 3, 5, 10];

function describeSilenceStop(silenceStop: SilenceStop, mode: ShortcutMode): string {
  if (mode === "hold") {
    const inWidget =
      silenceStop === 0
        ? "A recording you start in the widget runs until you stop it."
        : "Ends a recording you start in the widget when it hears nothing for this long.";
    return `${inWidget} While you hold the shortcut, only a full minute of silence ends the recording, in case Swor misses that you let go.`;
  }
  return silenceStop === 0
    ? "A shortcut recording runs until you press the shortcut again or stop it in the widget. There is no time limit."
    : "Ends a shortcut recording when it hears nothing for this long, also before you start speaking. If it doesn't end in a noisy room, lower the sensitivity in Settings → System.";
}

function SilenceStopRow() {
  const silenceStop = useSettingsStore((s) => s.silenceStop);
  const setSilenceStop = useSettingsStore((s) => s.setSilenceStop);
  const shortcutMode = useSettingsStore((s) => s.shortcutMode);

  return (
    <SettingsRow label="Stop after silence" help={describeSilenceStop(silenceStop, shortcutMode)}>
      <Select
        aria-label="Stop after silence"
        className="w-32"
        value={silenceStop}
        onChange={(e) => {
          const next = SILENCE_STOPS.find((seconds) => String(seconds) === e.target.value);
          if (next !== undefined) setSilenceStop(next);
        }}
      >
        {SILENCE_STOPS.map((seconds) => (
          <option key={seconds} value={seconds}>
            {seconds === 0 ? "Off" : `${seconds} seconds`}
          </option>
        ))}
      </Select>
    </SettingsRow>
  );
}

function SoundsRow() {
  const recordingSounds = useSettingsStore((s) => s.recordingSounds);
  const setRecordingSounds = useSettingsStore((s) => s.setRecordingSounds);

  return (
    <SwitchRow
      label="Sounds"
      help="Play a short sound when a shortcut recording starts, stops, is cancelled or fails"
      checked={recordingSounds}
      onChange={setRecordingSounds}
    />
  );
}

// ─── Floating widget ───

const swatchCls = (selected: boolean) =>
  cn(
    "relative size-[22px] shrink-0 rounded-full border border-line-strong ring-offset-2 ring-offset-field transition-shadow",
    "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-4 has-[:focus-visible]:outline-ring focus-visible:outline-offset-4",
    selected ? "ring-2 ring-accent dark:ring-ring" : "hover:ring-2 hover:ring-line-strong"
  );

function Swatch({
  label,
  selected,
  onSelect,
  color,
  children,
}: Readonly<{
  label: string;
  selected: boolean;
  onSelect: () => void;
  color?: string;
  children?: ReactNode;
}>) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={selected}
      onClick={onSelect}
      className={swatchCls(selected)}
      style={{ backgroundColor: color }}
    >
      {children}
    </button>
  );
}

function CustomSwatch({
  label,
  selected,
  value,
  onChange,
}: Readonly<{
  label: string;
  selected: boolean;
  value: string;
  onChange: (hex: string) => void;
}>) {
  return (
    <label title={label} className={swatchCls(selected)}>
      {/* A colour wheel says "pick any" better than one more dark dot */}
      <span
        aria-hidden="true"
        className="absolute inset-0 rounded-full"
        style={{
          background: "conic-gradient(#e5484d, #f5c542, #46a758, #3e8ef7, #8e4ec6, #e5484d)",
        }}
      />
      <span
        aria-hidden="true"
        className="absolute inset-[4px] rounded-full"
        style={{ backgroundColor: value }}
      />
      <input
        type="color"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 size-full opacity-0"
      />
    </label>
  );
}

function FloatWidgetGroup() {
  const alwaysShow = useSettingsStore((s) => s.alwaysShowFloatWidget);
  const setAlwaysShow = useSettingsStore((s) => s.setAlwaysShowFloatWidget);
  const bg = useSettingsStore((s) => s.floatWidgetBg);
  const setBg = useSettingsStore((s) => s.setFloatWidgetBg);
  const opacity = useSettingsStore((s) => s.floatWidgetOpacity);
  const setOpacity = useSettingsStore((s) => s.setFloatWidgetOpacity);
  const textColor = useSettingsStore((s) => s.floatWidgetTextColor);
  const setTextColor = useSettingsStore((s) => s.setFloatWidgetTextColor);

  const isTransparent = bg === "transparent";
  const isCustomBg = bg !== "" && !isTransparent;

  return (
    <SettingsGroup title="Floating widget">
      <SwitchRow
        label="Always show"
        help="Keep the widget visible at all times"
        checked={alwaysShow}
        onChange={setAlwaysShow}
      />
      <SettingsRow
        label="Background"
        below={
          !isTransparent && (
            <div className="flex items-center gap-3 pb-1">
              <label htmlFor="float-opacity" className="text-label text-ink-3">
                Opacity
              </label>
              <input
                id="float-opacity"
                type="range"
                min={0}
                max={100}
                value={opacity}
                onChange={(e) => setOpacity(Number(e.target.value))}
                className="h-4 min-w-0 flex-1 rounded-full"
              />
              <span className="w-9 text-right text-label tabular-nums text-ink-2">{opacity}%</span>
            </div>
          )
        }
      >
        <Swatch
          label="Dark (default)"
          color="#14141a"
          selected={bg === ""}
          onSelect={() => setBg("")}
        />
        <Swatch label="Transparent" selected={isTransparent} onSelect={() => setBg("transparent")}>
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full"
            style={{
              backgroundImage: "repeating-conic-gradient(#b9b9c5 0% 25%, #ffffff 0% 50%)",
              backgroundSize: "8px 8px",
            }}
          />
        </Swatch>
        <CustomSwatch
          label="Custom background color"
          selected={isCustomBg}
          value={isCustomBg ? bg : "#14141a"}
          onChange={setBg}
        />
      </SettingsRow>
      <SettingsRow label="Text color">
        <Swatch
          label="White (default)"
          color="#ffffff"
          selected={textColor === ""}
          onSelect={() => setTextColor("")}
        />
        <CustomSwatch
          label="Custom text color"
          selected={textColor !== ""}
          value={textColor || "#ffffff"}
          onChange={setTextColor}
        />
      </SettingsRow>
    </SettingsGroup>
  );
}

// ─── What happens to the text ───

const DELIVERIES: readonly { value: AfterDictation; label: string }[] = [
  { value: "paste", label: "Paste into the active app" },
  { value: "copy", label: "Copy to clipboard only" },
];

const TEXT_ENDINGS: readonly { value: TextEnding; label: string }[] = [
  { value: "none", label: "Nothing" },
  { value: "space", label: "A space" },
  { value: "newline", label: "A new line" },
];

function TextGroup() {
  const afterDictation = useSettingsStore((s) => s.afterDictation);
  const setAfterDictation = useSettingsStore((s) => s.setAfterDictation);
  const pasteWhileSpeaking = useSettingsStore((s) => s.pasteWhileSpeaking);
  const setPasteWhileSpeaking = useSettingsStore((s) => s.setPasteWhileSpeaking);
  const actionsPerPiece = useSettingsStore((s) => s.actionsPerPiece);
  const setActionsPerPiece = useSettingsStore((s) => s.setActionsPerPiece);
  const textEnding = useSettingsStore((s) => s.textEnding);
  const setTextEnding = useSettingsStore((s) => s.setTextEnding);
  const keepInClipboard = useSettingsStore((s) => s.keepInClipboard);
  const setKeepInClipboard = useSettingsStore((s) => s.setKeepInClipboard);
  const autoSaveHistory = useSettingsStore((s) => s.autoSaveHistory);
  const setAutoSaveHistory = useSettingsStore((s) => s.setAutoSaveHistory);

  return (
    <SettingsGroup title="Dictated text" description="For shortcut recordings.">
      <SettingsRow
        label="After dictating"
        help={
          afterDictation === "copy" &&
          "You paste the text yourself, so nothing is added to it and it stays on the clipboard."
        }
      >
        <Select
          aria-label="After dictating"
          className="w-56"
          value={afterDictation}
          onChange={(e) => {
            const next = DELIVERIES.find(({ value }) => value === e.target.value);
            if (next) setAfterDictation(next.value);
          }}
        >
          {DELIVERIES.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </SettingsRow>
      {afterDictation === "paste" && (
        <>
          <SwitchRow
            label="Paste while you speak"
            help="Pastes the text each time you pause instead of once at the end. AI actions don't run unless you turn them on for each piece. Hold to talk isn't affected."
            checked={pasteWhileSpeaking}
            onChange={setPasteWhileSpeaking}
          />
          {pasteWhileSpeaking && (
            <SwitchRow
              label="Run AI actions on each piece"
              help="Each piece is cleaned up by itself before it is pasted, so it arrives a little later. Actions that need the whole text work less well."
              checked={actionsPerPiece}
              onChange={setActionsPerPiece}
            />
          )}
          <SettingsRow
            label="Add after the text"
            help="Keeps the next dictation from sticking to this one"
          >
            <Select
              aria-label="Add after the text"
              className="w-32"
              value={textEnding}
              onChange={(e) => {
                const next = TEXT_ENDINGS.find(({ value }) => value === e.target.value);
                if (next) setTextEnding(next.value);
              }}
            >
              {TEXT_ENDINGS.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </SettingsRow>
          <SwitchRow
            label="Keep transcription in clipboard"
            help="When off, the text you copied before is put back after pasting. Dictated text stays if pasting fails or there was no text to put back."
            checked={keepInClipboard}
            onChange={setKeepInClipboard}
          />
        </>
      )}
      <SwitchRow
        label="Auto-save to history"
        help="Save shortcut recordings to history automatically"
        checked={autoSaveHistory}
        onChange={setAutoSaveHistory}
      />
    </SettingsGroup>
  );
}
