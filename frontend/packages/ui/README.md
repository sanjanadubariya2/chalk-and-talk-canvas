# @cat/ui

**Owner:** Agent 1 (Shell and design system) · **Status:** A1-T1 skeleton (Tailwind preset only)

The Chalk-and-Talk Canvas design system. In A1-T1 it provides the shared Tailwind CSS v4 preset; tokens, themes and components arrive in A1-T2. This package imports nothing internal.

## Setup (apps/web does this once)

```css
/* app root stylesheet */
@import '@cat/ui/tailwind.css'; /* Tailwind v4 + tokens + theme mapping + base styles */
```

The preset registers `frontend/packages` and `frontend/apps` as class sources, so utilities used inside any package are generated. `src/__tests__/preset.test.ts` guards those source paths.
