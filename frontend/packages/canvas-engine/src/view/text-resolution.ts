/**
 * Zoom-aware text rasterisation (ADR-004 condition 2). Text glyphs are rasterised at
 * `resolution` texels per world unit. Scaling a texture up blurs it, so the resolution follows
 * zoom × DPR in power-of-two buckets with hysteresis:
 *  - zooming in past the current bucket re-rasterises at once (blur is visible);
 *  - zooming out keeps the sharper texture until it is 4× too detailed (saves churn and memory).
 * The texture side is also capped, because GPUs refuse textures above their size limit.
 */
export const MAX_TEXT_RESOLUTION = 16;
export const MIN_TEXT_RESOLUTION = 0.5;
/** Conservative texture side limit: WebGL guarantees 4096 on every target we support. */
export const MAX_TEXT_TEXTURE_SIDE = 4096;

function bucketFor(target: number): number {
  const t = Math.min(MAX_TEXT_RESOLUTION, Math.max(MIN_TEXT_RESOLUTION, target));
  return 2 ** Math.ceil(Math.log2(t) - 1e-9);
}

/**
 * The next text resolution given zoom, DPR and the current resolution (`null` on first use).
 * Returns `current` unchanged when no re-rasterisation is needed.
 */
export function nextTextResolution(zoom: number, dpr: number, current: number | null): number {
  const wanted = bucketFor(zoom * dpr);
  if (current === null) return wanted;
  if (wanted > current) return wanted;
  if (wanted * 4 <= current) return wanted * 2;
  return current;
}

/** Clamp a resolution so a text of `size` world units fits the texture limit. */
export function clampTextResolution(
  resolution: number,
  size: { width: number; height: number },
): number {
  const side = Math.max(1, size.width, size.height);
  const maxRes = MAX_TEXT_TEXTURE_SIDE / side;
  return Math.max(MIN_TEXT_RESOLUTION, Math.min(resolution, maxRes));
}
