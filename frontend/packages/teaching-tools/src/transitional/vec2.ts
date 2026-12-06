/**
 * TRANSITIONAL, PACKAGE-PRIVATE 2D vector helpers (ADR-012).
 *
 * Generic vector maths is owned by Agent 2 and will be exported from the
 * `@cat/canvas-engine` public API (A2-T3). Not from `@cat/contracts`. Only the
 * `Vec2` *type* is re-exported by this package; the helpers are not. On adoption,
 * delete this file and import the engine's versions.
 *
 * World coordinates follow canvas-document-schema §2: +x right, +y DOWN, so an
 * angle from `Math.atan2(dy, dx)` increases CLOCKWISE on screen, matching the
 * schema's `rotation` convention.
 */
export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export const vec = (x: number, y: number): Vec2 => ({ x, y });
export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec2, k: number): Vec2 => ({ x: a.x * k, y: a.y * k });
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
/** z-component of the 3D cross product. Positive when b is clockwise from a on screen (y-down). */
export const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x;
export const length = (a: Vec2): number => Math.hypot(a.x, a.y);
export const distance = (a: Vec2, b: Vec2): number => Math.hypot(b.x - a.x, b.y - a.y);
export const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});
/** Unit vector at `angle` radians (clockwise on screen from +x). */
export const fromAngle = (angle: number, len = 1): Vec2 => ({
  x: Math.cos(angle) * len,
  y: Math.sin(angle) * len,
});
/** Screen-clockwise angle of `a` in (-π, π]. */
export const angleOf = (a: Vec2): number => Math.atan2(a.y, a.x);
export const normalize = (a: Vec2): Vec2 | null => {
  const len = length(a);
  return len === 0 ? null : { x: a.x / len, y: a.y / len };
};
/** Rotate `p` by `angle` radians (screen-clockwise) about `pivot`. */
export const rotateAbout = (p: Vec2, pivot: Vec2, angle: number): Vec2 => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const dx = p.x - pivot.x;
  const dy = p.y - pivot.y;
  return { x: pivot.x + dx * c - dy * s, y: pivot.y + dx * s + dy * c };
};
/** Perpendicular, rotated 90° clockwise on screen. */
export const perp = (a: Vec2): Vec2 => ({ x: -a.y, y: a.x });
