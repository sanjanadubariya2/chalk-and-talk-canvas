import { WORLD_UNITS_PER_CM } from '@cat/contracts';
import { linePoints } from '../geometry/element-geometry';
import type { Vec2 } from '../math/geometry';
import type { LineElement } from '../model/types';

/** Length label for a measured line (CR-A1-5d). Derived from the geometry, never stored. */
export function measureLabel(el: LineElement): string | null {
  if (!el.measure) return null;
  const pts = linePoints(el);
  let length = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1] as Vec2;
    const b = pts[i] as Vec2;
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  const cm = length / WORLD_UNITS_PER_CM;
  const value = el.measure.unit === 'cm' ? cm : el.measure.unit === 'mm' ? cm * 10 : cm / 2.54;
  return `${value.toFixed(el.measure.decimals ?? 1)} ${el.measure.unit}`;
}
