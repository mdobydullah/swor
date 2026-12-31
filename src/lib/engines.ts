import type { STTEngineLabel } from "../hooks/useRecording";

/** What the app calls each transcription engine. */
export const ENGINE_NAMES: Record<STTEngineLabel, string> = {
  device: "Browser speech",
  "ollama-device": "Browser speech",
  openai: "OpenAI",
  groq: "Groq",
  custom: "Custom",
  local: "On-device",
};
