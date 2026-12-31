import type { Settings } from "../stores/settingsStore";
import { DEFAULT_CLEANUP_PROMPT, PREVIOUS_CLEANUP_PROMPT } from "./constants";
import { DEFAULT_INTELLIGENCE_MODELS } from "./fallbackModels";

type Saved = Record<string, unknown>;

export function isRecord(value: unknown): value is Saved {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Models Swor offered for Groq that Groq has shut down, with the ones Groq recommends instead. */
const RETIRED_GROQ_MODELS = new Map<unknown, string>([
  ["llama-3.3-70b-versatile", DEFAULT_INTELLIGENCE_MODELS.groq],
  ["llama-3.1-8b-instant", "openai/gpt-oss-20b"],
  ["mixtral-8x7b-32768", DEFAULT_INTELLIGENCE_MODELS.groq],
]);

/**
 * There was one model per feature. It belonged to the hosted provider that was selected. Next to
 * On-device or Custom it was a leftover whose provider is unknown, so it isn't carried over.
 */
function migrateModel(
  provider: unknown,
  model: unknown,
  current: Settings["transcriptionModels"]
): Saved {
  const isHosted = provider === "openai" || provider === "groq";
  return isHosted && model !== undefined ? { ...current, [provider]: model } : current;
}

/** Requests used to get "/v1" whether the endpoint had it or not. Now the endpoint is exact. */
function addVersion(endpoint: unknown): unknown {
  if (typeof endpoint !== "string") return endpoint;
  const base = endpoint.trim().replace(/\/+$/, "");
  const hasVersion = /\/v\d[^/]*(\/|$)/i.test(base);
  return base === "" || hasVersion ? endpoint : `${base}/v1`;
}

/** The built-in prompt is saved with the settings. Bring it up to date unless the user edited it. */
function migrateAction(action: unknown): unknown {
  if (!isRecord(action) || action.id !== "text-cleanup") return action;
  const isUnedited =
    typeof action.prompt === "string" && action.prompt.trim() === PREVIOUS_CLEANUP_PROMPT.trim();
  return isUnedited ? { ...action, prompt: DEFAULT_CLEANUP_PROMPT } : action;
}

/**
 * Bring settings saved or exported by any older version to the current shape. Values are moved,
 * not checked, and keys that no longer exist stay: callers take only what they know.
 */
export function migrateSettings(saved: Saved, current: Settings): Saved {
  const migrated: Saved = { ...saved };

  if (!("transcriptionModels" in saved)) {
    migrated.transcriptionModels = migrateModel(
      saved.transcriptionProvider ?? current.transcriptionProvider,
      saved.transcriptionModel,
      current.transcriptionModels
    );
    // Same age as the single model, so this happens once
    if ("customTranscriptionEndpoint" in saved) {
      migrated.customTranscriptionEndpoint = addVersion(saved.customTranscriptionEndpoint);
    }
  }

  if (!("intelligenceModels" in saved)) {
    const provider = saved.intelligenceProvider ?? current.intelligenceProvider;
    const model = saved.intelligenceModel;
    migrated.intelligenceModels = migrateModel(
      provider,
      provider === "groq" ? (RETIRED_GROQ_MODELS.get(model) ?? model) : model,
      current.intelligenceModels
    );
  }

  if (Array.isArray(saved.aiActions)) migrated.aiActions = saved.aiActions.map(migrateAction);

  // The Enter key used to be saved under a name the system doesn't know
  if (typeof saved.dictationShortcut === "string") {
    migrated.dictationShortcut = saved.dictationShortcut.replace(/\bReturn$/, "Enter");
  }
  return migrated;
}
