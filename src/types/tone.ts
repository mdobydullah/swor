export interface Tone {
  /** Saved with transcripts and settings, so it never changes. */
  id: string;
  name: string;
  /** Tells the model what the text should look like. May be empty. */
  instruction: string;
  enabled: boolean;
  /** Built-in tones cannot be deleted */
  isBuiltIn: boolean;
}
