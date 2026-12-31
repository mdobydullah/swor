import { AUTO, isSameCode } from "./languages";

/** What Whisper models write for silence, by the language the phrases belong to. In lower case. */
const PHRASES: Record<string, readonly string[]> = {
  en: [
    "thank you",
    "thanks for watching",
    "thank you for watching",
    "thank you for listening",
    "please subscribe",
    "like and subscribe",
    "see you next time",
  ],
  bn: ["ধন্যবাদ"],
};

/**
 * Whether the text of a silent chunk is one of those phrases and nothing else. With Auto-detect
 * the phrase itself says which language the model chose.
 */
export function isWhisperHallucination(text: string, language: string): boolean {
  const phrase = text
    .trim()
    .replace(/[.!।]+$/, "")
    .trimEnd()
    .toLowerCase();
  return Object.entries(PHRASES).some(
    ([code, phrases]) =>
      (language === AUTO || isSameCode(language, code)) && phrases.includes(phrase)
  );
}
