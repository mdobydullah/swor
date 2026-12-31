import { z } from "zod";
import {
  type ApiTarget,
  describeApiError,
  describeConnectionError,
  describeEmptyReply,
  describeUnreadableReply,
} from "../lib/apiError";
import { DEFAULT_CLEANUP_PROMPT, MIN_WORDS_FOR_CLEANUP } from "../lib/constants";
import { countWords } from "../lib/formatters";
import { httpFetch } from "../lib/http";
import { type SavedLanguage, describeLanguageForPrompt } from "../lib/languages";
import {
  type ProviderConnection,
  type SetupProblem,
  describeSetupProblem,
  resolveProvider,
} from "../lib/providerSetup";
import type { Provider } from "../stores/settingsStore";
import type { ToneMode } from "../types/tone";

const LLMResponseSchema = z.object({
  choices: z.array(
    z.object({
      message: z.object({
        content: z.string().nullish(),
      }),
    })
  ),
});

/** Settings that decide where cleanup requests go. */
interface IntelligenceSettings {
  intelligenceProvider: Provider;
  intelligenceModel: string;
  openaiApiKey: string;
  groqApiKey: string;
  customIntelligenceEndpoint: string;
  customIntelligenceApiKey: string;
  customIntelligenceModel: string;
}

export interface IntelligenceConfig extends ProviderConnection {
  model: string;
}

export type IntelligenceSetup =
  | { ready: true; config: IntelligenceConfig }
  /** `reason` is written for the user. */
  | { ready: false; problem: SetupProblem; reason: string };

/**
 * Whether text can be cleaned up with the provider the user chose, with the reason if not. When it
 * can't, keep the text as it is: there is no other provider to fall back to.
 */
export function resolveIntelligence(settings: IntelligenceSettings): IntelligenceSetup {
  const { intelligenceProvider: provider, intelligenceModel } = settings;
  const apiKey = {
    openai: settings.openaiApiKey,
    groq: settings.groqApiKey,
    custom: settings.customIntelligenceApiKey,
  }[provider];

  const setup = resolveProvider(provider, apiKey, settings.customIntelligenceEndpoint);
  if (!setup.ready) {
    const { problem } = setup;
    return { ready: false, problem, reason: describeSetupProblem(problem, provider, "cleanup") };
  }
  const model =
    provider === "custom"
      ? settings.customIntelligenceModel || intelligenceModel
      : intelligenceModel;
  return { ready: true, config: { ...setup.connection, model } };
}

/** Clean up dictated text. Rejects with an Error whose message is written for the user. */
export async function cleanText(
  rawText: string,
  toneMode: ToneMode,
  language: SavedLanguage,
  { provider, baseUrl, apiKey, model }: IntelligenceConfig,
  systemPromptOverride?: string
): Promise<string> {
  if (countWords(rawText) < MIN_WORDS_FOR_CLEANUP) {
    return rawText;
  }

  const template = systemPromptOverride ?? DEFAULT_CLEANUP_PROMPT;
  // Functions, because "$&" in the name of a custom language would mean something in a string
  const systemPrompt = template
    .replace("{toneMode}", () => toneMode)
    .replace("{language}", () => describeLanguageForPrompt(language));

  const target: ApiTarget = {
    provider,
    model,
    feature: "cleanup",
    secrets: [apiKey, rawText, systemPrompt],
  };

  let response: Response;
  let body: string;
  try {
    response = await httpFetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey && { Authorization: `Bearer ${apiKey}` }),
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: rawText },
        ],
        temperature: 0.3,
      }),
    });
    body = await response.text();
  } catch {
    throw new Error(describeConnectionError(target));
  }

  if (!response.ok) {
    throw new Error(describeApiError(response.status, body, target));
  }

  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    throw new Error(describeUnreadableReply(body, target));
  }
  const parsed = LLMResponseSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error(describeUnreadableReply(body, target));
  }

  const content = parsed.data.choices[0]?.message.content?.trim();
  if (!content) {
    throw new Error(describeEmptyReply(target));
  }

  return content;
}
