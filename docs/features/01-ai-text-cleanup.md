# AI Text Cleanup

## Overview

After speech-to-text produces raw text, an LLM pass cleans it up: removing filler words, fixing errors and applying a tone/style transformation. This step is optional. It runs as [actions](#actions) the user can edit, turn off or deselect.

---

## LLM Service (`llmService.ts`)

A single service that works with any OpenAI-compatible chat completions API:

```
POST {baseUrl}/chat/completions
```

### Provider Routing

| Provider | Base URL | Default Model |
|----------|----------|---------------|
| **Groq** | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` |
| **OpenAI** | `https://api.openai.com/v1` | `gpt-4o-mini` |
| **Custom** | User-defined endpoint | User-defined model |

### When Cleanup Is Not Set Up

**A request only ever goes to the provider the user selected.** There is no default provider and no fallback to another one. If the setup is incomplete, nothing is sent and the text is kept as dictated.

`resolveIntelligence(settings)` in `llmService.ts` is the only place that decides this. It returns `{ ready: true, config }` or `{ ready: false, problem, reason }`. Quick record, Notes, the Transcript page, the action picker and Settings all use it. `cleanText` takes the resulting `config`, whose `baseUrl` has a type that only `resolveProvider` (`src/lib/providerSetup.ts`, shared with transcription) produces, so a missing URL is a type error.

| Problem | When | `reason` |
|---------|------|----------|
| `missing-key` | Groq or OpenAI without a key | No Groq API key. Add one in Settings → Intelligence. |
| `missing-endpoint` | Custom, endpoint blank or only spaces | No cleanup endpoint set. Add one in Settings → Intelligence. |
| `invalid-endpoint` | Custom, not an absolute `http://` or `https://` URL (`localhost:1234/v1`, `/v1`, `ftp://…`) | The cleanup endpoint isn't a full URL starting with http:// or https://. Fix it in Settings → Intelligence. |

A custom endpoint needs no key: without one, no `Authorization` header is sent.

Dictation raises no notice for this. The reason is shown where cleanup is chosen or expected:

- **Settings → Intelligence:** below the key or endpoint field
- **Action picker** (Record and Notes), while an action is selected: a warning icon on the button, the reason and a link to Settings in the menu
- **Transcript page:** a callout. The reason also appears next to the tone buttons when one is clicked

### Skip Condition

If raw text is **under 5 words**, the cleanup API call is skipped entirely and the raw text is used as is.

---

## Error Handling

`cleanText` rejects with an `Error` whose message can be shown as is. Raw response bodies never reach the user. The wording lives in `src/lib/apiError.ts`, which `sttService.ts` uses too:

| Function | When |
|----------|------|
| `describeApiError(status, body, target)` | Any HTTP error response |
| `describeConnectionError(target)` | No response: offline, DNS, server not running |
| `describeUnreadableReply(body, target)` | HTTP 200 with HTML or unexpected JSON |
| `describeEmptyReply(target)` | HTTP 200 without any text |

`target` holds the provider, the model, the feature (which Settings section to name) and `secrets`: strings to strip from a quoted provider message. The provider is the one selected in Settings; Custom is "your custom endpoint", whatever its host.

| Problem | Message (Groq as the example) |
|---------|---------|
| 401 or a body that says the key is wrong | Groq didn't accept your API key. Check it in Settings → Intelligence. |
| 403 | Groq refused the request. Check your API key in Settings → Intelligence. |
| 429 | Groq's rate limit was reached. Wait a minute and try again. |
| 429, hourly or daily limit | Groq's usage limit was reached. Try again later or choose another model in Settings → Intelligence. |
| 402, `insufficient_quota` | Your Groq quota is used up. Check the plan and billing in your Groq account. |
| Unknown model | The model “X” isn't available from Groq. Choose another in Settings → Intelligence. |
| Decommissioned model | The model “X” has been retired. Choose another in Settings → Intelligence. |
| 413, context length | The text is too long for the model “X”. Choose another in Settings → Intelligence or record shorter parts. |
| 5xx | Groq is having trouble right now. Try again in a few minutes. |
| No connection | Couldn't reach Groq. Check your internet connection. |
| Custom endpoint down | Couldn't reach your custom endpoint. Check that it's running and that its URL is right in Settings → Intelligence. |
| Custom endpoint, wrong URL | Your custom endpoint didn't recognise the request. Check the endpoint URL in Settings → Intelligence. |
| Anything else | Groq replied “the provider's own message”. Without a readable one: the status code |

The Transcript page shows the message in a callout. Quick record adds it to its [notice](03-floating-volume-window.md#when-something-goes-wrong) after "AI cleanup didn't finish, so the text may be unedited:", so messages must read well after a colon. Voice input in Notes inserts the unedited text and shows no cleanup error.

---

## Tone Modes

Users select a tone that shapes how the LLM transforms the text:

| Tone | Description |
|------|-------------|
| `casual` | Natural conversational language, relaxed |
| `formal` | Professional, structured, respectful |
| `email` | Proper email format with greeting and sign-off |
| `sms` | Very short, informal |
| `bangla_pure` | Convert Banglish/mixed to proper Bangla script |
| `english` | Translate Bangla or Banglish to clean English |
| `expand` | Expand short spoken notes into full paragraphs |
| `simplify` | Rewrite in simple, easy-to-understand language |

### Type Definition

```typescript
export type ToneMode =
  | "casual"
  | "formal"
  | "email"
  | "sms"
  | "bangla_pure"
  | "english"
  | "expand"
  | "simplify";
```

---

## System Prompt

The built-in prompt is `DEFAULT_CLEANUP_PROMPT` in `src/lib/constants.ts`. Read it there: its exact wording is product behaviour, so it isn't copied here. `cleanText` fills in two placeholders:

| Placeholder | Value |
|-------------|-------|
| `{toneMode}` | The tone's id, for example `formal` |
| `{language}` | The language's name and code, for example `Bangla (bn)` or `auto` |

> **Design decision:** The "NEVER answer questions" rules are critical. Without them, LLMs tend to answer dictated questions instead of cleaning them.

---

## Actions

An action is a system prompt with a title. "Text Cleanup" is built in, enabled and selected by default. Users edit, reorder, add and turn off actions in Settings → Actions. An enabled action can be selected in the action picker on the Record page and in Notes.

- Selected actions run one after another. Each gets the previous one's output.
- With no action selected, the text stays as transcribed and no request is sent.
- Quick record and Notes use the same selection (`runEnabledActions` in `useQuickRecord.ts`).

---

## Tone Re-processing

On the Transcript page, users can change the tone without recording again:

1. Click another tone under "Re-process as"
2. The selected actions run again on the original text with the new tone
3. A placeholder covers the text and the tone buttons are disabled until the result arrives

The original text is shown beside the result when the two differ.

---

## Intelligence Models

**Groq (free tier available):**
| Model | Notes |
|-------|-------|
| `llama-3.3-70b-versatile` | Best quality (default) |
| `llama-3.1-8b-instant` | Faster, lighter |
| `mixtral-8x7b-32768` | Good for long text |

**OpenAI:**
| Model | Notes |
|-------|-------|
| `gpt-4o-mini` | Fast, affordable (default) |
| `gpt-4o` | Best quality |
