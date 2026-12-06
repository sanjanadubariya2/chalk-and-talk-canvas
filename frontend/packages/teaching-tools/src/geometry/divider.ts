import { add, distance, lerp, normalize, scale, sub, type Vec2 } from '../transitional/vec2';
import { COUNT_SLACK } from '../shared/tolerances';

/**
 * Divider: two points that pick up a length and transfer or step it off.
 */
export const dividerSpan = (a: Vec2, b: Vec2): number => distance(a, b);

/** The point `span` units from `from` toward `toward`. Null if the two points coincide. */
export function transferSpan(span: number, from: Vec2, toward: Vec2): Vec2 | null {
  const dir = normalize(sub(toward, from));
  return dir ? add(from, scale(dir, span)) : null;
}

/**
 * Step the divider `count` times from `start` toward `toward`. Returns count + 1
 * points including `start`. Null if the direction is undefined.
 */
export function stepOff(start: Vec2, toward: Vec2, span: number, count: number): Vec2[] | null {
  const dir = normalize(sub(toward, start));
  if (!dir || count < 0 || !Number.isInteger(count)) return null;
  const points: Vec2[] = [];
  for (let i = 0; i <= count; i++) points.push(add(start, scale(dir, span * i)));
  return points;
}

/** Split segment a–b into `parts` equal pieces. Returns parts + 1 points. */
export function divideSegment(a: Vec2, b: Vec2, parts: number): Vec2[] {
  if (!Number.isInteger(parts) || parts < 1) return [a, b];
  const points: Vec2[] = [];
  for (let i = 0; i <= parts; i++) points.push(i === parts ? b : lerp(a, b, i / parts));
  return points;
}

/** How many whole spans fit along a–b, and the length left over. */
export function countSpans(
  a: Vec2,
  b: Vec2,
  span: number,
): { whole: number; remainder: number } | null {
  if (span <= 0) return null;
  const total = distance(a, b);
  const whole = Math.floor(total / span + COUNT_SLACK);
  const remainder = Math.max(0, total - whole * span);
  return { whole, remainder: remainder < COUNT_SLACK * Math.max(1, span) ? 0 : remainder };
}
