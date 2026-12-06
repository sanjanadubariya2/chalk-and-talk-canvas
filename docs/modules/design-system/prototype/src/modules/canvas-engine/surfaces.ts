/**
 * Canvas surfaces, ink palette and board text fonts (prototype).
 *
 * Two rules drive this file:
 *  1. The canvas surface is board content, not a viewer preference. It never follows the app theme:
 *     a Paper page stays white when the app is dark. Values mirror CANVAS_SURFACES in
 *     frontend/packages/ui/src/surfaces.ts (stored as Page.background.color, schema §3).
 *  2. Ink is stored as a concrete "#RRGGBB" when an element is created. Changing the background later
 *     never recolours existing elements. Only the *next* stroke picks the surface-tuned shade.
 *
 * Production: the surface presets and palette live in @cat/ui (Agent 1) as data; the engine (Agent 2)
 * only receives hex colours. Nothing here is engine code.
 */
import type { CSSProperties } from 'react';

export type Surface = 'paper' | 'graphite' | 'chalkboard';

export interface SurfaceDef {
  id: Surface; label: string; hint: string;
  bg: string; pattern: string; ink: string; inkName: string;
  /** Neutral fills and lines for element chrome drawn on the page (graph cards, placeholders). */
  card: string; line: string; muted: string;
  /** Selection outline and handles: must read on this surface whatever the app theme is. */
  accent: string;
  dark: boolean;
}

export const SURFACES: Record<Surface, SurfaceDef> = {
  paper: {
    id: 'paper', label: 'Paper', hint: 'White page, dark charcoal ink',
    bg: '#ffffff', pattern: '#dfe4ea', ink: '#111827', inkName: 'Charcoal',
    card: '#ffffff', line: '#d5dbe1', muted: '#4b5563', accent: '#1d5c50', dark: false,
  },
  graphite: {
    id: 'graphite', label: 'Graphite', hint: 'Dark grey slate, near-white ink',
    bg: '#1a1f25', pattern: '#2f3742', ink: '#f1f4f7', inkName: 'Near-white',
    card: '#232a32', line: '#3a434e', muted: '#b4bec9', accent: '#7fd0bc', dark: true,
  },
  chalkboard: {
    id: 'chalkboard', label: 'Chalkboard', hint: 'Board green, warm white chalk',
    bg: '#1f3b2d', pattern: '#335745', ink: '#f3f0e2', inkName: 'Warm white',
    card: '#24453a', line: '#3f6452', muted: '#c9d2c2', accent: '#f2c94c', dark: true,
  },
};
export const SURFACE_LIST = Object.values(SURFACES);

/** CSS variables for one surface. Set on the canvas root, so nothing on the page reads app-theme tokens. */
export function surfaceStyle(s: Surface): CSSProperties {
  const d = SURFACES[s];
  return {
    '--cv-bg': d.bg, '--cv-pattern': d.pattern, '--cv-ink': d.ink, '--cv-card': d.card,
    '--cv-line': d.line, '--cv-muted': d.muted, '--cv-accent': d.accent,
    // Plot colour for graph elements: the blue ink slot, tuned for this surface.
    '--cv-curve': d.dark ? '#8cb8ff' : '#1c5bc0',
    // Legacy alias: sample content written before inks were resolved to hex.
    '--ink-default': d.ink,
  } as CSSProperties;
}

/* ---------- Ink palette ----------
 * A slot is what the teacher picks ("Red"). Each slot has a shade tuned for light pages and one for
 * dark pages; the shade is resolved when the element is created and stored as hex.
 */
export type InkSlot = 'default' | 'red' | 'blue' | 'green' | 'orange' | 'purple' | 'yellow';
export const INK_SLOTS: { id: InkSlot; name: string; light: string; dark: string }[] = [
  { id: 'default', name: 'Default ink', light: '', dark: '' },   // resolved per surface
  { id: 'red', name: 'Red', light: '#c42b23', dark: '#ff8f80' },
  { id: 'blue', name: 'Blue', light: '#1c5bc0', dark: '#8cb8ff' },
  { id: 'green', name: 'Green', light: '#17773f', dark: '#86dba0' },
  { id: 'orange', name: 'Orange', light: '#b04f00', dark: '#ffb36b' },
  { id: 'purple', name: 'Purple', light: '#6a3dbd', dark: '#c9a8ff' },
  { id: 'yellow', name: 'Yellow', light: '#8a6400', dark: '#f5d565' },
];

/** What the tool options hold: a palette slot (follows the surface) or a custom hex (fixed). */
export type InkChoice = { kind: 'slot'; slot: InkSlot } | { kind: 'custom'; hex: string };

export function inkHex(choice: InkChoice, surface: Surface): string {
  if (choice.kind === 'custom') return choice.hex;
  const d = SURFACES[surface];
  if (choice.slot === 'default') return d.ink;
  const slot = INK_SLOTS.find((x) => x.id === choice.slot)!;
  return d.dark ? slot.dark : slot.light;
}
export function inkName(choice: InkChoice, surface: Surface): string {
  if (choice.kind === 'custom') return `Custom ${choice.hex}`;
  if (choice.slot === 'default') return `Default ink (${SURFACES[surface].inkName.toLowerCase()})`;
  return INK_SLOTS.find((x) => x.id === choice.slot)!.name;
}

/** Map any colour value an element might hold to a concrete hex (resolves the legacy CSS variable). */
export function resolveColor(c: string, surface: Surface): string {
  return c.startsWith('var(') ? SURFACES[surface].ink : c;
}

/* ---------- Contrast (WCAG 2.x relative luminance) ---------- */
function lum(hex: string) {
  const h = hex.replace('#', ''); if (h.length !== 6) return NaN;
  const [r, g, b] = [0, 2, 4].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
export function contrast(a: string, b: string) { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x! + 0.05) / (y! + 0.05); }
/** Ink is a graphical object (WCAG 1.4.11, 3:1); board text aims for 4.5:1. */
export const MIN_INK = 3;
export const MIN_TEXT = 4.5;
export const visibleOn = (hex: string, s: Surface) => contrast(hex, SURFACES[s].bg) >= MIN_INK;

/* ---------- Board text fonts ----------
 * Bundled with the app (@fontsource, SIL OFL 1.1), so they work offline. Regular is the default;
 * handwriting styles are opt-in. Schema mapping: regular -> 'sans', print -> 'handwriting',
 * cursive -> needs a new 'cursive' value (CR-004).
 */
export type TextFont = 'regular' | 'print' | 'cursive';
export const TEXT_FONTS: { id: TextFont; label: string; family: string; weight: number; note: string; schema: string }[] = [
  { id: 'regular', label: 'Regular', family: 'var(--font-ui)', weight: 400, note: 'UI typeface (proposal, see Typography)', schema: "'sans'" },
  { id: 'print', label: 'Print', family: "'Playpen Sans', 'Comic Sans MS', cursive", weight: 400, note: 'Playpen Sans, unjoined handwriting', schema: "'handwriting'" },
  { id: 'cursive', label: 'Cursive', family: "'Playwrite GB J', 'Segoe Script', cursive", weight: 400, note: 'Playwrite GB J, joined school cursive', schema: "'cursive' (CR-004)" },
];
export const fontDef = (f: TextFont | undefined) => TEXT_FONTS.find((x) => x.id === f) ?? TEXT_FONTS[0]!;
/** Rough advance width per character, as a share of font size, for bounds before the DOM measures. */
export const FONT_WIDTH: Record<TextFont, number> = { regular: 0.52, print: 0.55, cursive: 0.62 };
export const TEXT_SIZES = [{ name: 'Small', v: 24 }, { name: 'Medium', v: 36 }, { name: 'Large', v: 52 }, { name: 'Huge', v: 80 }];

/** Measures one line with the real font when a DOM is available; falls back to an estimate. */
let ctx2d: CanvasRenderingContext2D | null | undefined;
export function measureLine(text: string, font: TextFont, size: number, bold = false): number {
  if (ctx2d === undefined) ctx2d = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  const def = fontDef(font);
  if (!ctx2d) return text.length * size * FONT_WIDTH[font];
  const family = def.family.startsWith('var(') ? getComputedStyle(document.documentElement).getPropertyValue('--font-ui') : def.family;
  ctx2d.font = `${bold ? 700 : def.weight} ${size}px ${family}`;
  return ctx2d.measureText(text).width;
}
