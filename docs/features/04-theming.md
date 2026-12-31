# Theming (Dark / Light Mode)

## Overview

Theme support uses [next-themes](https://github.com/pacocoursey/next-themes) with Tailwind v4 class-based dark mode.

- **Default:** Follows system preference on first launch
- **Persisted:** `next-themes` saves the user's choice to `localStorage`. That is the theme on screen. `theme` in `settingsStore` (default `"system"`) follows it for exports
- **Transition:** none. `disableTransitionOnChange` switches every surface in the same frame

---

## Setup

### Provider

`ThemeProvider` wraps the app in `src/main.tsx`:

```tsx
<ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
  <App />
</ThemeProvider>
```

- `attribute="class"`: adds `class="dark"` to `<html>`
- `defaultTheme="system"`: respects OS preference on first launch
- `enableSystem`: keeps system sync active

### Tailwind v4 Dark Variant

Configured in `src/styles/globals.css`:

```css
@custom-variant dark (&:where(.dark, .dark *));
```

---

## Design Tokens

All values live in `src/styles/globals.css`. Colors are CSS variables, light in `:root` and dark in `.dark`; `@theme inline` names them for Tailwind. Components use the names below and never raw palette classes (`zinc-*`, `indigo-*`) or hex values, so one class covers both themes.

| Utility | Use | Light | Dark |
|---------|-----|-------|------|
| `bg-canvas` | Page | `#fafafc` | `#17171c` |
| `bg-panel` | Sidebar, toolbars | `#f5f5f8` | `#111115` |
| `bg-raised` | Menus, toasts, controls | `#ffffff` | `#202027` |
| `bg-field` | Inputs, settings groups | `#ffffff` | `#1c1c22` |
| `bg-hover` / `bg-pressed` | Hover / pressed and selected | 5% / 9% ink | 6% / 10% white |
| `border-line` / `border-line-strong` | Dividers / control borders | `#e5e5eb` / `#d0d0da` | `#2b2b34` / `#3d3d49` |
| `text-ink` | Primary text | `#1b1b22` | `#f1f1f5` |
| `text-ink-2` | Secondary text | `#4e4e5a` | `#b9b9c5` |
| `text-ink-3` | Help text, metadata | `#666672` | `#9595a4` |
| `bg-accent` (`-hover`, `-active`) | Primary actions, with `text-on-accent` | `#5a5de8` | `#5a5de8` |
| `text-accent-ink`, `bg-accent-subtle`, `border-accent-line` | Selection, links | `#4a4dd3`, `#eff0fe`, `#cfd0fa` | `#a9abff`, `#26263f`, `#40417a` |
| `danger-*`, `warning-*`, `success-ink` | States, same pattern | | |
| `ring` | Keyboard focus | `#5a5de8` | `#8d90ff` |
| `--caret` (in `live-caret`) | The caret after live text on the Record screen, nothing else | `#c27a00` | `#ffb627` |

The Record screen's pill is dark in both themes: `class="dark"` on an element gives everything inside it the dark values.

Text meets 4.5:1 on every surface it is used on. `text-ink-3` is the lightest text allowed.

**Type:** `text-caption` 11, `text-label` 12, `text-body` 13, `text-reading` 16, `text-title` 17, `text-live` 19 (text on the Record screen). Use `prose-text` for transcripts and notes: it sets the 27px line height Bangla needs. The font stack names a Bangla face for macOS, Windows and Linux.

**Shape:** `rounded-control` 7, `rounded-card` 10, `rounded-modal` 14. Heights `h-control` 30, `h-control-sm` 26. Shadows `shadow-control`, `shadow-overlay`, `shadow-modal`; only things that float get the last two.

**Motion:** 150ms ease-out by default. `animate-enter` fades content in, `overlayMotion` (`components/ui/overlay.ts`) is the one enter/exit for menus, dialogs and toasts. `prefers-reduced-motion` is respected in CSS and by framer-motion.

**Focus:** a base `:focus-visible` ring covers every element. `.writing-surface` (borderless editors) shows it only when focus came from the keyboard.

New token names must also be registered in `src/lib/utils.ts` or `cn()` will treat a size such as `text-body` as a color and drop it.

---

## Shared Components

`src/components/ui/`:

| File | Provides |
|------|----------|
| `Button.tsx` | `Button` (primary, secondary, ghost, danger, danger-ghost), `IconButton` |
| `Field.tsx` | `TextInput`, `SecretInput`, `TextArea`, `Select`, `Field` |
| `SegmentedControl.tsx`, `Switch.tsx` | One of a few; on/off |
| `Menu.tsx`, `Selector.tsx` | Menus and the language/tone/action pickers |
| `Dialog.tsx` | `Dialog`, `ConfirmDialog` (every destructive action) |
| `SettingsGroup.tsx` | `SettingsGroup`, `SettingsRow`, `SwitchRow`, `SavedBadge` |
| `Callout.tsx`, `EmptyState.tsx`, `PageHeader.tsx`, `Keys.tsx`, `navItem.ts` | Messages, empty screens, headers, shortcut keys, sidebar items |

Pickers in the recording and note screens are buttons, not form inputs: quick record pastes into whichever input has focus.

---

## ThemeToggle Component

`src/components/ThemeToggle.tsx`

- **Sun** icon in dark mode (click -> switch to light)
- **Moon** icon in light mode (click -> switch to dark)
- Uses a `mounted` guard to prevent hydration mismatch
- Also updates `theme` in the settings store, so Settings and exports agree with it

### Placement

| Viewport | Location |
|----------|----------|
| >= md (always, in the desktop app) | Bottom of left sidebar |
| < md (browser dev mode only) | Top right of the header bar |

---

## Adding Theme Support to New Components

Use the tokens. A `dark:` variant is only for a real difference between the themes, such as the stronger border on floating panels.

```tsx
<div className="rounded-card border border-line bg-field">
  <p className="text-body text-ink">Title</p>
  <p className="text-label text-ink-3">Help</p>
</div>
```
