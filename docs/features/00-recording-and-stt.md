# Recording & Speech-to-Text

## Overview

Swor supports multiple STT (speech-to-text) providers. Users choose their provider in Settings and the app routes audio accordingly.

---

## STT Providers

| Provider | Engine | Cost | Best For |
|----------|--------|------|----------|
| **On-device** | TinyASR (Zipformer, runs in the Rust process) | Free | Offline use, privacy. The default for new installs. Runs only in the desktop app |
| **OpenAI** | gpt-transcribe | Pay per minute | Best accuracy |
| **Groq** | Whisper Large v3 Turbo | Free tier | Fast, accurate. The default in browser dev mode |
| **Custom** | Any endpoint with an OpenAI-compatible `/audio/transcriptions` | Varies | Self-hosted Whisper servers. [Ollama doesn't work](#ollama) |

### Default provider

New installs start with On-device. Browser dev mode, where it can't run, starts with Groq. The default lives in `settingsStore` and is saved with the other settings. Saved settings keep their provider. Settings saved before that field existed mean Groq.

### Provider Configuration

Settings store fields:

```typescript
interface STTConfig {
  provider: "openai" | "groq" | "custom" | "local"
  apiKey: string          // empty for on-device, like model and endpoint
  model: string
  endpoint: string        // custom only
  language: string        // a language code or "auto"
  languages: SavedLanguage[]  // the user's languages
  dictionary: Dictionary  // terms and replacements
}
```

### API STT Endpoints

| Provider | Endpoint |
|----------|----------|
| OpenAI | `POST https://api.openai.com/v1/audio/transcriptions` |
| Groq | `POST https://api.groq.com/openai/v1/audio/transcriptions` |
| Custom | `POST {customEndpoint}/audio/transcriptions` |

A custom endpoint on another computer needs `https://`. Swor sends audio through the Tauri http plugin, whose scope in `src-tauri/capabilities/default.json` allows plain `http://` for `localhost` and `127.0.0.1` only. For any other `http://` address `describeSTTProblem` says so before recording starts and Settings shows it below the field. Text cleanup doesn't go through that plugin, so there an `http://` address on the local network works.

A custom endpoint is the exact base URL, as for cleanup. It usually ends in `/v1`. Older versions added `/v1` when it was missing, so an endpoint saved or exported by one gets it once, unless it already has a version in its path.

Audio only ever goes to the selected provider. `transcribeChunk` gets its URL, key and model from `resolveProvider` (`src/lib/providerSetup.ts`), as [text cleanup](01-ai-text-cleanup.md#when-cleanup-is-not-set-up) does. It rejects without sending anything when a cloud key is missing, a custom endpoint is blank, not a full `http://` or `https://` URL or a local [Ollama](#ollama), plain `http://` to another computer or a custom endpoint has no model. `describeSTTProblem(config, models)` gives the reason up front, including a [language](05-multi-language.md#status-per-engine) the engine can't handle; the Record page, Notes and quick record check it before recording starts.

All use the same OpenAI-compatible multipart form format:

```
FormData:
  file: audio blob (filename: "audio.mp4" for MP4 recordings, which macOS usually makes, else "audio.webm")
  model: <model name>
  language: <code> (omitted for auto-detect; custom codes are sent as they are)
  prompt: <dictionary terms> (omitted without terms)
  response_format: "text"
Headers:
  Authorization: Bearer <api-key>
```

`gpt-transcribe` differs from the older models, according to [OpenAI's API reference](https://developers.openai.com/api/reference/resources/audio/subresources/transcriptions/methods/create): it takes `languages[]` instead of `language` and answers with `response_format: "json"` only. `doTranscribe` handles both.

### Ollama

Ollama's `/v1/audio/transcriptions` reads WAV and MP3 audio. Swor records WebM or MP4, so Ollama can't transcribe its recordings. A custom endpoint that is a local Ollama counts as not set up: "Ollama can't transcribe Swor's recordings. Choose another engine in Settings → Transcription."

`isLocalOllama` (`src/lib/providerSetup.ts`) goes by the URL alone: port 11434 on `localhost`, `127.0.0.1`, `[::1]` or `0.0.0.0`. Local speech servers on other ports work. An Ollama on another port or computer isn't recognised, so recording starts and the server's error is shown. A speech server on local port 11434 has to move to another port.

Ollama works for [text cleanup](01-ai-text-cleanup.md).

### STT Models

The models to choose from come from the provider itself, see [Model Lists](02-settings.md#model-lists). New installs start with `gpt-transcribe` for OpenAI and `whisper-large-v3-turbo` for Groq. Recording never asks for a list of models.

---

## On-device STT (TinyASR)

Provider `"local"` transcribes inside the Tauri process with [TinyASR](https://huggingface.co/TelegramMessenger/TinyASR). It needs no API key and no network after the model download. Recording and chunking are the same as for API providers; only what happens to each chunk differs.

**Flow per chunk** (`localSttService.ts` → `src-tauri/src/commands/asr.rs`):

1. The recorder blob (webm/mp4) is decoded in the webview to 16 kHz mono Float32 PCM (`decodeAudioData` on a 16 kHz `OfflineAudioContext`, with a JS resample fallback).
2. The samples go to Rust as a raw IPC body: `invoke("asr_transcribe", bytes, { headers: { "x-asr-language": "<code>" | "auto", "x-asr-candidates": "en,bn,es" } })`. With [dictionary](08-dictionary.md) terms there is also `x-asr-terms`.
3. Rust runs TinyASR's full-context pass on a dedicated worker thread and returns `{ text, language }`.

**Models** are downloaded on demand from Settings → Transcription → On-device, into `<app data>/models/tinyasr/`. Downloads are pinned to a Hugging Face revision and verified by SHA-256, then unpacked (TinyASR reads uncompressed files only).

All 38 packs published at that revision are offered. They cover 74 languages. The download is 30 to 40 MB per pack. It is compressed, so an installed pack takes more space. The catalog with sizes and hashes is `src-tauri/src/commands/asr_packs.rs`. How well each pack transcribes hasn't been checked by Swor.

The first download also fetches Silero VAD and the tinylid language-ID model (~6 MB together). When the pinned revision changes, sizes and hashes have to come from that revision's file list on Hugging Face (`/api/models/TelegramMessenger/TinyASR/tree/<revision>/models`).

**Languages in several packs:** the first installed pack in the catalog's order is used, whatever else is installed. Only three languages are shared:

| Language | Order of preference |
|----------|---------------------|
| Bangla | `bn` (made for Bangla alone), `gu-bn-pa-si-or-as` |
| Persian | `fa` (made for Persian alone), `en-fa` |
| English | `en-ru-uk` (what upstream uses and measures its English with), `en-es-it-pt`, `en-km`, `en-fa` |

**What the app suggests** (`suggestPacks` in `src/lib/languages.ts`): as few packs as cover those of the user's languages that have no installed pack. Between equals the order above decides. For English alone that is `en-ru-uk`, for English and Spanish `en-es-it-pt`.

**Variants:** Kurdish (`ku`) is Kurmanji or Sorani, whichever tinylid hears, also when Kurdish is chosen as the language. Norwegian Nynorsk (`nn`) uses the Nynorsk spelling of the Norwegian pack. Chinese is written in simplified, Serbian in Cyrillic and Uzbek in Latin letters.

**Language:** TinyASR recognises exactly one language per chunk. With a fixed language the matching installed pack is used. With `auto`, the frontend sends all of the user's languages as candidates (`x-asr-candidates` or the `candidates` argument of `asr_check_ready`). Rust ignores those no installed pack covers. With one left, it is used directly; with several, tinylid picks one per chunk; with none, the result is the "No on-device model installed" error. More candidates give tinylid more ways to be wrong, most of all on short clips, so users should only list languages they speak. Speech in a language that is not a candidate is transcribed as one that is. Mixed Bangla-English speech within one chunk is therefore transcribed as a single language.

**Before recording:** `useSTTReadiness` reads the model list from the query cache, so the Record page and Notes know up front whether the language can be transcribed. Until the list has loaded they show nothing special. Pressing record then does nothing. The list is refreshed after a download or deletion, so the page becomes ready by itself. Without a model the Record page shows "Download a model to start", the suggested models with their sizes and a button to Settings → Transcription. A new install has only English in its list, so that is the English, Russian, Ukrainian model.

**After a download**, the model's row offers to add its languages to the user's list. Nothing is added automatically.

**Commands:** `asr_list_models`, `asr_download_model` (emits `asr-download-progress`), `asr_delete_model`, `asr_check_ready` (is a model installed for this language? same errors as `asr_transcribe`, loads nothing), `asr_transcribe`.

The Whisper hallucination filter, the timeout and the retry do not apply to this provider.

---

## Dictionary

`transcribeChunk` gives the engine the user's terms as a hint and applies the replacements to what comes back, for every engine. See [Dictionary](08-dictionary.md).

---

## Audio Recording & Chunking

### audioRecorderService.ts

Handles recording and chunking, independent of STT provider. It is the only user of `openMicrophone()`, see [Microphone](#microphone):

- **MediaRecorder** with mime priority: `audio/webm;codecs=opus` > `audio/mp4` > `audio/webm`
- **Time-based chunks:** Every 30 seconds by stopping and restarting the recorder, so that each chunk is a complete file
- **Silence-based chunks:** Silence for 1.5 seconds after speech triggers a chunk
- **Long silence:** a chunk without any sound is cut after 5 minutes. As the 30-second timer does it, no chunk is longer than 5.5 minutes: 5.3 MB at the 128 kbit/s Chromium records with. Providers accept 25 MB. Quick record doesn't send silent chunks. Record and Notes do, so that a very quiet voice isn't lost
- **Volume detection:** `AudioContext` + `AnalyserNode`, sampled every 100ms
- **Silence:** a sample quieter than the limit the user's [sensitivity](#sensitivity) gives. This is the only definition of silence. Quick record's auto-stop and the hallucination filter use it too
- **Chunks:** `{ blob, index, hasSound }`. `hasSound` is false when the whole chunk was silent
- **Volume level callback:** `onVolumeLevel(level, isSilent)`, used by the Record screen's [level meter](#level-meter) and the float window visualizer

### Sensitivity

`sensitivity` in `settingsStore` decides how loud something has to be to count as sound. `src/lib/silence.ts` turns it into a limit for the RMS of each sample:

| Setting | Limit |
|---------|-------|
| Low | 0.025. For noisy rooms |
| Medium (default) | 0.01. What Swor always used before there was a setting |
| High | 0.004. For a quiet voice or microphone |
| Automatic | 2.5 times the noise of the room, never below High or above Low |

**Automatic** takes the quietest fifth of the last 10 seconds as the noise of the room. It is Medium during the first second. It follows noise that starts within about 8 seconds and noise that stops within about 2. A room louder than Low never counts as silence, whatever the setting.

Medium is the default because Automatic lowers the limit in a quiet room. Breathing and rustling can then count as sound, so a recording takes longer to stop by itself. In simulated recordings with such noises it stopped after 5.9 instead of 2.9 seconds.

Settings → System shows the live level on a bar with a line at the limit, while the microphone is open there. The levels shown elsewhere don't depend on the sensitivity.

### Microphone

`microphoneService.ts` decides which microphone is used. Record, Notes, quick record and the level in Settings all open it through `openMicrophone()`.

- **The choice** (`microphone` in `settingsStore`) is a device id with its label. Null is the system default.
- **Not connected:** the chosen device is asked for with `deviceId: { exact }`. If it is missing (`OverconstrainedError` or `NotFoundError`), the system default is used and the user is told: "“AirPods” isn't connected, so the system default microphone is used." Record and Notes show it while recording, quick record in the notice at the end. It is said once, until the device is back, another is chosen or the app restarts. The choice is kept, so the device is used again when it returns.
- **Names:** WebKit hides ids and names until the page has used a microphone. Before that it lists one device without a name. `listMicrophones()` returns null then and Settings offers "Show microphones".
- **Level in Settings** (`useMicrophoneCheck`): the microphone is open only while Settings → System is on screen, the window has the focus and nothing is being recorded. A recording closes it before it opens its own. It never causes the macOS permission prompt by itself.

### Chunk Processing

1. Chunks are sent to the STT API **in parallel** as they arrive
2. Results stream to the UI progressively
3. On stop, `Promise.allSettled` waits for all pending chunks
4. Results are joined **in order** to produce the final raw text
5. Failed chunks add no text to the transcript. The main recording page marks the chunk as failed and shows the reason. The transcript page repeats it (see [When a chunk fails](#when-a-chunk-fails)). Quick record [shows the reason](03-floating-volume-window.md#when-something-goes-wrong) when it ends

### Record Screen

One line at the top names the engine, language, tone and actions in every state. The engine opens Settings → Transcription. The others open their menus. Engine names come from `src/lib/engines.ts`. Below it the screen has two states:

- **Idle:** the start button in the middle, with the dictation shortcut under it. When transcription isn't set up, the button turns grey and the reason, with the button that fixes it, takes the place of the shortcut. The text of the last recording stays at the bottom, with a button that opens its transcript.
- **Recording:** the text, from the top of the screen, with the controls in a dark pill at the bottom (`RecordDock.tsx`): cancel, state, level, time, pause and stop. The pill has the parts and the look of the [floating pill](03-floating-volume-window.md). It stays while the last parts are transcribed, until the transcript opens.

`LiveTranscript.tsx` shows the text. An amber caret follows the last delivered text. It blinks while more text can arrive and stands still when paused or with `prefers-reduced-motion`. New text scrolls into view unless the user scrolled up. Only the new part is announced to screen readers.

`useHandoff.ts` moves the start button into the stop button's place and back on cancel with one 180 ms transform. It also passes on the keyboard focus. With `prefers-reduced-motion` nothing moves.

**Space** starts and stops while nothing has the focus and no menu or dialog is open. There is no key for cancelling, because it can't be undone.

### Chunk Status UI

While a part is being transcribed or after one has failed, a line above the pill shows one segment per chunk (pending, done, failed) and a sentence such as "2 of 3 parts transcribed, 1 failed". It appears after 400 ms, so quick parts don't flash. The reason for a failure appears above that line.

### Level Meter

While recording, the pill shows the last 4.5 seconds of microphone level: a flat dotted line in silence, still and dimmed when paused, absent in every other state. With `prefers-reduced-motion` it is a still row of bars that lights up with the level.

- `useRecording` returns `subscribeToLevel(listener)`. The level is never React state, so it causes no renders.
- `LevelMeter.tsx` draws it with `src/lib/levelHistory.ts`, which the floating pill also uses. Changes there affect both.

---

## Recording Flow (Main Page)

1. User clicks the start button or presses Space
2. Determine STT provider from settings. If it isn't set up (`setupProblem` in `useRecording`), stop here
3. Request mic permission (show error if denied)
4. Start MediaRecorder with chunking, send chunks in parallel
5. Show live transcript + chunk status
6. User clicks stop or presses Space
7. Navigate to `/transcript/:id` with raw text

### Cancel

The pill has a cancel button (×) at its left end during recording. Clicking it:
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
| No API key, no model for a custom endpoint or an endpoint that is blank, not a full URL or a local Ollama | Recording doesn't start and nothing is sent. Record page: the reason, with a button that opens Settings → Transcription. Notes: warning above the toolbar. Quick record: notice before recording starts |
| No on-device model for the language, a language the engine can't handle or one no longer in the user's list | Recording doesn't start, as above. The button opens the Settings section that fixes it |
| 401 Unauthorized | "Groq didn't accept your API key. Check it in Settings → Transcription." |
| 429 Rate limit | [Retried once](#timeout-and-retry), then report the rate limit, usage limit or used-up quota |
| Other HTTP errors | A plain sentence from `src/lib/apiError.ts`, shared with [text cleanup](01-ai-text-cleanup.md#error-handling) |
| Chunk failed | Skip, mark as ✗, continue with other chunks. The transcript page shows the reason. Quick record: paste the rest, show the reason |
| Network error | "Couldn't reach Groq. Check your internet connection." For a custom endpoint: check that it's running and its URL |
| No answer in time | "Groq didn't respond in time. Try again in a few minutes." For a custom endpoint: "Your custom endpoint didn't respond in time. Check that it's running properly, then try again." |
| Chosen microphone not connected | The system default is used, with a [warning](#microphone) |
| Mic permission denied | "Microphone access denied. On macOS open System Settings → Privacy & Security → Microphone and allow this app." On Windows: "Microphone access denied. On Windows open Settings → Privacy & security → Microphone and let desktop apps use your microphone." |

### Timeout and retry

A request has 15 seconds to connect and 120 seconds in total, reading the reply included.

`transcribeChunk` is the only place that retries. It tries once more after 2 seconds, only when that can help: no connection, a timeout, 429 or 5xx. Any other error, such as a wrong key, is reported at once. The one exception is a server that refuses the [dictionary hint](08-dictionary.md#hint-for-the-speech-model): it gets the same request without it.

### When a chunk fails

`useRecording` stores the first failure on the transcript session (`transcriptionFailure` in `transcriptStore`), because the transcript page opens as soon as the last chunk settles:

- **Some text:** a warning above the text says part of the recording is missing and why.
- **No text:** an error with the reason and a "Record again" button replaces the transcript. "No speech was captured" only appears when nothing failed.

The failure lives in memory only. It is not part of `Transcript`, so a transcript reopened from History after a restart no longer shows it.

---

## Hallucination Filtering

Whisper sometimes invents phrases for silence, such as "Thank you." or "Thanks for watching.". `transcribeChunk` drops one only when all of this is true:

- The model's name contains "whisper"
- The recorder heard nothing louder than silence in the whole chunk, so a phrase that was spoken is always kept
- The phrase is all the chunk contains
- The phrase belongs to the chosen language. With Auto-detect, any language in the list counts

The phrases are in `src/lib/whisperHallucinations.ts`, by language. There are English and Bangla ones only.
