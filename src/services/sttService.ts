import { GROQ_API_URL, OPENAI_API_URL } from "../lib/constants";
import { getWhisperCode } from "../lib/languages";
import { isOllamaEndpoint } from "./audioRecorderService";

/** True when running inside a Tauri webview. */
function isInTauri(): boolean {
  const w = globalThis.window as unknown as Record<string, unknown> | undefined;
  if (!w) return false;
  return w["__TAURI_INTERNALS__"] !== undefined || w["__TAURI__"] !== undefined;
}

export interface STTConfig {
  provider: "device" | "openai" | "groq" | "custom";
  apiKey?: string;
  model?: string;
  endpoint?: string;
  language: string;
  /** True when Ollama was set as custom provider — falls back to device STT. */
  ollamaFallback?: boolean;
}

/** Minimal settings shape needed to build an STTConfig. */
interface STTSettings {
  sttEngine: "auto" | "device" | "openai";
  transcriptionProvider: "openai" | "groq" | "custom";
  transcriptionModel: string;
  openaiApiKey: string;
  groqApiKey: string;
  customTranscriptionEndpoint: string;
  customTranscriptionApiKey: string;
  customTranscriptionModel: string;
}

/**
 * Build an STTConfig from persisted settings + the current recording language.
 * If the custom endpoint is an Ollama instance, returns a device config with
 * `ollamaFallback: true` (Ollama doesn't expose a /audio/transcriptions API).
 */
export function getSTTConfig(settings: STTSettings, language: string): STTConfig {
  if (settings.sttEngine === "device") {
    return { provider: "device", language };
  }

  const { transcriptionProvider } = settings;

  if (transcriptionProvider === "openai") {
    return {
      provider: "openai",
      apiKey: settings.openaiApiKey,
      model: settings.transcriptionModel,
      language,
    };
  }

  if (transcriptionProvider === "groq") {
    return {
      provider: "groq",
      apiKey: settings.groqApiKey,
      model: settings.transcriptionModel,
      language,
    };
  }

  // custom
  const endpoint = settings.customTranscriptionEndpoint;
  if (isOllamaEndpoint(endpoint)) {
    return { provider: "device", language, ollamaFallback: true };
  }

  return {
    provider: "custom",
    apiKey: settings.customTranscriptionApiKey || undefined,
    model: settings.customTranscriptionModel || "whisper",
    endpoint,
    language,
  };
}

/**
 * Derive the base URL (without trailing /v1) for the given config so that
 * the transcription endpoint becomes `${baseURL}/v1/audio/transcriptions`.
 */
function resolveBaseURL(config: STTConfig): string {
  if (config.provider === "openai") {
    // OPENAI_API_URL = "https://api.openai.com/v1"
    return OPENAI_API_URL.replace(/\/v1\/?$/, "");
  }
  if (config.provider === "groq") {
    // GROQ_API_URL = "https://api.groq.com/openai/v1"
    return GROQ_API_URL.replace(/\/v1\/?$/, "");
  }
  // custom — strip trailing /v1 if the user included it
  return (config.endpoint ?? "").replace(/\/v1\/?$/, "");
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
  baseURL: string,
  apiKey: string,
  model: string,
  language: string
): Promise<string> {
  // Tauri plugin-http requires a File (not raw Blob) for multipart uploads —
  // convert to bytes first so the Rust layer serializes the body correctly.
  const ext = chunk.type.includes("mp4") ? "audio.mp4" : "audio.webm";
  const bytes = await chunk.arrayBuffer();
  const file = new File([bytes], ext, { type: chunk.type || "audio/webm" });

  const formData = new FormData();
  formData.append("file", file, ext);
  formData.append("model", model);
  const whisperLang = getWhisperCode(language);
  if (whisperLang) formData.append("language", whisperLang);
  formData.append("response_format", "text");

  const headers: Record<string, string> = {};
  if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

  let url = `${baseURL}/v1/audio/transcriptions`;

  // In web-browser dev mode, rewrite known API URLs to Vite proxy paths
  if (!isInTauri() && import.meta.env.DEV) {
    url = url
      .replace("https://api.groq.com", "/groq-api")
      .replace("https://api.openai.com", "/openai-api");
  }

  let response: Response;
  try {
    const fetchFn = await getTransportFetch();
    response = await fetchFn(url, { method: "POST", headers, body: formData });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Connection failed. Check your internet connection. (${msg})`);
  }

  if (response.status === 401) {
    throw new Error("Invalid API key. Check Settings → Transcription");
  }
  if (response.status === 429) {
    throw new Error("RATE_LIMIT");
  }
  if (!response.ok) {
    const errorText = await response.text().catch(() => "unknown");
    throw new Error(`STT API error ${response.status}: ${errorText}`);
  }

  const text = await response.text();
  return removeWhisperHallucinations(text.trim());
}

// Whisper hallucinates these phrases on short/silent clips — strip them.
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
 * - Retries once after 2 s on HTTP 429 rate-limit.
 * - Throws a descriptive Error on all other failures.
 */
export async function transcribeChunk(
  chunk: Blob,
  config: STTConfig,
  _chunkIndex: number
): Promise<string> {
  if (config.provider === "device") return "";

  const baseURL = resolveBaseURL(config);
  const apiKey = config.apiKey ?? "";
  const model =
    config.model ??
    (config.provider === "openai" ? "gpt-4o-mini-transcribe" : "whisper-large-v3-turbo");

  try {
    return await doTranscribe(chunk, baseURL, apiKey, model, config.language);
  } catch (err) {
    if (err instanceof Error && err.message === "RATE_LIMIT") {
      // Wait 2 s, then retry once
      await new Promise<void>((resolve) => setTimeout(resolve, 2_000));
      return await doTranscribe(chunk, baseURL, apiKey, model, config.language);
    }
    throw err;
  }
}
