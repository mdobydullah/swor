export interface AIAction {
  id: string;
  title: string;
  description: string;
  /** System prompt. `cleanText` fills in {toneMode} and {language} */
  prompt: string;
  enabled: boolean;
  /** Built-in actions cannot be deleted */
  isBuiltIn: boolean;
}
