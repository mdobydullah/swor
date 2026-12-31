import type { LazyStore } from "@tauri-apps/plugin-store";
import { openStore } from "../lib/tauriStorage";
import { type HistoryLimit, useSettingsStore } from "../stores/settingsStore";
import type { Transcript } from "../types/transcript";

const STORE_KEY = "history";

let store: LazyStore | null = null;

function getStore(): LazyStore {
  store ??= openStore("history.json");
  return store;
}

function isTauriAvailable(): boolean {
  return globalThis.window !== undefined && "__TAURI_INTERNALS__" in globalThis;
}

function getLocalHistory(): Transcript[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    return raw ? (JSON.parse(raw) as Transcript[]) : [];
  } catch {
    return [];
  }
}

function setLocalHistory(transcripts: Transcript[]): void {
  localStorage.setItem(STORE_KEY, JSON.stringify(transcripts));
}

async function loadAll(): Promise<Transcript[]> {
  if (isTauriAvailable()) {
    try {
      const data = await getStore().get<Transcript[]>(STORE_KEY);
      return data ?? [];
    } catch {
      return getLocalHistory();
    }
  }
  return getLocalHistory();
}

async function persistAll(transcripts: Transcript[]): Promise<void> {
  if (isTauriAvailable()) {
    try {
      const s = getStore();
      await s.set(STORE_KEY, transcripts);
      await s.save();
      return;
    } catch {
      // fall through to localStorage
    }
  }
  setLocalHistory(transcripts);
}

function sortNewestFirst(transcripts: Transcript[]): Transcript[] {
  return transcripts.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

/** How many of `count` transcripts are over the limit. */
export function countOverLimit(count: number, limit: HistoryLimit): number {
  return limit === "all" ? 0 : Math.max(0, count - limit);
}

/** The newest transcripts that fit the limit. */
function applyLimit(transcripts: Transcript[], limit: HistoryLimit): Transcript[] {
  const over = countOverLimit(transcripts.length, limit);
  return over === 0 ? transcripts : sortNewestFirst(transcripts).slice(0, -over);
}

export async function saveTranscript(transcript: Transcript): Promise<void> {
  const all = await loadAll();

  // Replace if already exists (re-save)
  const idx = all.findIndex((t) => t.id === transcript.id);
  if (idx >= 0) {
    all[idx] = transcript;
  } else {
    all.unshift(transcript);
  }

  await persistAll(applyLimit(all, useSettingsStore.getState().historyLimit));
}

/** Permanently remove the oldest transcripts over the limit. Ask the user first. */
export async function trimHistory(limit: HistoryLimit): Promise<void> {
  await persistAll(applyLimit(await loadAll(), limit));
}

export async function getTranscripts(): Promise<Transcript[]> {
  return sortNewestFirst(await loadAll());
}

export async function getTranscriptById(id: string): Promise<Transcript | null> {
  const all = await loadAll();
  return all.find((t) => t.id === id) ?? null;
}

export async function deleteTranscript(id: string): Promise<void> {
  const all = await loadAll();
  const filtered = all.filter((t) => t.id !== id);
  await persistAll(filtered);
}

export async function clearAllTranscripts(): Promise<void> {
  await persistAll([]);
}

export async function getTranscriptCount(): Promise<number> {
  const all = await loadAll();
  return all.length;
}

export async function searchTranscripts(query: string): Promise<Transcript[]> {
  const all = await getTranscripts();
  const q = query.toLowerCase();
  return all.filter(
    (t) => t.rawText.toLowerCase().includes(q) || t.cleanText.toLowerCase().includes(q)
  );
}
