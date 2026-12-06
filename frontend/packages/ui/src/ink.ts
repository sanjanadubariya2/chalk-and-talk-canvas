/**
 * Ink palette and visibility mapping (ADR-017, ADR-018, master-product-definition §3.3-§3.4).
 *
 * The teacher picks ink as a slot ("Red"). The slot resolves to the shade for the page's surface
 * when the element is created, and the element stores that fixed hex. The canvas engine only ever
 * receives hex colours; this module is the data and arithmetic it uses.
 *
 * A background change never recolours content. The optional Improve visibility action (A2-T5
 * computes the plan, A1-T11 shows it) uses mapInkToSurface() for each colour below 3:1 on the new
 * surface: known palette colours map to the same slot's shade for the new surface, and custom
 * colours get a suggest()ed replacement.
 */
import { contrastRatio } from './contrast';
import {
  CANVAS_SURFACES,
  getCanvasSurface,
  type CanvasSurface,
  type CanvasSurfaceId,
  type SurfaceTone,
} from './surfaces';

/** Below this, content counts as not visible on its surface (WCAG 1.4.11 non-text, ADR-018). */
export const VISIBILITY_MIN_CONTRAST = 3;
/** Board text target (WCAG 1.4.3). Every slot shade meets it, and suggestions aim for it. */
export const INK_TEXT_CONTRAST = 4.5;
/** Default ink on its own surface, so it reads from the back of a classroom. */
export const DEFAULT_INK_MIN_CONTRAST = 7;

export type InkSlotId = 'red' | 'blue' | 'green' | 'orange' | 'purple' | 'yellow';

export interface InkSlot {
  readonly id: InkSlotId;
  readonly label: string;
  /** Shade for light surfaces (Paper). */
  readonly light: string;
  /** Shade for dark surfaces (Graphite, Chalkboard). */
  readonly dark: string;
}

/** The palette slots, in display order. Values from master-product-definition §3.3. */
export const INK_SLOTS: readonly InkSlot[] = Object.freeze([
  Object.freeze({ id: 'red', label: 'Red', light: '#c42b23', dark: '#ff8f80' }),
  Object.freeze({ id: 'blue', label: 'Blue', light: '#1c5bc0', dark: '#8cb8ff' }),
  Object.freeze({ id: 'green', label: 'Green', light: '#17773f', dark: '#86dba0' }),
  Object.freeze({ id: 'orange', label: 'Orange', light: '#b04f00', dark: '#ffb36b' }),
  Object.freeze({ id: 'purple', label: 'Purple', light: '#6a3dbd', dark: '#c9a8ff' }),
  Object.freeze({ id: 'yellow', label: 'Yellow', light: '#8a6400', dark: '#f5d565' }),
] as const satisfies readonly InkSlot[]);

/** What the tool options hold: the surface's default ink, a palette slot, or a fixed custom colour. */
export type InkChoice =
  { kind: 'default' } | { kind: 'slot'; slot: InkSlotId } | { kind: 'custom'; hex: string };

/**
 * A page surface: a preset id, or the page's stored background colour (`#rrggbb`), which may be a
 * preset's colour or a custom one.
 */
export type SurfaceRef = CanvasSurfaceId | string;

const HEX = /^#[0-9a-f]{6}$/i;

/** Lower-case `#rrggbb`. Throws for anything else, so bad data never reaches the engine. */
export function normaliseHex(hex: string): string {
  const value = hex.trim().toLowerCase();
  if (!HEX.test(value)) throw new Error(`Expected a #rrggbb colour, got "${hex}"`);
  return value;
}

function presetFor(ref: SurfaceRef): CanvasSurface | undefined {
  if (!ref.startsWith('#')) return getCanvasSurface(ref as CanvasSurfaceId);
  const value = normaliseHex(ref);
  return CANVAS_SURFACES.find((s) => s.background === value);
}

/** The background colour of a surface reference. */
export function surfaceBackground(ref: SurfaceRef): string {
  return presetFor(ref)?.background ?? normaliseHex(ref);
}

/**
 * Light or dark: decides which slot shades a surface takes. Presets carry their tone; a custom
 * background is dark when white ink contrasts with it more than black ink does.
 */
export function surfaceTone(ref: SurfaceRef): SurfaceTone {
  const preset = presetFor(ref);
  if (preset) return preset.tone;
  const bg = normaliseHex(ref);
  return contrastRatio('#ffffff', bg) > contrastRatio('#000000', bg) ? 'dark' : 'light';
}

/** The default ink for a surface. Custom backgrounds take Paper's or Graphite's by tone. */
export function defaultInkFor(ref: SurfaceRef): string {
  const preset = presetFor(ref);
  if (preset) return preset.defaultInk;
  return getCanvasSurface(surfaceTone(ref) === 'dark' ? 'graphite' : 'paper').defaultInk;
}

export function getInkSlot(id: InkSlotId): InkSlot {
  const slot = INK_SLOTS.find((s) => s.id === id);
  if (!slot) throw new Error(`Unknown ink slot "${id}"`);
  return slot;
}

/** The hex to store when an element is created with `choice` on `surface`. */
export function resolveInk(choice: InkChoice, surface: SurfaceRef): string {
  switch (choice.kind) {
    case 'default':
      return defaultInkFor(surface);
    case 'slot': {
      const slot = getInkSlot(choice.slot);
      return surfaceTone(surface) === 'dark' ? slot.dark : slot.light;
    }
    case 'custom':
      return normaliseHex(choice.hex);
  }
}

/** Which palette colour a stored hex is, if any: a surface's default ink or a slot shade. */
export function identifyInk(
  hex: string,
): { kind: 'default' } | { kind: 'slot'; slot: InkSlotId } | undefined {
  const value = normaliseHex(hex);
  if (CANVAS_SURFACES.some((s) => s.defaultInk === value)) return { kind: 'default' };
  const slot = INK_SLOTS.find((s) => s.light === value || s.dark === value);
  return slot ? { kind: 'slot', slot: slot.id } : undefined;
}

export interface InkMapping {
  /** The stored colour, normalised. */
  readonly from: string;
  /** The proposed colour on the target surface. Equal to `from` when nothing should change. */
  readonly to: string;
  /** Whether `from` is visible (at least 3:1) on the target surface as it is. */
  readonly visible: boolean;
  readonly reason: 'default-ink' | 'slot' | 'suggested' | 'unchanged';
}

/**
 * The Improve visibility mapping for one stored colour on a new surface (ADR-018). Palette colours
 * map to the same slot (or the default ink) for the target; other colours keep their value while
 * visible and otherwise get a suggest()ed replacement. Callers apply it only to content that is
 * not `visible`, after preview and confirmation; this function changes nothing itself.
 */
export function mapInkToSurface(hex: string, target: SurfaceRef): InkMapping {
  const from = normaliseHex(hex);
  const visible = contrastRatio(from, surfaceBackground(target)) >= VISIBILITY_MIN_CONTRAST;
  const known = identifyInk(from);
  if (known) {
    const to = resolveInk(known, target);
    if (to !== from)
      return { from, to, visible, reason: known.kind === 'slot' ? 'slot' : 'default-ink' };
    return { from, to, visible, reason: 'unchanged' };
  }
  const to = suggest(from, target);
  return { from, to, visible, reason: to === from ? 'unchanged' : 'suggested' };
}

/**
 * A replacement for a custom colour that is not visible on `surface` (below 3:1). It keeps the hue
 * and saturation and moves lightness toward the readable side until it reaches 4.5:1. A colour that
 * is already visible is returned unchanged (normalised). Pure black or white always reaches 4.5:1
 * on one side, so a result always exists.
 */
export function suggest(hex: string, surface: SurfaceRef): string {
  const value = normaliseHex(hex);
  const bg = surfaceBackground(surface);
  if (contrastRatio(value, bg) >= VISIBILITY_MIN_CONTRAST) return value;

  const lighter = contrastRatio('#ffffff', bg) >= contrastRatio('#000000', bg);
  const [h, s, l] = hexToHsl(value);
  for (let step = 1; step <= 100; step++) {
    const lightness = lighter ? Math.min(100, l + step) : Math.max(0, l - step);
    const candidate = hslToHex(h, s, lightness);
    if (contrastRatio(candidate, bg) >= INK_TEXT_CONTRAST) return candidate;
    if (lightness === 0 || lightness === 100) break;
  }
  return lighter ? '#ffffff' : '#000000';
}

/* ---------- HSL conversion (sRGB, hue in degrees, saturation and lightness in percent) ---------- */

export function hexToHsl(hex: string): [number, number, number] {
  const v = normaliseHex(hex);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s * 100, l * 100];
}

export function hslToHex(h: number, s: number, l: number): string {
  const sat = s / 100;
  const light = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sat * Math.min(light, 1 - light);
  const channel = (n: number) => {
    const c = light - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
    return Math.round(c * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}
