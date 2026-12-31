import { type ApiTarget, describeApiError, describeConnectionError } from "../lib/apiError";
import { toDevProxyUrl } from "../lib/http";
import {
  type LocalPack,
  type STTProblem,
  type SavedLanguage,
  describeLanguageProblem,
  getLanguageParam,
} from "../lib/languages";
import {
  type ProviderConnection,
  type SetupProblem,
  describeSetupProblem,
  resolveProvider,
} from "../lib/providerSetup";
import type { TranscriptionProvider } from "../stores/settingsStore";
import { isOllamaEndpoint } from "./audioRecorderService";
import { checkLocalSttReady, listLocalModels, transcribeLocal } from "./localSttService";

/** True when running inside a Tauri webview. */
export function isInTauri(): boolean {
  const w = globalThis.window as unknown as Record<string, unknown> | undefined;
  if (!w) return false;
  return w["__TAURI_INTERNALS__"] !== undefined || w["__TAURI__"] !== undefined;
}

export interface STTConfig {
  provider: "device" | TranscriptionProvider;
  apiKey?: string;
  model?: string;
  endpoint?: string;
  /** A language code or "auto". */
  language: string;
  /** The user's languages: what on-device "auto" chooses from. */
  languages: readonly SavedLanguage[];
  /** True when Ollama was set as custom provider: falls back to device STT. */
  ollamaFallback?: boolean;
}

/** Minimal settings shape needed to build an STTConfig. */
interface STTSettings {
  sttEngine: "auto" | "device" | "openai";
  transcriptionProvider: TranscriptionProvider;
  transcriptionModel: string;
  openaiApiKey: string;
  groqApiKey: string;
  customTranscriptionEndpoint: string;
  customTranscriptionApiKey: string;
  customTranscriptionModel: string;
  languages: readonly SavedLanguage[];
}

/**
 * Build an STTConfig from persisted settings + the current recording language.
 * If the custom endpoint is an Ollama instance, returns a device config with
 * `ollamaFallback: true` (Ollama doesn't expose a /audio/transcriptions API).
 */
export function getSTTConfig(settings: STTSettings, language: string): STTConfig {
  const { languages } = settings;
  if (settings.sttEngine === "device") {
    return { provider: "device", language, languages };
  }

  const { transcriptionProvider } = settings;

  if (transcriptionProvider === "local") {
    return { provider: "local", language, languages };
  }

  if (transcriptionProvider === "openai") {
    return {
      provider: "openai",
      apiKey: settings.openaiApiKey,
      model: settings.transcriptionModel,
      language,
      languages,
    };
  }

  if (transcriptionProvider === "groq") {
    return {
      provider: "groq",
      apiKey: settings.groqApiKey,
      model: settings.transcriptionModel,
      language,
      languages,
    };
  }

  // custom
  const endpoint = settings.customTranscriptionEndpoint;
  if (isOllamaEndpoint(endpoint)) {
    return { provider: "device", language, languages, ollamaFallback: true };
  }

  return {
    provider: "custom",
    apiKey: settings.customTranscriptionApiKey || undefined,
    model: settings.customTranscriptionModel || "whisper",
    endpoint,
    language,
    languages,
  };
}

/** What keeps this config from transcribing, as far as the settings alone can tell. */
export function findSTTProblem(config: STTConfig): SetupProblem | null {
  if (config.provider === "device" || config.provider === "local") return null;
  const setup = resolveProvider(config.provider, config.apiKey ?? "", config.endpoint ?? "");
  return setup.ready ? null : setup.problem;
}

/**
 * What keeps this config from transcribing, as far as it can be known before recording: an
 * incomplete provider first, then a language the engine can't handle. Without `packs` nothing is
 * said about on-device models.
 */
export function describeSTTProblem(
  config: STTConfig,
  packs?: readonly LocalPack[]
): STTProblem | null {
  const problem = findSTTProblem(config);
  if (problem !== null && config.provider !== "device" && config.provider !== "local") {
    return {
      title: "Transcription isn't set up",
      message: describeSetupProblem(problem, config.provider, "transcription"),
      section: "transcription",
    };
  }
  return describeLanguageProblem(config.language, config.provider, config.languages, packs);
}

function getCandidates({ languages }: STTConfig): string[] {
  return languages.map((l) => l.code);
}

function assertNoProblem(problem: STTProblem | null): void {
  if (problem !== null) throw new Error(problem.message);
}

/**
 * Resolve if a background recording with this config can be transcribed, otherwise
 * reject with a user-facing reason. Catches what is knowable before recording; a
 * wrong key or an unreachable server still only shows up when transcribing.
 */
export async function checkBackgroundSTTReady(config: STTConfig): Promise<void> {
  switch (config.provider) {
    case "device":
      throw new Error(
        config.ollamaFallback
          ? "Ollama can't transcribe audio. For quick record, choose another provider in Settings → Transcription."
          : "Quick record can't use browser speech recognition. Choose On-device, OpenAI, Groq or Custom in Settings → Transcription."
      );
    case "local":
      assertNoProblem(describeSTTProblem(config, await listLocalModels()));
      return checkLocalSttReady(config.language, getCandidates(config));
    default:
      assertNoProblem(describeSTTProblem(config));
  }
}

/** HTTP 429. `transcribeChunk` retries once, then reports `reason`. */
class RateLimitError extends Error {
  constructor(readonly reason: string) {
    super("RATE_LIMIT");
  }
}

type SimpleFetch = (url: string, init: RequestInit) => Promise<Response>;

async function getTransportFetch(): Promise<SimpleFetch> {
  if (isInTauri()) {
    try {
      // @tauri-apps/plugin-http bypasses CORS and supports binary FormData
      const mod = await import("@tauri-apps/plugin-http");
      return mod.fetch as SimpleFetch;
    } catch {
      // Fall through to native fetch if the plugin isn't available
    }
  }
  return globalThis.fetch.bind(globalThis) as SimpleFetch;
}

async function doTranscribe(
  chunk: Blob,
  { provider, baseUrl, apiKey }: ProviderConnection,
  model: string,
  language: string
): Promise<string> {
  const target: ApiTarget = { provider, model, feature: "transcription", secrets: [apiKey] };

  // Tauri plugin-http requires a File (not raw Blob) for multipart uploads:
  // convert to bytes first so the Rust layer serializes the body correctly.
  const ext = chunk.type.includes("mp4") ? "audio.mp4" : "audio.webm";
  const bytes = await chunk.arrayBuffer();
  const file = new File([bytes], ext, { type: chunk.type || "audio/webm" });

  const formData = new FormData();
  formData.append("file", file, ext);
  formData.append("model", model);
  const languageParam = getLanguageParam(language);
  if (languageParam) formData.append("language", languageParam);
  formData.append("response_format", "text");

  const headers: Record<string, string> = {};
  if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

  // A custom endpoint may or may not include the /v1
  let url = `${baseUrl.replace(/\/v1$/, "")}/v1/audio/transcriptions`;
  if (!isInTauri() && import.meta.env.DEV) url = toDevProxyUrl(url);

  let response: Response;
  try {
    const fetchFn = await getTransportFetch();
    response = await fetchFn(url, { method: "POST", headers, body: formData });
  } catch {
    throw new Error(describeConnectionError(target));
  }

  if (!response.ok) {
    const reason = describeApiError(response.status, await response.text().catch(() => ""), target);
    if (response.status === 429) throw new RateLimitError(reason);
    throw new Error(reason);
  }

  const text = await response.text();
  return removeWhisperHallucinations(text.trim());
}

// Whisper hallucinates these phrases on short or silent clips, so strip them.
const WHISPER_HALLUCINATIONS = [
  /^thank you\.?$/i,
  /^thanks for watching\.?$/i,
  /^thank you for watching\.?$/i,
  /^thank you for listening\.?$/i,
  /^please subscribe\.?$/i,
  /^like and subscribe\.?$/i,
  /^ধন্যবাদ।?\s*$/,
  /^see you next time\.?\s*$/i,
];

function removeWhisperHallucinations(text: string): string {
  let result = text;
  for (const pattern of WHISPER_HALLUCINATIONS) {
    result = result.replace(pattern, "").trim();
  }
  return result;
}

/**
 * Transcribe a single audio chunk.
 * - Returns "" immediately if provider is "device" (device STT handles its own stream).
 * - Runs in the Rust backend if provider is "local" (no API key, endpoint or rate limit).
 * - Throws without sending anything if the provider is not set up.
 * - Retries once after 2 s on HTTP 429 rate-limit.
 * - Throws a descriptive Error on all other failures.
 */
export async function transcribeChunk(
  chunk: Blob,
  config: STTConfig,
  _chunkIndex: number
): Promise<string> {
  if (config.provider === "device") return "";
  if (config.provider === "local") {
    return transcribeLocal(chunk, config.language, getCandidates(config));
  }

  const setup = resolveProvider(config.provider, config.apiKey ?? "", config.endpoint ?? "");
  if (!setup.ready) {
    throw new Error(describeSetupProblem(setup.problem, config.provider, "transcription"));
  }
  const { connection } = setup;
  const model =
    config.model ??
    (config.provider === "openai" ? "gpt-4o-mini-transcribe" : "whisper-large-v3-turbo");

  try {
    return await doTranscribe(chunk, connection, model, config.language);
  } catch (err) {
    if (err instanceof RateLimitError) {
      // Wait 2 s, then retry once
      await new Promise<void>((resolve) => setTimeout(resolve, 2_000));
      try {
        return await doTranscribe(chunk, connection, model, config.language);
      } catch (retryErr) {
        if (retryErr instanceof RateLimitError) throw new Error(retryErr.reason);
        throw retryErr;
      }
    }
    throw err;
  }
}
