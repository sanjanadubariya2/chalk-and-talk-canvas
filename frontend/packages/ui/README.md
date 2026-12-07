# @cat/ui

**Owner:** Agent 1 (Shell and design system) · **Status:** A1-T2 revision, in review

The Chalk-and-Talk Canvas design system: tokens, appearances, density, typefaces, canvas surface and ink data, the handwriting font registry, and accessible primitives built on Radix (ADR-011). Feature packages compose these and never import Radix directly. This package imports nothing internal.

## Setup (apps/web does this once)

```css
/* app root stylesheet */
@import '@cat/ui/tailwind.css'; /* Tailwind v4 + tokens + theme mapping + base styles */
```

```tsx
import '@cat/ui/fonts.css'; // self-hosted Atkinson Hyperlegible Next and Bricolage Grotesque (SIL OFL)
<ThemeProvider>
  <TooltipProvider>
    <ToastProvider>{app}</ToastProvider>
  </TooltipProvider>
</ThemeProvider>;
```

Board text renderers also import `'@cat/ui/handwriting-fonts.css'` (bundled handwriting fonts, ADR-016). The shell itself does not.

## Entry points

| Import                          | Contents                                                                      |
| ------------------------------- | ----------------------------------------------------------------------------- |
| `@cat/ui`                       | Components, icons, appearance, typefaces, surfaces, ink, handwriting registry |
| `@cat/ui/tailwind.css`          | Tailwind preset, tokens and base styles                                       |
| `@cat/ui/fonts.css`             | UI typefaces, only the defined weights                                        |
| `@cat/ui/handwriting-fonts.css` | Built-in handwriting fonts for board text                                     |
| `@cat/ui/testing`               | **Tests only.** The workspace axe helper (`axeViolations`, `AXE_WCAG_TAGS`)   |

## Design decisions

| Decision                                                | Implementation                                                                                                                                     |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| App appearance Light, Dark or Auto (ADR-017)            | `ThemeProvider` sets `<html data-theme="light\|dark">`; Auto follows `prefers-color-scheme`. Stored in localStorage behind try/catch               |
| Canvas surfaces independent of the appearance (ADR-017) | `CANVAS_SURFACES` (Paper `#ffffff`, Graphite `#1a1f25`, Chalkboard `#1f3b2d`) and `data-canvas-surface` tokens                                     |
| Ink chosen as a slot, stored as hex (ADR-017)           | `INK_SLOTS`, `resolveInk(choice, surface)`                                                                                                         |
| Improve visibility data (ADR-018)                       | `mapInkToSurface(hex, surface)`, `suggest(hex, surface)`; changes nothing itself                                                                   |
| Typography (ADR-015)                                    | Atkinson Hyperlegible Next 400/500/600/700 + 400 italic (`font-sans`); Bricolage Grotesque 500/600/700 (`font-heading`). `UI_TYPEFACES` lists them |
| Configurable handwriting (ADR-016)                      | `handwritingRegistry`, `createHandwritingRegistry({ fonts, defaults, localeDefaults })`                                                            |
| Touch-friendly flat panels                              | `data-density="compact\|comfortable\|touch"`, chosen automatically; 56 px targets in touch                                                         |

## Tokens

All raw values live in `src/styles/tokens.css` as `--cat-*` variables. `src/styles/theme.css` maps them to Tailwind utilities. **Tailwind's default colour palette is removed**: only token colours such as `bg-surface`, `text-text-muted` and `border-border` exist.

| Group         | Utilities                                                                                                                                                                                                                                                                                                                                           |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Colour        | `bg` `surface` `surface-raised` `surface-sunken` `hover` `pressed` `text` `text-muted` `text-subtle` `border` `border-strong` `primary(-hover/-active/-subtle/-text)` `on-primary` `accent(-subtle)` `focus` `success` `warning` `danger` `info` (each with `-subtle`) `on-danger` `overlay` `canvas` `canvas-pattern` `canvas-ink` `canvas-gutter` |
| Type          | `font-sans` `font-heading` `font-mono`; `text-xs` to `text-4xl`, scaled by density                                                                                                                                                                                                                                                                  |
| Radius        | `rounded-xs` 4, `sm` 6, `md` 8, `lg` 12, `xl` 16                                                                                                                                                                                                                                                                                                    |
| Shadow        | `shadow-xs` `sm` `md` `lg`                                                                                                                                                                                                                                                                                                                          |
| Density sizes | `h-control` `h-control-sm` `size-tool` `size-icon` `h-topbar` `w-rail` `w-sidebar` `h-pagebar`                                                                                                                                                                                                                                                      |

**Access settings (A1-T18).** `src/styles/access.css` is loaded by the preset and styles four attributes that apps/web sets on `<html>`:

- `data-high-contrast`: hairlines drawn as control outlines, secondary text at full strength, and a 3 px focus ring (`--cat-focus-width`).
- `data-easy-read`: wider letter, word and line spacing, and no slanted text.
- `data-reduce-motion`: no animations or transitions.
- `data-low-power`: reduce motion, plus no shadows or blur.

They are built from the theme tokens, so they hold in Light and Dark. They change the interface only, never board content.

## Components

| Export                                                                                    | Key props                                                                                                               | Keyboard and ARIA                                                                                                       |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `Button`                                                                                  | `variant` primary · secondary · ghost · danger; `size` sm · md · lg; `icon`; `loading`                                  | Native button; `aria-busy` and blocked clicks while loading                                                             |
| `IconButton`                                                                              | `label` (required: aria-label and tooltip), `icon`, `pressed`, `size` control · tool, `shortcut`, `tooltip`             | `aria-pressed` when `pressed` is set; tooltip on focus                                                                  |
| `Tooltip`, `TooltipProvider`                                                              | `content`, `shortcut`, `side`                                                                                           | Shows on hover and keyboard focus                                                                                       |
| `Field`, `Input`, `TextArea`                                                              | `Field`: `label`, `hint`, `error`, `required`, render-prop child                                                        | Wires `id`, `aria-describedby`, `aria-invalid`                                                                          |
| `Switch`                                                                                  | `checked`, `onCheckedChange`, `aria-label` or a `<label htmlFor>`                                                       | `role="switch"`, Space toggles                                                                                          |
| `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent`                                          | Radix Tabs props                                                                                                        | Arrow keys, Home and End                                                                                                |
| `Toolbar`, `ToolbarButton`, `ToolbarToggleGroup`, `ToolbarToggleItem`, `ToolbarSeparator` | `orientation`; toggle group: `value`, `onValueChange`, `label`, `orientation`                                           | Roving focus; single selection that is never empty                                                                      |
| `Dialog`                                                                                  | `open`, `onOpenChange`, `title` (required), `description`, `footer`, `size`                                             | Focus trap; Escape closes; focus returns to the element that had it                                                     |
| `DropdownMenu` and parts                                                                  | `modal` (default `false`), `DropdownMenuItem tone="danger"`, radio items, labels, separators                            | Opens with Enter, Space or arrows; type-ahead                                                                           |
| `Panel`                                                                                   | `title`, `subtitle`, `icon`, `actions`, `footer`                                                                        | Labelled `section`                                                                                                      |
| `EmptyState`                                                                              | `icon`, `title`, `description`, `action`, `tone` neutral · unavailable                                                  |                                                                                                                         |
| `Spinner`, `Skeleton`                                                                     | `size`, `label`                                                                                                         | `role="status"`; honours reduced motion                                                                                 |
| `ThemeProvider`, `useTheme`                                                               | `theme` (`light` · `dark` · `auto`)/`setTheme`, `density`/`setDensity`, `resolvedTheme`, `resolvedDensity`, `persisted` | Stored in localStorage behind try/catch                                                                                 |
| `Select`                                                                                  | `value`, `onValueChange`, `options`, `placeholder`; works inside `Field`                                                | Combobox; Enter, Space or arrows open it; type-ahead; tap                                                               |
| `Checkbox`                                                                                | `checked` (true, false or `'indeterminate'`), `onCheckedChange`, `label`, `description`                                 | `aria-checked="mixed"` for partial; control-sized tap target                                                            |
| `Popover`, `PopoverTrigger`, `PopoverContent`, `PopoverClose`, `PopoverAnchor`            | Radix Popover props                                                                                                     | Non-modal; Escape or a tap outside closes it; focus returns                                                             |
| `ToastProvider`, `useToast`                                                               | `toast({ title, description, tone, action, duration })`                                                                 | Labelled region (F8); swipe to dismiss; danger toasts last longer                                                       |
| `InkPalette`                                                                              | `surface` (preset id or background colour), `value` (`InkChoice`), `onChange(choice, hex)`, `legend`                    | Native radio group: arrow keys move the choice; each swatch is named ("Red"); a hint says existing ink keeps its colour |

## Internationalisation (A1-T15)

Messages are ICU MessageFormat strings (`intl-messageformat`), so plurals and word order are written once per language: `{count, plural, one {# page} other {# pages}}`. English is the source and the fallback.

| Export                                                                  | Purpose                                                                                                                                                                                                                      |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createTranslator({ locale, catalogues, fallbackLocale?, onMissing? })` | `t(id, values)`, `parts(id, values)` (values may be elements, returned in order), `has(id)`, `locale`, `dir`. A message missing in the locale falls back to English; an unknown id returns the id and calls `onMissing` once |
| `I18nProvider`                                                          | Mounted once by apps/web. Sets `lang` and `dir` on `<html>`                                                                                                                                                                  |
| `useI18n`, `useT`, `useOptionalI18n`                                    | The active translator. Outside a provider, `useI18n` gives English for this package's own strings; `useOptionalI18n` returns null so apps can add their own fallback                                                         |
| `detectLocale(preferred, supported, fallback)`                          | Exact match, then same language, then the fallback                                                                                                                                                                           |
| `textDirection(locale)`                                                 | `rtl` or `ltr`, from `Intl.Locale` text info with a script list as backup                                                                                                                                                    |
| `checkCatalogue(messages, english, locale)`                             | Every id exists in English and every message parses                                                                                                                                                                          |
| `UI_MESSAGES_EN`                                                        | This package's strings (`ui.*`); apps merge them into their catalogues                                                                                                                                                       |

Components use logical sides (`ms-`/`me-`, `ps-`/`pe-`, `start-`/`end-`, `text-start`, `border-s`, `rounded-s`) so layouts mirror in right-to-left languages. The `cat-i18n` lint rules enforce this and reject literal UI text here and in the shell (see the apps/web README).

Only English ships. Other languages wait for the product owner's decision (D2) and native-speaker review; machine-translated catalogues are not accepted.

## Data and helpers

| Export                                                                                                                                                | Purpose                                                                                                                                               |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CANVAS_SURFACES`, `getCanvasSurface`, `surfaceForBackground`                                                                                         | Surface presets: `background`, `pattern`, `defaultInk`, `defaultInkName`, `tone`                                                                      |
| `INK_SLOTS`, `getInkSlot`, `resolveInk`, `defaultInkFor`, `surfaceTone`, `surfaceBackground`                                                          | Ink slots with light and dark shades; resolve a choice to the hex to store. A surface is a preset id or a stored background colour                    |
| `identifyInk`, `mapInkToSurface`, `suggest`                                                                                                           | Improve visibility mapping (ADR-018): palette colours map to the same slot; custom colours below 3:1 get a hue-preserving suggestion at 4.5:1 or more |
| `VISIBILITY_MIN_CONTRAST` (3), `INK_TEXT_CONTRAST` (4.5), `DEFAULT_INK_MIN_CONTRAST` (7)                                                              | Thresholds                                                                                                                                            |
| `handwritingRegistry`, `createHandwritingRegistry`, `handwritingFontStack`, `BUILT_IN_HANDWRITING_FONTS`, `DEFAULT_HANDWRITING`, `HANDWRITING_STYLES` | Handwriting font registry. `resolve(style, id?, locale?)` never throws: unknown ids fall back to the style default, unknown styles to `handwriting`   |
| `UI_TYPEFACES`                                                                                                                                        | The UI families and weights                                                                                                                           |
| `contrastRatio`, `relativeLuminance`, `normaliseHex`, `cn`, `Icons` (lucide-react)                                                                    | Utilities                                                                                                                                             |

## Checks

- **Unit (Vitest).** Every interactive primitive has keyboard and ARIA tests (`src/__tests__`). There are also tests for:
  - contrast: AA for every UI token pair in Light and Dark (`tokens.test.ts`); surfaces at 7:1 or more and in sync with the tokens (`surfaces.test.ts`); ink slots, the mapping and `suggest` (`ink.test.ts`);
  - typefaces (`fonts.test.ts`) and the handwriting registry fallbacks (`handwriting.test.ts`);
  - appearance persistence (`theme.test.tsx`), the preset sources (`preset.test.ts`) and the axe helper (`axe.test.tsx`, `axe-helper.test.ts`).
- **Accessibility helper (CR-A4-1).** There is one engine (axe-core 4.14.1) and one rule set (WCAG 2.2 A and AA).
  - Vitest: `expect(await axeViolations(container)).toEqual([])` from `@cat/ui/testing`.
  - Playwright: `expectNoAxeViolations(page)` from `frontend/e2e/support/axe.ts`.
- **Playwright.** All three specs are in `frontend/e2e/specs/design-system/`:
  - `gallery-a11y.spec.ts` runs axe over the gallery in Light, Dark and Auto, at laptop and flat-panel density;
  - `touch.spec.ts` checks taps on every primitive;
  - `fonts.spec.ts` checks that only the ADR-015 typefaces load and that no third-party host is contacted.
- **Lint.** Importing `radix-ui` or `@radix-ui/*` outside this package is an error.

## Gallery

Run `pnpm dev`, then open <http://localhost:5173/dev/ui>. It exists in development only. A build includes it only with `VITE_UI_GALLERY=true`; production bundles contain no gallery code.
