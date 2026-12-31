# Export / Import

Export and import settings and notes from **Settings → Data** section.

---

## Overview

Manual export and import of JSON files, with native file dialogs. There is no cloud sync.

---

## Service

**File:** `src/services/exportImportService.ts`

| Function | Returns | Description |
|----------|---------|-------------|
| `exportSettings()` | `Promise<boolean>` | Export all settings as JSON via save dialog |
| `importSettings()` | `Promise<{ success, error? }>` | Import settings from JSON, force-apply via `setState()` |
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
    "theme": "dark",
    "groqApiKey": "gsk_...",
    "transcriptionProvider": "groq",
    "intelligenceProvider": "groq",
    "aiActions": [...],
    ...
  }
}
```

Includes all fields from `settingsStore` except internal UI flags (`accessibilityExplained`).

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
    { "id": "...", "title": "Note Title", "content": "markdown content...", "folderId": "...", ... }
  ]
}
```

Note content is stored as plain text (supports markdown). Folder hierarchy is preserved via `parentId`.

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
3. Apply all settings via `useSettingsStore.setState(data.settings)` (single batch update)
   - `languages` is checked first: entries with an invalid or repeated code are dropped. If the file has no usable list (such as an older export), the current list stays and the file's default language is added to it
4. Sync theme to `next-themes` (it manages its own state outside Zustand)
5. All subscribed components re-render immediately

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
| Export notes | Save dialog → `swor-notes-YYYY-MM-DD.json` |
| Import notes | Open dialog → validate → merge |

A successful operation shows a message for 3 seconds. A failure stays, in the error style, until the next attempt.
