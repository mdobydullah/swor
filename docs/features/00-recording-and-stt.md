# Recording & Speech-to-Text

## Overview

Swor supports multiple STT (speech-to-text) providers. Users choose their provider in Settings and the app routes audio accordingly.

---

## STT Providers

| Provider | Engine | Cost | Best For |
|----------|--------|------|----------|
| **On-device** | TinyASR (Zipformer, runs in the Rust process) | Free | Offline use, privacy. The default for new installs. Runs only in the desktop app |
| **OpenAI** | gpt-4o-mini-transcribe | Pay per minute | Best accuracy |
| **Groq** | Whisper Large v3 Turbo | Free tier | Fast, accurate. The default in browser dev mode |
| **Custom** | Any endpoint with an OpenAI-compatible `/v1/audio/transcriptions` | Varies | Self-hosted Whisper servers |
| **Device** | Web Speech API (built into the webview or browser) | Free | Fallback only, see [Device STT](#device-stt-web-speech-api) |

### Default provider

New installs start with On-device. Browser dev mode, where it can't run, starts with Groq. The default lives in `settingsStore` and is only saved once the user changes a setting. Saved settings keep their provider. Settings saved before that field existed mean Groq.

### Provider Configuration

Settings store fields:

```typescript
interface STTConfig {
  provider: "device" | "openai" | "groq" | "custom" | "local"
  apiKey?: string
  model?: string
  endpoint?: string       // custom only
  language: string        // a language code or "auto"
  languages: SavedLanguage[]  // the user's languages
}
```

### API STT Endpoints

| Provider | Endpoint |
|----------|----------|
| OpenAI | `POST https://api.openai.com/v1/audio/transcriptions` |
| Groq | `POST https://api.groq.com/openai/v1/audio/transcriptions` |
| Custom | `POST {customEndpoint}/v1/audio/transcriptions` (a trailing `/v1` in the setting is fine) |

Audio only ever goes to the selected provider. `transcribeChunk` gets its URL and key from `resolveProvider` (`src/lib/providerSetup.ts`), as [text cleanup](01-ai-text-cleanup.md#when-cleanup-is-not-set-up) does. It rejects without sending anything when a cloud key is missing or a custom endpoint is blank or not a full `http://` or `https://` URL. `describeSTTProblem(config, models)` gives the reason up front, including a [language](05-multi-language.md#status-per-engine) the engine can't handle; the Record page, Notes and quick record check it before recording starts.

All use the same OpenAI-compatible multipart form format:

```
FormData:
  file: audio blob (filename: "audio.webm")
  model: <model name>
  language: <code> (omitted for auto-detect; custom codes are sent as they are)
  response_format: "text"
Headers:
  Authorization: Bearer <api-key>
```

### STT Models

**Groq:**
| Model | Notes |
|-------|-------|
| `whisper-large-v3-turbo` | 216x real-time speed (recommended) |
| `whisper-large-v3` | High accuracy |
| `distil-whisper-large-v3-en` | Lightweight, English only |

**OpenAI:**
| Model | Notes |
|-------|-------|
| `gpt-4o-mini-transcribe` | Fast, affordable (default) |
| `gpt-4o-transcribe` | Best accuracy |
| `whisper-1` | Legacy stable |

---

## On-device STT (TinyASR)

Provider `"local"` transcribes inside the Tauri process with [TinyASR](https://huggingface.co/TelegramMessenger/TinyASR). It needs no API key and no network after the model download. Recording and chunking are the same as for API providers; only what happens to each chunk differs.

**Flow per chunk** (`localSttService.ts` → `src-tauri/src/commands/asr.rs`):

1. The recorder blob (webm/mp4) is decoded in the webview to 16 kHz mono Float32 PCM (`decodeAudioData` on a 16 kHz `OfflineAudioContext`, with a JS resample fallback).
2. The samples go to Rust as a raw IPC body: `invoke("asr_transcribe", bytes, { headers: { "x-asr-language": "<code>" | "auto", "x-asr-candidates": "en,bn,es" } })`.
3. Rust runs TinyASR's full-context pass on a dedicated worker thread and returns `{ text, language }`.

**Models** are downloaded on demand from Settings → Transcription → On-device, into `<app data>/models/tinyasr/`. Downloads are pinned to a Hugging Face revision and verified by SHA-256, then unpacked (TinyASR reads uncompressed files only).

| Pack | Languages | Download |
|------|-----------|----------|
| `bn` | Bangla | ~36 MB |
| `en-es-it-pt` | English, Spanish, Italian, Portuguese | ~32 MB |

The first download also fetches Silero VAD and the tinylid language-ID model (~6 MB together). To offer another pack, add a row to the catalog in `asr.rs`.

**Language:** TinyASR recognises exactly one language per chunk. With a fixed language the matching installed pack is used. With `auto`, the frontend sends all of the user's languages as candidates (`x-asr-candidates` or the `candidates` argument of `asr_check_ready`). Rust ignores those no installed pack covers. With one left, it is used directly; with several, tinylid picks one per chunk; with none, the result is the "No on-device model installed" error. More candidates give tinylid more ways to be wrong, most of all on short clips, so users should only list languages they speak. Speech in a language that is not a candidate is transcribed as one that is. Mixed Bangla-English speech within one chunk is therefore transcribed as a single language.

**Before recording:** `useSTTReadiness` reads the model list from the query cache, so the Record page and Notes know up front whether the language can be transcribed. Until the list has loaded they show nothing special. Pressing record then does nothing. The list is refreshed after a download or deletion, so the page becomes ready by itself. Without a model the Record page shows "Download a model to start", the models that cover the user's languages with their sizes and a button to Settings → Transcription. A new install has only English in its list, so that is the English, Spanish, Italian, Portuguese model.

**After a download**, the model's row offers to add its languages to the user's list. Nothing is added automatically.

**Commands:** `asr_list_models`, `asr_download_model` (emits `asr-download-progress`), `asr_delete_model`, `asr_check_ready` (is a model installed for this language? same errors as `asr_transcribe`, loads nothing), `asr_transcribe`.

The Whisper hallucination filter and the 429 retry do not apply to this provider.

---

## Device STT (Web Speech API)

Settings has no option for this engine. It is used in two cases:

- The custom transcription endpoint is a local Ollama (`localhost:11434`), which can't transcribe audio. The Record page says so.
- Settings saved or exported by an older version have `sttEngine: "device"`.

The webview or browser decides where recognition runs. It may send audio to its vendor.

How it works:

- Uses `SpeechRecognition` / `webkitSpeechRecognition`
- `continuous: true`: keeps listening until user stops
- `interimResults: true`: shows live partial results while speaking (Record page only)
- Language mapping: `Auto` -> browser default, otherwise the BCP-47 tag in the [catalog](05-multi-language.md#data)
- The Record page asks for the microphone first, to show a clear error when access is denied. It releases it at once, because recognition opens its own
- Ending a recording detaches the recognizer before aborting it, so its `onend` can't restart it
- Auto-restarts on silence (Web Speech API stops after pauses)
- Not available in background/quick-record mode

### Limitations

- Bangla support is unreliable in most browsers
- Auto-detect defaults to English for device STT
- Quality varies by browser and OS

---

## Audio Recording & Chunking

### audioRecorderService.ts

Handles recording and chunking, independent of STT provider:

- **MediaRecorder** with mime priority: `audio/webm;codecs=opus` > `audio/mp4` > `audio/webm`
- **Time-based chunks:** Every 30 seconds by stopping and restarting the recorder, so that each chunk is a complete file
- **Silence-based chunks:** Volume below threshold for 1.5 seconds triggers a chunk
- **Volume detection:** `AudioContext` + `AnalyserNode`, sampled every 100ms
- **Volume level callback:** `onVolumeLevel(level)`, used by the Record screen's [level meter](#level-meter) and the float window visualizer

### Chunk Processing

1. Chunks are sent to the STT API **in parallel** as they arrive
2. Results stream to the UI progressively
3. On stop, `Promise.allSettled` waits for all pending chunks
4. Results are joined **in order** to produce the final raw text
5. Failed chunks (after one retry) add no text to the transcript. The main recording page marks the chunk as failed and shows the reason. The transcript page repeats it (see [When a chunk fails](#when-a-chunk-fails)). Quick record [shows the reason](03-floating-volume-window.md#when-something-goes-wrong) when it ends

### Chunk Status UI

The transcript card on the Record screen has a progress strip: one segment per chunk (pending, done, failed) and a sentence such as "2 of 3 parts transcribed, 1 failed". The reason for a failure appears below the card.

### Level Meter

While recording, the transcript card's header shows the last 4.5 seconds of microphone level beside the timer: a flat dotted line in silence, still and grey when paused, absent in every other state. With `prefers-reduced-motion` it is a still row of bars that lights up with the level.

- `useRecording` returns `subscribeToLevel(listener)`. The level is never React state, so it causes no renders.
- `LevelMeter.tsx` draws it with `src/lib/levelHistory.ts`, which the [floating pill](03-floating-volume-window.md) also uses. Changes there affect both.
- Browser speech recognition has no meter: it reports no level. Opening a second microphone stream beside it could disturb recognition.

### Active Engine

The strip above the transcript card shows engine, language, tone and actions. The engine cell opens Settings → Transcription. Names come from `src/lib/engines.ts`.

---

## Recording Flow (Main Page)

1. User taps mic button
2. Determine STT provider from settings. If it isn't set up (`setupProblem` in `useRecording`), stop here
3. Request mic permission (show error if denied)
4. If device: start Web Speech API
5. If API: start MediaRecorder with chunking, send chunks in parallel
6. Show live transcript + chunk status
7. User taps mic again to stop
8. Navigate to `/transcript/:id` with raw text

### Cancel

A "Cancel" button appears beside the stop button during recording. Clicking it:
- Stops recording immediately
- Clears all transcript text
- Resets timer and chunk status
- Stays on the recording page (no navigation)
- Shows "Recording cancelled" toast

### Ending before it began

The microphone prompt can stay open for a while. Each start has an `AbortController`: cancelling, stopping or leaving the page aborts it. If the microphone is granted after that, it is released and nothing starts. Stopping at that point discards the recording, as there is nothing to transcribe. Leaving the page always ends the recording.

---

## Error Handling

| Error | Behavior |
|-------|----------|
| No API key or a custom endpoint that is blank or not a full URL | Recording doesn't start and nothing is sent. Record page: the reason, with a button that opens Settings → Transcription. Notes: warning above the toolbar. Quick record: notice before recording starts |
| No on-device model for the language, a language the engine can't handle or one no longer in the user's list | Recording doesn't start, as above. The button opens the Settings section that fixes it |
| 401 Unauthorized | "Groq didn't accept your API key. Check it in Settings → Transcription." |
| 429 Rate limit | Wait 2s, retry once automatically, then report the rate limit, usage limit or used-up quota |
| Other HTTP errors | A plain sentence from `src/lib/apiError.ts`, shared with [text cleanup](01-ai-text-cleanup.md#error-handling) |
| Chunk failed after retry | Skip, mark as ✗, continue with other chunks. The transcript page shows the reason. Quick record: paste the rest, show the reason |
| Network error | "Couldn't reach Groq. Check your internet connection." For a custom endpoint: check that it's running and its URL |
| Mic permission denied | "Microphone access denied. On macOS open System Settings → Privacy & Security → Microphone and allow this app." |
| Browser not supported | "Your browser doesn't support voice recording. Please use Chrome or Edge." |

### When a chunk fails

`useRecording` stores the first failure on the transcript session (`transcriptionFailure` in `transcriptStore`), because the transcript page opens as soon as the last chunk settles:

- **Some text:** a warning above the text says part of the recording is missing and why.
- **No text:** an error with the reason and a "Record again" button replaces the transcript. "No speech was captured" only appears when nothing failed.

The failure lives in memory only. It is not part of `Transcript`, so a transcript reopened from History after a restart no longer shows it.

---

## Hallucination Filtering

Whisper sometimes invents phrases for silence. `removeWhisperHallucinations` in `sttService.ts` drops such a phrase when it is all a chunk contains, for example "Thank you.", "Thanks for watching." or "ধন্যবাদ।". The same words inside real speech are kept. The list is `WHISPER_HALLUCINATIONS` and has English and Bangla phrases only.
