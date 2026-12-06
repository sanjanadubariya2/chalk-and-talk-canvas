import { normalizeDegrees } from '../transitional/engine-geometry';
import { readingDegrees } from './angles';
import { rotateAbout, sub, type Vec2 } from '../transitional/vec2';
import { ANGLE_TOLERANCE_DEG } from '../shared/tolerances';

/**
 * Protractor (180° half-circle or 360° full circle).
 *
 * `center` is the centre mark. `angle` is the world rotation of the 0° baseline
 * (radians, clockwise on screen). Readings are in degrees, increasing
 * COUNTER-CLOCKWISE on screen from the baseline, like a printed protractor's
 * outer scale. A 180° protractor's arc lies on the counter-clockwise side of the
 * baseline; it also has an inner (reverse) scale that reads 180 − outer.
 */
export type ProtractorKind = 180 | 360;

export interface ProtractorPose {
  readonly center: Vec2;
  readonly angle: number;
  readonly radius: number;
  readonly kind: ProtractorKind;
}

export interface ProtractorReading {
  /** Outer-scale reading in [0, 360). */
  readonly outer: number;
  /** Inner (reverse) scale: 180 − outer for 180° protractors, (360 − outer) mod 360 for 360°. */
  readonly inner: number;
  /** False when a 180° protractor is pointed at a direction outside its arc. */
  readonly onScale: boolean;
}

/** Reading for a pointer or line end at `point`. Null if `point` is the centre. */
export function protractorReading(p: ProtractorPose, point: Vec2): ProtractorReading | null {
  // Undo the protractor's rotation so the baseline lies along +x.
  const local = sub(rotateAbout(point, p.center, -p.angle), p.center);
  if (local.x === 0 && local.y === 0) return null;
  const outer = readingDegrees(local);
  if (p.kind === 180) {
    // Allow a hair of tolerance at the ends of the arc.
    const onScale = outer <= 180 + ANGLE_TOLERANCE_DEG || outer >= 360 - ANGLE_TOLERANCE_DEG;
    const o = outer >= 360 - ANGLE_TOLERANCE_DEG ? 0 : outer;
    return { outer: o, inner: 180 - o, onScale };
  }
  return { outer, inner: normalizeDegrees(360 - outer), onScale: true };
}

/**
 * Angle between two rays from the protractor centre, in degrees.
 * 180° protractors give the unsigned angle in [0, 180]; 360° protractors give the
 * counter-clockwise angle from `from` to `to` in [0, 360).
 */
export function protractorAngleBetween(p: ProtractorPose, from: Vec2, to: Vec2): number | null {
  const a = sub(from, p.center);
  const b = sub(to, p.center);
  if ((a.x === 0 && a.y === 0) || (b.x === 0 && b.y === 0)) return null;
  const ccw = normalizeDegrees(readingDegrees(b) - readingDegrees(a));
  if (p.kind === 360) return ccw;
  return ccw > 180 ? 360 - ccw : ccw;
}

export interface ProtractorTick {
  readonly degrees: number;
  readonly level: 'major' | 'mid' | 'minor';
  /** Outer label (major ticks only). */
  readonly outerLabel?: string;
  /** Inner reverse-scale label (major ticks only). */
  readonly innerLabel?: string;
  /** Tick direction as a unit vector in protractor-local space (baseline = +x, y-down). */
  readonly direction: Vec2;
}

/** Ticks every 1°, mid every 5°, labelled majors every 10°. */
export function protractorTicks(kind: ProtractorKind): ProtractorTick[] {
  const ticks: ProtractorTick[] = [];
  const last = kind === 180 ? 180 : 359;
  for (let d = 0; d <= last; d++) {
    const rad = (d * Math.PI) / 180;
    // Counter-clockwise on screen = negative y in y-down local space.
    const direction = { x: Math.cos(rad), y: d === 0 || d === 180 ? 0 : -Math.sin(rad) };
    if (d % 10 === 0) {
      const inner = kind === 180 ? 180 - d : normalizeDegrees(360 - d);
      ticks.push({
        degrees: d,
        level: 'major',
        outerLabel: String(d),
        innerLabel: String(inner),
        direction,
      });
    } else {
      ticks.push({ degrees: d, level: d % 5 === 0 ? 'mid' : 'minor', direction });
    }
  }
  return ticks;
}

/** World point on the protractor arc at a given reading. */
export function protractorPointAt(p: ProtractorPose, degrees: number, radius = p.radius): Vec2 {
  const worldAngle = p.angle - (degrees * Math.PI) / 180;
  return {
    x: p.center.x + Math.cos(worldAngle) * radius,
    y: p.center.y + Math.sin(worldAngle) * radius,
  };
}

/** Convert a reading back to a world angle for drawing. */
export const readingToWorldAngle = (p: ProtractorPose, degrees: number): number =>
  p.angle - (degrees * Math.PI) / 180;
