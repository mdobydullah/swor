import type { Tone } from "../types/tone";

/**
 * The fixed first choice of every tone menu: clean up the text without restyling it. Not in the
 * user's list, so it can't be edited, turned off or deleted. Its id and name are reserved.
 */
export const NO_TONE: Tone = {
  id: "none",
  name: "No tone",
  instruction: "Keep the speaker's own wording and style.",
  enabled: true,
  isBuiltIn: true,
};

export const DEFAULT_TONE_ID = NO_TONE.id;

/** The default before "No tone". Settings saved without a tone still mean this one. */
export const LEGACY_TONE_ID = "casual";

/** Ids are the keys that older versions saved, so they must stay as they are. */
export const DEFAULT_TONES: Tone[] = [
  {
    id: LEGACY_TONE_ID,
    name: "Casual",
    instruction:
      "Write the way people talk: relaxed, friendly and conversational. Keep contractions and everyday words.",
  },
  {
    id: "formal",
    name: "Formal",
    instruction:
      "Write in a professional and respectful style. Use complete, well-structured sentences without slang or contractions.",
  },
  {
    id: "email",
    name: "Email",
    instruction:
      "Format the text as an email: a short greeting, short paragraphs and a sign-off line. Don't invent names or details.",
  },
  {
    id: "sms",
    name: "SMS",
    instruction:
      "Write a very short text message: only the essentials, informal, with no greeting or sign-off.",
  },
  {
    id: "bangla_pure",
    name: "Pure Bangla",
    instruction:
      "Write the whole text in Bangla script and convert any Banglish or mixed parts. Replace English loanwords with Bangla words where that sounds natural.",
  },
  {
    id: "english",
    name: "To English",
    instruction:
      "Translate the text into clear, natural English, including any Bangla or Banglish. Keep the meaning.",
  },
  {
    id: "expand",
    name: "Expand",
    instruction:
      "Turn short spoken notes into full sentences and paragraphs. Spell out what is implied but don't add new facts.",
  },
  {
    id: "simplify",
    name: "Simplify",
    instruction:
      "Rewrite the text in simple, everyday words and short sentences. Keep the meaning.",
  },
].map((tone) => ({ ...tone, enabled: true, isBuiltIn: true }));

export function findTone(id: string, tones: readonly Tone[]): Tone | undefined {
  return id === NO_TONE.id ? NO_TONE : tones.find((t) => t.id === id);
}

/** The tones to choose from in a menu. */
export function getSelectableTones(tones: readonly Tone[]): Tone[] {
  return [NO_TONE, ...tones.filter((t) => t.enabled)];
}

export function getDefaultTone(id: string): Tone | undefined {
  return findTone(id, DEFAULT_TONES);
}

// ─── The tone in use ───

/**
 * The chosen tone. When it was turned off or deleted, the first enabled one or, without any,
 * "No tone".
 */
export function getToneInUse(id: string, tones: readonly Tone[]): Tone {
  const chosen = findTone(id, tones);
  if (chosen?.enabled) return chosen;
  return tones.find((t) => t.enabled) ?? NO_TONE;
}

/** Why another tone is used than the chosen one, written for the user. Null when it isn't. */
export function describeReplacedTone(
  id: string,
  tones: readonly Tone[],
  role: "selected" | "default"
): string | null {
  const used = getToneInUse(id, tones);
  if (used.id === id) return null;
  const chosen = findTone(id, tones);
  const problem = chosen ? `tone “${chosen.name}” is turned off` : "tone no longer exists";
  return `The ${role} ${problem}, so “${used.name}” is used instead.`;
}

/** The tone of an existing transcript. Turning a tone off doesn't change what it was made with. */
export function getTranscriptTone(id: string, tones: readonly Tone[]): Tone {
  return findTone(id, tones) ?? getToneInUse(id, tones);
}

/** What to call a tone that may be deleted. `savedName` is the name saved with a transcript. */
export function getToneLabel(id: string, tones: readonly Tone[], savedName?: string): string {
  return findTone(id, tones)?.name ?? savedName ?? getDefaultTone(id)?.name ?? id;
}

// ─── Prompts ───

const TONE_PLACEHOLDER = "{toneMode}";

/** Whether the selected tone has any effect on an action with this prompt. */
export function usesTone(prompt: string): boolean {
  return prompt.includes(TONE_PLACEHOLDER);
}

/** Fills `{toneMode}` in prompts. One line, so it can't be mistaken for the prompt's next part. */
export function describeToneForPrompt({ id, name, instruction }: Tone): string {
  if (id === NO_TONE.id) return `None. ${instruction}`;
  const text = instruction.replace(/\s+/g, " ").trim();
  return text ? `${name}: ${text}` : name;
}

// ─── Editing ───

export const MAX_TONE_NAME_LENGTH = 40;
export const MAX_TONE_INSTRUCTION_LENGTH = 500;

/** "No tone" and built-in names stay reserved, so resetting a renamed tone can't create a second one. */
function isNameTaken(name: string, id: string, tones: readonly Tone[]): boolean {
  const key = name.toLowerCase();
  return [NO_TONE, ...tones, ...DEFAULT_TONES].some(
    (t) => t.id !== id && t.name.toLowerCase() === key
  );
}

/** Why a trimmed name can't be used for the tone. Null when it can. */
export function describeToneNameProblem(
  name: string,
  id: string,
  tones: readonly Tone[]
): string | null {
  if (name === "") return "Enter a name.";
  return isNameTaken(name, id, tones) ? "Another tone uses this name." : null;
}

/** The name itself or with the first number that makes it unique. */
export function makeToneNameUnique(name: string, id: string, tones: readonly Tone[]): string {
  let candidate = name;
  for (let n = 2; isNameTaken(candidate, id, tones); n++) {
    const suffix = ` ${n}`;
    candidate = name.slice(0, MAX_TONE_NAME_LENGTH - suffix.length).trimEnd() + suffix;
  }
  return candidate;
}

/**
 * Turn untrusted data into a usable list: invalid and repeated entries are dropped and missing
 * built-in tones are added. Empty when there is nothing usable in it.
 */
export function sanitizeTones(value: unknown): Tone[] {
  if (!Array.isArray(value)) return [];
  const result: Tone[] = [];
  for (const entry of value as unknown[]) {
    if (typeof entry !== "object" || entry === null) continue;
    const raw = entry as Record<string, unknown>;
    const id = typeof raw.id === "string" ? raw.id.trim() : "";
    if (id === "" || findTone(id, result)) continue;
    const original = getDefaultTone(id);
    const savedName = typeof raw.name === "string" ? raw.name.trim() : "";
    const name = savedName.slice(0, MAX_TONE_NAME_LENGTH).trim() || original?.name;
    if (!name) continue;
    const instruction =
      typeof raw.instruction === "string" ? raw.instruction : (original?.instruction ?? "");
    result.push({
      id,
      name: makeToneNameUnique(name, id, result),
      instruction: instruction.slice(0, MAX_TONE_INSTRUCTION_LENGTH).trim(),
      enabled: raw.enabled !== false,
      isBuiltIn: original !== undefined,
    });
  }
  if (result.length === 0) return [];

  return [...result, ...DEFAULT_TONES.filter((t) => !findTone(t.id, result))];
}
