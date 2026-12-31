# Export / Import

Export and import settings and notes from **Settings → Data** section.

---

## Overview

- **Free users** — manual export/import via JSON files with native file dialogs
- **Paid users** — cloud sync via S3 (planned, not yet implemented)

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

Includes all fields from `settingsStore` except internal UI flags (`hasSeenAccessibilityModal`).

**Warning:** API keys are included in the export. Users should not share these files publicly.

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
4. Sync theme to `next-themes` (it manages its own state outside Zustand)
5. All subscribed components re-render immediately

### Notes Import

1. Open native file dialog (`.json` filter)
2. Validate `_type: "swor-notes"` and `_version: 1`
3. **Merge strategy** — compare by ID:
   - New folders (ID not in existing) → added
   - New notes (ID not in existing) → added
   - Existing folders/notes → skipped (not overwritten)
4. Reload `notesStore` — `loadFolders()` + `loadNoteCounts()` so UI updates without restart
5. Show import count: "Imported X folders, Y notes"

---

## UI

Located in `SettingsPage.tsx` → `DataSection` component.

| Button | Icon | Action |
|--------|------|--------|
| Export settings | Download | Save dialog → `swor-settings-YYYY-MM-DD.json` |
| Import settings | Upload | Open dialog → validate → apply |
| Export notes | Download | Save dialog → `swor-notes-YYYY-MM-DD.json` |
| Import notes | Upload | Open dialog → validate → merge |

Status messages shown in an indigo banner for 3 seconds after each operation.

---

## Future: Cloud Sync

Planned for paid users — sync settings and notes to S3. The versioned JSON format (`_version: 1`) is designed to support this. Free users will continue using manual export/import.
