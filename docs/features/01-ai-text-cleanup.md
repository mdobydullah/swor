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
| **Groq** | `https://api.groq.com/openai/v1` | `openai/gpt-oss-120b` |
| **OpenAI** | `https://api.openai.com/v1` | `gpt-6-luna` |
| **Custom** | User-defined endpoint, used exactly as entered | None. The user has to enter one |

OpenAI and Groq each keep their own model choice (`intelligenceModels`), so switching provider loses nothing.

### When Cleanup Is Not Set Up

**A request only ever goes to the provider the user selected.** There is no default provider and no fallback to another one. If the setup is incomplete, nothing is sent and the text is kept as dictated.

`resolveIntelligence(settings)` in `llmService.ts` is the only place that decides this. It returns `{ ready: true, config }` or `{ ready: false, problem, reason }`. Quick record, Notes, the Transcript page, the action picker and Settings all use it. `cleanText` takes the resulting `config`, whose `baseUrl` has a type that only `resolveServer` (`src/lib/providerSetup.ts`, used by `resolveProvider` and shared with transcription) produces, so a missing URL is a type error.

| Problem | When | `reason` |
|---------|------|----------|
| `missing-key` | Groq or OpenAI without a key | No Groq API key. Add one in Settings → Intelligence. |
| `missing-endpoint` | Custom, endpoint blank or only spaces | No cleanup endpoint set. Add one in Settings → Intelligence. |
| `invalid-endpoint` | Custom, not an absolute `http://` or `https://` URL (`localhost:1234/v1`, `/v1`, `ftp://…`) | The cleanup endpoint isn't a full URL starting with http:// or https://. Fix it in Settings → Intelligence. |
| `missing-model` | Custom, model blank. No default name is ever sent to a custom endpoint | No cleanup model set. Add one in Settings → Intelligence. |

A custom endpoint needs no key: without one, no `Authorization` header is sent.

Dictation raises no notice for this. The reason is shown where cleanup is chosen or expected:

- **Settings → Intelligence:** below the key, endpoint or model field
- **Action picker** (Record and Notes), while an action is selected: a warning icon on the button, the reason and a link to Settings in the menu
- **Transcript page:** a callout. The reason also appears next to the tone buttons when one is clicked

### Temperature

Requests ask for a temperature of 0.3, unless the action has another [creativity](#action-options). Some models only take their default. When a 400 error says so (`isTemperatureRefused` in `src/lib/apiError.ts`), the same request is sent once more without a temperature. That provider, endpoint and model then get none until the app restarts. There is no list of such models. Any other error is reported as it is.

`gpt-6-luna` at OpenAI thinks before it answers unless told not to and refuses a temperature while it does. Swor sends it `reasoning_effort: "none"` (`THINKS_BY_DEFAULT` in `llmService.ts`). Other models get no such field.

### Skip Condition

If the text an action gets is **under 5 words**, the action is skipped without a request and the text stays as it is. Each action can have [another limit](#action-options). `countWords` counts: by spaces for Bangla, English and most others, by the words `Intl.Segmenter` finds for scripts that don't put spaces between words, such as Chinese, Japanese and Thai.

While [Paste while you speak](03-floating-volume-window.md#paste-while-you-speak) is in use, quick record runs no actions unless "Run AI actions on each piece" is on. Each action then gets one piece at a time, so the limit applies to the piece: a short one stays as it is.

---

## Error Handling

`cleanText` rejects with an `Error` whose message can be shown as is. Raw response bodies never reach the user. The wording lives in `src/lib/apiError.ts`, which `sttService.ts` uses too:

| Function | When |
|----------|------|
| `describeApiError(status, body, target)` | Any HTTP error response |
| `describeModelListError(status, body, target)` | An HTTP error response to a request for the list of models |
| `describeConnectionError(target)` | No response: offline, DNS, server not running |
| `describeTimeoutError(target)` | No complete reply within 60 seconds |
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
| No answer in time | Groq didn't respond in time. Try again in a few minutes. |
| Custom endpoint, no answer in time | Your custom endpoint didn't respond in time. Check that it's running properly, then try again. |
| Custom endpoint down | Couldn't reach your custom endpoint. Check that it's running and that its URL is right in Settings → Intelligence. |
| Custom endpoint, wrong URL | Your custom endpoint didn't recognise the request. Check the endpoint URL in Settings → Intelligence. |
| Anything else | Groq replied “the provider's own message”. Without a readable one: the status code |

The Transcript page shows the message in a callout with "Try again". Quick record adds it to its [notice](03-floating-volume-window.md#when-something-goes-wrong) after "AI cleanup didn't finish, so the text may be unedited:", so messages must read well after a colon. Voice input in Notes inserts the unedited text and shows the message in the same way. Cleanup requests are not retried.

---

## Tones

An action is a prompt that runs on the transcript. A tone is the writing style the action applies. Tones are data the user edits in Settings → Tones, stored in `tones` in `settingsStore`:

```typescript
interface Tone {
  id: string           // saved with transcripts and settings, never changes
  name: string         // unique, up to 40 characters
  instruction: string  // up to 500 characters, may be empty
  enabled: boolean     // only enabled tones can be selected
  isBuiltIn: boolean   // can be edited, reset and turned off but not deleted
}
```

Eight tones are built in. Their names and instructions are `DEFAULT_TONES` in `src/lib/tones.ts`: Casual, Formal, Email, SMS, Pure Bangla, To English, Expand and Simplify. Pure Bangla (`bangla_pure`) and To English (`english`) change the language of the text instead of its style. The ids are the keys older versions saved, so they must not change.

- **No tone:** the first choice in every tone menu and the default for new installs. It cleans up the text without restyling it. It is `NO_TONE` in `src/lib/tones.ts` with the reserved id `none`, not an entry in `tones`, so it can't be edited, turned off, moved or deleted. Settings saved before it was the default and without a default tone still mean Casual.
- **Which tone is used:** `getToneInUse`. If the selected or default tone was turned off or deleted, the first enabled tone in the user's order is used or "No tone" when none is enabled. The stored choice stays, so turning the tone on again brings it back. The tone menu, Settings → Tones and Settings → Preferences say so while it lasts. All tones can be off.
- **Default tone and language:** they apply when the app launches and when the user changes the default (`useRecordingDefaults`). In between, the last choice on the Record screen or in Notes stays.
- **Transcripts** store the tone's id and name (`toneMode`, `toneName`), so the name survives deleting the tone. `getToneLabel` prefers the current name and also names the built-in tones of transcripts saved without one.

---

## System Prompt

The built-in prompt is `DEFAULT_CLEANUP_PROMPT` in `src/lib/constants.ts`. Read it there: its exact wording is product behaviour, so it isn't copied here. `cleanText` fills in two placeholders in every action's prompt, each time they occur:

| Placeholder | Value |
|-------------|-------|
| `{toneMode}` | The tone's name and instruction on one line, for example `Simplify: Rewrite the text in simple, everyday words and short sentences. Keep the meaning.` Only the name if the instruction is empty. For "No tone": `None. Keep the speaker's own wording and style.` |
| `{language}` | The language's name and code, for example `Bangla (bn)` or `auto` |

The prompt is saved with the actions. When its default changes, `src/lib/settingsMigration.ts` updates it for users who never edited it.

What the user wrote is inserted as it is: placeholders inside a tone's instruction are not filled in.

With entries in the [dictionary](08-dictionary.md#in-cleanup), a block with the spellings follows the prompt. Without any, the prompt is sent as it is.

> **Design decision:** The "NEVER answer questions" rules are critical. Without them, LLMs tend to answer dictated questions instead of cleaning them.

---

## Actions

An action is a system prompt with a title. "Text Cleanup" is built in, enabled and selected by default. Users edit, reorder, add and turn off actions in Settings → Actions. An enabled action can be selected in the action picker on the Record page and in Notes.

- A prompt without `{toneMode}` ignores the selected tone. Nothing is added to it. Settings → Actions marks such an action with "Doesn't use the tone".
- Selected actions run one after another. Each gets the previous one's output.
- With no action selected, the text stays as transcribed and no request is sent.
- Quick record and Notes use the same selection (`runEnabledActions` in `useQuickRecord.ts`).

### Action Options

"Options" in the editor of an action is closed at first. All fields are optional in `AIAction`. Without them the request is the same as before there were options.

| Option | Field | Default |
|--------|-------|---------|
| Skip short text: "Don't run on fewer than N words" | `minWords`, 0 to 999. 0 always runs the action | 5 |
| Model: "Same as Intelligence" or "Another model for this action" | `model` | Same as Intelligence |
| Creativity: Default, Precise, Balanced or Creative | `creativity` | Default |

**Model:** the choice comes from the provider selected under Intelligence. An action can't have its own provider. The model is saved with its provider and, for a custom endpoint, the base URL. `getActionModel` in `src/lib/aiActions.ts` only uses it there. After a switch to another provider or endpoint the action uses the same model as Intelligence and the editor says so. Switching back brings the choice back.

**Creativity** is the temperature: 0.3 for Default, 0 for Precise, 0.7 for Balanced and 1 for Creative.

---

## Cleanup on the Transcript Page

A transcript is cleaned up once, when it opens after recording. If that fails or couldn't run, the original text stays with a button: "Try again" or "Clean up". Opening a transcript from History, coming back to one or leaving it never sends a request. The state is `cleanup` on the session in `transcriptStore`.

---

## Tone Re-processing

On the Transcript page, users can change the tone or run it again without recording again:

1. Click a tone under "Re-process as", which lists "No tone" and the enabled tones. The current tone works too, for example after editing it
2. The selected actions run again on the original text with that tone
3. A placeholder covers the text and the tone buttons are disabled until the result arrives

The original text is shown beside the result when the two differ.

---

## Intelligence Models

The models to choose from come from the provider itself, see [Model Lists](02-settings.md#model-lists). New installs start with `openai/gpt-oss-120b` for Groq and `gpt-6-luna` for OpenAI. Cleaning up text never asks for a list of models.

Groq shut down the models Swor offered before. Settings that still use one of those move to the replacement Groq recommends.
