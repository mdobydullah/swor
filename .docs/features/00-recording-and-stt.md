# Recording & Speech-to-Text

## Overview

Swor supports multiple STT (speech-to-text) providers. Users choose their provider in Settings, and the app routes audio accordingly.

---

## STT Providers

| Provider | Engine | Cost | Best For |
|----------|--------|------|----------|
| **Device** | Web Speech API (browser built-in) | Free | Quick testing, English |
| **Groq** | Whisper Large v3 Turbo | Free tier | Fast, accurate, recommended default |
| **OpenAI** | gpt-4o-mini-transcribe | Pay per minute | Best accuracy |
| **Custom** | Any OpenAI-compatible endpoint | Varies | Ollama, LM Studio, self-hosted |

### Provider Configuration

Settings store fields:

```typescript
interface STTConfig {
  provider: "device" | "openai" | "groq" | "custom"
  apiKey?: string
  model?: string
  endpoint?: string       // custom only
  language: "en" | "bn" | "auto"
}
```

### API STT Endpoints

| Provider | Endpoint |
|----------|----------|
| OpenAI | `POST https://api.openai.com/v1/audio/transcriptions` |
| Groq | `POST https://api.groq.com/openai/v1/audio/transcriptions` |
| Custom | `POST {customEndpoint}/v1/audio/transcriptions` |

All use the same OpenAI-compatible multipart form format:

```
FormData:
  file: audio blob (filename: "audio.webm")
  model: <model name>
  language: "bn" | "en" | undefined (omit for auto-detect)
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
| `distil-whisper-large-v3` | Lightweight |

**OpenAI:**
| Model | Notes |
|-------|-------|
| `gpt-4o-mini-transcribe` | Fast, affordable (default) |
| `gpt-4o-transcribe` | Best accuracy |
| `whisper-1` | Legacy stable |

---

## Device STT (Web Speech API)

Used when provider is "device" or as a fallback:

- Uses `SpeechRecognition` / `webkitSpeechRecognition`
- `continuous: true` — keeps listening until user stops
- `interimResults: true` — shows live partial results while speaking
- Language mapping: `Auto` -> browser default, `EN` -> `"en-US"`, `BN` -> `"bn-BD"`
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
- **Time-based chunks:** Every 30 seconds (`timeslice: 30000`)
- **Silence-based chunks:** Volume below threshold for 1.5 seconds triggers a chunk
- **Volume detection:** `AudioContext` + `AnalyserNode`, sampled every 100ms
- **Volume level callback:** `onVolumeLevel(level, elapsed)` — used by the float window visualizer

### Chunk Processing

1. Chunks are sent to the STT API **in parallel** as they arrive
2. Results stream to the UI progressively
3. On stop, `Promise.allSettled` waits for all pending chunks
4. Results are joined **in order** to produce the final raw text
5. Failed chunks (after one retry) are marked `[chunk N unavailable]`

### Chunk Status UI

During API recording, small status pills appear below the mic button:

| Status | Display |
|--------|---------|
| Pending | Grey spinner pill: "Chunk 1..." |
| Done | Indigo pill: "Chunk 1 ✓" |
| Error | Red pill: "Chunk 1 ✗" |

### STT Engine Badge

Below the mic button, a badge shows the active engine:

- Device STT -> grey
- OpenAI STT -> indigo
- Groq STT -> orange
- Custom STT -> purple

---

## Recording Flow (Main Page)

1. User taps mic button
2. Request mic permission (show error if denied)
3. Determine STT provider from settings
4. If device: start Web Speech API
5. If API: start MediaRecorder with chunking, send chunks in parallel
6. Show live transcript + chunk status
7. User taps mic again to stop
8. Navigate to `/transcript/:id` with raw text

### Cancel

A small "Cancel" pill button appears during recording. Clicking it:
- Stops recording immediately
- Clears all transcript text
- Resets timer and chunk status
- Stays on the recording page (no navigation)
- Shows "Recording cancelled" toast

---

## Error Handling

| Error | Behavior |
|-------|----------|
| No API key | Banner: "Add API key in Settings" with link |
| 401 Unauthorized | "Invalid API key. Check Settings" |
| 429 Rate limit | Wait 2s, retry once automatically |
| Chunk failed after retry | Skip, mark as ✗, continue with other chunks |
| Network error | "Connection failed. Check your internet connection." |
| Mic permission denied | "Microphone access denied. Please allow mic access." |
| Browser not supported | "Your browser doesn't support voice recording. Please use Chrome or Edge." |

---

## Hallucination Filtering

Whisper sometimes hallucinates trailing phrases (especially with Bangla). Before sending to the LLM, common hallucinations are stripped:

```typescript
const HALLUCINATIONS = [
  /\bthank you\.?\s*$/i,
  /\bthanks for watching\.?\s*$/i,
  /\bplease subscribe\.?\s*$/i,
  /\bধন্যবাদ\.?\s*$/,  // Bangla "thank you"
]
```
