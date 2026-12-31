import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { DEFAULT_CLEANUP_PROMPT } from "../lib/constants";
import { DEFAULT_INTELLIGENCE_MODELS, DEFAULT_TRANSCRIPTION_MODELS } from "../lib/fallbackModels";
import { DEFAULT_LANGUAGES, LEGACY_LANGUAGES, type SavedLanguage } from "../lib/languages";
import { isRecord, migrateSettings } from "../lib/settingsMigration";
import { DEFAULT_SHORTCUT } from "../lib/shortcut";
import { createTauriStorage } from "../lib/tauriStorage";
import { DEFAULT_TONES, DEFAULT_TONE_ID, LEGACY_TONE_ID } from "../lib/tones";
import { isInTauri } from "../services/sttService";
import type { AIAction } from "../types/aiAction";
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

  customTranscriptionEndpoint: string;
  customTranscriptionApiKey: string;
  customTranscriptionModel: string;
  customIntelligenceEndpoint: string;
  customIntelligenceApiKey: string;
  customIntelligenceModel: string;

  /** Null for the system default. Kept while it isn't connected. */
  microphone: Microphone | null;
  dictationShortcut: string;
  silenceStop: SilenceStop;
  afterDictation: AfterDictation;
  textEnding: TextEnding;
  /**
   * Whether the user was told why pasting needs macOS's permission. Replaces
   * `hasSeenAccessibilityModal`, which older versions set without showing anything.
   */
  accessibilityExplained: boolean;
  autoSaveHistory: boolean;
  /** Use `trimHistory` before lowering it. */
  historyLimit: HistoryLimit;
  alwaysShowFloatWidget: boolean;
  floatWidgetBg: string;
  floatWidgetOpacity: number;
  floatWidgetTextColor: string;
  launchAtLogin: boolean;
  runInBackground: boolean;
  keepInClipboard: boolean;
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
  setCustomTranscriptionEndpoint: (v: string) => void;
  setCustomTranscriptionApiKey: (v: string) => void;
  setCustomTranscriptionModel: (v: string) => void;
  setCustomIntelligenceEndpoint: (v: string) => void;
  setCustomIntelligenceApiKey: (v: string) => void;
  setCustomIntelligenceModel: (v: string) => void;
  setMicrophone: (microphone: Microphone | null) => void;
  setDictationShortcut: (shortcut: string) => void;
  setSilenceStop: (seconds: SilenceStop) => void;
  setAfterDictation: (value: AfterDictation) => void;
  setTextEnding: (ending: TextEnding) => void;
  setAccessibilityExplained: (explained: boolean) => void;
  setAutoSaveHistory: (enabled: boolean) => void;
  setHistoryLimit: (limit: HistoryLimit) => void;
  setAlwaysShowFloatWidget: (enabled: boolean) => void;
  setFloatWidgetBg: (bg: string) => void;
  setFloatWidgetOpacity: (v: number) => void;
  setFloatWidgetTextColor: (v: string) => void;
  setLaunchAtLogin: (enabled: boolean) => void;
  setRunInBackground: (enabled: boolean) => void;
  setKeepInClipboard: (enabled: boolean) => void;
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
      theme: "dark",
      groqApiKey: "",
      openaiApiKey: "",

      // The browser build has its own storage, so its choice never reaches the desktop app
      transcriptionProvider: isInTauri() ? "local" : LEGACY_TRANSCRIPTION_PROVIDER,
      transcriptionModels: DEFAULT_TRANSCRIPTION_MODELS,
      intelligenceProvider: "groq",
      intelligenceModels: DEFAULT_INTELLIGENCE_MODELS,
      aiActions: DEFAULT_AI_ACTIONS,

      customTranscriptionEndpoint: "",
      customTranscriptionApiKey: "",
      customTranscriptionModel: "",
      customIntelligenceEndpoint: "",
      customIntelligenceApiKey: "",
      customIntelligenceModel: "",

      microphone: null,
      dictationShortcut: DEFAULT_SHORTCUT,
      silenceStop: 3,
      afterDictation: "paste",
      textEnding: "none",
      accessibilityExplained: false,
      autoSaveHistory: true,
      historyLimit: 100,
      alwaysShowFloatWidget: false,
      floatWidgetBg: "",
      floatWidgetOpacity: 92,
      floatWidgetTextColor: "",
      launchAtLogin: false,
      runInBackground: false,
      keepInClipboard: true,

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
      setCustomTranscriptionEndpoint: (v) => set({ customTranscriptionEndpoint: v }),
      setCustomTranscriptionApiKey: (v) => set({ customTranscriptionApiKey: v }),
      setCustomTranscriptionModel: (v) => set({ customTranscriptionModel: v }),
      setCustomIntelligenceEndpoint: (v) => set({ customIntelligenceEndpoint: v }),
      setCustomIntelligenceApiKey: (v) => set({ customIntelligenceApiKey: v }),
      setCustomIntelligenceModel: (v) => set({ customIntelligenceModel: v }),
      setMicrophone: (microphone) => set({ microphone }),
      setDictationShortcut: (shortcut) => set({ dictationShortcut: shortcut }),
      setSilenceStop: (seconds) => set({ silenceStop: seconds }),
      setAfterDictation: (value) => set({ afterDictation: value }),
      setTextEnding: (ending) => set({ textEnding: ending }),
      setAccessibilityExplained: (explained) => set({ accessibilityExplained: explained }),
      setAutoSaveHistory: (enabled) => set({ autoSaveHistory: enabled }),
      setHistoryLimit: (limit) => set({ historyLimit: limit }),
      setAlwaysShowFloatWidget: (enabled) => set({ alwaysShowFloatWidget: enabled }),
      setFloatWidgetBg: (bg) => set({ floatWidgetBg: bg }),
      setFloatWidgetOpacity: (v) => set({ floatWidgetOpacity: v }),
      setFloatWidgetTextColor: (v) => set({ floatWidgetTextColor: v }),
      setLaunchAtLogin: (enabled) => set({ launchAtLogin: enabled }),
      setRunInBackground: (enabled) => set({ runInBackground: enabled }),
      setKeepInClipboard: (enabled) => set({ keepInClipboard: enabled }),
    }),
    {
      name: "settings",
      storage: createJSONStorage(() => createTauriStorage("settings.json")),
      merge: mergeSaved,
    }
  )
);
