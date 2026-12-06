import { signedAngleDelta, TAU } from '../transitional/engine-geometry';
import { angleOf, distance, sub, type Vec2 } from '../transitional/vec2';
import { ANGLE_TOLERANCE_RAD } from '../shared/tolerances';

/**
 * Compass: a fixed pivot and a fixed radius, swept to draw an arc or circle.
 *
 * Angles are world angles (radians, clockwise on screen). `sweep` is signed and
 * cumulative, so dragging round the pivot more than half a turn keeps growing the
 * arc instead of flipping to the short way round. It is clamped to ±2π.
 */
export interface CompassArc {
  readonly pivot: Vec2;
  readonly radius: number;
  readonly startAngle: number;
  readonly sweep: number;
}

/** Set the compass by placing the needle at `pivot` and the pencil at `pencil`. */
export function beginArc(pivot: Vec2, pencil: Vec2): CompassArc {
  return {
    pivot,
    radius: distance(pivot, pencil),
    startAngle: angleOf(sub(pencil, pivot)),
    sweep: 0,
  };
}

/** Advance the arc toward the pointer. The radius is locked; only the direction of `pointer` matters. */
export function updateArc(arc: CompassArc, pointer: Vec2): CompassArc {
  const rel = sub(pointer, arc.pivot);
  if (rel.x === 0 && rel.y === 0) return arc;
  const current = arc.startAngle + arc.sweep;
  const sweep = Math.max(-TAU, Math.min(TAU, arc.sweep + signedAngleDelta(current, angleOf(rel))));
  return { ...arc, sweep };
}

export const isFullCircle = (arc: CompassArc): boolean =>
  Math.abs(arc.sweep) >= TAU - ANGLE_TOLERANCE_RAD;

export interface ArcPointOptions {
  /** Max distance between the polyline and the true arc, world units. Default 0.25. */
  readonly tolerance?: number;
  /** Upper bound on points (the schema caps strokes at 5,000). Default 2,048. */
  readonly maxPoints?: number;
}

/**
 * Polyline approximation of an arc. Every vertex lies exactly on the circle and
 * the chord sagitta is within `tolerance`, so the drawn arc has the correct radius.
 */
export function arcPoints(
  center: Vec2,
  radius: number,
  startAngle: number,
  sweep: number,
  options: ArcPointOptions = {},
): Vec2[] {
  const tolerance = options.tolerance ?? 0.25;
  const maxPoints = Math.max(2, options.maxPoints ?? 2048);
  if (radius <= 0 || sweep === 0) {
    return [
      { x: center.x + Math.cos(startAngle) * radius, y: center.y + Math.sin(startAngle) * radius },
    ];
  }
  // Largest angular step whose sagitta r(1 − cos(step/2)) stays within tolerance.
  const maxStep = tolerance >= radius ? Math.PI / 2 : 2 * Math.acos(1 - tolerance / radius);
  const segments = Math.min(maxPoints - 1, Math.max(1, Math.ceil(Math.abs(sweep) / maxStep)));
  const points: Vec2[] = [];
  for (let i = 0; i <= segments; i++) {
    const a = startAngle + (sweep * i) / segments;
    points.push({ x: center.x + Math.cos(a) * radius, y: center.y + Math.sin(a) * radius });
  }
  return points;
}

/** Points for the current state of a compass arc. */
export const compassArcPoints = (arc: CompassArc, options?: ArcPointOptions): Vec2[] =>
  arcPoints(arc.pivot, arc.radius, arc.startAngle, arc.sweep, options);
