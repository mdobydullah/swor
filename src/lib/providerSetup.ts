import type { Provider } from "../stores/settingsStore";
import { type ApiTarget, SETTINGS_PATH } from "./apiError";
import { GROQ_API_URL, OPENAI_API_URL } from "./constants";
import { ENGINE_NAMES } from "./engines";

type Feature = ApiTarget["feature"];

/** Why a provider can't be used yet. */
export type SetupProblem =
  | "missing-key"
  | "missing-endpoint"
  | "invalid-endpoint"
  /** Transcription only: cleanup works with Ollama. */
  | "ollama-endpoint"
  /** Transcription only: Swor may send audio without encryption to this computer alone. */
  | "remote-http-endpoint"
  | "missing-model";

declare const checked: unique symbol;
/** An absolute http(s) URL without a trailing slash. Only `resolveServer` makes one. */
export type BaseUrl = string & { readonly [checked]: true };

/** Where requests for the chosen provider go and the key that belongs there. */
export interface ProviderServer {
  provider: Provider;
  baseUrl: BaseUrl;
  /** Empty for a custom endpoint that needs none. */
  apiKey: string;
}

/** A server and the model to use there. */
export interface ProviderConnection extends ProviderServer {
  /** Never empty. */
  model: string;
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

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "0.0.0.0"]);

/**
 * True for Ollama's default port on this computer. A guess from the URL alone, so it is narrow on
 * purpose: other ports and hosts may be real speech servers. An Ollama there answers with an
 * error that is shown like any other.
 */
export function isLocalOllama(url: string): boolean {
  if (!isHttpUrl(url)) return false;
  const { hostname, port } = new URL(url);
  return port === "11434" && LOOPBACK_HOSTS.has(hostname);
}

/** True for a plain http:// URL to anything but this computer, going by the app's http scope. */
export function isRemoteHttp(url: string): boolean {
  if (!isHttpUrl(url)) return false;
  const { protocol, hostname } = new URL(url);
  return protocol === "http:" && hostname !== "localhost" && hostname !== "127.0.0.1";
}

type ServerSetup =
  | { ready: true; server: ProviderServer }
  | { ready: false; problem: SetupProblem };

/**
 * The only place a base URL comes from. An incomplete setup is a problem to report, never a reason
 * to use another provider. A custom endpoint is the exact base URL: nothing is added to it or
 * taken away but trailing slashes.
 */
export function resolveServer(
  provider: Provider,
  apiKey: string,
  customEndpoint: string
): ServerSetup {
  const key = apiKey.trim();
  if (provider === "custom") {
    const endpoint = customEndpoint.trim();
    if (endpoint === "") return { ready: false, problem: "missing-endpoint" };
    if (!isHttpUrl(endpoint)) return { ready: false, problem: "invalid-endpoint" };
    const baseUrl = endpoint.replace(/\/+$/, "") as BaseUrl;
    return { ready: true, server: { provider, baseUrl, apiKey: key } };
  }
  if (key === "") return { ready: false, problem: "missing-key" };
  const baseUrl = (provider === "openai" ? OPENAI_API_URL : GROQ_API_URL) as BaseUrl;
  return { ready: true, server: { provider, baseUrl, apiKey: key } };
}

/** The only way to get what is needed to send speech or text: a server and a model. */
export function resolveProvider(
  provider: Provider,
  apiKey: string,
  customEndpoint: string,
  selectedModel: string
): ProviderSetup {
  const setup = resolveServer(provider, apiKey, customEndpoint);
  if (!setup.ready) return setup;
  const model = selectedModel.trim();
  if (model === "") return { ready: false, problem: "missing-model" };
  return { ready: true, connection: { ...setup.server, model } };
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
    case "ollama-endpoint":
      return `Ollama can't transcribe Swor's recordings. Choose another engine in ${settings}.`;
    case "remote-http-endpoint":
      return `Swor only sends audio over http:// to this computer (localhost or 127.0.0.1). Use an https:// endpoint for other servers. Change it in ${settings}.`;
    case "missing-model":
      return `No ${feature} model set. Add one in ${settings}.`;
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
    "ollama-endpoint":
      "Ollama can't transcribe Swor's recordings. Enter another endpoint or choose another engine.",
    "remote-http-endpoint":
      "Swor only sends audio over http:// to this computer (localhost or 127.0.0.1). Use an https:// address for other servers.",
    "missing-model": `Choose a model to ${purpose}.`,
  }[problem];
  return feature === "cleanup" ? `${fix} Until then, your text is kept as dictated.` : fix;
}
