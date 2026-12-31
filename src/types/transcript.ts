import type { UserPlan } from "./plan";
import type { ToneMode } from "./tone";

export interface Transcript {
  id: string;
  createdAt: string;
  durationSeconds: number;
  language: string;
  toneMode: ToneMode;
  rawText: string;
  cleanText: string;
  wordCount: number;
  plan: UserPlan;
}
