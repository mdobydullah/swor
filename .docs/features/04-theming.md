# Theming (Dark / Light Mode)

## Overview

Theme support uses [next-themes](https://github.com/pacocoursey/next-themes) with Tailwind v4 class-based dark mode.

- **Default:** Follows system preference on first launch
- **Persisted:** User choice saved to `localStorage` automatically
- **Transition:** 150ms ease on background, border, and text colors

---

## Setup

### Provider

`ThemeProvider` wraps the app in `src/main.tsx`:

```tsx
<ThemeProvider attribute="class" defaultTheme="system" enableSystem>
  <App />
</ThemeProvider>
```

- `attribute="class"` — adds `class="dark"` to `<html>`
- `defaultTheme="system"` — respects OS preference on first launch
- `enableSystem` — keeps system sync active

### Tailwind v4 Dark Variant

Configured in `src/styles/globals.css`:

```css
@custom-variant dark (&:where(.dark, .dark *));
```

---

## Color Tokens

CSS variables defined in `globals.css` — light in `:root`, dark in `.dark`:

| Token | Light | Dark |
|-------|-------|------|
| `--bg` | `#ffffff` | `#09090b` |
| `--bg-sidebar` | `#fafafa` | `#09090b` |
| `--bg-card` | `#f4f4f5` | `#18181b` |
| `--bg-hover` | `#f4f4f5` | `#18181b` |
| `--bg-active` | `#e4e4e7` | `#27272a` |
| `--fg` | `#18181b` | `#fafafa` |
| `--fg-muted` | `#71717a` | `#71717a` |
| `--fg-subtle` | `#a1a1aa` | `#52525b` |
| `--fg-secondary` | `#3f3f46` | `#a1a1aa` |
| `--border` | `#e4e4e7` | `#27272a` |

In components, Tailwind zinc classes are used with `dark:` variants:

```tsx
<div className="bg-white dark:bg-zinc-950">
<p className="text-zinc-900 dark:text-white">
<div className="border-zinc-200 dark:border-zinc-800">
```

**Accent color** `#6366f1` (indigo) is the same in both modes — no `dark:` needed.

---

## ThemeToggle Component

`src/components/ThemeToggle.tsx`

- **Sun** icon in dark mode (click -> switch to light)
- **Moon** icon in light mode (click -> switch to dark)
- Uses a `mounted` guard to prevent hydration mismatch

### Placement

| Viewport | Location |
|----------|----------|
| Desktop (>= md) | Bottom of left sidebar |
| Mobile (< md) | Top-right of mobile header bar |

---

## Adding Theme Support to New Components

Use `dark:` Tailwind variants for all color classes:

```tsx
// Background
<div className="bg-white dark:bg-zinc-950">

// Text
<p className="text-zinc-900 dark:text-white">

// Border
<div className="border-zinc-200 dark:border-zinc-800">

// Hover
<button className="hover:bg-zinc-100 dark:hover:bg-zinc-900">
```
