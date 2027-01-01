# Export / Import

Export and import settings and notes and export history from the **Settings → Data** section.

---

## Overview

Manual export and import of files, with native file dialogs. There is no cloud sync.

---

## Service

**File:** `src/services/exportImportService.ts`

| Function | Returns | Description |
|----------|---------|-------------|
| `exportSettings()` | `Promise<boolean>` | Export all settings as JSON via save dialog |
| `importSettings()` | `Promise<{ success, skipped?, error? }>` | Check each setting in the file and apply the valid ones in one batch. `skipped` tells the user what was left out |
| `exportHistory(format)` | `Promise<boolean>` | Save all transcripts, newest first, as `"json"` or `"markdown"` |
| `exportNotes()` | `Promise<boolean>` | Export all folders + notes as JSON via save dialog |
| `importNotes()` | `Promise<{ success, imported?, error? }>` | Merge notes from JSON (skip duplicates by ID) |

---

## File Formats

### Settings (`swor-settings-YYYY-MM-DD.json`)

```json
{
  "_type": "swor-settings",
  "_version": 1,
  "exportedAt": "2026-03-16T...",
  "settings": {
    "defaultLanguage": "auto",
    "languages": [{ "code": "en" }, { "code": "bn" }, { "code": "benglish", "name": "Benglish" }],
    "defaultToneMode": "casual",
    "tones": [{ "id": "casual", "name": "Casual", "instruction": "...", "enabled": true, "isBuiltIn": true }, ...],
    "theme": "dark",
    "groqApiKey": "gsk_...",
    "transcriptionProvider": "groq",
    "intelligenceProvider": "groq",
    "aiActions": [...],
    ...
  }
}
```

Includes every setting in `settingsStore` except those in `NOT_EXPORTED` in `src/lib/settingsSchema.ts` (`accessibilityExplained`, `closeExplained`, `loginItemSynced` and `microphone`, which belong to one computer: a microphone's id means nothing on another). Importing keeps the current microphone. A new setting is exported by itself and needs an entry in `FIELDS` there to compile.

**Warning:** API keys are included in the export as plain text. Users should not share these files publicly.

### Notes (`swor-notes-YYYY-MM-DD.json`)

```json
{
  "_type": "swor-notes",
  "_version": 1,
  "exportedAt": "2026-03-16T...",
  "folders": [
    { "id": "...", "name": "My Folder", "parentId": null, "sortOrder": 0, ... }
  ],
  "notes": [
    { "id": "...", "title": "Note Title", "content": "note text...", "folderId": "...", ... }
  ]
}
```

Note content is stored as plain text. Markdown is not rendered. Folder hierarchy is preserved via `parentId`.

### History (`swor-history-YYYY-MM-DD.json` or `.md`)

```json
{
  "_type": "swor-history",
  "_version": 1,
  "exportedAt": "2026-03-16T...",
  "transcripts": [
    { "id": "...", "createdAt": "...", "durationSeconds": 12, "language": "en", "toneMode": "none", "rawText": "...", "cleanText": "...", "wordCount": 9 }
  ]
}
```

JSON has every stored field. Markdown is for reading: a heading with the date, then the duration, language and tone and the final text. History can't be imported.

---

## File Dialogs

| Context | Save dialog | Open dialog |
|---------|-------------|-------------|
| Tauri app | `@tauri-apps/plugin-dialog` → `save()` + `writeTextFile()` | `open()` + `readTextFile()` |
| Browser dev | Blob download (default Downloads folder) | `<input type="file">` picker |

### Tauri Capabilities Required

```json
"dialog:allow-save",
"dialog:allow-open",
"fs:allow-write-text-file",
"fs:allow-read-text-file"
```

---

## Import Behavior

### Settings Import

1. Open native file dialog (`.json` filter)
2. Validate `_type: "swor-settings"` and `_version: 1`
3. Bring files from older versions to the current shape (`migrateSettings`): one model per feature, endpoints without `/v1`, the previous cleanup prompt, retired Groq models and the old name of the Enter key
4. Check each setting against its Zod schema (`parseSettings`). Unknown settings are ignored. An invalid value is dropped and the current one stays. Settings missing from the file stay as they are
   - `languages`: entries with an invalid or repeated code are dropped. If the file has no usable list (such as an older export), the current list stays and the file's default language is added to it
   - `tones`: entries without a usable id or name are dropped, long texts are cut, repeated names get a number and missing built-in tones are added. The id `none` and the name "No tone" are reserved
   - `aiActions`: incomplete and repeated entries are dropped. An unusable [option](01-ai-text-cleanup.md#action-options) goes back to its default
   - `dictionaryTerms` and `dictionaryReplacements`: unusable and repeated entries are dropped. The lists replace the current ones and may be empty
   - `cancelShortcut`: removed if it would be the same as the dictation shortcut. The result says so
   - `historyLimit`: not applied if it would remove stored transcripts. The result says so
   - `launchAtLogin`: applied through the system login item. If that fails, the result says so
   - A `defaultToneMode` that isn't in the list is kept. Preferences and the tone menu name the tone used instead
5. Apply the rest in a single `useSettingsStore.setState()`
6. Sync theme to `next-themes` (it manages its own state outside Zustand)
7. All subscribed components re-render immediately

### Notes Import

1. Open native file dialog (`.json` filter)
2. Validate `_type: "swor-notes"` and `_version: 1`
3. **Merge** by ID:
   - New folders (ID not in existing) → added
   - New notes (ID not in existing) → added
   - Existing folders/notes → skipped (not overwritten)
4. Reload `notesStore` with `loadFolders()` and `loadNoteCounts()`, so the UI updates without restart
5. Show import count: "Imported X folders, Y notes"

---

## UI

Located in `src/pages/settings/DataSection.tsx`.

| Button | Action |
|--------|--------|
| Export settings | Save dialog → `swor-settings-YYYY-MM-DD.json` |
| Import settings | Open dialog → validate → apply |
| Export history: Markdown or JSON | Save dialog → `swor-history-YYYY-MM-DD.md` or `.json` |
| Export notes | Save dialog → `swor-notes-YYYY-MM-DD.json` |
| Import notes | Open dialog → validate → merge |

A successful operation shows a message for 3 seconds. A failure stays, in the error style, until the next attempt. So does the warning when an import left something out: "Settings imported. These weren't valid, so your current ones were kept: Theme, Dictation shortcut."
