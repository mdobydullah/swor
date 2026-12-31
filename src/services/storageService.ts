import { LazyStore } from "@tauri-apps/plugin-store";
import type { Transcript } from "../types/transcript";

const STORE_KEY = "history";
const MAX_TRANSCRIPTS = 100;

let store: LazyStore | null = null;

function getStore(): LazyStore {
  store ??= new LazyStore("history.json");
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

export async function saveTranscript(transcript: Transcript): Promise<void> {
  const all = await loadAll();

  // Replace if already exists (re-save)
  const idx = all.findIndex((t) => t.id === transcript.id);
  if (idx >= 0) {
    all[idx] = transcript;
  } else {
    all.unshift(transcript);
  }

  // Enforce max limit — remove oldest
  if (all.length > MAX_TRANSCRIPTS) {
    all.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    all.length = MAX_TRANSCRIPTS;
  }

  await persistAll(all);
}

export async function getTranscripts(): Promise<Transcript[]> {
  const all = await loadAll();
  return all.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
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
