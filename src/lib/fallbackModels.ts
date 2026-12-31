import type { HostedProvider } from "../stores/settingsStore";
import type { ApiTarget } from "./apiError";

/**
 * FALLBACK ONLY, MAY BE OUT OF DATE. Settings asks the provider for its models. These are offered
 * when it can't: without a key, offline or after an error. Keep it short and don't describe or
 * recommend anything here, because providers retire models without Swor knowing.
 *
 * The first of each list is what a new install starts with. A custom endpoint has none.
 */
export const FALLBACK_MODELS = {
  transcription: {
    openai: ["gpt-4o-mini-transcribe", "gpt-4o-transcribe", "whisper-1"],
    groq: ["whisper-large-v3-turbo", "whisper-large-v3"],
  },
  cleanup: {
    openai: ["gpt-4o-mini", "gpt-4o"],
    groq: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
  },
} as const satisfies Record<
  ApiTarget["feature"],
  Record<HostedProvider, readonly [string, ...string[]]>
>;

export const DEFAULT_TRANSCRIPTION_MODELS = {
  openai: FALLBACK_MODELS.transcription.openai[0],
  groq: FALLBACK_MODELS.transcription.groq[0],
} as const;
export const DEFAULT_INTELLIGENCE_MODELS = {
  openai: FALLBACK_MODELS.cleanup.openai[0],
  groq: FALLBACK_MODELS.cleanup.groq[0],
} as const;
