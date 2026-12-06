/**
 * Backing-store resolution for the canvas (ADR-025): follow `devicePixelRatio`, but cap the
 * number of backing pixels so 4K panels with weak GPUs are not asked to fill 8.3 MP per frame.
 *
 * Cap choice (measured on D1, see docs/modules/canvas-engine/renderer-spike.md §6):
 * `DEFAULT_MAX_BACKING_PIXELS` = 2560 × 1440 ≈ 3.7 MP. A 1080p panel at any OS scaling up to
 * 150 % renders at full device resolution, and a 4K panel renders at most 3.7 MP and is scaled up by
 * the compositor. Ink and text are vector-sharp at 3.7 MP on a 55"–98" panel at classroom
 * viewing distance. The cap is configurable per view (`maxBackingPixels`), so A1-T9 can tune it
 * on real panels.
 */
export const DEFAULT_MAX_BACKING_PIXELS = 2560 * 1440;

/** Never render below this fraction of a CSS pixel; below it text becomes unreadable. */
export const MIN_RESOLUTION = 0.5;

export interface BackingInput {
  cssWidth: number;
  cssHeight: number;
  dpr: number;
  maxBackingPixels?: number;
}

/** The renderer `resolution` (backing pixels per CSS pixel). */
export function backingResolution({
  cssWidth,
  cssHeight,
  dpr,
  maxBackingPixels = DEFAULT_MAX_BACKING_PIXELS,
}: BackingInput): number {
  const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const area = Math.max(1, cssWidth) * Math.max(1, cssHeight);
  if (area * safeDpr * safeDpr <= maxBackingPixels) return safeDpr;
  const capped = Math.sqrt(maxBackingPixels / area);
  // Round down to 1/8 steps so tiny resizes do not reallocate the backing store every frame.
  const stepped = Math.floor(capped * 8) / 8;
  return Math.max(MIN_RESOLUTION, Math.min(safeDpr, stepped));
}
