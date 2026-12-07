/**
 * Sampling y = f(x) into polylines clipped to the graph window. Pure and bounded: at most
 * `maxSamples + 1` evaluations plus one midpoint check per steep step.
 */
import type { Vec2 } from '@cat/contracts';
import type { GraphFunction } from './compile';

export interface GraphRange {
  readonly min: number;
  readonly max: number;
}

export interface GraphWindow {
  readonly x: GraphRange;
  readonly y: GraphRange;
}

export const SAMPLE_LIMITS = { minSamples: 100, maxSamples: 2000 } as const;

/** Linear interpolation of the x where the segment a→b reaches height y. */
const xAt = (a: Vec2, b: Vec2, y: number): number => a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x);

/**
 * The part of segment a→b inside y ∈ [lo, hi], or null. Both ends are finite. x is always inside
 * the window by construction, so only y is clipped.
 */
export function clipSegment(a: Vec2, b: Vec2, lo: number, hi: number): [Vec2, Vec2] | null {
  if ((a.y < lo && b.y < lo) || (a.y > hi && b.y > hi)) return null;
  const clampEnd = (p: Vec2, q: Vec2): Vec2 => {
    if (p.y < lo) return { x: xAt(p, q, lo), y: lo };
    if (p.y > hi) return { x: xAt(p, q, hi), y: hi };
    return p;
  };
  return [clampEnd(a, b), clampEnd(b, a)];
}

const between = (v: number, a: number, b: number): boolean =>
  v >= Math.min(a, b) && v <= Math.max(a, b);

/**
 * Polylines of y = f(x) over the window, in graph coordinates, broken where f is undefined, where
 * it leaves the window, and at jumps (asymptotes such as tan at π/2). A step that crosses more
 * than the window's height is checked at its midpoint: if f there is not between the two ends,
 * the step is a jump and is not drawn.
 */
export function sampleGraph(f: GraphFunction, window: GraphWindow, samples: number): Vec2[][] {
  const n = Math.min(
    SAMPLE_LIMITS.maxSamples,
    Math.max(SAMPLE_LIMITS.minSamples, Math.round(samples)),
  );
  const { x, y } = window;
  const dx = (x.max - x.min) / n;
  const span = y.max - y.min;
  const runs: Vec2[][] = [];
  let run: Vec2[] = [];
  const end = () => {
    if (run.length > 1) runs.push(run);
    run = [];
  };
  let prev: Vec2 | null = null;
  for (let i = 0; i <= n; i++) {
    const px = i === n ? x.max : x.min + i * dx;
    const py = f(px);
    const point = Number.isFinite(py) ? { x: px, y: py } : null;
    if (!point) {
      end();
      prev = null;
      continue;
    }
    if (prev) {
      const jump: boolean =
        Math.abs(point.y - prev.y) > span && !between(f((prev.x + px) / 2), prev.y, point.y);
      const clipped: [Vec2, Vec2] | null = jump ? null : clipSegment(prev, point, y.min, y.max);
      if (!clipped) {
        end();
      } else {
        const [a, b]: [Vec2, Vec2] = clipped;
        const last = run.at(-1);
        if (!last || last.x !== a.x || last.y !== a.y) {
          end();
          run.push(a);
        }
        run.push(b);
        // Leaving the window ends the run; the next segment starts a new one where it re-enters.
        if (b !== point) end();
      }
    }
    prev = point;
  }
  end();
  return runs;
}

/**
 * "Nice" grid spacing for a span: 1, 2 or 5 × 10^k, giving about `target` intervals. Never more
 * than 4 × target lines, whatever the span.
 */
export function niceStep(span: number, target = 10): number {
  const raw = span / target;
  const power = 10 ** Math.floor(Math.log10(raw));
  const m = raw / power;
  const nice = m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10;
  return nice * power;
}

/** Multiples of `step` inside the range, from low to high. */
export function gridValues(range: GraphRange, step: number): number[] {
  const values: number[] = [];
  const first = Math.ceil(range.min / step - 1e-9);
  const last = Math.floor(range.max / step + 1e-9);
  for (let k = first; k <= last; k++) values.push(k * step === 0 ? 0 : k * step);
  return values;
}
