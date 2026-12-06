import { normalizeDegrees, radToDeg } from '../transitional/engine-geometry';
import { angleOf, cross, dot, sub, type Vec2 } from '../transitional/vec2';

/** Unsigned angle at `vertex` between rays to `a` and `b`, in radians [0, π]. Null if a ray has zero length. */
export function angleAtVertex(a: Vec2, vertex: Vec2, b: Vec2): number | null {
  const u = sub(a, vertex);
  const v = sub(b, vertex);
  if ((u.x === 0 && u.y === 0) || (v.x === 0 && v.y === 0)) return null;
  return Math.abs(Math.atan2(cross(u, v), dot(u, v)));
}

/** Counter-clockwise on-screen reading of direction `v`, in degrees [0, 360). */
export function readingDegrees(v: Vec2): number {
  return normalizeDegrees(-radToDeg(angleOf(v)));
}

/**
 * Snap `angle` to the nearest multiple of `step` when within `threshold` of it.
 * With no threshold, always snaps. Works in any unit (radians or degrees).
 */
export function snapAngle(angle: number, step: number, threshold?: number): number {
  if (step <= 0) return angle;
  const snapped = Math.round(angle / step) * step;
  if (threshold === undefined || Math.abs(snapped - angle) <= threshold)
    return snapped === 0 ? 0 : snapped;
  return angle;
}
