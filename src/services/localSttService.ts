import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { z } from "zod";
import { isInTauri } from "./sttService";

/** Sample rate the on-device model expects. */
const TARGET_SAMPLE_RATE = 16_000;

/** Rates to fall back to when the webview refuses a 16 kHz offline context. */
const FALLBACK_SAMPLE_RATES = [48_000, 44_100] as const;

// ─── Backend contract ───

const localModelSchema = z.object({
  id: z.string(),
  label: z.string(),
  languages: z.array(z.string()),
  sizeBytes: z.number(),
  installed: z.boolean(),
});

const downloadProgressSchema = z.object({
  id: z.string(),
  downloadedBytes: z.number(),
  totalBytes: z.number(),
});

const transcriptionSchema = z.object({
  text: z.string(),
  language: z.string(),
});

export type LocalModel = z.infer<typeof localModelSchema>;
export type LocalModelDownloadProgress = z.infer<typeof downloadProgressSchema>;

/** True when the on-device engine can be reached (Tauri only, not browser dev). */
export function isLocalSttAvailable(): boolean {
  return isInTauri();
}

/** Run a backend command. Rejections are plain user-facing strings, so keep them unchanged. */
async function runCommand(run: () => Promise<unknown>): Promise<unknown> {
  if (!isLocalSttAvailable()) {
    throw new Error("On-device transcription is only available in the desktop app.");
  }
  try {
    return await run();
  } catch (err) {
    throw err instanceof Error ? err : new Error(String(err));
  }
}

function parseResponse<T>(schema: z.ZodType<T>, response: unknown): T {
  const parsed = schema.safeParse(response);
  if (!parsed.success) {
    throw new Error("The on-device engine returned an unexpected response.");
  }
  return parsed.data;
}

// ─── Model management ───

export async function listLocalModels(): Promise<LocalModel[]> {
  const response = await runCommand(() => invoke("asr_list_models"));
  return parseResponse(z.array(localModelSchema), response);
}

/** Download a model, reporting progress for that model until the download settles. */
export async function downloadLocalModel(
  id: string,
  onProgress: (progress: LocalModelDownloadProgress) => void
): Promise<void> {
  await runCommand(async () => {
    const unlisten = await listen<unknown>("asr-download-progress", (event) => {
      const progress = downloadProgressSchema.safeParse(event.payload);
      if (progress.success && progress.data.id === id) onProgress(progress.data);
    });
    try {
      await invoke("asr_download_model", { id });
    } finally {
      unlisten();
    }
  });
}

export async function deleteLocalModel(id: string): Promise<void> {
  await runCommand(() => invoke("asr_delete_model", { id }));
}

/**
 * Resolve if this language can be transcribed right now, otherwise reject with the
 * same message a transcription would. Loads no model, so it is cheap to call upfront.
 */
export async function checkLocalSttReady(
  language: string,
  candidates: readonly string[]
): Promise<void> {
  await runCommand(() => invoke("asr_check_ready", { language, candidates }));
}

// ─── Audio conversion ───

/** Average all channels into one. Channels must have equal length. */
export function mixToMono(channels: readonly Float32Array[]): Float32Array {
  if (channels.length === 0) return new Float32Array(0);
  if (channels.length === 1) return channels[0];

  const mono = new Float32Array(channels[0].length);
  for (const channel of channels) {
    for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / channels.length;
  }
  return mono;
}

/**
 * Resample mono audio. Downsampling averages over each (fractional) source
 * window to limit aliasing; upsampling interpolates linearly.
 */
export function resample(samples: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate || samples.length === 0) return samples;

  const ratio = fromRate / toRate;
  const output = new Float32Array(Math.max(1, Math.round(samples.length / ratio)));
  const last = samples.length - 1;

  for (let i = 0; i < output.length; i++) {
    const start = Math.min(i * ratio, last);

    if (ratio < 1) {
      const left = Math.floor(start);
      const right = Math.min(left + 1, last);
      output[i] = samples[left] + (samples[right] - samples[left]) * (start - left);
      continue;
    }

    const end = Math.min((i + 1) * ratio, samples.length);
    let sum = 0;
    for (let j = Math.floor(start); j < end; j++) {
      // Samples straddling a window edge only count for the part inside it
      sum += samples[j] * (Math.min(j + 1, end) - Math.max(j, start));
    }
    output[i] = sum / (end - start);
  }
  return output;
}

function getOfflineAudioContextCtor(): typeof OfflineAudioContext {
  const scope = globalThis as unknown as {
    OfflineAudioContext?: typeof OfflineAudioContext;
    webkitOfflineAudioContext?: typeof OfflineAudioContext;
  };
  const ctor = scope.OfflineAudioContext ?? scope.webkitOfflineAudioContext;
  if (!ctor) throw new Error("This system can't decode audio for on-device transcription.");
  return ctor;
}

/** Supports both the promise API and the callback-only API of prefixed WebKit contexts. */
function decodeWith(context: OfflineAudioContext, bytes: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    const pending: Promise<AudioBuffer> | undefined = context.decodeAudioData(
      bytes,
      resolve,
      reject
    );
    pending?.then(resolve, reject);
  });
}

async function decodeAudio(bytes: ArrayBuffer): Promise<AudioBuffer> {
  const OfflineContext = getOfflineAudioContextCtor();
  let reason = "";
  for (const rate of [TARGET_SAMPLE_RATE, ...FALLBACK_SAMPLE_RATES]) {
    try {
      // decodeAudioData detaches its input, so every attempt needs its own copy
      return await decodeWith(new OfflineContext(1, 1, rate), bytes.slice(0));
    } catch (err) {
      reason = err instanceof Error ? err.message : "";
    }
  }
  throw new Error(`Couldn't decode the recorded audio.${reason ? ` (${reason})` : ""}`);
}

/** Decode a recorder blob to 16 kHz mono samples in [-1, 1]. */
async function decodeToPcm(blob: Blob): Promise<Float32Array> {
  const audio = await decodeAudio(await blob.arrayBuffer());
  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) =>
    audio.getChannelData(i)
  );
  return resample(mixToMono(channels), audio.sampleRate, TARGET_SAMPLE_RATE);
}

// ─── Transcription ───

/** JSON for a header, which only takes ASCII. */
function toAsciiJson(value: unknown): string {
  return JSON.stringify(value).replace(
    /[^\x20-\x7e]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`
  );
}

/**
 * Transcribe a standalone recorder blob on this device. `language` is a code or "auto", which
 * picks one of `candidates`: those without an installed model are ignored. The model prefers
 * `terms` where they fit what it hears.
 */
export async function transcribeLocal(
  blob: Blob,
  language: string,
  candidates: readonly string[],
  terms: readonly string[]
): Promise<string> {
  const response = await runCommand(async () => {
    const pcm = await decodeToPcm(blob);
    if (pcm.length === 0) return { text: "", language };
    const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
    return invoke("asr_transcribe", bytes, {
      headers: {
        "x-asr-language": language,
        "x-asr-candidates": candidates.join(","),
        ...(terms.length > 0 && { "x-asr-terms": toAsciiJson(terms) }),
      },
    });
  });
  return parseResponse(transcriptionSchema, response).text.trim();
}
