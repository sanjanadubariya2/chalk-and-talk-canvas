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

/**
 * Split a polyline into "on" segments of a dash pattern. The pattern phase continues across
 * vertices, so corners do not restart the dash. Returns polylines to stroke.
 */
export function dashPolyline(points: readonly Vec2[], pattern: [number, number]): Vec2[][] {
  const [on, off] = pattern;
  const out: Vec2[][] = [];
  if (points.length < 2 || on <= 0) return out;
  let drawing = true;
  let remaining = on;
  let current: Vec2[] = [points[0] as Vec2];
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
      if (remaining <= 1e-9) {
        if (drawing && current.length > 1) out.push(current);
        drawing = !drawing;
        remaining = drawing ? on : off;
        current = drawing ? [p] : [];
      }
    }
  }
  if (drawing && current.length > 1) out.push(current);
  return out;
}
