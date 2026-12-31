export interface AIAction {
  id: string;
  title: string;
  description: string;
  /** System prompt. Supports {toneMode} and {language} placeholders */
  prompt: string;
  enabled: boolean;
  /** Built-in actions cannot be deleted */
  isBuiltIn: boolean;
}
