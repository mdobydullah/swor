# Multi-Language Support

## Overview

Users keep a short list of the languages they dictate in, **English** to begin with. They add others in Settings → Preferences → Languages. Every language menu offers that list plus Auto-detect.

The transcription engine never changes the list. It only decides what each language's status is.

---

## Data

| What | Where |
|------|-------|
| Catalog: the 100 languages Whisper accepts and three only on-device models know, with English and native names and RTL flag | `src/lib/languageCatalog.ts` |
| Everything that reads it: names, search, custom codes, engine status | `src/lib/languages.ts` |
| The user's languages | `languages` in `settingsStore`, exported and imported with the other settings |

```typescript
interface SavedLanguage {
  code: string   // "bn" or a custom code
  name?: string  // only for custom codes
}
```

- `"auto"` is a setting, not a language. It is never in the list.
- The list is never empty: the last language can't be removed.
- Settings saved before this field existed get English and Bangla (`LEGACY_LANGUAGES`), which is what everyone could choose then. The persisted version is unchanged.
- Codes are Whisper's own: ISO 639-1, except `haw` and `jw` (Javanese, `jv` in ISO). Cantonese is `yue`, which only the large-v3 Whisper models know. Kurdish (`ku`), Kyrgyz (`ky`) and Odia (`or`) are for on-device models: Whisper doesn't know them.

### Custom codes

The last option in "Add language" takes any code (letters, numbers, `-`, `_`, `.`, starting with a letter or number; at most 35 characters; not `auto`) and a name. The code is sent to the transcription service as it is. Swor can't check whether the service knows it.

---

## Status per engine

`getLanguageStatus(code, engine, languages, packs)` is the only place that answers "does this language work here?".

| Engine | Ready | Otherwise |
|--------|-------|-----------|
| On-device | An installed model covers the language | Model not installed: "Needs download", can be chosen. No model covers it (always so for custom codes): "Not available on-device", can't be chosen |
| Groq, OpenAI, Custom | Always. Swor makes no claims about what the service supports | |

`describeLanguageProblem` turns a status into the reason shown on the Record page, in Notes and by quick record. It also covers a chosen language that is no longer in the user's list. Swor never switches the language on its own: recording is blocked, with the reason and the way to fix it.

---

## What is sent

| Setting | Groq, OpenAI, Custom | On-device |
|---------|----------------------|-----------|
| Auto-detect | No `language` field | One of the user's languages with an installed model, see [On-device STT](00-recording-and-stt.md#on-device-stt-tinyasr) |
| A language | `language=<code>`. For `gpt-transcribe`: `languages[]=<code>` | `x-asr-language: <code>` |

Prompts get the name and the code for `{language}`, for example `Bangla (bn)` or `auto`.

---

## Text direction and words

- Transcripts, notes and the history list use `dir="auto"`, so the text itself decides. That also works for Auto-detect, custom codes and text an action translated.
- `countWords` (`src/lib/formatters.ts`) segments text in scripts without spaces, such as Chinese, Japanese and Thai. Otherwise a long sentence would count as one word and skip AI cleanup.

## Old transcripts

A transcript stores its language code, plus `languageName` for a custom language, so its name still shows after the language is removed.

---

## Hallucination filtering

Phrases Whisper invents for silence are dropped from silent chunks, only in the language they belong to. See [Hallucination Filtering](00-recording-and-stt.md#hallucination-filtering). There are English and Bangla phrases only.

---

## Adding to the catalog

Every on-device model TinyASR publishes is already offered: see [On-device STT](00-recording-and-stt.md#on-device-stt-tinyasr).

Add a row to `src/lib/languageCatalog.ts`, in order of English name. If the native name is uncertain, use the English one.
