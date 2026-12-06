import { roundTo } from '../shared/number-format';
import { add, dot, fromAngle, perp, scale, sub, type Vec2 } from '../transitional/vec2';

/**
 * Ruler and scale.
 *
 * A ruler is modelled by its measuring edge: a segment that starts at `origin`
 * (the 0 mark) and runs `length` world units in direction `angle` (world angle,
 * radians, clockwise on screen — the schema's rotation convention).
 */
export interface RulerPose {
  readonly origin: Vec2;
  readonly angle: number;
  readonly length: number;
}

/**
 * Default physical calibration: world units are CSS px at zoom 1 and CSS defines
 * 96 px per inch. Real screens vary, so widgets should let teachers recalibrate.
 */
export const CSS_PX_PER_INCH = 96;
export const CSS_PX_PER_CM = CSS_PX_PER_INCH / 2.54;

export interface RulerProjection {
  /** Signed distance along the edge from the 0 mark (unclamped). */
  readonly distance: number;
  /** `distance` clamped to [0, length]. */
  readonly clampedDistance: number;
  /** Closest point on the edge segment. */
  readonly point: Vec2;
  /** Signed perpendicular distance from the edge line; positive on the clockwise side. */
  readonly offset: number;
  /** True when the projection falls within the ruler's length. */
  readonly withinLength: boolean;
}

export const rulerDirection = (ruler: RulerPose): Vec2 => fromAngle(ruler.angle);

export const rulerPointAt = (ruler: RulerPose, distance: number): Vec2 =>
  add(ruler.origin, scale(rulerDirection(ruler), distance));

export const rulerEnd = (ruler: RulerPose): Vec2 => rulerPointAt(ruler, ruler.length);

export function projectOntoRuler(ruler: RulerPose, p: Vec2): RulerProjection {
  const dir = rulerDirection(ruler);
  const rel = sub(p, ruler.origin);
  const distance = dot(rel, dir);
  const clampedDistance = Math.min(Math.max(distance, 0), ruler.length);
  return {
    distance,
    clampedDistance,
    point: rulerPointAt(ruler, clampedDistance),
    offset: dot(rel, perp(dir)),
    withinLength: distance >= 0 && distance <= ruler.length,
  };
}

/**
 * Snap a pointer position to the ruler edge if it is within `tolerance` world
 * units of the edge and alongside the ruler. Returns null when it should not snap.
 */
export function snapToRulerEdge(ruler: RulerPose, p: Vec2, tolerance: number): Vec2 | null {
  const proj = projectOntoRuler(ruler, p);
  if (!proj.withinLength || Math.abs(proj.offset) > tolerance) return null;
  return proj.point;
}

/**
 * "Draw along ruler": constrain a free-hand drag from `start` to `current` to a
 * straight segment on the ruler edge. Both ends are projected onto the edge and
 * clamped to the ruler's length.
 */
export function constrainToRuler(
  ruler: RulerPose,
  start: Vec2,
  current: Vec2,
): { start: Vec2; end: Vec2; length: number } {
  const a = projectOntoRuler(ruler, start).clampedDistance;
  const b = projectOntoRuler(ruler, current).clampedDistance;
  return { start: rulerPointAt(ruler, a), end: rulerPointAt(ruler, b), length: Math.abs(b - a) };
}

export type RulerUnit = 'cm' | 'in';
export type TickLevel = 'major' | 'mid' | 'minor';

export interface RulerTick {
  /** Distance from the 0 mark in world units. */
  readonly distance: number;
  readonly level: TickLevel;
  /** Label for major ticks, e.g. "3". */
  readonly label?: string;
}

export interface RulerTickOptions {
  readonly unit: RulerUnit;
  /** Ruler length in world units. */
  readonly length: number;
  /** World units per cm or inch. Defaults to the CSS calibration. */
  readonly worldUnitsPerUnit?: number;
  /** Ticks closer together than this (world units, at the current zoom) are omitted. Default 4. */
  readonly minSpacing?: number;
}

/**
 * Tick marks for a ruler. Centimetres: mm minor, 5 mm mid, cm major (labelled).
 * Inches: 1/8" minor, 1/2" mid, inch major (labelled). Tick positions are
 * computed from an integer index, so there is no accumulated floating-point drift.
 */
export function rulerTicks(options: RulerTickOptions): RulerTick[] {
  const perUnit =
    options.worldUnitsPerUnit ?? (options.unit === 'cm' ? CSS_PX_PER_CM : CSS_PX_PER_INCH);
  const minSpacing = options.minSpacing ?? 4;
  const subdivisions = options.unit === 'cm' ? 10 : 8;
  const midEvery = subdivisions / 2;
  const minorSpacing = perUnit / subdivisions;
  const midSpacing = perUnit / 2;
  const count = Math.floor((options.length / minorSpacing) * (1 + 1e-12));
  const ticks: RulerTick[] = [];
  for (let i = 0; i <= count; i++) {
    const distance = i * minorSpacing;
    if (i % subdivisions === 0) {
      ticks.push({ distance, level: 'major', label: String(i / subdivisions) });
    } else if (i % midEvery === 0) {
      if (midSpacing >= minSpacing) ticks.push({ distance, level: 'mid' });
    } else if (minorSpacing >= minSpacing) {
      ticks.push({ distance, level: 'minor' });
    }
  }
  return ticks;
}

/** A drawing scale such as 1:50 (1 unit on the drawing = 50 units in reality). */
export interface DrawingScale {
  /** Real units per drawn unit, e.g. 50 for 1:50. Must be > 0. */
  readonly ratio: number;
}

export interface LengthMeasurement {
  /** Length on the board in the ruler's unit (cm or in). */
  readonly drawn: number;
  /** Length in reality in the same unit (drawn × ratio). */
  readonly real: number;
  readonly unit: RulerUnit;
}

/** Convert a world-space length to drawn and real lengths. */
export function measureLength(
  worldLength: number,
  unit: RulerUnit,
  scaleSpec: DrawingScale = { ratio: 1 },
  worldUnitsPerUnit: number = unit === 'cm' ? CSS_PX_PER_CM : CSS_PX_PER_INCH,
): LengthMeasurement {
  const drawn = worldLength / worldUnitsPerUnit;
  return { drawn, real: drawn * scaleSpec.ratio, unit };
}

/**
 * Format a real-world length, choosing a readable unit.
 * Metric: mm < 1 cm ≤ cm < 100 cm ≤ m < 1000 m ≤ km. Imperial: in < 12 in ≤ ft < 5280 ft ≤ mi.
 */
export function formatLength(value: number, unit: RulerUnit, decimals = 1): string {
  const abs = Math.abs(value);
  if (unit === 'cm') {
    if (abs < 1) return `${roundTo(value * 10, decimals)} mm`;
    if (abs < 100) return `${roundTo(value, decimals)} cm`;
    if (abs < 100_000) return `${roundTo(value / 100, decimals)} m`;
    return `${roundTo(value / 100_000, decimals)} km`;
  }
  if (abs < 12) return `${roundTo(value, decimals)} in`;
  if (abs < 12 * 5280) return `${roundTo(value / 12, decimals)} ft`;
  return `${roundTo(value / (12 * 5280), decimals)} mi`;
}

/** Parse a scale written as "1:50", "1 : 50 000" or "50". Returns null if invalid. */
export function parseScale(text: string): DrawingScale | null {
  const cleaned = text.replace(/[\s,_]/g, '');
  const m = /^(?:(\d+(?:\.\d+)?):)?(\d+(?:\.\d+)?)$/.exec(cleaned);
  if (!m) return null;
  const left = m[1] === undefined ? 1 : Number(m[1]);
  const right = Number(m[2]);
  if (!(left > 0) || !(right > 0)) return null;
  return { ratio: right / left };
}
