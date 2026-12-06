/**
 * Display formatting for calculator and measurement output.
 *
 * Rules (documented contract for every tool in this package):
 * 1. Values are rounded to `significantDigits` significant digits (default 12)
 *    before display. This hides binary floating-point noise: 0.1 + 0.2 → "0.3".
 * 2. Negative zero displays as "0".
 * 3. Plain notation is used for 1e-6 ≤ |x| < 1e12; outside that range the output
 *    is scientific, e.g. "1.5e+15", "2e-7" (mantissa trimmed of trailing zeros).
 * 4. Non-finite values are never formatted as numbers; callers handle errors first.
 */
export const DEFAULT_SIGNIFICANT_DIGITS = 12;

export function roundSignificant(
  value: number,
  significantDigits = DEFAULT_SIGNIFICANT_DIGITS,
): number {
  if (!Number.isFinite(value) || value === 0) return value === 0 ? 0 : value;
  return Number(value.toPrecision(significantDigits));
}

export function formatNumber(
  value: number,
  significantDigits = DEFAULT_SIGNIFICANT_DIGITS,
): string {
  if (Number.isNaN(value)) return 'NaN';
  if (!Number.isFinite(value)) return value > 0 ? 'Infinity' : '-Infinity';
  const rounded = roundSignificant(value, significantDigits);
  if (rounded === 0) return '0';
  const abs = Math.abs(rounded);
  if (abs >= 1e12 || abs < 1e-6) {
    const [mantissa = '0', exponent = '0'] = rounded
      .toExponential(significantDigits - 1)
      .split('e');
    const trimmed = mantissa.includes('.')
      ? mantissa.replace(/0+$/, '').replace(/\.$/, '')
      : mantissa;
    return `${trimmed}e${exponent}`;
  }
  return String(rounded);
}

/** Round to a fixed number of decimal places without "-0" artefacts. */
export function roundTo(value: number, decimals: number): number {
  const f = 10 ** decimals;
  const r = Math.round(value * f) / f;
  return r === 0 ? 0 : r;
}

/** Number of decimals needed to show multiples of `step` exactly (e.g. 0.25 → 2). */
export function decimalsForStep(step: number): number {
  if (!Number.isFinite(step) || step <= 0) return 0;
  for (let d = 0; d <= 12; d++) {
    if (Math.abs(Math.round(step * 10 ** d) - step * 10 ** d) < 1e-9) return d;
  }
  return 12;
}
