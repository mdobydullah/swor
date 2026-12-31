import type { TranscriptionEngine } from "./languages";

/** What the app calls each transcription engine. */
export const ENGINE_NAMES: Record<TranscriptionEngine, string> = {
  openai: "OpenAI",
  groq: "Groq",
  custom: "Custom",
  local: "On-device",
};
