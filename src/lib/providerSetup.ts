import type { Provider } from "../stores/settingsStore";
import { type ApiTarget, SETTINGS_PATH } from "./apiError";
import { GROQ_API_URL, OPENAI_API_URL } from "./constants";
import { ENGINE_NAMES } from "./engines";

type Feature = ApiTarget["feature"];

/** Why a provider can't be used yet. */
export type SetupProblem = "missing-key" | "missing-endpoint" | "invalid-endpoint";

declare const checked: unique symbol;
/** An absolute http(s) URL without a trailing slash. Only `resolveProvider` makes one. */
export type BaseUrl = string & { readonly [checked]: true };

/** Where requests for the chosen provider go and the key that belongs there. */
export interface ProviderConnection {
  provider: Provider;
  baseUrl: BaseUrl;
  /** Empty for a custom endpoint that needs none. */
  apiKey: string;
}

export type ProviderSetup =
  | { ready: true; connection: ProviderConnection }
  | { ready: false; problem: SetupProblem };

function isHttpUrl(value: string): boolean {
  // Checked as text too: "http:foo" and "localhost:1234" parse, but don't go where they seem to
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * The only way to get a URL to send speech or text to. An incomplete setup is a problem to
 * report, never a reason to use another provider.
 */
export function resolveProvider(
  provider: Provider,
  apiKey: string,
  customEndpoint: string
): ProviderSetup {
  const key = apiKey.trim();
  if (provider === "custom") {
    const endpoint = customEndpoint.trim();
    if (endpoint === "") return { ready: false, problem: "missing-endpoint" };
    if (!isHttpUrl(endpoint)) return { ready: false, problem: "invalid-endpoint" };
    const baseUrl = endpoint.replace(/\/+$/, "") as BaseUrl;
    return { ready: true, connection: { provider, baseUrl, apiKey: key } };
  }
  if (key === "") return { ready: false, problem: "missing-key" };
  const baseUrl = (provider === "openai" ? OPENAI_API_URL : GROQ_API_URL) as BaseUrl;
  return { ready: true, connection: { provider, baseUrl, apiKey: key } };
}

/** Explain a setup problem anywhere in the app: what is missing and where to add it. */
export function describeSetupProblem(
  problem: SetupProblem,
  provider: Provider,
  feature: Feature
): string {
  const settings = SETTINGS_PATH[feature];
  switch (problem) {
    case "missing-key":
      return `No ${ENGINE_NAMES[provider]} API key. Add one in ${settings}.`;
    case "missing-endpoint":
      return `No ${feature} endpoint set. Add one in ${settings}.`;
    case "invalid-endpoint":
      return `The ${feature} endpoint isn't a full URL starting with http:// or https://. Fix it in ${settings}.`;
  }
}

/** Explain a setup problem beside the field that fixes it. */
export function describeFieldProblem(
  problem: SetupProblem,
  provider: Provider,
  feature: Feature
): string {
  const purpose = feature === "cleanup" ? "clean up text" : "transcribe";
  const fix = {
    "missing-key": `Add a key to ${purpose} with ${ENGINE_NAMES[provider]}.`,
    "missing-endpoint": `Add an endpoint URL to ${purpose}.`,
    "invalid-endpoint": "Enter a full URL starting with http:// or https://.",
  }[problem];
  return feature === "cleanup" ? `${fix} Until then, your text is kept as dictated.` : fix;
}
