import { describe, expect, it } from 'vitest';
import { formatNumber } from '../shared/number-format';
import { TRIG_SNAP_MAX_ARGUMENT } from '../shared/tolerances';
import { evaluateExpression } from './evaluator';

const RAD = { angleMode: 'rad' } as const;

function value(src: string): number {
  const r = evaluateExpression(src, RAD);
  if (!r.ok) throw new Error(`"${src}" failed: ${r.error.kind} ${r.error.message}`);
  return r.value;
}

const errorKind = (src: string): string | null => {
  const r = evaluateExpression(src, RAD);
  return r.ok ? null : r.error.kind;
};

/** Next representable double above / below x (x > 0). */
function stepUlps(x: number, ulps: bigint): number {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  view.setBigInt64(0, view.getBigInt64(0) + ulps);
  return view.getFloat64(0);
}
const nextUp = (x: number): number => stepUlps(x, 1n);
const nextDown = (x: number): number => stepUlps(x, -1n);

describe('radian tan: asymptotes at π/2 + kπ', () => {
  // Before the fix these returned ±1.6e16, 5.4e15, ... instead of an error.
  it.each([
    'pi/2',
    '-pi/2',
    '3pi/2',
    '3*pi/2',
    '3π/2',
    '-3pi/2',
    '5pi/2',
    '(2*3+1)pi/2',
    '101pi/2',
    'pi/2 + 2pi',
  ])('tan(%s) is a domain error', (arg) => {
    expect(errorKind(`tan(${arg})`)).toBe('domain');
  });

  it('the error message names the asymptote', () => {
    expect(evaluateExpression('tan(pi/2)', RAD)).toMatchObject({
      ok: false,
      error: { message: 'tan is undefined at π/2 + kπ' },
    });
  });

  it('inputs one ulp from the double π/2 are still treated as the asymptote', () => {
    for (const x of [
      nextUp(Math.PI / 2),
      nextDown(Math.PI / 2),
      nextUp((3 * Math.PI) / 2),
      nextDown((3 * Math.PI) / 2),
    ]) {
      expect(errorKind(`tan(${x.toPrecision(17).replace('e', 'E')})`), String(x)).toBe('domain');
    }
  });

  // Slightly away from the asymptote: finite, correct sign, magnitude ≈ 1/δ (tan(π/2 − δ) = cot δ).
  it.each([1e-3, 1e-6, 1e-10])('δ = %d either side of π/2 gives ±1/δ', (d) => {
    const left = value(`tan(pi/2 - ${d.toExponential().replace('e', 'E')})`);
    const right = value(`tan(pi/2 + ${d.toExponential().replace('e', 'E')})`);
    expect(left).toBeGreaterThan(0);
    expect(right).toBeLessThan(0);
    expect(Math.abs(left * d - 1)).toBeLessThan(1e-5);
    expect(Math.abs(-right * d - 1)).toBeLessThan(1e-5);
  });

  it.each([1e-3, 1e-6, 1e-10])('δ = %d either side of 3π/2 gives ±1/δ', (d) => {
    const left = value(`tan(3pi/2 - ${d.toExponential().replace('e', 'E')})`);
    const right = value(`tan(3pi/2 + ${d.toExponential().replace('e', 'E')})`);
    expect(left).toBeGreaterThan(0);
    expect(right).toBeLessThan(0);
    expect(Math.abs(left * d - 1)).toBeLessThan(1e-5);
    expect(Math.abs(-right * d - 1)).toBeLessThan(1e-5);
  });

  it('a deliberately tiny offset (1E-14) is not snapped: large and finite with the right sign', () => {
    // At this distance x itself can only be represented to ~1%, so only sign and magnitude are checked.
    const left = value('tan(pi/2 - 1E-14)');
    const right = value('tan(pi/2 + 1E-14)');
    expect(left).toBeGreaterThan(5e13);
    expect(right).toBeLessThan(-5e13);
  });

  it('ordinary arguments are passed straight to Math.tan', () => {
    for (const x of [0.3, 1, 1.5, 1.57, 2, -4.2, 10]) expect(value(`tan(${x})`)).toBe(Math.tan(x));
  });

  it('tan is exactly 0 at multiples of π', () => {
    for (const arg of ['0', 'pi', '-pi', '2pi', '7pi']) expect(value(`tan(${arg})`)).toBe(0);
  });
});

describe('radian sin/cos: exact at multiples of π/2', () => {
  it.each([
    ['sin(pi)', 0],
    ['sin(-pi)', 0],
    ['sin(2pi)', 0],
    ['sin(pi/2)', 1],
    ['sin(3pi/2)', -1],
    ['sin(-pi/2)', -1],
    ['cos(pi/2)', 0],
    ['cos(3pi/2)', 0],
    ['cos(pi)', -1],
    ['cos(2pi)', 1],
    ['cos(100pi)', 1],
  ])('%s = %d exactly', (src, expected) => {
    expect(value(src)).toBe(expected);
  });

  it('displays 0 rather than floating-point residue', () => {
    expect(formatNumber(value('sin(pi)'))).toBe('0');
    expect(formatNumber(value('cos(pi/2)'))).toBe('0');
  });

  it('values just off a multiple are not snapped', () => {
    const s = value('sin(pi + 1E-10)');
    expect(s).not.toBe(0);
    // pi + 1E-10 is itself only representable to ~2e-16 (half an ulp near π), and Math.PI is 1.2e-16 below π.
    expect(Math.abs(s + 1e-10)).toBeLessThan(1e-15);
  });
});

describe('radian trig: very large arguments', () => {
  it(`no snapping beyond |x| = ${TRIG_SNAP_MAX_ARGUMENT}`, () => {
    const big = 4e6 * Math.PI;
    expect(value(`sin(${big})`)).toBe(Math.sin(big));
    expect(value(`tan(${big + Math.PI / 2})`)).toBe(Math.tan(big + Math.PI / 2));
  });
});
