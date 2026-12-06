import type { Dash } from '../model/types';
import type { Vec2 } from '../math/geometry';

/** Dash pattern in multiples of the stroke width: [on, off]. `null` means solid. */
export function dashPattern(dash: Dash, width: number): [number, number] | null {
  const w = Math.max(1, width);
  switch (dash) {
    case 'dashed':
      return [4 * w, 3 * w];
    case 'dotted':
      return [w, 2 * w];
    default:
      return null;
  }
}

/** Most dashes one polyline may produce; beyond it the line is drawn solid (untrusted patterns). */
export const MAX_DASHES = 10_000;

/**
 * Split a polyline into "on" segments of a dash pattern `[on, off, on, off, …]` (an odd-length
 * pattern repeats twice, as in SVG). The pattern phase continues across vertices, so corners do
 * not restart the dash. Returns polylines to stroke. An invalid pattern (negative, non-finite or
 * all zero) or one that would produce more than `MAX_DASHES` dashes returns the whole line.
 */
export function dashPolyline(points: readonly Vec2[], pattern: readonly number[]): Vec2[][] {
  if (points.length < 2) return [];
  const dashes = pattern.length % 2 === 1 ? [...pattern, ...pattern] : [...pattern];
  const period = dashes.reduce((a, b) => a + b, 0);
  if (
    dashes.length === 0 ||
    dashes.some((d) => !Number.isFinite(d) || d < 0) ||
    !(period > 0) ||
    !dashes.some((d, i) => i % 2 === 0 && d > 0)
  ) {
    return [[...points]];
  }
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Vec2;
    const b = points[i] as Vec2;
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  if ((length / period) * (dashes.length / 2) > MAX_DASHES) return [[...points]];

  const out: Vec2[][] = [];
  let k = 0;
  let drawing = true;
  let remaining = dashes[0] as number;
  let current: Vec2[] = [points[0] as Vec2];
  const advance = (p: Vec2) => {
    if (drawing && current.length > 1) out.push(current);
    k = (k + 1) % dashes.length;
    drawing = k % 2 === 0;
    remaining = dashes[k] as number;
    current = drawing ? [p] : [];
  };
  while (remaining <= 1e-9) advance(points[0] as Vec2);
  for (let i = 1; i < points.length; i++) {
    let a = points[i - 1] as Vec2;
    const b = points[i] as Vec2;
    let segLen = Math.hypot(b.x - a.x, b.y - a.y);
    while (segLen > 0) {
      const step = Math.min(remaining, segLen);
      const t = step / segLen;
      const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      if (drawing) current.push(p);
      remaining -= step;
      segLen -= step;
      a = p;
      while (remaining <= 1e-9) advance(p);
    }
  }
  if (drawing && current.length > 1) out.push(current);
  return out;
}
