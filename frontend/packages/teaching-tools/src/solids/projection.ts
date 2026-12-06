/**
 * Parallel projections for Type 1 solids (ADR-022).
 *
 * Model space: x to the right, y up, z away from the viewer (into the page). Drawing space: x to
 * the right, y down, like the canvas. Every preset is a parallel projection, so hidden-edge tests
 * need only one direction, `toViewer`. Moving a point along `toViewer` does not move its drawing
 * (a test checks this), so the hidden-edge rule and the drawing use the same view.
 */
import type { Vec2 } from '@cat/contracts';
import type { SolidProjection } from './data';

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export const v3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
export const add3 = (a: Vec3, b: Vec3): Vec3 => v3(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub3 = (a: Vec3, b: Vec3): Vec3 => v3(a.x - b.x, a.y - b.y, a.z - b.z);
export const scale3 = (a: Vec3, s: number): Vec3 => v3(a.x * s, a.y * s, a.z * s);
export const dot3 = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross3 = (a: Vec3, b: Vec3): Vec3 =>
  v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const length3 = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);
export const normalize3 = (a: Vec3): Vec3 => scale3(a, 1 / length3(a));

export interface Projection {
  readonly preset: SolidProjection;
  /** Unit vector from the solid towards the viewer. A face is seen when its normal points this way. */
  readonly toViewer: Vec3;
  project(p: Vec3): Vec2;
}

/** Cabinet oblique: receding edges at 45°, drawn at half length. */
const OBLIQUE_ANGLE = Math.PI / 4;
const OBLIQUE_DEPTH = 0.5;

function oblique(): Projection {
  const cx = OBLIQUE_DEPTH * Math.cos(OBLIQUE_ANGLE);
  const cy = OBLIQUE_DEPTH * Math.sin(OBLIQUE_ANGLE);
  return {
    preset: 'oblique',
    // project(p + t·(cx, cy, -1)) = project(p): the projection direction.
    toViewer: normalize3(v3(cx, cy, -1)),
    project: (p) => ({ x: p.x + cx * p.z, y: -(p.y + cy * p.z) }),
  };
}

/**
 * Orthographic view from the front right, `azimuth` round from the front and `elevation` above
 * the horizontal.
 */
function orthographic(preset: SolidProjection, azimuth: number, elevation: number): Projection {
  const ce = Math.cos(elevation);
  const se = Math.sin(elevation);
  const ca = Math.cos(azimuth);
  const sa = Math.sin(azimuth);
  const toViewer = v3(ce * sa, se, -ce * ca);
  const right = v3(ca, 0, sa);
  const up = cross3(right, toViewer);
  return {
    preset,
    toViewer,
    project: (p) => ({ x: dot3(p, right), y: -dot3(p, up) }),
  };
}

/** True isometric: the three axes are drawn at 120° to each other. */
const ISOMETRIC_ELEVATION = Math.asin(Math.tan(Math.PI / 6));

const PROJECTIONS: Readonly<Record<SolidProjection, Projection>> = {
  oblique: oblique(),
  isometric: orthographic('isometric', Math.PI / 4, ISOMETRIC_ELEVATION),
  elevated: orthographic('elevated', (25 * Math.PI) / 180, (20 * Math.PI) / 180),
};

export function projectionFor(preset: SolidProjection): Projection {
  return PROJECTIONS[preset];
}
