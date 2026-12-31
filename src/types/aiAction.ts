import type { Provider } from "../stores/settingsStore";

export type Creativity = "precise" | "balanced" | "creative";

/** A model chosen for one action. It is only ever used where it was chosen. */
export interface ActionModel {
  provider: Provider;
  /** The base URL it was chosen at. Custom endpoints only. */
  endpoint?: string;
  name: string;
}

export interface AIAction {
  id: string;
  title: string;
  description: string;
  /** System prompt. `cleanText` fills in {toneMode} and {language} */
  prompt: string;
  enabled: boolean;
  /** Built-in actions cannot be deleted */
  isBuiltIn: boolean;

  // Options. Without one, the action does what every action did before there were options.
  /** Shorter texts are left as they are. 0 for none. Default: `MIN_WORDS_FOR_CLEANUP`. */
  minWords?: number;
  /** Default: the model chosen under Intelligence. Use it through `getActionModel`. */
  model?: ActionModel;
  creativity?: Creativity;
}
