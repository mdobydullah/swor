# History

The History page lists past transcripts, newest first and grouped by day. The page is `src/pages/HistoryPage.tsx`, the storage `src/services/storageService.ts`.

---

## What Is Saved

- Recordings on the Record page, when the user saves them.
- Shortcut recordings, while **Auto-save to history** is on in Settings → Preferences.
- Dictation into a note isn't saved here.

A transcript keeps the text as dictated and after cleanup, the time, the duration, the language and the tone. The list shows the cleaned text if there is one. Clicking a row opens the transcript.

---

## Search and Paging

- Search looks for the text you type in both versions of every stored transcript, not only in the ones on screen. Upper and lower case don't matter.
- The page shows 100 transcripts. "Show older" adds 100 more.
- The list updates when a transcript is saved and when the window gets the focus.

---

## Limit

Settings → Data → **Keep history** keeps the last 100 (default), the last 1,000 or everything. Once the limit is reached, the page says "Your last 100 transcripts. Older ones are removed." See [Data](02-settings.md#data) for what happens when the limit is lowered and how large the file gets.

---

## Delete and Export

- The bin on a row deletes one transcript. "Clear all" deletes every transcript, also those a search hides. Both ask first and can't be undone.
- Settings → Data exports the whole history as [Markdown or JSON](07-export-import.md). There is no import.
