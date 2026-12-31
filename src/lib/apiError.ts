import { z } from "zod";
import type { Provider } from "../stores/settingsStore";
import { ENGINE_NAMES } from "./engines";

/** What a failed request was for. Decides the names and the Settings section in the message. */
export interface ApiTarget {
  provider: Provider;
  model: string;
  feature: "cleanup" | "transcription";
  /** Text that must never be repeated to the user, such as the API key or the transcript. */
  secrets?: readonly string[];
}

/** Where the user sets up the provider for each feature. */
export const SETTINGS_PATH: Record<ApiTarget["feature"], string> = {
  cleanup: "Settings → Intelligence",
  transcription: "Settings → Transcription",
};

interface ApiErrorBody {
  /** The human-readable part or null when there is none (empty body, HTML, unknown JSON). */
  message: string | null;
  /** The machine-readable `code` and `type`, space-separated. */
  code: string;
}

const MAX_QUOTE_LENGTH = 160;
/** Longer plain-text bodies are dumps, not messages. */
const MAX_PLAIN_TEXT_LENGTH = 300;

const text = z.string().trim().min(1);
const label = z.union([z.string(), z.number()]).nullish().catch(null);

const errorBodySchema = z.union([
  // OpenAI, Groq, current Ollama
  z
    .object({ error: z.object({ message: text, code: label, type: label }) })
    .transform(({ error }) => ({
      message: error.message,
      code: `${error.code ?? ""} ${error.type ?? ""}`,
    })),
  // LM Studio, older Ollama
  z
    .object({ error: text, code: label })
    .transform((b) => ({
      message: b.error,
      code: `${b.code ?? ""}`,
    })),
  z.object({ message: text, code: label, type: label }).transform((b) => ({
    message: b.message,
    code: `${b.code ?? ""} ${b.type ?? ""}`,
  })),
  // FastAPI servers: a string or a list of validation errors
  z
    .object({ detail: text })
    .transform((b) => ({ message: b.detail, code: "" })),
  z
    .object({ detail: z.array(z.object({ msg: text })).min(1) })
    .transform((b) => ({ message: b.detail[0].msg, code: "" })),
]);

/** Read the error out of a response body, in any shape OpenAI-compatible servers use. */
export function parseApiError(body: string): ApiErrorBody {
  const trimmed = body.trim();
  let json: unknown;
  try {
    json = JSON.parse(trimmed);
  } catch {
    const readable =
      trimmed !== "" && trimmed.length <= MAX_PLAIN_TEXT_LENGTH && !/^[<{[]/.test(trimmed);
    return { message: readable ? trimmed : null, code: "" };
  }
  // Gemini wraps the error object in an array
  const parsed = errorBodySchema.safeParse(Array.isArray(json) ? json[0] : json);
  return parsed.success ? parsed.data : { message: null, code: "" };
}

/** A provider's message made safe to show or null if nothing readable is left. */
function toQuote(message: string, secrets: readonly string[]): string | null {
  let quote = message;
  for (const secret of secrets) {
    if (secret.trim().length >= 4) quote = quote.replaceAll(secret.trim(), "…");
  }
  quote = quote
    // Proxies append the upstream response to their own message
    .replace(/[\s:-]*(?:[[{]\s*["'{[]|<(?:!doctype|html|head|body)\b)[\s\S]*$/i, "")
    .replace(/\bBearer\s+\S+/gi, "…")
    .replace(/\b(?:sk|gsk|pk|rk|xai|hf)[-_][\w*.-]{6,}|\bAIza[\w-]{10,}|\b[a-z0-9]{32,}\b/gi, "…")
    .replace(/\s+/g, " ")
    .trim();
  if (quote.length > MAX_QUOTE_LENGTH) quote = `${quote.slice(0, MAX_QUOTE_LENGTH).trimEnd()}…`;
  quote = quote.replace(/\.$/, "");
  // A lone identifier such as "BadRequestError" explains nothing
  return /\p{L}/u.test(quote) && !/^[\w.]+$/.test(quote) ? quote : null;
}

const PATTERNS = {
  key: /invalid_api_key|(?:incorrect|invalid|missing|expired|no) api[ _-]?key|api[ _-]?key (?:is |was )?(?:not valid|invalid|missing|expired|required|not provided)/i,
  region: /unsupported_country|(?:country|region|territory|location)[\w ,]* not supported/i,
  quota:
    /insufficient_quota|exceeded your current quota|insufficient (?:credits?|balance|funds)|credit balance is too low/i,
  tooLarge:
    /context_length_exceeded|context (?:length|window|size)|maximum context|(?:request|payload|input|prompt|messages?|file|audio)(?: entity)?(?: is| are)? too (?:large|long)|reduce the length/i,
  rateLimit: /rate_limit_exceeded|rate limit/i,
  longLimit: /per (?:day|hour)/i,
  wrongUrl:
    /unknown_url|unknown request url|invalid url|unexpected endpoint|page not found|^\s*not found\.?$/i,
  retired: /model_decommissioned|decommissioned|has been (?:deprecated|retired)/i,
  noModel:
    /model_not_found|model_permission_blocked|\bmodel\b.{0,100}(?:not found|not exist|not available|not loaded)|no models? loaded|(?:not a valid|invalid|unknown) model\b|does not have access to model/i,
  /** A key that may use models but not list them. */
  missingScope: /missing scopes?|insufficient permissions/i,
  genericServerError:
    /^(?:internal server error|bad gateway|service unavailable|gateway time-?out|unknown error)$/i,
};

/**
 * Whether a server refused the request because this model doesn't take a `temperature`. Goes by
 * what the server says, so there is no list of such models to keep.
 */
export function isTemperatureRefused(status: number, body: string): boolean {
  if (status !== 400) return false;
  const message = parseApiError(body).message ?? "";
  return (
    /\btemperature\b/i.test(message) &&
    /unsupported|(?:not|n't)(?: be)? (?:support|allow|permit|accept)|only the default|deprecated|(?:unknown|unrecognized|unexpected) (?:parameter|argument|field)/i.test(
      message
    )
  );
}

/** Whether a server refused a transcription because of the hint in its `prompt`. */
export function isHintRefused(status: number, body: string): boolean {
  return (status === 400 || status === 422) && /\bprompt\b/i.test(body);
}

function names({ provider, model, feature }: ApiTarget) {
  const custom = provider === "custom";
  const shortModel = model.length > 60 ? `${model.slice(0, 60)}…` : model;
  return {
    custom,
    who: custom ? "your custom endpoint" : ENGINE_NAMES[provider],
    /** `who` at the start of a sentence. */
    Who: custom ? "Your custom endpoint" : ENGINE_NAMES[provider],
    model: shortModel ? `model “${shortModel}”` : "selected model",
    settings: SETTINGS_PATH[feature],
  };
}

/** Explain an HTTP error response to the user: what went wrong and, if known, the fix. */
export function describeApiError(status: number, body: string, target: ApiTarget): string {
  const { custom, who, Who, model, settings } = names(target);
  const { message, code } = parseApiError(body);
  const matches = (pattern: RegExp) =>
    pattern.test(code) || (message !== null && pattern.test(message));

  if (status === 401 || (status < 500 && matches(PATTERNS.key))) {
    return custom
      ? `${Who} needs a valid API key. Check it in ${settings}.`
      : `${Who} didn't accept your API key. Check it in ${settings}.`;
  }
  if (matches(PATTERNS.region)) {
    return `${Who} isn't available in your region. Choose another provider in ${settings}.`;
  }
  if (status === 402 || matches(PATTERNS.quota)) {
    return custom
      ? `The quota on ${who} is used up. Check your plan with that service.`
      : `Your ${who} quota is used up. Check the plan and billing in your ${who} account.`;
  }
  // Before the rate limit: a request over the per-minute limit fails however long you wait
  if (status === 413 || matches(PATTERNS.tooLarge)) {
    return target.feature === "cleanup"
      ? `The text is too long for the ${model}. Choose another in ${settings} or record shorter parts.`
      : `The audio is too large for ${who}. Choose another provider in ${settings}.`;
  }
  if (status === 429 || matches(PATTERNS.rateLimit)) {
    return matches(PATTERNS.longLimit)
      ? `${Who}'s usage limit was reached. Try again later or choose another model in ${settings}.`
      : `${Who}'s rate limit was reached. Wait a minute and try again.`;
  }
  if (matches(PATTERNS.retired)) {
    return `The ${model} has been retired. Choose another in ${settings}.`;
  }
  const wrongUrl = matches(PATTERNS.wrongUrl);
  if (matches(PATTERNS.noModel) || (status === 404 && !custom && !wrongUrl)) {
    return `The ${model} isn't available from ${who}. ${custom ? "Check the model" : "Choose another"} in ${settings}.`;
  }
  if (wrongUrl || status === 404 || status === 405) {
    return `${Who} didn't recognise the request. Check the endpoint URL in ${settings}.`;
  }
  if (status === 403) {
    return `${Who} refused the request. Check your API key in ${settings}.`;
  }

  const quote = message === null ? null : toQuote(message, target.secrets ?? []);
  if (status >= 500 || status === 408) {
    if (!custom) return `${Who} is having trouble right now. Try again in a few minutes.`;
    // Self-hosted servers explain themselves here, e.g. too little memory for the model
    if (quote === null || PATTERNS.genericServerError.test(quote)) {
      return `${Who} had a server error (${status}). Check that it's running properly, then try again.`;
    }
  }
  if (quote !== null) return `${Who} replied “${quote}”.`;
  return `${Who} couldn't handle the request (error ${status}). ${custom ? `Check the endpoint URL in ${settings}` : "Try again in a few minutes"}.`;
}

/** Explain why a server didn't list its models. That says little about whether dictation works. */
export function describeModelListError(status: number, body: string, target: ApiTarget): string {
  const { custom, Who, settings } = names(target);
  const { message } = parseApiError(body);
  if (status === 403 && message !== null && PATTERNS.missingScope.test(message)) {
    return "Your API key isn't allowed to list models. It may still work for dictation.";
  }
  if (status === 404 || status === 405 || status === 501) {
    return custom
      ? `${Who} has no model list at this URL. If dictation doesn't work either, check the endpoint URL in ${settings}.`
      : `${Who} didn't return its model list. Try again in a few minutes.`;
  }
  return describeApiError(status, body, target);
}

/** Explain a request that got no response at all: offline, DNS, server not running. */
export function describeConnectionError(target: ApiTarget): string {
  const { custom, who, settings } = names(target);
  return custom
    ? `Couldn't reach ${who}. Check that it's running and that its URL is right in ${settings}.`
    : `Couldn't reach ${who}. Check your internet connection.`;
}

/** Explain a request that was given up because the server took too long. */
export function describeTimeoutError(target: ApiTarget): string {
  const { custom, Who } = names(target);
  return `${Who} didn't respond in time. ${custom ? "Check that it's running properly, then try again" : "Try again in a few minutes"}.`;
}

/** Explain a successful response whose body isn't the expected JSON. */
export function describeUnreadableReply(body: string, target: ApiTarget): string {
  // LM Studio answers 200 with an error body when the path is wrong
  if (parseApiError(body).message !== null && /^\s*[[{]/.test(body)) {
    return describeApiError(200, body, target);
  }
  const { custom, Who, settings } = names(target);
  return custom
    ? `${Who} sent a reply Swor can't read. Check the endpoint URL in ${settings}.`
    : `${Who} sent a reply Swor can't read. Try again in a few minutes.`;
}

/** Explain a successful response with no text in it. */
export function describeEmptyReply(target: ApiTarget): string {
  const { Who, settings } = names(target);
  return `${Who} sent back no text. Try again or change the model in ${settings}.`;
}
