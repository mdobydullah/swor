export interface Transcript {
  id: string;
  createdAt: string;
  durationSeconds: number;
  language: string;
  /** Set for custom languages, whose name is lost once the user removes them. */
  languageName?: string;
  /** The id of the tone. */
  toneMode: string;
  /** Kept because the tone can be deleted. Missing from transcripts saved before tones could be. */
  toneName?: string;
  rawText: string;
  cleanText: string;
  wordCount: number;
}
