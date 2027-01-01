# Code Style & Conventions

## General Rules

- **TypeScript strict mode**, zero `any` types
- **Biome** for formatting and linting. Run `npx biome check <files>` on the files you changed. `npm run lint` rewrites everything under `src`
- **No `console.log`** in production code
- **Desktop only.** The window is at least 800 x 500 px
- **Reuse** existing services, hooks and components before creating new ones
- **Text** (docs, comments, UI): plain sentences, no dashes as punctuation and no comma before "and" or "or"

---

## Architecture Rules

### API Calls

All API calls live in `src/services/`, never in components or stores directly.

```
✅ src/services/llmService.ts → calls Groq/OpenAI
❌ src/pages/TranscriptPage.tsx → calls fetch() directly
```

### Provider Rule

A request only goes to the provider the user selected. `resolveServer` in `src/lib/providerSetup.ts`, which `resolveProvider` builds on, is the only source of a base URL. Never add a default or fallback provider.

### Error Messages

Users see plain sentences, never raw response bodies. API errors go through `src/lib/apiError.ts`.

### Validation

Use **Zod** to validate JSON from external APIs and on-device commands.

### Async State

Use **TanStack Query** for async operations in components, never raw `fetch` or `useEffect` + `useState` for API calls.

### Store Pattern

Zustand with persist middleware for anything that should survive app restart:

```typescript
export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({ /* state + actions */ }),
    { name: "settings", storage: createJSONStorage(() => createTauriStorage("settings.json")) }
  )
);
```

---

## Component Guidelines

### Error Boundaries

Every page should be wrapped in an error boundary. This is a goal: none exists yet.

### Loading States

Every async operation needs three states:
- **Loading:** skeleton or spinner
- **Error:** actionable error message
- **Empty:** helpful empty state (not just blank)

### Dark Mode

All components must support dark mode. Use the color tokens, which cover both themes:

```tsx
<div className="bg-canvas text-ink">
```

See [Theming](../features/04-theming.md) for color tokens.

---

## File Organization

| Directory | Contains | Rule |
|-----------|----------|------|
| `components/` | Shared UI components | Reusable, no page-specific logic |
| `components/ui/` | Design system primitives | Reuse before hand-rolling a control |
| `pages/` | Route-level page components | One per route |
| `pages/settings/` | Settings sections | One per section |
| `stores/` | Zustand stores | One per domain (recording, settings, etc.) |
| `services/` | External API logic | All fetch/invoke calls here |
| `hooks/` | Custom React hooks | Complex logic extracted from pages |
| `types/` | TypeScript type definitions | Shared types |
| `lib/` | Utilities, constants and helpers | Pure functions, no side effects |

---

## Naming Conventions

| Thing | Convention | Example |
|-------|-----------|---------|
| Components | PascalCase | `ToneSelector.tsx` |
| Hooks | camelCase with `use` prefix | `useRecording.ts` |
| Services | camelCase with `Service` suffix | `llmService.ts` |
| Stores | camelCase with `Store` suffix | `settingsStore.ts` |
| Types | PascalCase | `Transcript`, `Tone` |
| Constants | UPPER_SNAKE_CASE | `SAVE_DELAY_MS` |

---

## Technical Constraints

- Each audio chunk must be **under 25MB** (OpenAI hard limit)
- Chunk on **30s intervals** or **1.5s of silence**
- Always send the `language` hint to STT API calls, except for Auto-detect
- Record compressed audio (**opus** where available), never raw WAV
- Skip LLM cleanup if text is **under 5 words**
- Handle mic permission denied with clear, actionable UI message
- Guard Tauri-only code, so the frontend still runs in browser dev mode

---

## Commit Style

Follow [Conventional Commits](https://www.conventionalcommits.org/):

```
feat: add folder drag and drop to notes
fix: prevent cleanup from answering questions
chore: bump version to 1.2.0
docs: update settings documentation
refactor: rename groqService to llmService
```
