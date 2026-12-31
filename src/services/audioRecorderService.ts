/**
 * audioRecorderService.ts
 *
 * Records from the microphone and emits audio "chunks" for STT transcription.
 *
 * WHY stop-restart instead of timeslice/requestData:
 *   MediaRecorder with timeslice produces *fragmented* WebM: only the very
 *   first ondataavailable blob contains the EBML/WebM header. All subsequent
 *   continuation blobs lack it and are rejected by STT APIs (HTTP 400).
 *   Stopping and restarting the recorder gives each chunk a fresh, complete
 *   WebM/MP4 file that any STT endpoint can decode independently.
 */

import type { Microphone } from "../types/microphone";
import { openMicrophone, releaseStream } from "./microphoneService";

const SILENCE_THRESHOLD = 0.01; // RMS amplitude below which we consider silence
const SILENCE_POLL_MS = 100;
const SILENCE_DURATION_MS = 1_500; // 1.5 s of silence → emit current chunk
const ROTATION_INTERVAL_MS = 30_000; // 30 s max chunk length
/** Skip blobs too small to contain real speech (just headers, ~< 1 KB). */
const MIN_CHUNK_BYTES = 1_000;

/** A complete, standalone audio file. */
export interface AudioChunk {
  blob: Blob;
  index: number;
  /** Whether any of it was louder than silence. */
  hasSound: boolean;
}

interface RecorderState {
  /** Tear everything down; calls onDone when the final chunk has been emitted. */
  stopAll: (onDone: () => void) => void;
  pause: () => void;
  resume: () => void;
}

export interface RecordingOptions {
  /**
   * Called every ~100ms with the volume level to show (0 to 1) and whether it counts as silence,
   * which can't be told from the level.
   */
  onVolumeLevel?: (level: number, isSilent: boolean) => void;
  /** Aborting before the microphone is available rejects the start and releases it. */
  signal?: AbortSignal;
}

let state: RecorderState | null = null;

// ─── Who has the microphone ───

/** Recordings that are starting or running. */
let recordings = 0;
const useListeners = new Set<() => void>();

function countRecording(change: 1 | -1): void {
  recordings += change;
  for (const listener of useListeners) listener();
}

export function isRecorderBusy(): boolean {
  return recordings > 0;
}

/** Call `listener` when a recording starts or ends, until the returned function is called. */
export function onRecorderBusyChange(listener: () => void): () => void {
  useListeners.add(listener);
  return () => {
    useListeners.delete(listener);
  };
}

// ─── Level ───

interface Level {
  /** 0 to 1, scaled so typical speech is about 0.5. */
  level: number;
  isSilent: boolean;
}

/** Reads how loud a stream is right now. This is the only definition of silence. */
function createLevelReader(stream: MediaStream): { context: AudioContext; read: () => Level } {
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  analyser.fftSize = 512;
  context.createMediaStreamSource(stream).connect(analyser);
  const buffer = new Float32Array(analyser.frequencyBinCount);

  function read(): Level {
    analyser.getFloatTimeDomainData(buffer);
    let sum = 0;
    for (const s of buffer) sum += s * s;
    const rms = Math.sqrt(sum / buffer.length);
    return { level: Math.min(1, rms * 8), isSilent: rms < SILENCE_THRESHOLD };
  }
  return { context, read };
}

/**
 * Listen to the chosen microphone without recording. Resolves once it is open. Aborting the signal
 * releases it, also while it is still being opened.
 */
export async function monitorMicrophone(
  onLevel: (level: number) => void,
  signal: AbortSignal
): Promise<void> {
  const { stream } = await openMicrophone();
  if (signal.aborted) {
    releaseStream(stream);
    return;
  }
  const { context, read } = createLevelReader(stream);
  const interval = setInterval(() => onLevel(read().level), SILENCE_POLL_MS);
  signal.addEventListener(
    "abort",
    () => {
      clearInterval(interval);
      void context.close();
      releaseStream(stream);
    },
    { once: true }
  );
}

// ─── Recording ───

function findMimeType(): string {
  const candidates = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"];
  return candidates.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
}

/** User-facing reason why `startRecording` failed. */
export function describeMicError(err: unknown): string {
  const name = err instanceof Error ? err.name : "";
  const message = err instanceof Error ? err.message : String(err);
  if (name === "NotAllowedError" || /permission|denied|notallowed/i.test(message)) {
    return "Microphone access denied. On macOS open System Settings → Privacy & Security → Microphone and allow this app.";
  }
  if (name === "NotFoundError") return "No microphone found. Connect one and try again.";
  if (name === "NotReadableError") {
    return "The microphone can't be used right now. Another app may be holding it.";
  }
  return `Failed to start recording: ${message}`;
}

/** The chosen microphone the user was last told about, so they are told once until it is back. */
let reportedMissingId: string | null = null;

function reportOnce(missing: Microphone | null): Microphone | null {
  const id = missing?.deviceId ?? null;
  const isNew = id !== reportedMissingId;
  reportedMissingId = id;
  return isNew ? missing : null;
}

/**
 * Start recording from the microphone.
 * `onChunkReady` is called with a chunk each time a silence gap or the 30 s rotation boundary is reached.
 * Resolves to the chosen microphone if it isn't connected and the user hasn't been told yet.
 */
export async function startRecording(
  onChunkReady: (chunk: AudioChunk) => void,
  options?: RecordingOptions
): Promise<Microphone | null> {
  if (state !== null) await stopRecording();

  countRecording(1);
  let stream: MediaStream | null = null;
  try {
    const opened = await openMicrophone();
    stream = opened.stream;
    options?.signal?.throwIfAborted();
    recordStream(stream, onChunkReady, options);
    return reportOnce(opened.missing);
  } catch (err) {
    if (stream) releaseStream(stream);
    countRecording(-1);
    throw err;
  }
}

function recordStream(
  stream: MediaStream,
  onChunkReady: (chunk: AudioChunk) => void,
  options?: RecordingOptions
): void {
  const mimeType = findMimeType();

  let chunkIndex = 0;
  let hasActivityInSegment = false;
  let silenceStartMs: number | null = null;
  let isStopping = false;
  let isPaused = false;
  let onFinalStop: (() => void) | null = null;

  // Current segment's MediaRecorder + collected blobs
  let mr: MediaRecorder | null = null;
  let blobs: Blob[] = [];

  // Rotation interval reference, recreated on resume
  let rotationInterval: ReturnType<typeof setInterval> | null = null;

  /** Called when the active MediaRecorder fires onstop. */
  function onSegmentStop(): void {
    const blob = new Blob(blobs, { type: mimeType || "audio/webm" });
    blobs = [];

    if (blob.size >= MIN_CHUNK_BYTES) {
      onChunkReady({ blob, index: chunkIndex++, hasSound: hasActivityInSegment });
    }

    if (isStopping) {
      onFinalStop?.();
    } else if (!isPaused) {
      startSegment(); // immediately begin next segment
    }
    // If paused: do not start next segment; wait for resume()
  }

  /** Create and start a fresh MediaRecorder (complete WebM per segment). */
  function startSegment(): void {
    hasActivityInSegment = false;
    blobs = [];
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) blobs.push(e.data);
    };
    recorder.onstop = onSegmentStop;
    recorder.start();
    mr = recorder;
  }

  /** Stop the active segment; onSegmentStop handles continuation or teardown. */
  function stopActiveSegment(): void {
    if (mr !== null && mr.state !== "inactive") {
      mr.stop();
    }
  }

  /** Stop current segment and start fresh; only if speech was detected. */
  function rotateSegment(): void {
    if (!hasActivityInSegment) return;
    silenceStartMs = null;
    stopActiveSegment();
    // startSegment() is called by onSegmentStop after the old recorder stops
  }

  function startRotationInterval(): ReturnType<typeof setInterval> {
    return setInterval(() => {
      if (!isStopping && !isPaused) rotateSegment();
    }, ROTATION_INTERVAL_MS);
  }

  // ─── Start first segment ───
  startSegment();

  // ─── 30 s rotation ───
  rotationInterval = startRotationInterval();

  // ─── Silence detection ───
  const { context: audioContext, read: readLevel } = createLevelReader(stream);

  const silenceInterval = setInterval(() => {
    if (mr?.state !== "recording" || isStopping || isPaused) return;

    const { level, isSilent } = readLevel();
    options?.onVolumeLevel?.(level, isSilent);

    if (!isSilent) {
      // Audio detected
      silenceStartMs = null;
      hasActivityInSegment = true;
    } else if (hasActivityInSegment) {
      // Post-speech silence: run the timer
      if (silenceStartMs === null) {
        silenceStartMs = Date.now();
      } else if (Date.now() - silenceStartMs >= SILENCE_DURATION_MS) {
        rotateSegment();
        silenceStartMs = null;
      }
    }
    // silence with no prior activity → nothing to emit
  }, SILENCE_POLL_MS);

  state = {
    pause() {
      if (isPaused || isStopping) return;
      isPaused = true;
      // Clear rotation so it doesn't fire during pause
      if (rotationInterval !== null) {
        clearInterval(rotationInterval);
        rotationInterval = null;
      }
      silenceStartMs = null;
      // Emit current partial chunk if it has speech, then stop the segment
      stopActiveSegment();
      void audioContext.suspend();
    },

    resume() {
      if (!isPaused || isStopping) return;
      isPaused = false;
      void audioContext.resume();
      startSegment();
      rotationInterval = startRotationInterval();
    },

    stopAll(onDone) {
      isStopping = true;
      isPaused = false;
      if (rotationInterval !== null) {
        clearInterval(rotationInterval);
        rotationInterval = null;
      }
      onFinalStop = () => {
        clearInterval(silenceInterval);
        void audioContext.close();
        releaseStream(stream);
        state = null;
        countRecording(-1);
        onDone();
      };
      // When paused, mr is already inactive: call onFinalStop directly
      // instead of waiting for onstop (which will never fire).
      if (mr !== null && mr.state !== "inactive") {
        mr.stop();
      } else {
        onFinalStop();
      }
    },
  };
}

/**
 * Stop recording. Resolves after the final chunk (if any) has been emitted
 * to onChunkReady, so callers can safely await all transcriptions after this.
 */
export function stopRecording(): Promise<void> {
  return new Promise((resolve) => {
    if (state === null) {
      resolve();
      return;
    }
    state.stopAll(resolve);
  });
}

/** Pause recording: emits the current partial chunk and suspends audio. */
export function pauseRecording(): void {
  state?.pause();
}

/** Resume a paused recording session. */
export function resumeRecording(): void {
  state?.resume();
}
