# Multi-Language Support

## Overview

Swor supports English and Bangla out of the box. The language system is designed so that adding a new language requires editing only one file: `src/lib/languages.ts`.

---

## Language Configuration

`src/lib/languages.ts` is the single source of truth:

```typescript
export interface Language {
  code: string         // BCP-47 for Web Speech API (e.g. "bn-BD")
  iso: string          // ISO 639-1 (e.g. "bn")
  label: string        // English name (e.g. "Bengali")
  nativeLabel: string  // Native name (e.g. "বাংলা")
  flag: string         // Emoji flag (e.g. "🇧🇩")
  webSpeechSupported: boolean
  whisperSupported: boolean
  rtl: boolean         // Right-to-left script
}
```

### Built-in Languages

| Flag | Language | ISO | Web Speech | Whisper | RTL |
|------|----------|-----|------------|---------|-----|
| 🇺🇸 | English | `en` | Yes | Yes | No |
| 🇧🇩 | Bengali | `bn` | No (unreliable) | Yes | No |
| 🌐 | Auto Detect | `auto` | No | Yes | No |

### Helper Functions

```typescript
getLanguage(iso: string): Language | undefined
getWebSpeechCode(iso: string): string     // "bn-BD", "en-US", etc.
getWhisperCode(iso: string): string | undefined  // "bn", "en", undefined for auto
```

---

## How Language Affects STT

### Device STT (Web Speech API)

| Language Setting | Behavior |
|-----------------|----------|
| Auto | Uses browser default (en-US) + shows warning |
| Language with `webSpeechSupported: true` | Uses `getWebSpeechCode()` |
| Language with `webSpeechSupported: false` | Shows warning: "works best with AI transcription" |

### API STT (Whisper)

| Language Setting | Behavior |
|-----------------|----------|
| Auto | Omits `language` param — Whisper auto-detects |
| Any specific language | Passes ISO code as `language` hint |

---

## Language Selector UI

`src/components/LanguageSelector.tsx`

- Renders dynamically from the `LANGUAGES` array + `AUTO_LANGUAGE`
- Each option shows: flag + nativeLabel + ISO code
- Horizontal scrollable row (for future languages)
- Active: indigo pill, Inactive: transparent border pill

---

## RTL Support

For right-to-left languages (Arabic, Urdu, Hebrew, etc.):

```typescript
const lang = getLanguage(currentLanguage)
if (lang?.rtl) {
  // Apply dir="rtl" and text-align: right to transcript areas
}
```

Currently no built-in RTL languages, but the architecture is ready.

---

## Adding a New Language

1. Open `src/lib/languages.ts`
2. Add an object to the `LANGUAGES` array:

```typescript
{
  code: "hi-IN",
  iso: "hi",
  label: "Hindi",
  nativeLabel: "हिन्दी",
  flag: "🇮🇳",
  webSpeechSupported: true,
  whisperSupported: true,
  rtl: false,
}
```

3. Done. The language selector, STT routing, and settings all update automatically.

---

## Hallucination Filtering

Whisper tends to hallucinate trailing phrases, especially with non-English audio. Common hallucinations are stripped before LLM cleanup:

- "Thank you", "Thanks for watching", "Please subscribe"
- "ধন্যবাদ" (Bangla "thank you")
- "See you next time"

When adding a new language, consider adding language-specific hallucination patterns to the filter.
