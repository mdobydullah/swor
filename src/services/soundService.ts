import { useSettingsStore } from "../stores/settingsStore";

export type Cue = "start" | "stop" | "cancel" | "error";

interface Notes {
  /** Frequencies in Hz, played one after another. */
  notes: readonly number[];
  noteSeconds: number;
}

/** Up for start, down for stop. The start is the shortest, because recording waits for it. */
const CUES: Record<Cue, Notes> = {
  start: { notes: [660, 990], noteSeconds: 0.035 },
  stop: { notes: [990, 660], noteSeconds: 0.05 },
  cancel: { notes: [440], noteSeconds: 0.09 },
  error: { notes: [330, 330], noteSeconds: 0.11 },
};

/** Quiet next to other apps, on top of the system volume. */
const PEAK = 0.08;
const FADE_SECONDS = 0.006;
/** How long anything waits for a sound that doesn't come, for example without an output device. */
const GIVE_UP_MS = 400;
/** Bluetooth can report more. A microphone doesn't hear headphones, so that isn't worth waiting for. */
const MAX_OUTPUT_LATENCY_MS = 60;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function playNotes(
  context: AudioContext,
  output: GainNode,
  { notes, noteSeconds }: Notes
): Promise<void> {
  const oscillator = context.createOscillator();
  oscillator.connect(output);
  const ended = new Promise<void>((resolve) => {
    oscillator.onended = () => resolve();
  });
  const { gain } = output;
  const start = context.currentTime;
  notes.forEach((frequency, i) => {
    const from = start + i * noteSeconds;
    const to = from + noteSeconds;
    oscillator.frequency.setValueAtTime(frequency, from);
    // From and to zero, as a tone that starts or ends at full volume clicks
    gain.setValueAtTime(0, from);
    gain.linearRampToValueAtTime(PEAK, from + FADE_SECONDS);
    gain.setValueAtTime(PEAK, to - FADE_SECONDS * 2);
    gain.linearRampToValueAtTime(0, to);
  });
  oscillator.start(start);
  oscillator.stop(start + notes.length * noteSeconds);
  await ended;
  // Rendered isn't heard yet. Not every engine knows by how much.
  await wait(Math.min((context.outputLatency || 0) * 1_000, MAX_OUTPUT_LATENCY_MS));
}

/**
 * Play a short sound if the user wants them. Resolves once it can't be heard any more and never
 * rejects: a recording doesn't fail for want of a sound.
 */
export async function playCue(cue: Cue): Promise<void> {
  if (!useSettingsStore.getState().recordingSounds) return;
  try {
    const context = new AudioContext();
    const output = context.createGain();
    output.connect(context.destination);
    await Promise.race([playNotes(context, output, CUES[cue]), wait(GIVE_UP_MS)]);
    // A sound that is late must not come after all
    output.disconnect();
    void context.close();
  } catch {
    // No audio output
  }
}
