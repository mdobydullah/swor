import type { Tone } from "../types/tone";
import type { Transcript } from "../types/transcript";
import { formatDateTime, formatShortDuration } from "./formatters";
import { AUTO, getLanguage } from "./languages";
import { getToneLabel } from "./tones";

/** The language, unless it was left to the engine. */
export function getSpokenLanguage({ language, languageName }: Transcript): string[] {
  return language === AUTO ? [] : [getLanguage({ code: language, name: languageName }).label];
}

/** Transcripts as a document to read: the final text of each, in the given order. */
export function historyToMarkdown(
  transcripts: readonly Transcript[],
  tones: readonly Tone[]
): string {
  const entries = transcripts.map((t) => {
    const details = [
      formatShortDuration(t.durationSeconds),
      ...getSpokenLanguage(t),
      getToneLabel(t.toneMode, tones, t.toneName),
    ];
    return `## ${formatDateTime(t.createdAt)}\n\n*${details.join(" · ")}*\n\n${t.cleanText || t.rawText}\n`;
  });
  return ["# Swor history\n", ...entries].join("\n");
}
