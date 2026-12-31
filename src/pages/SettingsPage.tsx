import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronDown,
  ChevronUp,
  Cpu,
  Eye,
  EyeOff,
  Globe,
  Keyboard,
  Lock,
  Mic,
  Monitor,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  User,
  Download,
  HardDrive,
  Upload,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useState } from "react";
import { DEFAULT_CLEANUP_PROMPT } from "../lib/constants";
import { AUTO_LANGUAGE, LANGUAGES } from "../lib/languages";
import { cn } from "../lib/utils";
import {
  exportNotes,
  exportSettings,
  importNotes,
  importSettings,
} from "../services/exportImportService";
import {
  DEFAULT_SHORTCUT,
  keyboardEventToShortcut,
  shortcutToBadges,
} from "../services/shortcutService";
import { useNotesStore } from "../stores/notesStore";
import { useSettingsModalStore } from "../stores/settingsModalStore";
import { useSettingsStore } from "../stores/settingsStore";
import type { Provider } from "../stores/settingsStore";
import type { AIAction } from "../types/aiAction";
import { TONE_OPTIONS, type ToneMode } from "../types/tone";

// ─── Model definitions ───

const OPENAI_STT_MODELS = [
  {
    value: "gpt-4o-mini-transcribe",
    label: "gpt-4o-mini-transcribe",
    desc: "Fast, affordable",
    default: true,
  },
  {
    value: "gpt-4o-transcribe",
    label: "gpt-4o-transcribe",
    desc: "Best accuracy",
  },
  { value: "whisper-1", label: "whisper-1", desc: "Legacy stable" },
] as const;

const GROQ_STT_MODELS = [
  {
    value: "whisper-large-v3-turbo",
    label: "whisper-large-v3-turbo",
    desc: "216x real-time speed",
    recommended: true,
  },
  {
    value: "whisper-large-v3",
    label: "whisper-large-v3",
    desc: "High accuracy",
  },
  {
    value: "distil-whisper-large-v3-en",
    label: "distil-whisper-large-v3-en",
    desc: "Lightweight",
  },
] as const;

const OPENAI_INTELLIGENCE_MODELS = [
  {
    value: "gpt-4o-mini",
    label: "gpt-4o-mini",
    desc: "Fast, affordable",
    default: true,
  },
  { value: "gpt-4o", label: "gpt-4o", desc: "Best quality" },
] as const;

const GROQ_INTELLIGENCE_MODELS = [
  {
    value: "llama-3.3-70b-versatile",
    label: "llama-3.3-70b-versatile",
    desc: "Best quality",
    default: true,
  },
  {
    value: "llama-3.1-8b-instant",
    label: "llama-3.1-8b-instant",
    desc: "Faster, lighter",
  },
  {
    value: "mixtral-8x7b-32768",
    label: "mixtral-8x7b-32768",
    desc: "Good for long text",
  },
] as const;

type SettingsSection =
  | "account"
  | "preferences"
  | "transcription"
  | "intelligence"
  | "actions"
  | "data"
  | "system";

// ─── Reusable UI pieces ───

function SavedBadge({ visible }: Readonly<{ visible: boolean }>) {
  if (!visible) return null;
  return <span className="text-[11px] text-green-500 font-medium">Saved ✓</span>;
}

function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: Readonly<{
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}>) {
  return (
    <div className="inline-flex rounded-md bg-zinc-100 dark:bg-zinc-800 p-0.5 gap-0.5">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={`px-2.5 py-1 text-[12px] font-medium rounded transition-all duration-150 ${
            value === opt.value
              ? "bg-white dark:bg-zinc-700 text-zinc-900 dark:text-white shadow-sm"
              : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

function ProviderPills({
  value,
  onChange,
  layoutId,
}: Readonly<{
  value: Provider;
  onChange: (v: Provider) => void;
  layoutId: string;
}>) {
  const pills: { value: Provider; label: string; icon: React.ReactNode }[] = [
    { value: "openai", label: "OpenAI", icon: <Sparkles size={11} /> },
    {
      value: "groq",
      label: "Groq",
      icon: <span className="text-[10px] font-bold leading-none">G</span>,
    },
    { value: "custom", label: "Custom", icon: <Wrench size={11} /> },
  ];

  return (
    <div className="flex flex-wrap gap-1.5">
      {pills.map((pill) => (
        <button
          key={pill.value}
          type="button"
          onClick={() => onChange(pill.value)}
          className={`relative flex items-center gap-1 px-[10px] py-[5px] rounded-md text-[12px] font-medium transition-colors duration-150 overflow-hidden ${
            value === pill.value
              ? "text-white"
              : "border border-zinc-200 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300 hover:border-zinc-300 dark:hover:border-zinc-600"
          }`}
        >
          {value === pill.value && (
            <motion.span
              layoutId={layoutId}
              className="absolute inset-0 rounded-md bg-indigo-600"
              transition={{ type: "spring", stiffness: 400, damping: 30 }}
            />
          )}
          <span className="relative z-10 flex items-center gap-1">
            {pill.icon}
            {pill.label}
          </span>
        </button>
      ))}
    </div>
  );
}

function ExternalLink({ url, label }: Readonly<{ url: string; label: string }>) {
  async function handleClick(e: React.MouseEvent) {
    e.preventDefault();
    try {
      const { open } = await import("@tauri-apps/plugin-shell");
      await open(url);
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }

  return (
    <a
      href={url}
      onClick={handleClick}
      className="text-[11px] text-indigo-500 hover:text-indigo-400 underline underline-offset-2 cursor-pointer"
    >
      {label} →
    </a>
  );
}

function FieldLabel({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <p className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">
      {children}
    </p>
  );
}

// Shared input class for all text/password inputs
const inputCls =
  "w-full rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 py-1.5 text-[12px] text-zinc-900 dark:text-white placeholder-zinc-400 outline-none focus:ring-1 focus:ring-indigo-500/50 focus:border-indigo-500 transition-colors";

function ApiKeyField({
  id,
  value,
  storedKey,
  placeholder,
  helperText,
  helperUrl,
  onChange,
  onBlurSave,
}: Readonly<{
  id: string;
  value: string;
  storedKey: string;
  placeholder: string;
  helperText: string;
  helperUrl: string;
  onChange: (v: string) => void;
  onBlurSave: () => void;
}>) {
  const [showKey, setShowKey] = useState(false);
  const [saved, setSaved] = useState(false);

  function handleBlur() {
    onBlurSave();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  const maskedKey = storedKey ? `••••••••${storedKey.slice(-4)}` : null;

  return (
    <div className="space-y-1">
      <div className="relative">
        <Lock
          size={12}
          className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
        />
        <input
          id={id}
          type={showKey ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={handleBlur}
          placeholder={placeholder}
          className={cn(inputCls, "pl-8 pr-9 font-mono placeholder:font-sans")}
        />
        <button
          type="button"
          onClick={() => setShowKey((v) => !v)}
          className="absolute inset-y-0 right-0 flex items-center pr-2.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
          aria-label={showKey ? "Hide key" : "Show key"}
        >
          {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
        </button>
      </div>

      <div className="flex items-center gap-2 mt-1">
        {maskedKey && (
          <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
            Saved: <span className="font-mono">{maskedKey}</span>
          </p>
        )}
        <SavedBadge visible={saved} />
      </div>

      <ExternalLink url={helperUrl} label={helperText} />
    </div>
  );
}

function ModelSelector({
  models,
  value,
  onChange,
}: Readonly<{
  models: readonly {
    value: string;
    label: string;
    desc: string;
    default?: boolean;
    recommended?: boolean;
  }[];
  value: string;
  onChange: (v: string) => void;
}>) {
  return (
    <div className="space-y-1">
      {models.map((m) => (
        <button
          key={m.value}
          type="button"
          onClick={() => onChange(m.value)}
          className={`w-full text-left rounded-md border px-3 py-[10px] transition-all duration-150 ${
            value === m.value
              ? "border-zinc-200 dark:border-zinc-700 border-l-[3px] border-l-indigo-500 bg-indigo-500/5"
              : "border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-[13px] font-medium text-zinc-900 dark:text-white">{m.label}</p>
            {(m.recommended ?? m.default) && (
              <span className="text-[10px] font-medium bg-indigo-500/10 text-indigo-500 px-1.5 py-0.5 rounded-full">
                {m.recommended ? "Recommended" : "Default"}
              </span>
            )}
          </div>
          <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5">{m.desc}</p>
        </button>
      ))}
    </div>
  );
}

function CustomProviderFields({
  endpoint,
  apiKey,
  model,
  modelPlaceholder,
  onEndpointChange,
  onApiKeyChange,
  onModelChange,
  onBlurSave,
}: Readonly<{
  endpoint: string;
  apiKey: string;
  model: string;
  modelPlaceholder: string;
  onEndpointChange: (v: string) => void;
  onApiKeyChange: (v: string) => void;
  onModelChange: (v: string) => void;
  onBlurSave: () => void;
}>) {
  const [showKey, setShowKey] = useState(false);

  return (
    <div className="space-y-2.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50/50 dark:bg-zinc-900/50 p-3">
      {/* Endpoint URL */}
      <div className="space-y-1">
        <FieldLabel>Endpoint URL</FieldLabel>
        <div className="relative">
          <Globe
            size={12}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
          />
          <input
            type="text"
            value={endpoint}
            onChange={(e) => onEndpointChange(e.target.value)}
            onBlur={onBlurSave}
            placeholder="https://api.openai.com/v1"
            className={cn(inputCls, "pl-8 pr-3")}
          />
        </div>
        <p className="text-[11px] text-zinc-400 mt-1">Any OpenAI-compatible endpoint</p>
      </div>

      {/* API Key (Optional) */}
      <div className="space-y-1">
        <FieldLabel>
          API Key <span className="normal-case font-normal text-zinc-400">(Optional)</span>
        </FieldLabel>
        <div className="relative">
          <input
            type={showKey ? "text" : "password"}
            value={apiKey}
            onChange={(e) => onApiKeyChange(e.target.value)}
            onBlur={onBlurSave}
            placeholder="sk-... (leave empty for local)"
            className={cn(inputCls, "pl-3 pr-9 font-mono placeholder:font-sans")}
          />
          <button
            type="button"
            onClick={() => setShowKey((v) => !v)}
            className="absolute inset-y-0 right-0 flex items-center pr-2.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
            aria-label={showKey ? "Hide key" : "Show key"}
          >
            {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
          </button>
        </div>
      </div>

      {/* Model */}
      <div className="space-y-1">
        <FieldLabel>Model</FieldLabel>
        <div className="relative">
          <Cpu
            size={12}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
          />
          <input
            type="text"
            value={model}
            onChange={(e) => onModelChange(e.target.value)}
            onBlur={onBlurSave}
            placeholder={modelPlaceholder}
            className={cn(inputCls, "pl-8 pr-3")}
          />
        </div>
        <p className="text-[11px] text-zinc-400 mt-1">
          Supports OpenRouter, Ollama, LM Studio, and any OpenAI-compatible API
        </p>
      </div>
    </div>
  );
}

function OllamaHelper({
  sectionType,
  onAutoFill,
}: Readonly<{
  sectionType: "transcription" | "intelligence";
  onAutoFill: () => void;
}>) {
  const [applied, setApplied] = useState(false);

  const pullCommand =
    sectionType === "transcription" ? "ollama pull whisper" : "ollama pull llama3.2";
  const modelName = sectionType === "transcription" ? "whisper" : "llama3.2";

  function handleAutoFill() {
    onAutoFill();
    setApplied(true);
    setTimeout(() => setApplied(false), 2000);
  }

  return (
    <div className="space-y-2.5">
      {/* Separator */}
      <div className="relative flex items-center my-3">
        <div className="flex-1 border-t border-zinc-200 dark:border-zinc-700" />
        <span className="px-2.5 text-[11px] text-zinc-400 dark:text-zinc-500 whitespace-nowrap">
          ⚡ Using Ollama locally?
        </span>
        <div className="flex-1 border-t border-zinc-200 dark:border-zinc-700" />
      </div>

      {/* Steps */}
      <div className="space-y-1.5 text-[11px] text-zinc-500 dark:text-zinc-400 pl-1">
        <div className="flex items-center gap-2">
          <span className="text-zinc-400 dark:text-zinc-600 select-none">1.</span>
          <span>Install</span>
          <ExternalLink url="https://ollama.com" label="ollama.com" />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-zinc-400 dark:text-zinc-600 select-none">2.</span>
          <span>Pull model →</span>
          <code className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-mono text-[10px]">
            {pullCommand}
          </code>
        </div>
        <div className="flex items-start gap-2">
          <span className="text-zinc-400 dark:text-zinc-600 select-none shrink-0">3.</span>
          <div className="space-y-0.5">
            <p>Settings to use:</p>
            <div className="space-y-0.5 pl-1">
              <p>
                Endpoint:{" "}
                <code className="px-1 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 font-mono text-[10px] text-zinc-700 dark:text-zinc-300">
                  http://localhost:11434/v1
                </code>
              </p>
              <p>
                API Key:{" "}
                <span className="text-zinc-400 dark:text-zinc-600 italic">(leave empty)</span>
              </p>
              <p>
                Model:{" "}
                <code className="px-1 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 font-mono text-[10px] text-zinc-700 dark:text-zinc-300">
                  {modelName}
                </code>
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Auto-fill button */}
      <button
        type="button"
        onClick={handleAutoFill}
        className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md border border-indigo-500/30 bg-indigo-500/5 text-indigo-500 text-[12px] font-medium hover:bg-indigo-500/10 transition-colors"
      >
        {applied ? "Settings applied!" : "⚡ Auto-fill Ollama settings"}
      </button>
    </div>
  );
}

function CustomModelInput({
  value,
  onChange,
  onBlurSave,
}: Readonly<{
  value: string;
  onChange: (v: string) => void;
  onBlurSave: () => void;
}>) {
  return (
    <div className="space-y-1.5 pt-1">
      <div className="border-t border-zinc-200 dark:border-zinc-700" />
      <FieldLabel>Or use custom model</FieldLabel>
      <div className="relative">
        <Cpu
          size={12}
          className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
        />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlurSave}
          placeholder="Enter model name (e.g. gpt-4o, llama3.3...)"
          className={cn(inputCls, "pl-8 pr-3", value ? "border-indigo-500" : "")}
        />
      </div>
    </div>
  );
}

// ─── Section sidebar ───

const SECTIONS: {
  group: string;
  items: { id: SettingsSection; label: string }[];
}[] = [
  { group: "ACCOUNT", items: [{ id: "account", label: "Account" }] },
  { group: "APP", items: [{ id: "preferences", label: "Preferences" }] },
  {
    group: "SPEECH & AI",
    items: [
      { id: "transcription", label: "Transcription" },
      { id: "intelligence", label: "Intelligence" },
      { id: "actions", label: "Actions" },
    ],
  },
  {
    group: "SYSTEM",
    items: [
      { id: "data", label: "Data" },
      { id: "system", label: "System" },
    ],
  },
];

// ─── Section content components ───

function AccountSection() {
  return (
    <div className="space-y-3">
      <p className="text-[12px] text-zinc-400 dark:text-zinc-500 leading-relaxed">
        Swor is free. Connect your own API keys in Transcription and Intelligence settings.
      </p>
      <div className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 px-3 py-2">
        <p className="text-[12px] text-zinc-500 dark:text-zinc-400">Free Plan — BYOK</p>
      </div>
      <p className="text-[11px] text-zinc-400 dark:text-zinc-600">v0.1.0</p>
    </div>
  );
}

// ─── Shortcut Customizer ───

function ShortcutCustomizer() {
  const dictationShortcut = useSettingsStore((s) => s.dictationShortcut);
  const setDictationShortcut = useSettingsStore((s) => s.setDictationShortcut);
  const [capturing, setCapturing] = useState(false);
  const [captured, setCaptured] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function startCapture() {
    setCaptured(null);
    setCapturing(true);
  }

  function cancelCapture() {
    setCaptured(null);
    setCapturing(false);
  }

  function save() {
    if (!captured) return;
    setDictationShortcut(captured);
    setCapturing(false);
    setCaptured(null);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  function reset() {
    setDictationShortcut(DEFAULT_SHORTCUT);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  useEffect(() => {
    if (!capturing) return;

    function onKeyDown(e: KeyboardEvent) {
      e.preventDefault();
      e.stopPropagation();
      const shortcut = keyboardEventToShortcut(e);
      if (shortcut) setCaptured(shortcut);
    }

    globalThis.addEventListener("keydown", onKeyDown, true);
    return () => globalThis.removeEventListener("keydown", onKeyDown, true);
  }, [capturing]);

  const displayShortcut = captured ?? dictationShortcut;
  const badges = shortcutToBadges(displayShortcut);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <FieldLabel>Dictation Shortcut</FieldLabel>
        <SavedBadge visible={saved} />
      </div>

      {capturing ? (
        <div className="rounded-md border border-indigo-500/50 bg-indigo-500/5 px-3 py-2.5 space-y-2">
          <p className="text-[11px] text-indigo-400 flex items-center gap-1.5">
            <Keyboard size={11} />
            {captured ? "Shortcut captured — save or keep typing" : "Press your shortcut…"}
          </p>
          {captured && (
            <div className="flex items-center gap-1 flex-wrap">
              {shortcutToBadges(captured).map((k) => (
                <kbd
                  key={k}
                  className="px-1.5 py-0.5 rounded border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-[11px] font-mono"
                >
                  {k}
                </kbd>
              ))}
            </div>
          )}
          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={save}
              disabled={!captured}
              className="px-2.5 py-1 rounded-md bg-indigo-600 text-white text-[11px] font-medium hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              Save
            </button>
            <button
              type="button"
              onClick={cancelCapture}
              className="px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 text-[11px] font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1">
            {badges.map((k) => (
              <kbd
                key={k}
                className="px-1.5 py-0.5 rounded border border-zinc-300 dark:border-zinc-600 bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-[11px] font-mono"
              >
                {k}
              </kbd>
            ))}
          </div>
          <button
            type="button"
            onClick={startCapture}
            className="px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 text-[11px] font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            Change
          </button>
          {dictationShortcut !== DEFAULT_SHORTCUT && (
            <button
              type="button"
              onClick={reset}
              className="text-[11px] text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors"
            >
              Reset
            </button>
          )}
        </div>
      )}
      <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
        Trigger background dictation from any app
      </p>
    </div>
  );
}

function PreferencesSection() {
  const { setTheme: setNextTheme } = useTheme();
  const defaultLanguage = useSettingsStore((s) => s.defaultLanguage);
  const defaultToneMode = useSettingsStore((s) => s.defaultToneMode);
  const theme = useSettingsStore((s) => s.theme);
  const setDefaultLanguage = useSettingsStore((s) => s.setDefaultLanguage);
  const setDefaultToneMode = useSettingsStore((s) => s.setDefaultToneMode);
  const setTheme = useSettingsStore((s) => s.setTheme);

  const [langSaved, setLangSaved] = useState(false);
  const [toneSaved, setToneSaved] = useState(false);
  const [themeSaved, setThemeSaved] = useState(false);

  const flash = useCallback((setter: (v: boolean) => void) => {
    setter(true);
    setTimeout(() => setter(false), 2000);
  }, []);

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <FieldLabel>Default Language</FieldLabel>
          <SavedBadge visible={langSaved} />
        </div>
        <select
          value={defaultLanguage}
          onChange={(e) => {
            setDefaultLanguage(e.target.value);
            flash(setLangSaved);
          }}
          className="rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-[12px] text-zinc-900 dark:text-white outline-none focus:ring-1 focus:ring-indigo-500/50 focus:border-indigo-500"
        >
          <option value={AUTO_LANGUAGE.iso}>
            {AUTO_LANGUAGE.flag} {AUTO_LANGUAGE.label}
          </option>
          {LANGUAGES.map((l) => (
            <option key={l.iso} value={l.iso}>
              {l.flag} {l.nativeLabel} ({l.label})
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <FieldLabel>Default Tone</FieldLabel>
          <SavedBadge visible={toneSaved} />
        </div>
        <select
          value={defaultToneMode}
          onChange={(e) => {
            setDefaultToneMode(e.target.value as ToneMode);
            flash(setToneSaved);
          }}
          className="rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-[12px] text-zinc-900 dark:text-white outline-none focus:ring-1 focus:ring-indigo-500/50 focus:border-indigo-500"
        >
          {TONE_OPTIONS.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <FieldLabel>Theme</FieldLabel>
          <SavedBadge visible={themeSaved} />
        </div>
        <SegmentedControl
          options={[
            { value: "dark" as const, label: "Dark" },
            { value: "light" as const, label: "Light" },
            { value: "system" as const, label: "System" },
          ]}
          value={theme}
          onChange={(t) => {
            setTheme(t);
            setNextTheme(t);
            flash(setThemeSaved);
          }}
        />
      </div>

      <ShortcutCustomizer />

      <div className="space-y-1.5">
        <FieldLabel>Floating Widget</FieldLabel>
        <div className="rounded-md border border-zinc-200 dark:border-zinc-700 divide-y divide-zinc-200 dark:divide-zinc-700">
          <AlwaysShowFloatToggle />
          <FloatWidgetBgSelector />
          <FloatWidgetTextColorSelector />
        </div>
      </div>

      <div className="space-y-1.5">
        <FieldLabel>Clipboard</FieldLabel>
        <ClipboardToggle />
      </div>

      <div className="space-y-1.5">
        <FieldLabel>History</FieldLabel>
        <AutoSaveToggle />
      </div>
    </div>
  );
}

function ClipboardToggle() {
  const keepInClipboard = useSettingsStore((s) => s.keepInClipboard);
  const setKeepInClipboard = useSettingsStore((s) => s.setKeepInClipboard);

  return (
    <div className="flex items-center justify-between rounded-md border border-zinc-200 dark:border-zinc-700 px-3 py-2.5">
      <div>
        <p className="text-[12px] font-medium text-zinc-900 dark:text-white">
          Keep transcription in clipboard
        </p>
        <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5">
          Keep dictated text in your clipboard so you can paste it manually if needed
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={keepInClipboard}
        onClick={() => setKeepInClipboard(!keepInClipboard)}
        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${keepInClipboard ? "bg-indigo-500" : "bg-zinc-300 dark:bg-zinc-600"}`}
      >
        <span
          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition-transform duration-200 ${keepInClipboard ? "translate-x-4" : "translate-x-0"}`}
        />
      </button>
    </div>
  );
}

function AlwaysShowFloatToggle() {
  const alwaysShowFloatWidget = useSettingsStore((s) => s.alwaysShowFloatWidget);
  const setAlwaysShowFloatWidget = useSettingsStore((s) => s.setAlwaysShowFloatWidget);

  return (
    <div className="flex items-center justify-between px-3 py-2.5">
      <div>
        <p className="text-[12px] font-medium text-zinc-900 dark:text-white">Always show</p>
        <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5">
          Keep the widget visible at all times
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={alwaysShowFloatWidget}
        onClick={() => setAlwaysShowFloatWidget(!alwaysShowFloatWidget)}
        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${alwaysShowFloatWidget ? "bg-indigo-500" : "bg-zinc-300 dark:bg-zinc-600"}`}
      >
        <span
          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition-transform duration-200 ${alwaysShowFloatWidget ? "translate-x-4" : "translate-x-0"}`}
        />
      </button>
    </div>
  );
}

function FloatWidgetBgSelector() {
  const floatWidgetBg = useSettingsStore((s) => s.floatWidgetBg);
  const setFloatWidgetBg = useSettingsStore((s) => s.setFloatWidgetBg);
  const floatWidgetOpacity = useSettingsStore((s) => s.floatWidgetOpacity);
  const setFloatWidgetOpacity = useSettingsStore((s) => s.setFloatWidgetOpacity);

  const isTransparent = floatWidgetBg === "transparent";
  const isCustom = floatWidgetBg !== "" && floatWidgetBg !== "transparent";
  const customHex = isCustom ? floatWidgetBg : "#14141a";

  return (
    <div className="px-3 py-2.5 space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-[12px] font-medium text-zinc-900 dark:text-white">Background</p>
        <div className="flex items-center gap-2">
          {/* Dark default */}
          <button
            type="button"
            title="Dark (default)"
            onClick={() => setFloatWidgetBg("")}
            className={`w-5 h-5 rounded-full bg-[#14141a] flex-shrink-0 border-2 transition-all ${floatWidgetBg === "" ? "border-indigo-500 scale-110" : "border-zinc-600 hover:border-zinc-400"}`}
          />
          {/* Transparent — checkerboard pattern */}
          <button
            type="button"
            title="Transparent"
            onClick={() => setFloatWidgetBg("transparent")}
            className={`w-5 h-5 rounded-full flex-shrink-0 border-2 relative overflow-hidden transition-all ${isTransparent ? "border-indigo-500 scale-110" : "border-zinc-600 hover:border-zinc-400"}`}
          >
            <span
              className="absolute inset-0"
              style={{
                backgroundImage: "repeating-conic-gradient(#666 0% 25%, #222 0% 50%)",
                backgroundSize: "8px 8px",
              }}
            />
          </button>
          {/* Custom color picker */}
          <label
            title="Custom color"
            aria-label="Custom background color"
            className={`w-5 h-5 rounded-full flex-shrink-0 border-2 relative overflow-hidden cursor-pointer transition-all ${isCustom ? "border-indigo-500 scale-110" : "border-zinc-600 hover:border-zinc-400"}`}
            style={{ backgroundColor: customHex }}
          >
            <input
              type="color"
              value={customHex}
              onChange={(e) => setFloatWidgetBg(e.target.value)}
              className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
            />
          </label>
        </div>
      </div>
      {!isTransparent && (
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-zinc-400 dark:text-zinc-500 uppercase tracking-wide w-12 shrink-0">
            Opacity
          </span>
          <input
            type="range"
            min={0}
            max={100}
            value={floatWidgetOpacity}
            onChange={(e) => setFloatWidgetOpacity(Number(e.target.value))}
            className="flex-1 h-1 accent-indigo-500 cursor-pointer"
          />
          <span className="text-[11px] text-zinc-400 w-8 text-right shrink-0">
            {floatWidgetOpacity}%
          </span>
        </div>
      )}
    </div>
  );
}

function FloatWidgetTextColorSelector() {
  const floatWidgetTextColor = useSettingsStore((s) => s.floatWidgetTextColor);
  const setFloatWidgetTextColor = useSettingsStore((s) => s.setFloatWidgetTextColor);

  const isDefault = floatWidgetTextColor === "";
  const customHex = floatWidgetTextColor || "#ffffff";

  return (
    <div className="flex items-center justify-between px-3 py-2.5">
      <p className="text-[12px] font-medium text-zinc-900 dark:text-white">Text color</p>
      <div className="flex items-center gap-2">
        {/* White default */}
        <button
          type="button"
          title="White (default)"
          onClick={() => setFloatWidgetTextColor("")}
          className={`w-5 h-5 rounded-full bg-white flex-shrink-0 border-2 transition-all ${isDefault ? "border-indigo-500 scale-110" : "border-zinc-600 hover:border-zinc-400"}`}
        />
        {/* Custom color picker */}
        <label
          title="Custom text color"
          aria-label="Custom text color"
          className={`w-5 h-5 rounded-full flex-shrink-0 border-2 relative overflow-hidden cursor-pointer transition-all ${isDefault ? "border-zinc-600 hover:border-zinc-400" : "border-indigo-500 scale-110"}`}
          style={{ backgroundColor: customHex }}
        >
          <input
            type="color"
            value={customHex}
            onChange={(e) => setFloatWidgetTextColor(e.target.value)}
            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
          />
        </label>
      </div>
    </div>
  );
}

function AutoSaveToggle() {
  const autoSaveHistory = useSettingsStore((s) => s.autoSaveHistory);
  const setAutoSaveHistory = useSettingsStore((s) => s.setAutoSaveHistory);

  return (
    <div className="flex items-center justify-between rounded-md border border-zinc-200 dark:border-zinc-700 px-3 py-2.5">
      <div>
        <p className="text-[12px] font-medium text-zinc-900 dark:text-white">
          Auto-save to history
        </p>
        <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5">
          Save shortcut recordings to history automatically
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={autoSaveHistory}
        onClick={() => setAutoSaveHistory(!autoSaveHistory)}
        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${autoSaveHistory ? "bg-indigo-500" : "bg-zinc-300 dark:bg-zinc-600"}`}
      >
        <span
          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition-transform duration-200 ${autoSaveHistory ? "translate-x-4" : "translate-x-0"}`}
        />
      </button>
    </div>
  );
}

// ─── Actions Section ───

interface ActionCardProps {
  readonly action: AIAction;
  readonly isExpanded: boolean;
  readonly isFirst: boolean;
  readonly isLast: boolean;
  readonly onToggleExpand: () => void;
  readonly onToggleEnabled: () => void;
  readonly onUpdate: (updates: Partial<AIAction>) => void;
  readonly onDelete: () => void;
  readonly onMoveUp: () => void;
  readonly onMoveDown: () => void;
}

function ActionCard({
  action,
  isExpanded,
  isFirst,
  isLast,
  onToggleExpand,
  onToggleEnabled,
  onUpdate,
  onDelete,
  onMoveUp,
  onMoveDown,
}: ActionCardProps) {
  const [localTitle, setLocalTitle] = useState(action.title);
  const [localDesc, setLocalDesc] = useState(action.description);
  const [localPrompt, setLocalPrompt] = useState(action.prompt);

  useEffect(() => {
    setLocalTitle(action.title);
  }, [action.title]);
  useEffect(() => {
    setLocalDesc(action.description);
  }, [action.description]);
  useEffect(() => {
    setLocalPrompt(action.prompt);
  }, [action.prompt]);

  return (
    <li className="rounded-md border border-zinc-200 dark:border-zinc-700 overflow-hidden list-none">
      {/* Header row */}
      <div className="flex items-center gap-2 px-3 py-2.5">
        {/* Move up/down buttons */}
        <div className="flex flex-col shrink-0">
          <button
            type="button"
            onClick={onMoveUp}
            disabled={isFirst}
            className="text-zinc-300 dark:text-zinc-600 hover:text-zinc-500 dark:hover:text-zinc-400 disabled:opacity-20 disabled:cursor-default transition-colors leading-none"
            aria-label="Move up"
          >
            <ChevronUp size={12} />
          </button>
          <button
            type="button"
            onClick={onMoveDown}
            disabled={isLast}
            className="text-zinc-300 dark:text-zinc-600 hover:text-zinc-500 dark:hover:text-zinc-400 disabled:opacity-20 disabled:cursor-default transition-colors leading-none"
            aria-label="Move down"
          >
            <ChevronDown size={12} />
          </button>
        </div>
        <button type="button" onClick={onToggleExpand} className="flex-1 min-w-0 text-left">
          <p className="text-[12px] font-medium text-zinc-900 dark:text-white truncate">
            {action.title}
          </p>
          {!isExpanded && (
            <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5 truncate">
              {action.description || "No description"}
            </p>
          )}
        </button>

        {/* Enable toggle */}
        <button
          type="button"
          role="switch"
          aria-checked={action.enabled}
          onClick={(e) => {
            e.stopPropagation();
            onToggleEnabled();
          }}
          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${action.enabled ? "bg-indigo-500" : "bg-zinc-300 dark:bg-zinc-600"}`}
        >
          <span
            className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition-transform duration-200 ${action.enabled ? "translate-x-4" : "translate-x-0"}`}
          />
        </button>

        {/* Expand chevron */}
        <button
          type="button"
          onClick={onToggleExpand}
          className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors shrink-0"
          aria-label={isExpanded ? "Collapse" : "Expand"}
        >
          {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>

      {/* Expanded editor */}
      {isExpanded && (
        <div className="border-t border-zinc-200 dark:border-zinc-700 px-3 py-3 space-y-2.5">
          <div className="space-y-1">
            <p className="text-[10px] font-medium uppercase tracking-wide text-zinc-400 dark:text-zinc-500">
              Title
            </p>
            <input
              type="text"
              value={localTitle}
              onChange={(e) => setLocalTitle(e.target.value)}
              onBlur={() => {
                if (localTitle.trim()) onUpdate({ title: localTitle.trim() });
              }}
              className="w-full rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-[12px] text-zinc-900 dark:text-white outline-none focus:ring-1 focus:ring-indigo-500/50 focus:border-indigo-500"
            />
          </div>

          <div className="space-y-1">
            <p className="text-[10px] font-medium uppercase tracking-wide text-zinc-400 dark:text-zinc-500">
              Description
            </p>
            <input
              type="text"
              value={localDesc}
              onChange={(e) => setLocalDesc(e.target.value)}
              onBlur={() => onUpdate({ description: localDesc.trim() })}
              placeholder="Short description of what this action does"
              className="w-full rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-[12px] text-zinc-900 dark:text-white outline-none focus:ring-1 focus:ring-indigo-500/50 focus:border-indigo-500 placeholder:text-zinc-400"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <p className="text-[10px] font-medium uppercase tracking-wide text-zinc-400 dark:text-zinc-500">
                Prompt
              </p>
              {action.isBuiltIn && (
                <button
                  type="button"
                  onClick={() => {
                    setLocalPrompt(DEFAULT_CLEANUP_PROMPT);
                    onUpdate({ prompt: DEFAULT_CLEANUP_PROMPT });
                  }}
                  className="flex items-center gap-1 text-[10px] text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors"
                  title="Reset to default"
                >
                  <RotateCcw size={10} />
                  Reset
                </button>
              )}
            </div>
            <textarea
              value={localPrompt}
              onChange={(e) => setLocalPrompt(e.target.value)}
              onBlur={() => {
                if (localPrompt.trim()) onUpdate({ prompt: localPrompt.trim() });
              }}
              rows={8}
              className="w-full rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-[11px] text-zinc-900 dark:text-white outline-none focus:ring-1 focus:ring-indigo-500/50 focus:border-indigo-500 font-mono resize-y leading-relaxed"
            />
            <p className="text-[10px] text-zinc-400 dark:text-zinc-500">
              Use <code className="bg-zinc-100 dark:bg-zinc-800 px-1 rounded">{"{toneMode}"}</code>{" "}
              and <code className="bg-zinc-100 dark:bg-zinc-800 px-1 rounded">{"{language}"}</code>{" "}
              as placeholders.
            </p>
          </div>

          {!action.isBuiltIn && (
            <button
              type="button"
              onClick={onDelete}
              className="flex items-center gap-1.5 text-[11px] text-red-400 hover:text-red-500 transition-colors"
            >
              <Trash2 size={12} />
              Delete action
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function ActionsSection() {
  const aiActions = useSettingsStore((s) => s.aiActions);
  const setAiActions = useSettingsStore((s) => s.setAiActions);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  function toggleEnabled(id: string) {
    setAiActions(aiActions.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a)));
  }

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

  function moveAction(id: string, direction: -1 | 1) {
    const idx = aiActions.findIndex((a) => a.id === id);
    const newIdx = idx + direction;
    if (newIdx < 0 || newIdx >= aiActions.length) return;
    const reordered = [...aiActions];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(newIdx, 0, moved);
    setAiActions(reordered);
  }

  return (
    <div className="space-y-3">
      <p className="text-[12px] text-zinc-400 dark:text-zinc-500">
        AI actions run on your transcript after recording. Enabled actions run in order.
      </p>

      <ul className="space-y-2 list-none">
        {aiActions.map((action, idx) => (
          <ActionCard
            key={action.id}
            action={action}
            isExpanded={expandedId === action.id}
            isFirst={idx === 0}
            isLast={idx === aiActions.length - 1}
            onToggleExpand={() => setExpandedId(expandedId === action.id ? null : action.id)}
            onToggleEnabled={() => toggleEnabled(action.id)}
            onUpdate={(updates) => updateAction(action.id, updates)}
            onDelete={() => deleteAction(action.id)}
            onMoveUp={() => moveAction(action.id, -1)}
            onMoveDown={() => moveAction(action.id, 1)}
          />
        ))}
      </ul>

      <button
        type="button"
        onClick={addAction}
        className="flex items-center gap-1.5 text-[12px] font-medium text-indigo-500 hover:text-indigo-400 transition-colors"
      >
        <Plus size={14} />
        Add action
      </button>
    </div>
  );
}

function DataSection() {
  const [status, setStatus] = useState<string | null>(null);
  const { setTheme: setNextTheme } = useTheme();

  function showStatus(msg: string) {
    setStatus(msg);
    setTimeout(() => setStatus(null), 3000);
  }

  async function handleExportSettings() {
    const saved = await exportSettings();
    if (saved) showStatus("Settings exported");
  }

  async function handleImportSettings() {
    const result = await importSettings();
    if (result.success) {
      // Sync theme to next-themes (it manages its own state outside Zustand)
      const imported = useSettingsStore.getState().theme;
      setNextTheme(imported);
      showStatus("Settings imported successfully");
    } else if (result.error !== "No file selected") {
      showStatus(result.error ?? "Import failed");
    }
  }

  async function handleExportNotes() {
    const saved = await exportNotes();
    if (saved) showStatus("Notes exported");
  }

  async function handleImportNotes() {
    const result = await importNotes();
    if (result.success) {
      // Reload notes store so UI reflects imported data without restart
      await useNotesStore.getState().loadFolders();
      await useNotesStore.getState().loadNoteCounts();
      showStatus(`Imported ${result.imported?.folders ?? 0} folders, ${result.imported?.notes ?? 0} notes`);
    } else if (result.error !== "No file selected") {
      showStatus(result.error ?? "Import failed");
    }
  }

  return (
    <div className="space-y-4">
      {status && (
        <div className="rounded-md bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800 px-3 py-2">
          <p className="text-[12px] text-indigo-600 dark:text-indigo-400">{status}</p>
        </div>
      )}

      {/* Settings */}
      <div>
        <p className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500 uppercase tracking-wider mb-2">
          Settings
        </p>
        <div className="rounded-md border border-zinc-200 dark:border-zinc-700 divide-y divide-zinc-200 dark:divide-zinc-700">
          <button
            type="button"
            onClick={handleExportSettings}
            className="flex items-center gap-2.5 w-full px-3 py-2.5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors"
          >
            <Download size={14} className="text-zinc-400" />
            <div>
              <p className="text-[12px] font-medium text-zinc-900 dark:text-white">Export settings</p>
              <p className="text-[11px] text-zinc-400 dark:text-zinc-500">Save all settings as JSON</p>
            </div>
          </button>
          <button
            type="button"
            onClick={handleImportSettings}
            className="flex items-center gap-2.5 w-full px-3 py-2.5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors"
          >
            <Upload size={14} className="text-zinc-400" />
            <div>
              <p className="text-[12px] font-medium text-zinc-900 dark:text-white">Import settings</p>
              <p className="text-[11px] text-zinc-400 dark:text-zinc-500">Restore settings from JSON file</p>
            </div>
          </button>
        </div>
      </div>

      {/* Notes */}
      <div>
        <p className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500 uppercase tracking-wider mb-2">
          Notes
        </p>
        <div className="rounded-md border border-zinc-200 dark:border-zinc-700 divide-y divide-zinc-200 dark:divide-zinc-700">
          <button
            type="button"
            onClick={handleExportNotes}
            className="flex items-center gap-2.5 w-full px-3 py-2.5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors"
          >
            <Download size={14} className="text-zinc-400" />
            <div>
              <p className="text-[12px] font-medium text-zinc-900 dark:text-white">Export notes</p>
              <p className="text-[11px] text-zinc-400 dark:text-zinc-500">Save all folders and notes as JSON</p>
            </div>
          </button>
          <button
            type="button"
            onClick={handleImportNotes}
            className="flex items-center gap-2.5 w-full px-3 py-2.5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors"
          >
            <Upload size={14} className="text-zinc-400" />
            <div>
              <p className="text-[12px] font-medium text-zinc-900 dark:text-white">Import notes</p>
              <p className="text-[11px] text-zinc-400 dark:text-zinc-500">Merge notes from JSON file (skips duplicates)</p>
            </div>
          </button>
        </div>
      </div>

      <p className="text-[11px] text-zinc-400 dark:text-zinc-500 leading-relaxed">
        Cloud sync for paid users coming soon.
      </p>
    </div>
  );
}

function SystemSection() {
  const launchAtLogin = useSettingsStore((s) => s.launchAtLogin);
  const setLaunchAtLogin = useSettingsStore((s) => s.setLaunchAtLogin);
  const runInBackground = useSettingsStore((s) => s.runInBackground);
  const setRunInBackground = useSettingsStore((s) => s.setRunInBackground);

  return (
    <div className="space-y-3">
      <div className="rounded-md border border-zinc-200 dark:border-zinc-700 divide-y divide-zinc-200 dark:divide-zinc-700">
        <div className="flex items-center justify-between px-3 py-2.5">
          <div>
            <p className="text-[12px] font-medium text-zinc-900 dark:text-white">Launch at login</p>
            <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5">
              Start Swor automatically when you log in
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={launchAtLogin}
            onClick={() => setLaunchAtLogin(!launchAtLogin)}
            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${launchAtLogin ? "bg-indigo-500" : "bg-zinc-300 dark:bg-zinc-600"}`}
          >
            <span
              className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition-transform duration-200 ${launchAtLogin ? "translate-x-4" : "translate-x-0"}`}
            />
          </button>
        </div>
        <div className="flex items-center justify-between px-3 py-2.5">
          <div>
            <p className="text-[12px] font-medium text-zinc-900 dark:text-white">
              Run in background
            </p>
            <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5">
              Closing the window keeps Swor running in the menu bar
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={runInBackground}
            onClick={() => setRunInBackground(!runInBackground)}
            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${runInBackground ? "bg-indigo-500" : "bg-zinc-300 dark:bg-zinc-600"}`}
          >
            <span
              className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition-transform duration-200 ${runInBackground ? "translate-x-4" : "translate-x-0"}`}
            />
          </button>
        </div>
      </div>
      <p className="text-[11px] text-zinc-400 dark:text-zinc-500 leading-relaxed">
        Click the Swor icon in the menu bar to reopen the app.
      </p>
    </div>
  );
}

function TranscriptionSection() {
  const provider = useSettingsStore((s) => s.transcriptionProvider);
  const model = useSettingsStore((s) => s.transcriptionModel);
  const openaiApiKey = useSettingsStore((s) => s.openaiApiKey);
  const groqApiKey = useSettingsStore((s) => s.groqApiKey);
  const customEndpoint = useSettingsStore((s) => s.customTranscriptionEndpoint);
  const customApiKey = useSettingsStore((s) => s.customTranscriptionApiKey);
  const customModel = useSettingsStore((s) => s.customTranscriptionModel);
  const setProvider = useSettingsStore((s) => s.setTranscriptionProvider);
  const setModel = useSettingsStore((s) => s.setTranscriptionModel);
  const setOpenaiApiKey = useSettingsStore((s) => s.setOpenaiApiKey);
  const setGroqApiKey = useSettingsStore((s) => s.setGroqApiKey);
  const setCustomEndpoint = useSettingsStore((s) => s.setCustomTranscriptionEndpoint);
  const setCustomApiKey = useSettingsStore((s) => s.setCustomTranscriptionApiKey);
  const setCustomModel = useSettingsStore((s) => s.setCustomTranscriptionModel);

  const [localOpenaiKey, setLocalOpenaiKey] = useState(openaiApiKey);
  const [localGroqKey, setLocalGroqKey] = useState(groqApiKey);
  const [localCustomEndpoint, setLocalCustomEndpoint] = useState(customEndpoint);
  const [localCustomApiKey, setLocalCustomApiKey] = useState(customApiKey);
  const [localCustomModel, setLocalCustomModel] = useState(customModel);
  const [customModelInput, setCustomModelInput] = useState(() => {
    const allPresets = [...OPENAI_STT_MODELS, ...GROQ_STT_MODELS];
    return allPresets.some((m) => m.value === model) ? "" : model;
  });

  useEffect(() => {
    setLocalOpenaiKey(openaiApiKey);
  }, [openaiApiKey]);
  useEffect(() => {
    setLocalGroqKey(groqApiKey);
  }, [groqApiKey]);
  useEffect(() => {
    setLocalCustomEndpoint(customEndpoint);
    setLocalCustomApiKey(customApiKey);
    setLocalCustomModel(customModel);
  }, [customEndpoint, customApiKey, customModel]);

  function handleProviderChange(p: Provider) {
    setProvider(p);
    setCustomModelInput("");
    if (p === "openai") setModel("gpt-4o-mini-transcribe");
    else if (p === "groq") setModel("whisper-large-v3-turbo");
  }

  function handleAutoFill() {
    const ep = "http://localhost:11434/v1";
    setLocalCustomEndpoint(ep);
    setLocalCustomApiKey("");
    setLocalCustomModel("whisper");
    setCustomEndpoint(ep);
    setCustomApiKey("");
    setCustomModel("whisper");
  }

  const effectiveModel = customModelInput || model;

  return (
    <div className="space-y-3">
      <p className="text-[12px] text-zinc-400 dark:text-zinc-500">
        Choose how Swor transcribes your voice
      </p>

      <ProviderPills
        value={provider}
        onChange={handleProviderChange}
        layoutId="active-provider-transcription"
      />

      {provider === "openai" && (
        <div className="space-y-3">
          <div className="space-y-1">
            <FieldLabel>API Key</FieldLabel>
            <ApiKeyField
              id="transcription-openai-key"
              value={localOpenaiKey}
              storedKey={openaiApiKey}
              placeholder="sk-..."
              helperText="Get key at platform.openai.com"
              helperUrl="https://platform.openai.com/api-keys"
              onChange={setLocalOpenaiKey}
              onBlurSave={() => setOpenaiApiKey(localOpenaiKey.trim())}
            />
          </div>
          <div className="space-y-1">
            <FieldLabel>Model</FieldLabel>
            <ModelSelector
              models={OPENAI_STT_MODELS}
              value={effectiveModel}
              onChange={(v) => {
                setModel(v);
                setCustomModelInput("");
              }}
            />
            <CustomModelInput
              value={customModelInput}
              onChange={setCustomModelInput}
              onBlurSave={() => {
                if (customModelInput.trim()) setModel(customModelInput.trim());
              }}
            />
          </div>
        </div>
      )}

      {provider === "groq" && (
        <div className="space-y-3">
          <div className="space-y-1">
            <FieldLabel>API Key</FieldLabel>
            <ApiKeyField
              id="transcription-groq-key"
              value={localGroqKey}
              storedKey={groqApiKey}
              placeholder="gsk_..."
              helperText="Free API key at console.groq.com"
              helperUrl="https://console.groq.com"
              onChange={setLocalGroqKey}
              onBlurSave={() => setGroqApiKey(localGroqKey.trim())}
            />
          </div>
          <div className="space-y-1">
            <FieldLabel>Model</FieldLabel>
            <ModelSelector
              models={GROQ_STT_MODELS}
              value={effectiveModel}
              onChange={(v) => {
                setModel(v);
                setCustomModelInput("");
              }}
            />
            <CustomModelInput
              value={customModelInput}
              onChange={setCustomModelInput}
              onBlurSave={() => {
                if (customModelInput.trim()) setModel(customModelInput.trim());
              }}
            />
          </div>
        </div>
      )}

      {provider === "custom" && (
        <div className="space-y-3">
          <CustomProviderFields
            endpoint={localCustomEndpoint}
            apiKey={localCustomApiKey}
            model={localCustomModel}
            modelPlaceholder="whisper"
            onEndpointChange={setLocalCustomEndpoint}
            onApiKeyChange={setLocalCustomApiKey}
            onModelChange={setLocalCustomModel}
            onBlurSave={() => {
              setCustomEndpoint(localCustomEndpoint.trim());
              setCustomApiKey(localCustomApiKey.trim());
              setCustomModel(localCustomModel.trim());
            }}
          />
          <OllamaHelper sectionType="transcription" onAutoFill={handleAutoFill} />
        </div>
      )}
    </div>
  );
}

function IntelligenceSection() {
  const provider = useSettingsStore((s) => s.intelligenceProvider);
  const model = useSettingsStore((s) => s.intelligenceModel);
  const openaiApiKey = useSettingsStore((s) => s.openaiApiKey);
  const groqApiKey = useSettingsStore((s) => s.groqApiKey);
  const customEndpoint = useSettingsStore((s) => s.customIntelligenceEndpoint);
  const customApiKey = useSettingsStore((s) => s.customIntelligenceApiKey);
  const customModel = useSettingsStore((s) => s.customIntelligenceModel);
  const setProvider = useSettingsStore((s) => s.setIntelligenceProvider);
  const setModel = useSettingsStore((s) => s.setIntelligenceModel);
  const setOpenaiApiKey = useSettingsStore((s) => s.setOpenaiApiKey);
  const setGroqApiKey = useSettingsStore((s) => s.setGroqApiKey);
  const setCustomEndpoint = useSettingsStore((s) => s.setCustomIntelligenceEndpoint);
  const setCustomApiKey = useSettingsStore((s) => s.setCustomIntelligenceApiKey);
  const setCustomModel = useSettingsStore((s) => s.setCustomIntelligenceModel);

  const [localOpenaiKey, setLocalOpenaiKey] = useState(openaiApiKey);
  const [localGroqKey, setLocalGroqKey] = useState(groqApiKey);
  const [localCustomEndpoint, setLocalCustomEndpoint] = useState(customEndpoint);
  const [localCustomApiKey, setLocalCustomApiKey] = useState(customApiKey);
  const [localCustomModel, setLocalCustomModel] = useState(customModel);
  const [customModelInput, setCustomModelInput] = useState(() => {
    const allPresets = [...OPENAI_INTELLIGENCE_MODELS, ...GROQ_INTELLIGENCE_MODELS];
    return allPresets.some((m) => m.value === model) ? "" : model;
  });

  useEffect(() => {
    setLocalOpenaiKey(openaiApiKey);
  }, [openaiApiKey]);
  useEffect(() => {
    setLocalGroqKey(groqApiKey);
  }, [groqApiKey]);
  useEffect(() => {
    setLocalCustomEndpoint(customEndpoint);
    setLocalCustomApiKey(customApiKey);
    setLocalCustomModel(customModel);
  }, [customEndpoint, customApiKey, customModel]);

  function handleProviderChange(p: Provider) {
    setProvider(p);
    setCustomModelInput("");
    if (p === "openai") setModel("gpt-4o-mini");
    else if (p === "groq") setModel("llama-3.3-70b-versatile");
  }

  function handleAutoFill() {
    const ep = "http://localhost:11434/v1";
    setLocalCustomEndpoint(ep);
    setLocalCustomApiKey("");
    setLocalCustomModel("llama3.2");
    setCustomEndpoint(ep);
    setCustomApiKey("");
    setCustomModel("llama3.2");
  }

  const effectiveModel = customModelInput || model;

  return (
    <div className="space-y-3">
      <p className="text-[12px] text-zinc-400 dark:text-zinc-500">
        Choose the AI model that cleans and transforms your text
      </p>

      <ProviderPills
        value={provider}
        onChange={handleProviderChange}
        layoutId="active-provider-intelligence"
      />

      {provider === "openai" && (
        <div className="space-y-3">
          <div className="space-y-1">
            <FieldLabel>API Key</FieldLabel>
            <ApiKeyField
              id="intelligence-openai-key"
              value={localOpenaiKey}
              storedKey={openaiApiKey}
              placeholder="sk-..."
              helperText="Get key at platform.openai.com"
              helperUrl="https://platform.openai.com/api-keys"
              onChange={setLocalOpenaiKey}
              onBlurSave={() => setOpenaiApiKey(localOpenaiKey.trim())}
            />
          </div>
          <div className="space-y-1">
            <FieldLabel>Model</FieldLabel>
            <ModelSelector
              models={OPENAI_INTELLIGENCE_MODELS}
              value={effectiveModel}
              onChange={(v) => {
                setModel(v);
                setCustomModelInput("");
              }}
            />
            <CustomModelInput
              value={customModelInput}
              onChange={setCustomModelInput}
              onBlurSave={() => {
                if (customModelInput.trim()) setModel(customModelInput.trim());
              }}
            />
          </div>
        </div>
      )}

      {provider === "groq" && (
        <div className="space-y-3">
          <div className="space-y-1">
            <FieldLabel>API Key</FieldLabel>
            <ApiKeyField
              id="intelligence-groq-key"
              value={localGroqKey}
              storedKey={groqApiKey}
              placeholder="gsk_..."
              helperText="Free API key at console.groq.com"
              helperUrl="https://console.groq.com"
              onChange={setLocalGroqKey}
              onBlurSave={() => setGroqApiKey(localGroqKey.trim())}
            />
          </div>
          <div className="space-y-1">
            <FieldLabel>Model</FieldLabel>
            <ModelSelector
              models={GROQ_INTELLIGENCE_MODELS}
              value={effectiveModel}
              onChange={(v) => {
                setModel(v);
                setCustomModelInput("");
              }}
            />
            <CustomModelInput
              value={customModelInput}
              onChange={setCustomModelInput}
              onBlurSave={() => {
                if (customModelInput.trim()) setModel(customModelInput.trim());
              }}
            />
          </div>
        </div>
      )}

      {provider === "custom" && (
        <div className="space-y-3">
          <CustomProviderFields
            endpoint={localCustomEndpoint}
            apiKey={localCustomApiKey}
            model={localCustomModel}
            modelPlaceholder="llama3.2"
            onEndpointChange={setLocalCustomEndpoint}
            onApiKeyChange={setLocalCustomApiKey}
            onModelChange={setLocalCustomModel}
            onBlurSave={() => {
              setCustomEndpoint(localCustomEndpoint.trim());
              setCustomApiKey(localCustomApiKey.trim());
              setCustomModel(localCustomModel.trim());
            }}
          />
          <OllamaHelper sectionType="intelligence" onAutoFill={handleAutoFill} />
        </div>
      )}
    </div>
  );
}

// ─── Responsive breakpoint hook ───

function useBreakpoint() {
  const [width, setWidth] = useState(
    globalThis.window === undefined ? 1024 : globalThis.window.innerWidth
  );
  useEffect(() => {
    function update() {
      setWidth(globalThis.window.innerWidth);
    }
    globalThis.window.addEventListener("resize", update);
    return () => globalThis.window.removeEventListener("resize", update);
  }, []);
  return { isMobile: width < 480, isTablet: width >= 480 && width < 768 };
}

// ─── Section icon map (mobile tab bar) ───

const SECTION_ICONS: Record<SettingsSection, React.ReactNode> = {
  account: <User size={17} />,
  preferences: <SlidersHorizontal size={17} />,
  transcription: <Mic size={17} />,
  intelligence: <Sparkles size={17} />,
  actions: <Zap size={17} />,
  data: <HardDrive size={17} />,
  system: <Monitor size={17} />,
};

// ─── Main modal component ───

interface SettingsModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

export function SettingsModal({ open, onClose }: SettingsModalProps) {
  const initialSection = useSettingsModalStore((s) => s.section);
  const [section, setSection] = useState<SettingsSection>(initialSection);
  const { isMobile, isTablet } = useBreakpoint();

  useEffect(() => {
    if (open) setSection(initialSection);
  }, [open, initialSection]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const allSectionItems = SECTIONS.flatMap((g) => g.items);

  // Derive modal size class
  let modalSizeClass = "w-[min(860px,90vw)] h-[min(580px,90vh)] rounded-xl flex-row";
  if (isMobile) modalSizeClass = "w-screen h-screen rounded-none flex-col";
  else if (isTablet) modalSizeClass = "w-[95vw] h-[90vh] rounded-xl flex-row";

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          {/* Backdrop — shown only on tablet/desktop */}
          {!isMobile && (
            <motion.button
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              type="button"
              className="absolute inset-0 bg-black/50 cursor-default"
              onClick={onClose}
              aria-label="Close settings"
              tabIndex={-1}
            />
          )}

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: "spring", stiffness: 300, damping: 30 }}
            className={cn(
              "relative bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shadow-2xl flex overflow-hidden",
              modalSizeClass
            )}
          >
            {/* Mobile: horizontal icon tab bar */}
            {isMobile && (
              <div className="flex overflow-x-auto gap-1 px-2 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-100/80 dark:bg-zinc-950 shrink-0">
                {allSectionItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
                    className={cn(
                      "flex flex-col items-center justify-center gap-1 px-4 py-2 rounded-lg transition-colors shrink-0",
                      section === item.id
                        ? "bg-indigo-600 text-white"
                        : "text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800"
                    )}
                    aria-label={item.label}
                  >
                    {SECTION_ICONS[item.id]}
                  </button>
                ))}
              </div>
            )}

            {/* Desktop / Tablet: left sidebar */}
            {isMobile ? null : (
              <div
                className={cn(
                  "shrink-0 border-r border-zinc-200 dark:border-zinc-800 bg-zinc-100/80 dark:bg-zinc-950 flex flex-col",
                  isTablet ? "w-[160px] py-3" : "w-[180px] py-4"
                )}
              >
                {/* "SETTINGS" header label */}
                <p className="px-4 pb-3 text-[10px] font-semibold uppercase tracking-[0.15em] text-zinc-400 dark:text-zinc-600">
                  Settings
                </p>

                {SECTIONS.map((group) => (
                  <div key={group.group} className="mb-4">
                    <p
                      className={cn(
                        "mb-1 font-semibold uppercase tracking-[0.12em] text-zinc-400/70 dark:text-zinc-600",
                        isTablet ? "px-3 text-[9px]" : "px-4 text-[9px]"
                      )}
                    >
                      {group.group}
                    </p>
                    <div className="space-y-0.5">
                      {group.items.map((item) => (
                        <div key={item.id} className="px-2">
                          <button
                            type="button"
                            onClick={() => setSection(item.id)}
                            className={cn(
                              "w-full text-left px-[10px] py-[6px] text-[13px] font-medium rounded-md transition-all duration-150 flex items-center gap-2",
                              section === item.id
                                ? "bg-indigo-600 text-white shadow-[0_0_8px_rgba(99,102,241,0.4)]"
                                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
                            )}
                          >
                            <span className="shrink-0 opacity-80">{SECTION_ICONS[item.id]}</span>
                            {item.label}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Right content */}
            <div className="flex-1 flex flex-col min-w-0">
              {/* Title bar — 40px */}
              <div
                className={cn(
                  "h-10 flex items-center justify-between shrink-0 border-b border-zinc-200 dark:border-zinc-800",
                  isMobile ? "px-4" : "px-5"
                )}
              >
                <span className="text-[13px] font-semibold text-zinc-700 dark:text-zinc-300 capitalize">
                  {section}
                </span>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-md p-1 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                  aria-label="Close settings"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Scrollable content — thin custom scrollbar */}
              <div
                className={cn(
                  "flex-1 overflow-y-auto relative",
                  "[&::-webkit-scrollbar]:w-[2px]",
                  "[&::-webkit-scrollbar-track]:bg-transparent",
                  "[&::-webkit-scrollbar-thumb]:bg-zinc-300 dark:[&::-webkit-scrollbar-thumb]:bg-zinc-700",
                  "[&::-webkit-scrollbar-thumb]:rounded-full",
                  isMobile ? "px-4 py-4" : "px-6 py-5"
                )}
              >
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.div
                    key={section}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.12, ease: "easeInOut" }}
                  >
                    {section === "account" && <AccountSection />}
                    {section === "preferences" && <PreferencesSection />}
                    {section === "transcription" && <TranscriptionSection />}
                    {section === "intelligence" && <IntelligenceSection />}
                    {section === "actions" && <ActionsSection />}
                    {section === "data" && <DataSection />}
                    {section === "system" && <SystemSection />}
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
