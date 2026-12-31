import {
  type ApiTarget,
  describeApiError,
  describeConnectionError,
  describeTimeoutError,
} from "../lib/apiError";
import { CONNECT_TIMEOUT_MS, TRANSCRIPTION_TIMEOUT_MS } from "../lib/constants";
import { RequestTimeoutError, toDevProxyUrl, withTimeout } from "../lib/http";
import {
  type LocalPack,
  type STTProblem,
  type SavedLanguage,
  describeLanguageProblem,
  getLanguageParam,
} from "../lib/languages";
import {
  type ProviderConnection,
  type ProviderSetup,
  type SetupProblem,
  describeSetupProblem,
  isLocalOllama,
  resolveProvider,
} from "../lib/providerSetup";
import { isWhisperHallucination } from "../lib/whisperHallucinations";
import type { HostedProvider, Provider, TranscriptionProvider } from "../stores/settingsStore";
import type { AudioChunk } from "./audioRecorderService";
import { checkLocalSttReady, listLocalModels, transcribeLocal } from "./localSttService";

/** True when running inside a Tauri webview. */
export function isInTauri(): boolean {
  const w = globalThis.window as unknown as Record<string, unknown> | undefined;
  if (!w) return false;
  return w.__TAURI_INTERNALS__ !== undefined || w.__TAURI__ !== undefined;
}

export interface STTConfig {
  provider: TranscriptionProvider;
  /** Empty for on-device, like the endpoint and the model. */
  apiKey: string;
  model: string;
  /** Only used by a custom provider. */
  endpoint: string;
  /** A language code or "auto". */
  language: string;
  /** The user's languages: what on-device "auto" chooses from. */
  languages: readonly SavedLanguage[];
}

/** Minimal settings shape needed to build an STTConfig. */
interface STTSettings {
  transcriptionProvider: TranscriptionProvider;
  transcriptionModels: Record<HostedProvider, string>;
  openaiApiKey: string;
  groqApiKey: string;
  customTranscriptionEndpoint: string;
  customTranscriptionApiKey: string;
  customTranscriptionModel: string;
  languages: readonly SavedLanguage[];
}

/** Build an STTConfig from persisted settings + the current recording language. */
export function getSTTConfig(settings: STTSettings, language: string): STTConfig {
  const { transcriptionProvider: provider, transcriptionModels, languages } = settings;
  const common = { provider, endpoint: "", language, languages };
  switch (provider) {
    case "local":
      return { ...common, apiKey: "", model: "" };
    case "openai":
      return { ...common, apiKey: settings.openaiApiKey, model: transcriptionModels.openai };
    case "groq":
      return { ...common, apiKey: settings.groqApiKey, model: transcriptionModels.groq };
    case "custom":
      return {
        ...common,
        apiKey: settings.customTranscriptionApiKey,
        model: settings.customTranscriptionModel,
        endpoint: settings.customTranscriptionEndpoint,
      };
  }
}

/** Where audio goes with this config or why it can't go anywhere. */
function resolveTranscription(provider: Provider, config: STTConfig): ProviderSetup {
  // Ollama's transcription API reads WAV and MP3. Swor records WebM or MP4.
  if (provider === "custom" && isLocalOllama(config.endpoint.trim())) {
    return { ready: false, problem: "ollama-endpoint" };
  }
  return resolveProvider(provider, config.apiKey, config.endpoint, config.model);
}

/** What keeps this config from transcribing, as far as the settings alone can tell. */
export function findSTTProblem(config: STTConfig): SetupProblem | null {
  if (config.provider === "local") return null;
  const setup = resolveTranscription(config.provider, config);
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
  if (problem !== null && config.provider !== "local") {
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
  if (config.provider !== "local") {
    assertNoProblem(describeSTTProblem(config));
    return;
  }
  assertNoProblem(describeSTTProblem(config, await listLocalModels()));
  await checkLocalSttReady(config.language, getCandidates(config));
}

/** A failure that may be gone on the next try: no connection, a timeout, a limit or a server error. */
class RetryableError extends Error {}

const RETRY_DELAY_MS = 2_000;

/** `connectTimeout` is an option of the Tauri plugin. Browsers ignore it. */
type SimpleFetch = (
  url: string,
  init: RequestInit & { connectTimeout?: number }
) => Promise<Response>;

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
  { provider, baseUrl, apiKey, model }: ProviderConnection,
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
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  let url = `${baseUrl}/audio/transcriptions`;
  if (!isInTauri() && import.meta.env.DEV) url = toDevProxyUrl(url);

  let ok: boolean;
  let status: number;
  let body: string;
  try {
    const fetchFn = await getTransportFetch();
    ({ ok, status, body } = await withTimeout(TRANSCRIPTION_TIMEOUT_MS, async (signal) => {
      const response = await fetchFn(url, {
        method: "POST",
        headers,
        body: formData,
        signal,
        connectTimeout: CONNECT_TIMEOUT_MS,
      });
      return { ok: response.ok, status: response.status, body: await response.text() };
    }));
  } catch (err) {
    const describe =
      err instanceof RequestTimeoutError ? describeTimeoutError : describeConnectionError;
    throw new RetryableError(describe(target));
  }

  if (ok) return body.trim();
  const reason = describeApiError(status, body, target);
  throw status === 429 || status >= 500 ? new RetryableError(reason) : new Error(reason);
}

/**
 * Transcribe a single audio chunk.
 * - Runs in the Rust backend if provider is "local" (no API key, endpoint or retry).
 * - Throws without sending anything if the provider is not set up.
 * - Retries once after 2 s if that can help. This is the only place that retries.
 * - Throws an Error with a user-facing message on failure.
 */
export async function transcribeChunk(chunk: AudioChunk, config: STTConfig): Promise<string> {
  const { provider, language } = config;
  if (provider === "local") return transcribeLocal(chunk.blob, language, getCandidates(config));

  const setup = resolveTranscription(provider, config);
  if (!setup.ready) {
    throw new Error(describeSetupProblem(setup.problem, provider, "transcription"));
  }
  const { connection } = setup;

  const text = await doTranscribe(chunk.blob, connection, language).catch(async (err: unknown) => {
    if (!(err instanceof RetryableError)) throw err;
    await new Promise<void>((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    return doTranscribe(chunk.blob, connection, language);
  });

  const isInvented =
    !chunk.hasSound && /whisper/i.test(connection.model) && isWhisperHallucination(text, language);
  return isInvented ? "" : text;
}
