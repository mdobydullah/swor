import { LANGUAGE_CATALOG } from "./languageCatalog";

/** One of the user's languages, as persisted. `name` is only set for codes outside the catalog. */
export interface SavedLanguage {
  code: string;
  name?: string;
}

/** Everything the app knows about a language, whether it is in the catalog or custom. */
export interface Language {
  /** Sent to the transcription service as it is. */
  code: string;
  label: string;
  /** Equal to `label` when there is nothing to add. */
  nativeLabel: string;
  rtl: boolean;
  /** Typed in by the user. Swor knows nothing about it but its name. */
  custom: boolean;
  searchText: string;
}

/** The setting that leaves the language to the engine. Not a language: it has no `Language`. */
export const AUTO = "auto";
export const AUTO_LABEL = "Auto-detect";

export const DEFAULT_LANGUAGES: SavedLanguage[] = [{ code: "en" }];

/** What everyone could dictate in before the list could be edited. */
export const LEGACY_LANGUAGES: SavedLanguage[] = [{ code: "en" }, { code: "bn" }];

/** Lower-case and without Latin accents, so "espanol" finds "Español". Other scripts keep theirs. */
function toSearchText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Script=Inherited}/gu, "")
    .toLowerCase();
}

/** The languages of the catalog, sorted by English name. */
const LANGUAGES: readonly Language[] = LANGUAGE_CATALOG.map(
  ({ rtl = false, aliases = "", ...entry }) => ({
    ...entry,
    rtl,
    custom: false,
    searchText: toSearchText(`${entry.label} ${entry.nativeLabel} ${aliases}`),
  })
);

const BY_CODE = new Map(LANGUAGES.map((language) => [language.code, language]));

export function isSameCode(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

export function hasLanguage(languages: readonly SavedLanguage[], code: string): boolean {
  return languages.some((l) => isSameCode(l.code, code));
}

function findCatalogLanguage(code: string): Language | undefined {
  return BY_CODE.get(code.toLowerCase());
}

export function getLanguage({ code, name }: SavedLanguage): Language {
  const label = name || code;
  return (
    findCatalogLanguage(code) ?? {
      code,
      label,
      nativeLabel: label,
      rtl: false,
      custom: true,
      searchText: "",
    }
  );
}

/** What to call a language that may no longer be one of the user's. */
export function getLanguageLabel(code: string, languages: readonly SavedLanguage[] = []): string {
  if (code === AUTO) return AUTO_LABEL;
  return getLanguage({ code, name: getCustomName(code, languages) }).label;
}

/** The name of a custom language. Saved with transcripts, so it survives removing the language. */
export function getCustomName(
  code: string,
  languages: readonly SavedLanguage[]
): string | undefined {
  return languages.find((l) => isSameCode(l.code, code))?.name;
}

/** Fills `{language}` in prompts: the name (which models understand better) and the code. */
export function describeLanguageForPrompt(language: SavedLanguage): string {
  if (language.code === AUTO) return AUTO;
  const { label, code } = getLanguage(language);
  return label === code ? code : `${label} (${code})`;
}

/** The `language` field for a transcription service. Undefined leaves detection to the service. */
export function getLanguageParam(code: string): string | undefined {
  return code === AUTO || code === "" ? undefined : code;
}

/** Catalog languages matching a name or code, best first. An empty query matches everything. */
export function searchLanguages(query: string): readonly Language[] {
  const text = toSearchText(query.trim());
  if (text === "") return LANGUAGES;
  const rank = ({ code, searchText }: Language) => {
    if (code === text) return 0;
    if (searchText.startsWith(text)) return 1;
    if (searchText.includes(` ${text}`)) return 2;
    return searchText.includes(text) ? 3 : null;
  };
  return LANGUAGES.map((language) => ({ language, rank: rank(language) }))
    .filter((match): match is { language: Language; rank: number } => match.rank !== null)
    .sort((a, b) => a.rank - b.rank)
    .map(({ language }) => language);
}

// ─── Custom codes ───

const MAX_CODE_LENGTH = 35;
export const MAX_NAME_LENGTH = 40;
// Also has to fit in a header and in a comma-separated list
const CODE_PATTERN = /^[a-z0-9][a-z0-9._-]*$/i;

export function isValidCode(code: string): boolean {
  return code.length <= MAX_CODE_LENGTH && CODE_PATTERN.test(code) && !isSameCode(code, AUTO);
}

/** Why a trimmed custom code can't be added. Null when it can. */
export function describeCodeProblem(
  code: string,
  languages: readonly SavedLanguage[]
): string | null {
  if (code === "") return "Enter the code your transcription service expects.";
  if (isSameCode(code, AUTO)) return "This code is reserved for Auto-detect.";
  if (code.length > MAX_CODE_LENGTH) return `Use at most ${MAX_CODE_LENGTH} characters.`;
  if (!CODE_PATTERN.test(code)) return "Use only letters, numbers, hyphens, underscores and dots.";
  if (hasLanguage(languages, code)) {
    return `${getLanguageLabel(code, languages)} already uses this code.`;
  }
  const known = findCatalogLanguage(code);
  return known ? `This is ${known.label}. Go back and choose it from the list.` : null;
}

/** Turn untrusted data into a usable list: invalid and repeated entries are dropped. */
export function sanitizeLanguages(value: unknown): SavedLanguage[] {
  if (!Array.isArray(value)) return [];
  const result: SavedLanguage[] = [];
  for (const entry of value as unknown[]) {
    if (typeof entry !== "object" || entry === null) continue;
    const { code: rawCode, name: rawName } = entry as Record<string, unknown>;
    const code = typeof rawCode === "string" ? rawCode.trim() : "";
    if (!isValidCode(code) || hasLanguage(result, code)) continue;
    const known = findCatalogLanguage(code);
    const name = typeof rawName === "string" ? rawName.trim().slice(0, MAX_NAME_LENGTH) : "";
    result.push(known ? { code: known.code } : { code, name: name || code });
  }
  return result;
}

// ─── What each engine can do with a language ───

export type TranscriptionEngine = "openai" | "groq" | "custom" | "local";

/** The parts of an on-device model that decide which languages work. */
export interface LocalPack {
  languages: string[];
  installed: boolean;
}

export type LanguageStatus =
  | { kind: "ready" }
  | { kind: "needs-download" }
  | { kind: "unavailable"; reason: string };

const READY: LanguageStatus = { kind: "ready" };

/** The on-device models that cover a language. For Auto-detect, any of the user's languages. */
export function findPacks<T extends LocalPack>(
  packs: readonly T[],
  code: string,
  languages: readonly SavedLanguage[]
): T[] {
  const codes = code === AUTO ? languages.map((l) => l.code) : [code];
  return packs.filter((pack) => pack.languages.some((l) => codes.includes(l)));
}

/**
 * What to download for a language or, for Auto-detect, for the user's languages. As few models as
 * cover those without an installed one. Between equals the first wins, which is the one the app
 * would use if both were installed.
 */
export function suggestPacks<T extends LocalPack>(
  packs: readonly T[],
  code: string,
  languages: readonly SavedLanguage[]
): T[] {
  const codes = code === AUTO ? languages.map((l) => l.code) : [code];
  const installed = packs.filter((pack) => pack.installed);
  let missing = codes.filter((l) => !installed.some((pack) => pack.languages.includes(l)));

  const suggested: T[] = [];
  while (missing.length > 0) {
    let best: T | null = null;
    let bestCount = 0;
    for (const pack of packs) {
      const count = missing.filter((l) => pack.languages.includes(l)).length;
      if (count > bestCount) {
        best = pack;
        bestCount = count;
      }
    }
    if (best === null) break;
    const { languages: covered } = best;
    suggested.push(best);
    missing = missing.filter((l) => !covered.includes(l));
  }
  return suggested;
}

/**
 * The on-device models Settings shows without asking for all of them. English comes first: the
 * model in use for it or else the one to download, whatever the user's languages are. Then the
 * other installed ones, then what the user's languages still need. Models the user just chose to
 * download (`requestedIds`) are shown too.
 */
export function listPacks<T extends LocalPack & { id: string }>(
  packs: readonly T[],
  languages: readonly SavedLanguage[],
  requestedIds: readonly string[]
): T[] {
  const installed = packs.filter((pack) => pack.installed);
  const requested = packs.filter((pack) => requestedIds.includes(pack.id));
  // Nothing else is needed for the languages these bring
  const expected = packs.map((pack) =>
    requested.includes(pack) ? { ...pack, installed: true } : pack
  );
  const suggested = suggestPacks(expected, AUTO, languages);
  // In this order, so there is no second row for English that nothing needs
  const english = [...installed, ...requested, ...suggested, ...suggestPacks(packs, "en", [])].find(
    (pack) => pack.languages.includes("en")
  );
  const needed = packs.filter((pack) => suggested.includes(pack) || requested.includes(pack));
  return [...new Set([...(english ? [english] : []), ...installed, ...needed])];
}

/**
 * What to expect from one engine for one language (or Auto-detect). Only the on-device engine can
 * say what it supports; for the others this claims nothing it can't know. `packs` is undefined
 * while the on-device models are unknown.
 */
export function getLanguageStatus(
  code: string,
  engine: TranscriptionEngine,
  languages: readonly SavedLanguage[],
  packs: readonly LocalPack[] | undefined
): LanguageStatus {
  if (engine !== "local" || packs === undefined) return READY;

  const matching = findPacks(packs, code, languages);
  if (matching.length === 0) return { kind: "unavailable", reason: "Not available on-device" };
  return matching.some((pack) => pack.installed) ? READY : { kind: "needs-download" };
}

/** Why nothing can be transcribed yet, written for the user. */
export interface STTProblem {
  title: string;
  /** Complete without the title. */
  message: string;
  /** The Settings section where it is fixed. */
  section: "transcription" | "preferences";
  /** Downloading an on-device model fixes it. */
  needsDownload?: true;
  /** Choosing another language fixes it. */
  needsLanguage?: true;
}

/** Why the chosen language can't be transcribed. Null when it can. */
export function describeLanguageProblem(
  code: string,
  engine: TranscriptionEngine,
  languages: readonly SavedLanguage[],
  packs: readonly LocalPack[] | undefined
): STTProblem | null {
  const label = getLanguageLabel(code, languages);
  if (code !== AUTO && !hasLanguage(languages, code)) {
    return {
      title: "Choose another language",
      message: `${label} isn't in your languages. Choose another language or add it in Settings → Preferences.`,
      section: "preferences",
      needsLanguage: true,
    };
  }

  const status = getLanguageStatus(code, engine, languages, packs);
  if (status.kind === "needs-download") {
    const subject = code === AUTO ? "" : ` for ${label}`;
    return {
      title: code === AUTO ? "Download a model to start" : `Download a model for ${label}`,
      message: `No on-device model installed${subject}. Download one in Settings → Transcription.`,
      section: "transcription",
      needsDownload: true,
    };
  }
  if (status.kind === "unavailable") {
    if (code === AUTO) {
      return {
        title: "Transcription isn't set up",
        message:
          "None of your languages is available on-device. Add another in Settings → Preferences or choose another provider in Settings → Transcription.",
        section: "transcription",
      };
    }
    return {
      title: "Choose another language",
      message: `${label} isn't available on-device. Choose another language or another provider in Settings → Transcription.`,
      section: "transcription",
      needsLanguage: true,
    };
  }
  return null;
}
