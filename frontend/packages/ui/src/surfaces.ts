/**
 * Canvas surfaces (ADR-017, master-product-definition §3.3). A surface is page content, chosen per
 * page and stored as `Page.background.color` (canvas-document-schema §3). It is independent of the
 * app appearance: a Paper page stays white when the app is Dark.
 *
 * The values mirror the [data-canvas-surface] blocks in styles/tokens.css; surfaces.test.ts keeps
 * the two in sync and re-verifies the contrast figures.
 */
export type CanvasSurfaceId = 'paper' | 'graphite' | 'chalkboard';

/** Light surfaces take the light ink shades; dark surfaces take the dark shades (ink.ts). */
export type SurfaceTone = 'light' | 'dark';

export interface CanvasSurface {
  readonly id: CanvasSurfaceId;
  readonly label: string;
  /** `#rrggbb`, the value stored as `Page.background.color`. */
  readonly background: string;
  /** Grid, dot, line and staff pattern colour. */
  readonly pattern: string;
  /** Ink for new strokes and text when the teacher has not chosen a colour (at least 7:1). */
  readonly defaultInk: string;
  readonly defaultInkName: string;
  readonly tone: SurfaceTone;
}

export const CANVAS_SURFACES: readonly CanvasSurface[] = Object.freeze([
  Object.freeze({
    id: 'paper',
    label: 'Paper',
    background: '#ffffff',
    pattern: '#dfe4ea',
    defaultInk: '#111827',
    defaultInkName: 'Charcoal',
    tone: 'light',
  }),
  Object.freeze({
    id: 'graphite',
    label: 'Graphite',
    background: '#1a1f25',
    pattern: '#2f3742',
    defaultInk: '#f1f4f7',
    defaultInkName: 'Near-white',
    tone: 'dark',
  }),
  Object.freeze({
    id: 'chalkboard',
    label: 'Chalkboard',
    background: '#1f3b2d',
    pattern: '#335745',
    defaultInk: '#f3f0e2',
    defaultInkName: 'Warm white',
    tone: 'dark',
  }),
] as const satisfies readonly CanvasSurface[]);

export function getCanvasSurface(id: CanvasSurfaceId): CanvasSurface {
  const surface = CANVAS_SURFACES.find((s) => s.id === id);
  if (!surface) throw new Error(`Unknown canvas surface "${id}"`);
  return surface;
}

/** The preset whose background is `hex` (case-insensitive), if any. */
export function surfaceForBackground(hex: string): CanvasSurface | undefined {
  const value = hex.trim().toLowerCase();
  return CANVAS_SURFACES.find((s) => s.background === value);
}
