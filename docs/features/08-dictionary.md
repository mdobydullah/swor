# Dictionary

Speech models get names and jargon wrong: "Swor" comes out as "sword" and "Tauri" as "Tory". Settings → Dictionary has two lists against that.

- **Terms** are spelled correctly in the list, for example `Tauri`. Models are asked to use them. That often helps but isn't certain.
- **Replacements** say what to write instead of what was heard, for example `sword, sward` → `Swor`. Swor makes them itself, so they always work.

The rules are in `src/lib/dictionary.ts`, which has no dependencies on the app. The lists are `dictionaryTerms` and `dictionaryReplacements` in `settingsStore`. There is one dictionary for all languages.

---

## Where It Applies

| Engine | Replacements | Terms as a hint | Terms in cleanup |
|--------|--------------|-----------------|------------------|
| On-device | Yes | The newest 64, as TinyASR's context phrases | Yes |
| OpenAI | Yes | The newest that fit, in `prompt`. Not for models with `diarize` in their name | Yes |
| Groq | Yes | The newest that fit, in `prompt` | Yes |
| Custom | Yes | The newest that fit, in `prompt`, unless the server refuses it | Yes |

This is the same for Record, Notes and quick record. A hint only goes to the transcription provider the user selected and the cleanup block only to the one selected for Intelligence. On-device sends nothing.

---

## Replacements

`transcribeChunk` applies them to every transcript, whatever the engine. So the replaced text is what gets stored, pasted, shown as "Original" and sent to cleanup. Transcripts in History don't change.

- **Whole words:** `sword` doesn't match in `password` or `swords`. It does in `sword's` and `(sword)`.
- **Scripts without spaces** (Chinese, Japanese, Thai, Lao, Khmer, Burmese and Tibetan) have no word ends to look for, so there a phrase also matches inside longer text. A match never ends between a letter and its vowel sign.
- **Upper and lower case** don't matter in what was heard. The written form is inserted exactly as typed, without spaces around it.
- **The longest match wins** and replaced text isn't searched again.
- What the user types is plain text, never a pattern. Curly and straight apostrophes match each other and so do different encodings of the same letter, such as Bangla ড়.
- **A pause splits a phrase:** each [chunk](00-recording-and-stt.md#audio-recording--chunking) is handled by itself. A phrase with a pause of 1.5 seconds in the middle isn't found.

---

## Hint for the Speech Model

**Cloud and custom:** the terms go into the `prompt` field, separated by commas. Whisper reads 224 tokens of it, a limit OpenAI and Groq document too. Tokens are estimated from the length of the text, on the safe side. That is room for about 40 terms of ten letters or a dozen Bangla ones. The newest come first and the page says how many fit.

- Without terms the field isn't sent.
- Silent chunks get no hint, because Whisper may repeat it. If a transcript is only the list of terms, it is dropped. This applies from three terms on.
- If a server refuses the field with 400 or 422, the request is sent once more without it. That model gets no hint until the app restarts. The retry after a server error (5xx) goes without it too.

**On-device:** the terms go to Rust in the `x-asr-terms` header (JSON in ASCII) and from there to `Transcription::set_context_phrases`. TinyASR skips phrases that are too short or too long for it.

In a small test with a synthetic English voice, the on-device hint corrected "Zustand" but not "Swor" or "Tauri". Hence the advice to add a replacement for what still comes out wrong.

---

## In Cleanup

`cleanText` adds a block after the prompt of the action, so it works with edited prompts and needs no placeholder:

```
<dictionary>
Tauri
Swor
</dictionary>

The dictionary lists names and terms the speaker uses, one per line. …
```

It has every term, plus the written form of each replacement that occurs in this text. Otherwise the model might change it back. When there is neither, nothing is added and the prompt is the same as without a dictionary.

---

## Settings Page

`src/pages/settings/DictionarySection.tsx`

- Terms are added one by one or several with commas. Clicking one edits it: Enter or leaving the field saves, Escape doesn't.
- Replacements open in place like tones. Something that can't be saved gets a reason and the old version stays.
- From 12 entries on there is a search field for both lists.

| Limit | Value | Why |
|-------|-------|-----|
| Terms | 200 | All of them go along with every cleanup |
| Replacements | 500 | Every transcript is searched for all of them |
| A term or a heard phrase | 60 characters | Longer is a sentence, not a name |
| Heard phrases per replacement | 10 | |
| Written form | 200 characters | |

A phrase can only be heard in one replacement. The lists are part of the [settings export](07-export-import.md).
