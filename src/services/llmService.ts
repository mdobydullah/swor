import { z } from "zod";
import { getActionModel, getTemperature } from "../lib/aiActions";
import {
  type ApiTarget,
  describeApiError,
  describeConnectionError,
  describeEmptyReply,
  describeTimeoutError,
  describeUnreadableReply,
  isTemperatureRefused,
} from "../lib/apiError";
import { CLEANUP_TIMEOUT_MS, MIN_WORDS_FOR_CLEANUP } from "../lib/constants";
import { type Dictionary, describeDictionaryForPrompt } from "../lib/dictionary";
import { countWords } from "../lib/formatters";
import { RequestTimeoutError, httpPost } from "../lib/http";
import { type SavedLanguage, describeLanguageForPrompt } from "../lib/languages";
import {
  type ProviderConnection,
  type SetupProblem,
  describeSetupProblem,
  resolveProvider,
} from "../lib/providerSetup";
import { describeToneForPrompt } from "../lib/tones";
import type { HostedProvider, Provider } from "../stores/settingsStore";
import type { AIAction } from "../types/aiAction";
import type { Tone } from "../types/tone";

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
  intelligenceModels: Record<HostedProvider, string>;
  openaiApiKey: string;
  groqApiKey: string;
  customIntelligenceEndpoint: string;
  customIntelligenceApiKey: string;
  customIntelligenceModel: string;
}

export type IntelligenceSetup =
  | { ready: true; config: ProviderConnection }
  /** `reason` is written for the user. */
  | { ready: false; problem: SetupProblem; reason: string };

/**
 * Whether text can be cleaned up with the provider the user chose, with the reason if not. When it
 * can't, keep the text as it is: there is no other provider to fall back to.
 */
export function resolveIntelligence(settings: IntelligenceSettings): IntelligenceSetup {
  const { intelligenceProvider: provider } = settings;
  const apiKey = {
    openai: settings.openaiApiKey,
    groq: settings.groqApiKey,
    custom: settings.customIntelligenceApiKey,
  }[provider];

  const model =
    provider === "custom"
      ? settings.customIntelligenceModel
      : settings.intelligenceModels[provider];

  const setup = resolveProvider(provider, apiKey, settings.customIntelligenceEndpoint, model);
  if (!setup.ready) {
    const { problem } = setup;
    return { ready: false, problem, reason: describeSetupProblem(problem, provider, "cleanup") };
  }
  return { ready: true, config: setup.connection };
}

/**
 * Fill in the placeholders of a prompt, every time they occur. In one pass and with a function, so
 * braces or "$&" in what the user wrote are sent as they are.
 */
function fillPrompt(template: string, tone: Tone, language: SavedLanguage): string {
  return template.replace(/\{(toneMode|language)\}/g, (_, placeholder: string) =>
    placeholder === "toneMode" ? describeToneForPrompt(tone) : describeLanguageForPrompt(language)
  );
}

/**
 * OpenAI models that think before they answer unless told not to. Cleanup doesn't need it, it makes
 * dictation wait and these models refuse a temperature while they do it.
 */
const THINKS_BY_DEFAULT = /^gpt-6-luna\b/;

/** Models that turned out not to take a temperature, until the app restarts. */
const withoutTemperature = new Set<string>();

/**
 * Run an action on dictated text. Text too short for the action comes back as it is. The dictionary
 * goes after the prompt, so it works with every prompt and an empty one changes nothing. Rejects with an Error whose message is written for the user.
 */
export async function cleanText(
  rawText: string,
  tone: Tone,
  language: SavedLanguage,
  intelligence: ProviderConnection,
  dictionary: Dictionary,
  action: AIAction
): Promise<string> {
  if (countWords(rawText) < (action.minWords ?? MIN_WORDS_FOR_CLEANUP)) {
    return rawText;
  }

  const { provider, baseUrl, apiKey } = intelligence;
  const model = getActionModel(action, intelligence);

  const systemPrompt =
    fillPrompt(action.prompt, tone, language) + describeDictionaryForPrompt(dictionary, rawText);

  const target: ApiTarget = {
    provider,
    model,
    feature: "cleanup",
    secrets: [apiKey, rawText, systemPrompt],
  };

  const modelKey = JSON.stringify([provider, baseUrl, model]);

  async function send(): Promise<{ response: Response; body: string }> {
    const response = await httpPost(
      `${baseUrl}/chat/completions`,
      {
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
          ...(provider === "openai" &&
            THINKS_BY_DEFAULT.test(model) && { reasoning_effort: "none" }),
          ...(!withoutTemperature.has(modelKey) && { temperature: getTemperature(action) }),
        }),
      },
      CLEANUP_TIMEOUT_MS
    );
    return { response, body: await response.text() };
  }

  let response: Response;
  let body: string;
  try {
    ({ response, body } = await send());
    if (!withoutTemperature.has(modelKey) && isTemperatureRefused(response.status, body)) {
      withoutTemperature.add(modelKey);
      ({ response, body } = await send());
    }
  } catch (err) {
    const describe =
      err instanceof RequestTimeoutError ? describeTimeoutError : describeConnectionError;
    throw new Error(describe(target));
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
