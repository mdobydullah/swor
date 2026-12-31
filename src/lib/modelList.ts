import { z } from "zod";
import type { Provider } from "../stores/settingsStore";
import type { ApiTarget } from "./apiError";

type Feature = ApiTarget["feature"];

export interface ListedModel {
  /** Exactly as the server returned it: this is what requests have to name. */
  id: string;
  /** The features it looks usable for. A guess, so never the only way to a model. */
  features: readonly Feature[];
}

const name = z.string().refine((value) => value.trim() !== "");
const names = z.array(z.string()).optional().catch(undefined);

/** One model in any shape compatible servers use, with the few hints some of them add. */
const entrySchema = z.union([
  name.transform((id) => ({ id, type: undefined, outputs: undefined })),
  z
    .object({
      id: name.optional().catch(undefined),
      // Ollama's own list
      model: name.optional().catch(undefined),
      name: name.optional().catch(undefined),
      // LM Studio, Together
      type: z.string().optional().catch(undefined),
      // OpenRouter
      architecture: z.object({ output_modalities: names }).optional().catch(undefined),
    })
    .transform(({ id, model, name, type, architecture }, ctx) => {
      const found = id ?? model ?? name;
      if (found === undefined) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "no name" });
        return z.NEVER;
      }
      return { id: found, type, outputs: architecture?.output_modalities };
    }),
]);

// Go servers such as Ollama send null for an empty list
const entries = z
  .array(z.unknown())
  .nullable()
  .transform((list) => list ?? []);
const listSchema = z.union([
  z.array(z.unknown()),
  z.object({ data: entries }).transform((body) => body.data),
  z.object({ models: entries }).transform((body) => body.models),
]);

const SPEECH_TO_TEXT =
  /whisper|transcri|speech-to-text|voxtral|parakeet|canary-(?:\d|qwen)|moonshine|sensevoice|wav2vec|(?:^|[^a-z])(?:stt|asr|scribe)(?:[^a-z]|$)/;
/** Speech models that also answer as a chat model. */
const SPEECH_AND_CHAT = /voxtral/;
/** Models that don't answer a chat request with text. */
const NOT_CHAT =
  /embed|rerank|moderation|guard|text-to-speech|dall-e|stable-diffusion|realtime|orpheus|kokoro|(?:^|[^a-z])(?:tts|audio|image|sora|veo|imagen|bge|gte)(?:[^a-z]|$)/;
/** OpenAI offers these on its other endpoints only. Elsewhere the same words mean chat models. */
const OPENAI_NOT_CHAT =
  /^(?:davinci|babbage)-|^gpt-3\.5-turbo-instruct|codex|deep-research|computer-use|^(?:o\d|gpt-[\d.]+)-pro/;

/** What some servers say about a model's kind. Unknown words say nothing. */
const TYPES: Record<string, readonly Feature[]> = {
  llm: ["cleanup"],
  vlm: ["cleanup"],
  chat: ["cleanup"],
  language: ["cleanup"],
  transcribe: ["transcription"],
  transcription: ["transcription"],
  embedding: [],
  embeddings: [],
  rerank: [],
  moderation: [],
  image: [],
  video: [],
};

function guessFeatures(
  { id, type, outputs }: z.infer<typeof entrySchema>,
  provider: Provider
): readonly Feature[] {
  const known = type === undefined ? undefined : TYPES[type.toLowerCase()];
  if (known) return known;
  const text = id.toLowerCase();
  // These need a connection that stays open, whatever they are for
  if (text.includes("realtime") || text.startsWith("gpt-live-")) return [];
  if (SPEECH_AND_CHAT.test(text)) return ["transcription", "cleanup"];
  if (SPEECH_TO_TEXT.test(text)) return ["transcription"];
  if (outputs && outputs.length > 0 && !outputs.includes("text")) return [];
  if (NOT_CHAT.test(text)) return [];
  if (provider === "openai" && OPENAI_NOT_CHAT.test(text)) return [];
  return ["cleanup"];
}

/** Read a server's list of models. Null when the reply isn't one. */
export function parseModelList(json: unknown, provider: Provider): ListedModel[] | null {
  const list = listSchema.safeParse(json);
  if (!list.success) return null;
  const models = new Map<string, ListedModel>();
  for (const entry of list.data) {
    const { data } = entrySchema.safeParse(entry);
    if (data) models.set(data.id, { id: data.id, features: guessFeatures(data, provider) });
  }
  return models.size === 0 && list.data.length > 0 ? null : [...models.values()];
}

/**
 * The listed model that `model` names or undefined. Ollama reads a name without a tag as
 * ":latest" and Gemini lists its models with a prefix it doesn't ask for.
 */
export function findListed(models: readonly ListedModel[], model: string): ListedModel | undefined {
  const spellings = [model, `${model}:latest`, `models/${model}`];
  return spellings.map((id) => models.find((m) => m.id === id)).find((m) => m !== undefined);
}
