import { decimalsForStep, roundTo } from '../shared/number-format';
import { COUNT_SLACK } from '../shared/tolerances';

/**
 * Number line: maps values in [min, max] onto a segment of `length` world units.
 * Offsets are measured from the `min` end. Ticks are generated from integer
 * indices so labels never show floating-point drift (0.1 × 3 → "0.3").
 */
export interface NumberLineConfig {
  readonly min: number;
  readonly max: number;
  /** Rendered length in world units. */
  readonly length: number;
  /** Distance between labelled (major) ticks. Defaults to `niceStep(max − min)`. */
  readonly step?: number;
  /** Minor ticks between majors (e.g. 4 for quarters). Default 0. */
  readonly subdivisions?: number;
  /** Label format. 'fraction' shows mixed numbers with the given subdivision denominator. */
  readonly labels?: 'decimal' | 'fraction';
}

export function isValidNumberLine(cfg: NumberLineConfig): boolean {
  return (
    Number.isFinite(cfg.min) && Number.isFinite(cfg.max) && cfg.max > cfg.min && cfg.length > 0
  );
}

export const valueToOffset = (cfg: NumberLineConfig, value: number): number =>
  ((value - cfg.min) / (cfg.max - cfg.min)) * cfg.length;

export const offsetToValue = (cfg: NumberLineConfig, offset: number): number =>
  cfg.min + (offset / cfg.length) * (cfg.max - cfg.min);

/** A "nice" step (1, 2 or 5 × 10^k) giving at most `maxTicks` intervals over `range`. */
export function niceStep(range: number, maxTicks = 10): number {
  if (!(range > 0) || !(maxTicks >= 1)) return 1;
  const raw = range / maxTicks;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 5, 10]) {
    const step = m * magnitude;
    if (step >= raw * (1 - 1e-12)) return roundTo(step, 15);
  }
  return 10 * magnitude;
}

export interface NumberLineTick {
  readonly value: number;
  readonly offset: number;
  readonly level: 'major' | 'minor';
  readonly label?: string;
}

const gcd = (a: number, b: number): number => {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) [x, y] = [y, x % y];
  return x;
};

/** Format `numerator/denominator` as a reduced mixed number, e.g. 6/4 → "1 1/2", −3/4 → "−3/4". */
export function formatMixedFraction(numerator: number, denominator: number): string {
  if (!Number.isInteger(numerator) || !Number.isInteger(denominator) || denominator <= 0)
    return String(numerator / denominator);
  const sign = numerator < 0 ? '−' : '';
  const n = Math.abs(numerator);
  const whole = Math.floor(n / denominator);
  const rem = n % denominator;
  if (rem === 0) return `${sign}${whole}`;
  const g = gcd(rem, denominator);
  const frac = `${rem / g}/${denominator / g}`;
  return whole === 0 ? `${sign}${frac}` : `${sign}${whole} ${frac}`;
}

function formatDecimal(value: number, decimals: number): string {
  const v = roundTo(value, decimals);
  const text = v.toFixed(decimals);
  return v < 0 ? `−${text.slice(1)}` : text;
}

/** Major ticks at multiples of `step` inside [min, max], with optional minor subdivisions. */
export function numberLineTicks(cfg: NumberLineConfig, maxTicks = 2000): NumberLineTick[] {
  if (!isValidNumberLine(cfg)) return [];
  const step = cfg.step ?? niceStep(cfg.max - cfg.min);
  if (!(step > 0)) return [];
  const subdivisions = Math.max(1, Math.floor((cfg.subdivisions ?? 0) + 1));
  const minorStep = step / subdivisions;
  const first = Math.ceil(cfg.min / minorStep - COUNT_SLACK);
  const last = Math.floor(cfg.max / minorStep + COUNT_SLACK);
  if (last - first + 1 > maxTicks) return [];
  const decimals = decimalsForStep(step);
  const ticks: NumberLineTick[] = [];
  for (let i = first; i <= last; i++) {
    const value = roundTo(i * minorStep, 12);
    const offset = valueToOffset(cfg, value);
    if (i % subdivisions === 0) {
      const label =
        cfg.labels === 'fraction'
          ? formatMixedFraction(i, subdivisions)
          : formatDecimal(value, decimals);
      ticks.push({ value, offset, level: 'major', label });
    } else {
      const label = cfg.labels === 'fraction' ? formatMixedFraction(i, subdivisions) : undefined;
      ticks.push(
        label === undefined
          ? { value, offset, level: 'minor' }
          : { value, offset, level: 'minor', label },
      );
    }
  }
  return ticks;
}

/** Snap a value to the nearest multiple of `step`, clamped to the line. */
export function snapValue(cfg: NumberLineConfig, value: number, step: number): number {
  const clamped = Math.min(cfg.max, Math.max(cfg.min, value));
  if (!(step > 0)) return clamped;
  const snapped = roundTo(Math.round(clamped / step) * step, 12);
  if (snapped > cfg.max) return roundTo(snapped - step, 12);
  if (snapped < cfg.min) return roundTo(snapped + step, 12);
  return snapped;
}

export interface NumberLineJump {
  readonly from: number;
  readonly to: number;
  readonly startOffset: number;
  readonly endOffset: number;
  /** Quadratic Bézier control point, relative to the line (x along, y perpendicular; negative = above). */
  readonly control: { readonly x: number; readonly y: number };
  /** Change shown above the hop, e.g. "+3", "−1.5". */
  readonly label: string;
}

/**
 * A "hop" arc from one value to another, used to show addition and subtraction.
 * Arc height is `heightRatio` × the hop's on-screen width (default 0.5), drawn above the line.
 */
export function numberLineJump(
  cfg: NumberLineConfig,
  from: number,
  to: number,
  heightRatio = 0.5,
): NumberLineJump {
  const startOffset = valueToOffset(cfg, from);
  const endOffset = valueToOffset(cfg, to);
  const width = Math.abs(endOffset - startOffset);
  const delta = roundTo(to - from, 12);
  const decimals = Math.min(decimalsForStep(Math.abs(delta)), 6);
  const magnitude = formatDecimal(Math.abs(delta), decimals);
  return {
    from,
    to,
    startOffset,
    endOffset,
    control: { x: (startOffset + endOffset) / 2, y: -width * heightRatio },
    label: delta < 0 ? `−${magnitude}` : `+${magnitude}`,
  };
}
