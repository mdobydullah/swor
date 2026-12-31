import type { AIAction, ActionModel, Creativity } from "../types/aiAction";
import type { ProviderConnection, ProviderServer } from "./providerSetup";

/** The most words "Skip short text" takes. */
export const MAX_MIN_WORDS = 999;

/** Low, so the text is cleaned up rather than rewritten. */
const DEFAULT_TEMPERATURE = 0.3;
const TEMPERATURES: Record<Creativity, number> = { precise: 0, balanced: 0.7, creative: 1 };

export function getTemperature({ creativity }: Pick<AIAction, "creativity">): number {
  return creativity ? TEMPERATURES[creativity] : DEFAULT_TEMPERATURE;
}

/** Whether an action's model was chosen at this server. */
export function belongsTo(model: ActionModel, { provider, baseUrl }: ProviderServer): boolean {
  return model.provider === provider && (provider !== "custom" || model.endpoint === baseUrl);
}

/** Remember where a model was chosen, so it is never asked for anywhere else. */
export function toActionModel(name: string, { provider, baseUrl }: ProviderServer): ActionModel {
  return provider === "custom" ? { provider, endpoint: baseUrl, name } : { provider, name };
}

/** The model to run an action with: its own or the one chosen under Intelligence. */
export function getActionModel(
  { model }: Pick<AIAction, "model">,
  intelligence: ProviderConnection
): string {
  return model && belongsTo(model, intelligence) ? model.name : intelligence.model;
}
