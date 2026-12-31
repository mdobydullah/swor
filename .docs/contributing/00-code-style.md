# Code Style & Conventions

## General Rules

- **TypeScript strict mode** — zero `any` types
- **Biome** for formatting and linting — run `npm run lint` before committing
- **No `console.log`** in production code
- **Mobile-first** responsive layout

---

## Architecture Rules

### API Calls

All API calls live in `src/services/` — never in components or stores directly.

```
✅ src/services/llmService.ts → calls Groq/OpenAI
❌ src/pages/TranscriptPage.tsx → calls fetch() directly
```

### Validation

Use **Zod** for all external API response validation.

### Async State

Use **TanStack Query** for async operations in components — never raw `fetch` or `useEffect` + `useState` for API calls.

### Store Pattern

Zustand with persist middleware for anything that should survive app restart:

```typescript
export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({ /* state + actions */ }),
    { name: "settings-store" }
  )
);
```

---

## Component Guidelines

### Error Boundaries

Every page should be wrapped in an error boundary.

### Loading States

Every async operation needs three states:
- **Loading** — skeleton or spinner
- **Error** — actionable error message
- **Empty** — helpful empty state (not just blank)

### Dark Mode

All components must support dark mode. Use `dark:` Tailwind variants:

```tsx
<div className="bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white">
```

See [Theming](../features/04-theming.md) for color tokens.

---

## File Organization

| Directory | Contains | Rule |
|-----------|----------|------|
| `components/` | Shared UI components | Reusable, no page-specific logic |
| `components/ui/` | shadcn/ui components | Auto-generated, don't edit manually |
| `pages/` | Route-level page components | One per route |
| `stores/` | Zustand stores | One per domain (recording, settings, etc.) |
| `services/` | External API logic | All fetch/invoke calls here |
| `hooks/` | Custom React hooks | Complex logic extracted from pages |
| `types/` | TypeScript type definitions | Shared types |
| `lib/` | Utilities, constants, helpers | Pure functions, no side effects |

---

## Naming Conventions

| Thing | Convention | Example |
|-------|-----------|---------|
| Components | PascalCase | `ToneSelector.tsx` |
| Hooks | camelCase with `use` prefix | `useRecording.ts` |
| Services | camelCase with `Service` suffix | `llmService.ts` |
| Stores | camelCase with `Store` suffix | `settingsStore.ts` |
| Types | PascalCase | `Transcript`, `ToneMode` |
| Constants | UPPER_SNAKE_CASE | `SILENCE_THRESHOLD` |

---

## Technical Constraints

- Each audio chunk must be **under 25MB** (OpenAI hard limit)
- Chunk on **30s intervals** OR **1.5s silence detection**
- Always send `language` hint to STT API calls
- Compress to **opus** before upload — do not send raw WAV
- Skip LLM cleanup if text is **under 5 words**
- Handle mic permission denied with clear, actionable UI message
- Web platform: fallback to Web Speech API, no Tauri native features

---

## Commit Style

Follow [Conventional Commits](https://www.conventionalcommits.org/):

```
feat: add Hindi language support
fix: prevent cleanup from answering questions
chore: bump version to 1.2.0
docs: update settings documentation
refactor: rename groqService to llmService
```
