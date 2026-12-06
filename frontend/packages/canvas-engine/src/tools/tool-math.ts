import { round2, type Vec2 } from '../math/geometry';

export { round2, type Vec2 };

/** Snap the direction from `anchor` to `p` to multiples of `step` (default 15°), keeping length. */
export function snapAngleVec(anchor: Vec2, p: Vec2, step = Math.PI / 12): Vec2 {
  const dx = p.x - anchor.x;
  const dy = p.y - anchor.y;
  const len = Math.hypot(dx, dy);
  const a = Math.round(Math.atan2(dy, dx) / step) * step;
  return { x: anchor.x + Math.cos(a) * len, y: anchor.y + Math.sin(a) * len };
}
