import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { DEFAULT_CLEANUP_PROMPT } from "../lib/constants";
import { DEFAULT_LANGUAGES, LEGACY_LANGUAGES, type SavedLanguage } from "../lib/languages";
import { createTauriStorage } from "../lib/tauriStorage";
import { isInTauri } from "../services/sttService";
import type { AIAction } from "../types/aiAction";
import type { ToneMode } from "../types/tone";

export type Provider = "openai" | "groq" | "custom";

/** Transcription can also run on this device; the LLM ("intelligence") provider cannot. */
export type TranscriptionProvider = Provider | "local";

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

interface SettingsStore {
  defaultLanguage: string;
  /** The languages the user dictates in, in their order. Never empty. */
  languages: SavedLanguage[];
  defaultToneMode: ToneMode;
  sttEngine: "auto" | "device" | "openai";
  theme: "dark" | "light" | "system";
  groqApiKey: string;
  groqModel: string;
  openaiApiKey: string;

  transcriptionProvider: TranscriptionProvider;
  transcriptionModel: string;
  intelligenceProvider: Provider;
  intelligenceModel: string;
  aiActions: AIAction[];

  customTranscriptionEndpoint: string;
  customTranscriptionApiKey: string;
  customTranscriptionModel: string;
  customIntelligenceEndpoint: string;
  customIntelligenceApiKey: string;
  customIntelligenceModel: string;

  dictationShortcut: string;
  /**
   * Whether the user was told why pasting needs macOS's permission. Replaces
   * `hasSeenAccessibilityModal`, which older versions set without showing anything.
   */
  accessibilityExplained: boolean;
  autoSaveHistory: boolean;
  alwaysShowFloatWidget: boolean;
  floatWidgetBg: string;
  floatWidgetOpacity: number;
  floatWidgetTextColor: string;
  launchAtLogin: boolean;
  runInBackground: boolean;
  keepInClipboard: boolean;

  setDefaultLanguage: (lang: string) => void;
  setLanguages: (languages: SavedLanguage[]) => void;
  setDefaultToneMode: (tone: ToneMode) => void;
  setSttEngine: (engine: "auto" | "device" | "openai") => void;
  setTheme: (theme: "dark" | "light" | "system") => void;
  setGroqApiKey: (key: string) => void;
  setGroqModel: (model: string) => void;
  setOpenaiApiKey: (key: string) => void;
  setTranscriptionProvider: (provider: TranscriptionProvider) => void;
  setTranscriptionModel: (model: string) => void;
  setIntelligenceProvider: (provider: Provider) => void;
  setIntelligenceModel: (model: string) => void;
  setAiActions: (actions: AIAction[]) => void;
  setCustomTranscriptionEndpoint: (v: string) => void;
  setCustomTranscriptionApiKey: (v: string) => void;
  setCustomTranscriptionModel: (v: string) => void;
  setCustomIntelligenceEndpoint: (v: string) => void;
  setCustomIntelligenceApiKey: (v: string) => void;
  setCustomIntelligenceModel: (v: string) => void;
  setDictationShortcut: (shortcut: string) => void;
  setAccessibilityExplained: (explained: boolean) => void;
  setAutoSaveHistory: (enabled: boolean) => void;
  setAlwaysShowFloatWidget: (enabled: boolean) => void;
  setFloatWidgetBg: (bg: string) => void;
  setFloatWidgetOpacity: (v: number) => void;
  setFloatWidgetTextColor: (v: string) => void;
  setLaunchAtLogin: (enabled: boolean) => void;
  setRunInBackground: (enabled: boolean) => void;
  setKeepInClipboard: (enabled: boolean) => void;
}

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({
      defaultLanguage: "auto",
      languages: DEFAULT_LANGUAGES,
      defaultToneMode: "casual",
      sttEngine: "auto",
      theme: "dark",
      groqApiKey: "",
      groqModel: "llama-3.3-70b-versatile",
      openaiApiKey: "",

      // The browser build has its own storage, so its choice never reaches the desktop app
      transcriptionProvider: isInTauri() ? "local" : LEGACY_TRANSCRIPTION_PROVIDER,
      transcriptionModel: "whisper-large-v3-turbo",
      intelligenceProvider: "groq",
      intelligenceModel: "llama-3.3-70b-versatile",
      aiActions: DEFAULT_AI_ACTIONS,

      customTranscriptionEndpoint: "",
      customTranscriptionApiKey: "",
      customTranscriptionModel: "",
      customIntelligenceEndpoint: "",
      customIntelligenceApiKey: "",
      customIntelligenceModel: "",

      dictationShortcut: "Alt+D",
      accessibilityExplained: false,
      autoSaveHistory: true,
      alwaysShowFloatWidget: false,
      floatWidgetBg: "",
      floatWidgetOpacity: 92,
      floatWidgetTextColor: "",
      launchAtLogin: false,
      runInBackground: false,
      keepInClipboard: true,

      setDefaultLanguage: (lang) => set({ defaultLanguage: lang }),
      setLanguages: (languages) => set({ languages }),
      setDefaultToneMode: (tone) => set({ defaultToneMode: tone }),
      setSttEngine: (engine) => set({ sttEngine: engine }),
      setTheme: (theme) => set({ theme }),
      setGroqApiKey: (key) => set({ groqApiKey: key }),
      setGroqModel: (model) => set({ groqModel: model }),
      setOpenaiApiKey: (key) => set({ openaiApiKey: key }),
      setTranscriptionProvider: (provider) => set({ transcriptionProvider: provider }),
      setTranscriptionModel: (model) => set({ transcriptionModel: model }),
      setIntelligenceProvider: (provider) => set({ intelligenceProvider: provider }),
      setIntelligenceModel: (model) => set({ intelligenceModel: model }),
      setAiActions: (actions) => set({ aiActions: actions }),
      setCustomTranscriptionEndpoint: (v) => set({ customTranscriptionEndpoint: v }),
      setCustomTranscriptionApiKey: (v) => set({ customTranscriptionApiKey: v }),
      setCustomTranscriptionModel: (v) => set({ customTranscriptionModel: v }),
      setCustomIntelligenceEndpoint: (v) => set({ customIntelligenceEndpoint: v }),
      setCustomIntelligenceApiKey: (v) => set({ customIntelligenceApiKey: v }),
      setCustomIntelligenceModel: (v) => set({ customIntelligenceModel: v }),
      setDictationShortcut: (shortcut) => set({ dictationShortcut: shortcut }),
      setAccessibilityExplained: (explained) => set({ accessibilityExplained: explained }),
      setAutoSaveHistory: (enabled) => set({ autoSaveHistory: enabled }),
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
      // Settings saved before a field existed mean its old default, not the new one
      merge: (persisted, current) => ({
        ...current,
        ...(persisted
          ? { transcriptionProvider: LEGACY_TRANSCRIPTION_PROVIDER, languages: LEGACY_LANGUAGES }
          : {}),
        ...(persisted as Partial<SettingsStore> | undefined),
      }),
    }
  )
);
