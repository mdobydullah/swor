import { z } from "zod";
import {
  type ApiTarget,
  describeApiError,
  describeConnectionError,
  describeEmptyReply,
  describeTimeoutError,
  describeUnreadableReply,
  isTemperatureRefused,
} from "../lib/apiError";
import {
  CLEANUP_TIMEOUT_MS,
  DEFAULT_CLEANUP_PROMPT,
  MIN_WORDS_FOR_CLEANUP,
} from "../lib/constants";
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

/** Low, so the text is cleaned up rather than rewritten. */
const TEMPERATURE = 0.3;

/** Models that turned out not to take a temperature, until the app restarts. */
const withoutTemperature = new Set<string>();

/** Clean up dictated text. Rejects with an Error whose message is written for the user. */
export async function cleanText(
  rawText: string,
  tone: Tone,
  language: SavedLanguage,
  { provider, baseUrl, apiKey, model }: ProviderConnection,
  systemPromptOverride?: string
): Promise<string> {
  if (countWords(rawText) < MIN_WORDS_FOR_CLEANUP) {
    return rawText;
  }

  const systemPrompt = fillPrompt(systemPromptOverride ?? DEFAULT_CLEANUP_PROMPT, tone, language);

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
          ...(!withoutTemperature.has(modelKey) && { temperature: TEMPERATURE }),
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
