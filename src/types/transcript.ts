import type { UserPlan } from "./plan";
import type { ToneMode } from "./tone";

export interface Transcript {
  id: string;
  createdAt: string;
  durationSeconds: number;
  language: string;
  /** Set for custom languages, whose name is lost once the user removes them. */
  languageName?: string;
  toneMode: ToneMode;
  rawText: string;
  cleanText: string;
  wordCount: number;
  plan: UserPlan;
}
