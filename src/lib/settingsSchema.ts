import { z } from "zod";
import type { Settings } from "../stores/settingsStore";
import type { AIAction } from "../types/aiAction";
import { MAX_MIN_WORDS } from "./aiActions";
import { sanitizeReplacements, sanitizeTerms } from "./dictionary";
import { AUTO, isValidCode, sanitizeLanguages } from "./languages";
import { isValidCancelShortcut, isValidShortcut } from "./shortcut";
import { sanitizeTones } from "./tones";

/** Settings that only make sense on this computer, so they never leave it. */
const NOT_EXPORTED = [
  "accessibilityExplained",
  "closeExplained",
  "loginItemSynced",
  "microphone",
] as const satisfies readonly (keyof Settings)[];

export type ExportedSettings = Omit<Settings, (typeof NOT_EXPORTED)[number]>;

/** Every setting there is, without the store's functions. A new setting is exported by itself. */
export function getExportedSettings(settings: Settings): ExportedSettings {
  return Object.fromEntries(
    Object.entries(settings).filter(
      ([key, value]) =>
        typeof value !== "function" && !(NOT_EXPORTED as readonly string[]).includes(key)
    )
  ) as ExportedSettings;
}

const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i);
const hostedModels = z.object({
  openai: z.string().trim().min(1),
  groq: z.string().trim().min(1),
});
const hostedOrCustom = ["openai", "groq", "custom"] as const;

const actionModel = z
  .object({
    provider: z.enum(hostedOrCustom),
    endpoint: z.string().optional(),
    name: z.string().trim().min(1),
  })
  .refine(({ provider, endpoint }) => provider !== "custom" || endpoint !== undefined);

const aiAction = z.object({
  id: z.string().min(1),
  title: z.string(),
  description: z.string(),
  prompt: z.string(),
  enabled: z.boolean(),
  isBuiltIn: z.boolean(),
  // An unusable option falls back to its default, so the prompt isn't lost with it
  minWords: z.number().int().min(0).max(MAX_MIN_WORDS).optional().catch(undefined),
  model: actionModel.optional().catch(undefined),
  creativity: z.enum(["precise", "balanced", "creative"]).optional().catch(undefined),
});

function sanitizeActions(value: unknown[]): AIAction[] {
  const actions: AIAction[] = [];
  for (const entry of value) {
    const { data } = aiAction.safeParse(entry);
    if (data && !actions.some((a) => a.id === data.id)) actions.push(data);
  }
  return actions;
}

/** A list from which unusable entries are dropped. Fails when none are left. */
function list<T>(sanitize: (value: unknown[]) => T[]) {
  return z
    .array(z.unknown())
    .transform(sanitize)
    .refine((entries) => entries.length > 0);
}

type Field<K extends keyof ExportedSettings> = {
  /** What the user knows the setting as. */
  label: string;
  schema: z.ZodType<ExportedSettings[K], z.ZodTypeDef, unknown>;
};

/** What each setting in a file may be. A setting without an entry here doesn't compile. */
const FIELDS: { [K in keyof ExportedSettings]: Field<K> } = {
  theme: { label: "Theme", schema: z.enum(["dark", "light", "system"]) },
  defaultLanguage: {
    label: "Default language",
    schema: z.string().refine((code) => code === AUTO || isValidCode(code)),
  },
  languages: { label: "Languages", schema: list(sanitizeLanguages) },
  defaultToneMode: { label: "Default tone", schema: z.string().min(1) },
  tones: { label: "Tones", schema: list(sanitizeTones) },
  aiActions: { label: "Actions", schema: list(sanitizeActions) },
  dictionaryTerms: {
    label: "Dictionary terms",
    schema: z.array(z.unknown()).transform(sanitizeTerms),
  },
  dictionaryReplacements: {
    label: "Dictionary replacements",
    schema: z.array(z.unknown()).transform(sanitizeReplacements),
  },

  openaiApiKey: { label: "OpenAI API key", schema: z.string() },
  groqApiKey: { label: "Groq API key", schema: z.string() },
  transcriptionProvider: {
    label: "Transcription provider",
    schema: z.enum(["local", ...hostedOrCustom]),
  },
  transcriptionModels: { label: "Transcription model", schema: hostedModels },
  customTranscriptionEndpoint: { label: "Transcription endpoint", schema: z.string() },
  customTranscriptionApiKey: { label: "Custom transcription API key", schema: z.string() },
  customTranscriptionModel: { label: "Custom transcription model", schema: z.string() },
  intelligenceProvider: { label: "Intelligence provider", schema: z.enum(hostedOrCustom) },
  intelligenceModels: { label: "Intelligence model", schema: hostedModels },
  customIntelligenceEndpoint: { label: "Intelligence endpoint", schema: z.string() },
  customIntelligenceApiKey: { label: "Custom Intelligence API key", schema: z.string() },
  customIntelligenceModel: { label: "Custom Intelligence model", schema: z.string() },

  dictationShortcut: { label: "Dictation shortcut", schema: z.string().refine(isValidShortcut) },
  shortcutMode: { label: "Shortcut mode", schema: z.enum(["toggle", "hold"]) },
  cancelShortcut: {
    label: "Cancel shortcut",
    schema: z.union([z.literal(""), z.string().refine(isValidCancelShortcut)]),
  },
  silenceStop: {
    label: "Stop after silence",
    schema: z.union([z.literal(0), z.literal(2), z.literal(3), z.literal(5), z.literal(10)]),
  },
  sensitivity: { label: "Sensitivity", schema: z.enum(["auto", "low", "medium", "high"]) },
  recordingSounds: { label: "Sounds", schema: z.boolean() },
  afterDictation: { label: "After dictating", schema: z.enum(["paste", "copy"]) },
  pasteWhileSpeaking: { label: "Paste while you speak", schema: z.boolean() },
  actionsPerPiece: { label: "Run AI actions on each piece", schema: z.boolean() },
  textEnding: { label: "Add after the text", schema: z.enum(["none", "space", "newline"]) },
  alwaysShowFloatWidget: { label: "Always show the floating widget", schema: z.boolean() },
  floatWidgetBg: {
    label: "Widget background",
    schema: z.union([z.enum(["", "transparent"]), hexColor]),
  },
  floatWidgetOpacity: { label: "Widget opacity", schema: z.number().min(0).max(100) },
  floatWidgetTextColor: { label: "Widget text color", schema: z.union([z.literal(""), hexColor]) },
  keepInClipboard: { label: "Keep transcription in clipboard", schema: z.boolean() },
  autoSaveHistory: { label: "Auto-save to history", schema: z.boolean() },
  historyLimit: {
    label: "Keep history",
    schema: z.union([z.literal(100), z.literal(1000), z.literal("all")]),
  },
  launchAtLogin: { label: "Open at login", schema: z.boolean() },
  autoUpdate: { label: "Check for updates", schema: z.boolean() },
};

export interface ParsedSettings {
  settings: Partial<ExportedSettings>;
  /** The settings whose value couldn't be used, by the name the user knows. */
  dropped: string[];
  /** The lists that lost some of their entries. */
  shortened: string[];
}

/** Check settings from a file one by one. Unknown keys are ignored. */
export function parseSettings(raw: Record<string, unknown>): ParsedSettings {
  const settings: Record<string, unknown> = {};
  const dropped: string[] = [];
  const shortened: string[] = [];
  for (const [key, { label, schema }] of Object.entries(FIELDS)) {
    const value = raw[key];
    if (value === undefined) continue;
    const result = schema.safeParse(value);
    if (!result.success) {
      dropped.push(label);
      continue;
    }
    settings[key] = result.data;
    if (Array.isArray(value) && Array.isArray(result.data) && result.data.length < value.length) {
      shortened.push(label);
    }
  }
  return { settings: settings as Partial<ExportedSettings>, dropped, shortened };
}
