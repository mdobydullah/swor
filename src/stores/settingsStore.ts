import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { DEFAULT_CLEANUP_PROMPT } from "../lib/constants";
import { DEFAULT_INTELLIGENCE_MODELS, DEFAULT_TRANSCRIPTION_MODELS } from "../lib/fallbackModels";
import { DEFAULT_LANGUAGES, LEGACY_LANGUAGES, type SavedLanguage } from "../lib/languages";
import { isRecord, migrateSettings } from "../lib/settingsMigration";
import { DEFAULT_SHORTCUT } from "../lib/shortcut";
import type { ShortcutMode } from "../lib/shortcutPress";
import type { Sensitivity } from "../lib/silence";
import { createTauriStorage } from "../lib/tauriStorage";
import { DEFAULT_TONES, DEFAULT_TONE_ID, LEGACY_TONE_ID } from "../lib/tones";
import { isInTauri } from "../services/sttService";
import type { AIAction } from "../types/aiAction";
import type { Replacement } from "../types/dictionary";
import type { Microphone } from "../types/microphone";
import type { Tone } from "../types/tone";

/** Providers with a fixed address. Each keeps its own model choice. */
export type HostedProvider = "openai" | "groq";

export type Provider = HostedProvider | "custom";

/** Transcription can also run on this device; the LLM ("intelligence") provider cannot. */
export type TranscriptionProvider = Provider | "local";

/** Seconds without sound that end a shortcut recording. 0 is never. */
export type SilenceStop = 0 | 2 | 3 | 5 | 10;

/** What happens to the text of a shortcut recording. "copy" never presses any keys. */
export type AfterDictation = "paste" | "copy";

/** Goes after pasted text, so the next dictation doesn't stick to it. */
export type TextEnding = "none" | "space" | "newline";

/** How many transcripts History keeps. */
export type HistoryLimit = 100 | 1000 | "all";

const DEFAULT_AI_ACTIONS: AIAction[] = [
  {
    id: "text-cleanup",
    title: "Text Cleanup",
    description: "AI removes filler words, fixes errors and applies tone",
    prompt: DEFAULT_CLEANUP_PROMPT,
    enabled: true,
    isBuiltIn: true,
  },
];

/** The default before On-device. Still the default where that can't run. */
const LEGACY_TRANSCRIPTION_PROVIDER: TranscriptionProvider = "groq";

export interface Settings {
  defaultLanguage: string;
  /** The languages the user dictates in, in their order. Never empty. */
  languages: SavedLanguage[];
  /** The id of a tone, which may be off or deleted. Use it through `getToneInUse`. */
  defaultToneMode: string;
  /** The writing styles to choose from, in the user's order. All of them may be off. */
  tones: Tone[];
  theme: "dark" | "light" | "system";
  groqApiKey: string;
  openaiApiKey: string;

  transcriptionProvider: TranscriptionProvider;
  transcriptionModels: Record<HostedProvider, string>;
  intelligenceProvider: Provider;
  intelligenceModels: Record<HostedProvider, string>;
  aiActions: AIAction[];
  /** Words and names to spell like this, newest first. */
  dictionaryTerms: string[];
  dictionaryReplacements: Replacement[];

  customTranscriptionEndpoint: string;
  customTranscriptionApiKey: string;
  customTranscriptionModel: string;
  customIntelligenceEndpoint: string;
  customIntelligenceApiKey: string;
  customIntelligenceModel: string;

  /** Null for the system default. Kept while it isn't connected. */
  microphone: Microphone | null;
  /** What counts as silence. Only the recorder needs it. */
  sensitivity: Sensitivity;
  dictationShortcut: string;
  shortcutMode: ShortcutMode;
  /** Throws the running shortcut recording away. Empty for none. */
  cancelShortcut: string;
  silenceStop: SilenceStop;
  afterDictation: AfterDictation;
  /** Paste at each pause instead of once at the end. */
  pasteWhileSpeaking: boolean;
  /** Run AI actions on each piece of `pasteWhileSpeaking`. When off, none run then. */
  actionsPerPiece: boolean;
  textEnding: TextEnding;
  /** Whether shortcut recordings make a sound when they start and end. */
  recordingSounds: boolean;
  /**
   * Whether the user was told why pasting needs macOS's permission. Replaces
   * `hasSeenAccessibilityModal`, which older versions set without showing anything.
   */
  accessibilityExplained: boolean;
  /** Whether the user was told that Swor keeps running when the window is closed. */
  closeExplained: boolean;
  autoSaveHistory: boolean;
  /** Use `trimHistory` before lowering it. */
  historyLimit: HistoryLimit;
  alwaysShowFloatWidget: boolean;
  floatWidgetBg: string;
  floatWidgetOpacity: number;
  floatWidgetTextColor: string;
  /** The user's choice. Whether macOS follows it is up to `loginItemService`, which also sets it. */
  launchAtLogin: boolean;
  /** Whether the choice was passed on to macOS. From then on, macOS's own switch wins. */
  loginItemSynced: boolean;
  keepInClipboard: boolean;
  /** Whether Swor asks GitHub for a newer version when it starts. `updateService` acts on it. */
  autoUpdate: boolean;
}

interface SettingsStore extends Settings {
  setDefaultLanguage: (lang: string) => void;
  setLanguages: (languages: SavedLanguage[]) => void;
  setDefaultToneMode: (id: string) => void;
  setTones: (tones: Tone[]) => void;
  setTheme: (theme: "dark" | "light" | "system") => void;
  setGroqApiKey: (key: string) => void;
  setOpenaiApiKey: (key: string) => void;
  setTranscriptionProvider: (provider: TranscriptionProvider) => void;
  setTranscriptionModel: (provider: HostedProvider, model: string) => void;
  setIntelligenceProvider: (provider: Provider) => void;
  setIntelligenceModel: (provider: HostedProvider, model: string) => void;
  setAiActions: (actions: AIAction[]) => void;
  setDictionaryTerms: (terms: string[]) => void;
  setDictionaryReplacements: (replacements: Replacement[]) => void;
  setCustomTranscriptionEndpoint: (v: string) => void;
  setCustomTranscriptionApiKey: (v: string) => void;
  setCustomTranscriptionModel: (v: string) => void;
  setCustomIntelligenceEndpoint: (v: string) => void;
  setCustomIntelligenceApiKey: (v: string) => void;
  setCustomIntelligenceModel: (v: string) => void;
  setMicrophone: (microphone: Microphone | null) => void;
  setSensitivity: (sensitivity: Sensitivity) => void;
  setDictationShortcut: (shortcut: string) => void;
  setShortcutMode: (mode: ShortcutMode) => void;
  setCancelShortcut: (shortcut: string) => void;
  setSilenceStop: (seconds: SilenceStop) => void;
  setAfterDictation: (value: AfterDictation) => void;
  setPasteWhileSpeaking: (enabled: boolean) => void;
  setActionsPerPiece: (enabled: boolean) => void;
  setTextEnding: (ending: TextEnding) => void;
  setRecordingSounds: (enabled: boolean) => void;
  setAccessibilityExplained: (explained: boolean) => void;
  setCloseExplained: (explained: boolean) => void;
  setAutoSaveHistory: (enabled: boolean) => void;
  setHistoryLimit: (limit: HistoryLimit) => void;
  setAlwaysShowFloatWidget: (enabled: boolean) => void;
  setFloatWidgetBg: (bg: string) => void;
  setFloatWidgetOpacity: (v: number) => void;
  setFloatWidgetTextColor: (v: string) => void;
  setKeepInClipboard: (enabled: boolean) => void;
  setAutoUpdate: (enabled: boolean) => void;
}

/**
 * Settings saved before a field existed mean its old default, not the new one. Only settings that
 * still exist are taken over, so the next save leaves removed ones behind.
 */
function mergeSaved(persisted: unknown, current: SettingsStore): SettingsStore {
  if (!isRecord(persisted)) return current;
  const base: SettingsStore = {
    ...current,
    transcriptionProvider: LEGACY_TRANSCRIPTION_PROVIDER,
    languages: LEGACY_LANGUAGES,
    defaultToneMode: LEGACY_TONE_ID,
    launchAtLogin: false,
  };
  const { transcriptionProvider, ...saved } = migrateSettings(persisted, base);
  const known = Object.entries(saved).filter(
    ([key]) => key in current && typeof current[key as keyof SettingsStore] !== "function"
  );
  const merged: SettingsStore = { ...base, ...(Object.fromEntries(known) as Partial<Settings>) };
  return isTranscriptionProvider(transcriptionProvider)
    ? { ...merged, transcriptionProvider }
    : merged;
}

function isTranscriptionProvider(value: unknown): value is TranscriptionProvider {
  return value === "local" || value === "openai" || value === "groq" || value === "custom";
}

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({
      defaultLanguage: "auto",
      languages: DEFAULT_LANGUAGES,
      defaultToneMode: DEFAULT_TONE_ID,
      tones: DEFAULT_TONES,
      theme: "system",
      groqApiKey: "",
      openaiApiKey: "",

      // The browser build has its own storage, so its choice never reaches the desktop app
      transcriptionProvider: isInTauri() ? "local" : LEGACY_TRANSCRIPTION_PROVIDER,
      transcriptionModels: DEFAULT_TRANSCRIPTION_MODELS,
      intelligenceProvider: "groq",
      intelligenceModels: DEFAULT_INTELLIGENCE_MODELS,
      aiActions: DEFAULT_AI_ACTIONS,
      dictionaryTerms: [],
      dictionaryReplacements: [],

      customTranscriptionEndpoint: "",
      customTranscriptionApiKey: "",
      customTranscriptionModel: "",
      customIntelligenceEndpoint: "",
      customIntelligenceApiKey: "",
      customIntelligenceModel: "",

      microphone: null,
      sensitivity: "medium",
      dictationShortcut: DEFAULT_SHORTCUT,
      shortcutMode: "toggle",
      cancelShortcut: "",
      silenceStop: 3,
      afterDictation: "paste",
      pasteWhileSpeaking: false,
      actionsPerPiece: false,
      textEnding: "none",
      recordingSounds: false,
      accessibilityExplained: false,
      closeExplained: false,
      autoSaveHistory: true,
      historyLimit: 100,
      alwaysShowFloatWidget: false,
      floatWidgetBg: "",
      floatWidgetOpacity: 92,
      floatWidgetTextColor: "",
      launchAtLogin: true,
      loginItemSynced: false,
      keepInClipboard: true,
      autoUpdate: true,

      setDefaultLanguage: (lang) => set({ defaultLanguage: lang }),
      setLanguages: (languages) => set({ languages }),
      setDefaultToneMode: (id) => set({ defaultToneMode: id }),
      setTones: (tones) => set({ tones }),
      setTheme: (theme) => set({ theme }),
      setGroqApiKey: (key) => set({ groqApiKey: key }),
      setOpenaiApiKey: (key) => set({ openaiApiKey: key }),
      setTranscriptionProvider: (provider) => set({ transcriptionProvider: provider }),
      setTranscriptionModel: (provider, model) =>
        set((s) => ({ transcriptionModels: { ...s.transcriptionModels, [provider]: model } })),
      setIntelligenceProvider: (provider) => set({ intelligenceProvider: provider }),
      setIntelligenceModel: (provider, model) =>
        set((s) => ({ intelligenceModels: { ...s.intelligenceModels, [provider]: model } })),
      setAiActions: (actions) => set({ aiActions: actions }),
      setDictionaryTerms: (terms) => set({ dictionaryTerms: terms }),
      setDictionaryReplacements: (replacements) => set({ dictionaryReplacements: replacements }),
      setCustomTranscriptionEndpoint: (v) => set({ customTranscriptionEndpoint: v }),
      setCustomTranscriptionApiKey: (v) => set({ customTranscriptionApiKey: v }),
      setCustomTranscriptionModel: (v) => set({ customTranscriptionModel: v }),
      setCustomIntelligenceEndpoint: (v) => set({ customIntelligenceEndpoint: v }),
      setCustomIntelligenceApiKey: (v) => set({ customIntelligenceApiKey: v }),
      setCustomIntelligenceModel: (v) => set({ customIntelligenceModel: v }),
      setMicrophone: (microphone) => set({ microphone }),
      setSensitivity: (sensitivity) => set({ sensitivity }),
      setDictationShortcut: (shortcut) => set({ dictationShortcut: shortcut }),
      setShortcutMode: (mode) => set({ shortcutMode: mode }),
      setCancelShortcut: (shortcut) => set({ cancelShortcut: shortcut }),
      setSilenceStop: (seconds) => set({ silenceStop: seconds }),
      setAfterDictation: (value) => set({ afterDictation: value }),
      setPasteWhileSpeaking: (enabled) => set({ pasteWhileSpeaking: enabled }),
      setActionsPerPiece: (enabled) => set({ actionsPerPiece: enabled }),
      setTextEnding: (ending) => set({ textEnding: ending }),
      setRecordingSounds: (enabled) => set({ recordingSounds: enabled }),
      setAccessibilityExplained: (explained) => set({ accessibilityExplained: explained }),
      setCloseExplained: (explained) => set({ closeExplained: explained }),
      setAutoSaveHistory: (enabled) => set({ autoSaveHistory: enabled }),
      setHistoryLimit: (limit) => set({ historyLimit: limit }),
      setAlwaysShowFloatWidget: (enabled) => set({ alwaysShowFloatWidget: enabled }),
      setFloatWidgetBg: (bg) => set({ floatWidgetBg: bg }),
      setFloatWidgetOpacity: (v) => set({ floatWidgetOpacity: v }),
      setFloatWidgetTextColor: (v) => set({ floatWidgetTextColor: v }),
      setKeepInClipboard: (enabled) => set({ keepInClipboard: enabled }),
      setAutoUpdate: (enabled) => set({ autoUpdate: enabled }),
    }),
    {
      name: "settings",
      storage: createJSONStorage(() => createTauriStorage("settings.json")),
      merge: mergeSaved,
    }
  )
);
