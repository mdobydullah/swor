# Multi-Language Support

## Overview

Users keep a short list of the languages they dictate in, **English** to begin with. They add others in Settings → Preferences → Languages. Every language menu offers that list plus Auto-detect.

The transcription engine never changes the list. It only decides what each language's status is.

---

## Data

| What | Where |
|------|-------|
| Catalog: the 99 languages Whisper accepts, with English and native names, RTL flag and Web Speech tag | `src/lib/languageCatalog.ts` |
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
- Codes are Whisper's own: ISO 639-1, except `haw` and `jw` (Javanese, `jv` in ISO). Cantonese (`yue`) is left out because only large-v3 models know it; it can be added as a custom code.

### Custom codes

The last option in "Add language" takes any code (letters, numbers, `-`, `_`, `.`; at most 35 characters) and a name. The code is sent to the transcription service as it is. Swor can't check whether the service knows it.

---

## Status per engine

`getLanguageStatus(code, engine, languages, packs)` is the only place that answers "does this language work here?".

| Engine | Ready | Otherwise |
|--------|-------|-----------|
| On-device | An installed model covers the language | Model not installed: "Needs download", can be chosen. No model covers it (always so for custom codes): "Not available on-device", can't be chosen |
| Groq, OpenAI, Custom | Always. Swor makes no claims about what the service supports | |
| Browser speech | There is a BCP-47 tag (custom codes are used as the tag) | No tag: "Not available with browser speech". Bangla: a hint that it may be inaccurate |

`describeLanguageProblem` turns a status into the reason shown on the Record page, in Notes and by quick record. It also covers a chosen language that is no longer in the user's list. Swor never switches the language on its own: recording is blocked, with the reason and the way to fix it.

---

## What is sent

| Setting | Groq, OpenAI, Custom | On-device | Browser speech |
|---------|----------------------|-----------|----------------|
| Auto-detect | No `language` field | One of the user's languages with an installed model, see [On-device STT](00-recording-and-stt.md#on-device-stt-tinyasr) | Empty `lang`: the browser treats it as English |
| A language | `language=<code>` | `x-asr-language: <code>` | `lang=<tag>` |

Prompts get the name and the code for `{language}`, for example `Bangla (bn)` or `auto`.

---

## Text direction and words

- Transcripts, notes and the history list use `dir="auto"`, so the text itself decides. That also works for Auto-detect, custom codes and text an action translated.
- `countWords` (`src/lib/formatters.ts`) segments text in scripts without spaces, such as Chinese, Japanese and Thai. Otherwise a long sentence would count as one word and skip AI cleanup.

## Old transcripts

A transcript stores its language code, plus `languageName` for a custom language, so its name still shows after the language is removed.

---

## Hallucination filtering

Phrases Whisper invents for silence are dropped when they are all a chunk contains (`WHISPER_HALLUCINATIONS` in `sttService.ts`). The list has English and Bangla phrases only.

---

## Adding to the catalog

To make a language available on-device instead, add a model pack: see [On-device STT](00-recording-and-stt.md#on-device-stt-tinyasr).

Add a row to `src/lib/languageCatalog.ts`, in order of English name. Leave out `speechTag` when browsers have no recognizer for the language. If the native name is uncertain, use the English one.
