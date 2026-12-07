import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatNumber } from '../shared/number-format';
import {
  evaluateExpression,
  evaluateTree,
  type AngleMode,
  type EvaluationContext,
} from './evaluator';
import { parse } from './parser';

const DEG: EvaluationContext = { angleMode: 'deg' };
const RAD: EvaluationContext = { angleMode: 'rad' };

function value(src: string, ctx: EvaluationContext = DEG): number {
  const r = evaluateExpression(src, ctx);
  if (!r.ok) throw new Error(`"${src}" failed: ${r.error.kind} ${r.error.message}`);
  return r.value;
}

/** Relative error check required by A4-T6: 1e-10 (absolute near zero). */
function expectClose(actual: number, expected: number): void {
  const tol = 1e-10 * Math.max(1, Math.abs(expected));
  expect(Math.abs(actual - expected), `actual ${actual}, expected ${expected}`).toBeLessThanOrEqual(
    tol,
  );
}

// Reference results. Expected values are written as literals or independent closed forms.
const REFERENCE: readonly (readonly [string, AngleMode, number])[] = [
  // arithmetic and precedence
  ['1 + 2 * 3', 'deg', 7],
  ['(1 + 2) * 3', 'deg', 9],
  ['10 - 4 - 3', 'deg', 3],
  ['100 / 10 / 5', 'deg', 2],
  ['2 ^ 10', 'deg', 1024],
  ['2 ^ 3 ^ 2', 'deg', 512],
  ['-2 ^ 2', 'deg', -4],
  ['(-2) ^ 2', 'deg', 4],
  ['(-2) ^ 3', 'deg', -8],
  ['2 ^ -2', 'deg', 0.25],
  ['2 ^ 0.5', 'deg', Math.SQRT2],
  ['6 / 2 (1 + 2)', 'deg', 9],
  ['0.1 + 0.2', 'deg', 0.3],
  ['1.5E3 + 2E-1', 'deg', 1500.2],
  ['7 − 2 × 3 ÷ 2', 'deg', 4],
  ['--5', 'deg', 5],
  ['3 - -3', 'deg', 6],
  // postfix
  ['5!', 'deg', 120],
  ['0!', 'deg', 1],
  ['3!^2', 'deg', 36],
  ['-3!', 'deg', -6],
  ['20!', 'deg', 2432902008176640000],
  ['50%', 'deg', 0.5],
  ['200 * 15%', 'deg', 30],
  // constants and implicit multiplication
  ['pi', 'deg', Math.PI],
  ['π', 'deg', Math.PI],
  ['2π', 'deg', 2 * Math.PI],
  ['e', 'deg', Math.E],
  ['2e', 'deg', 2 * Math.E],
  ['e^2', 'deg', Math.E * Math.E],
  // roots
  ['sqrt(16)', 'deg', 4],
  ['√2', 'deg', Math.SQRT2],
  ['3√4', 'deg', 6],
  ['cbrt(27)', 'deg', 3],
  ['cbrt(-8)', 'deg', -2],
  ['root(81, 4)', 'deg', 3],
  ['root(-32, 5)', 'deg', -2],
  ['root(16, 2)', 'deg', 4],
  // logarithms and exponentials
  ['ln(e)', 'deg', 1],
  ['ln(1)', 'deg', 0],
  ['log(1000)', 'deg', 3],
  ['log(0.01)', 'deg', -2],
  ['log(8, 2)', 'deg', 3],
  ['log(81, 3)', 'deg', 4],
  ['exp(1)', 'deg', Math.E],
  ['exp(0)', 'deg', 1],
  // trig in degrees
  ['sin(30)', 'deg', 0.5],
  ['sin(90)', 'deg', 1],
  ['sin(180)', 'deg', 0],
  ['sin(-90)', 'deg', -1],
  ['sin(390)', 'deg', 0.5],
  ['cos(60)', 'deg', 0.5],
  ['cos(90)', 'deg', 0],
  ['cos(180)', 'deg', -1],
  ['tan(45)', 'deg', 1],
  ['tan(135)', 'deg', -1],
  ['tan(225)', 'deg', 1],
  ['tan(60)', 'deg', Math.sqrt(3)],
  ['sin(45)', 'deg', Math.SQRT1_2],
  ['sin(37)^2 + cos(37)^2', 'deg', 1],
  ['asin(0.5)', 'deg', 30],
  ['acos(0)', 'deg', 90],
  ['acos(-1)', 'deg', 180],
  ['atan(1)', 'deg', 45],
  ['arcsin(1)', 'deg', 90],
  // trig in radians
  ['sin(pi/2)', 'rad', 1],
  ['cos(pi)', 'rad', -1],
  ['sin(pi/6)', 'rad', 0.5],
  ['tan(pi/4)', 'rad', 1],
  ['asin(1)', 'rad', Math.PI / 2],
  ['acos(-1)', 'rad', Math.PI],
  ['atan(1)', 'rad', Math.PI / 4],
  ['sin(30)', 'rad', Math.sin(30)],
  // hyperbolic and misc
  ['sinh(0)', 'deg', 0],
  ['cosh(0)', 'deg', 1],
  ['tanh(1)', 'deg', (Math.E ** 2 - 1) / (Math.E ** 2 + 1)],
  ['abs(-7.5)', 'deg', 7.5],
  ['nCr(5, 2)', 'deg', 10],
  ['nCr(52, 5)', 'deg', 2598960],
  ['nCr(10, 0)', 'deg', 1],
  ['nPr(5, 2)', 'deg', 20],
  ['nPr(10, 10)', 'deg', 3628800],
  // nesting
  ['sqrt(sin(30) * 8)', 'deg', 2],
  ['2 * (3 + (4 - 1) ^ 2) / 4', 'deg', 6],
  ['((((1))))', 'deg', 1],
];

describe('evaluateExpression: reference table (1e-10 relative error)', () => {
  it.each(REFERENCE)('%s [%s] = %d', (src, mode, expected) => {
    expectClose(value(src, { angleMode: mode }), expected);
  });

  it('degree mode gives exact zeros at multiples of 90°', () => {
    expect(value('sin(180)')).toBe(0);
    expect(value('sin(360)')).toBe(0);
    expect(value('cos(90)')).toBe(0);
    expect(value('cos(270)')).toBe(0);
    expect(value('tan(180)')).toBe(0);
  });

  it('degree and radian modes agree on equivalent angles', () => {
    for (const deg of [0, 10, 33.3, 89, 123, 271, -45]) {
      expectClose(value(`sin(${deg})`, DEG), value(`sin(${deg}*pi/180)`, RAD));
      expectClose(value(`cos(${deg})`, DEG), value(`cos(${deg}*pi/180)`, RAD));
    }
  });

  it('never returns negative zero', () => {
    expect(Object.is(value('-0'), 0)).toBe(true);
    expect(Object.is(value('0 * -1'), 0)).toBe(true);
  });
});

describe('evaluateExpression: Ans and memory', () => {
  it('reads Ans/ans and M from the context, defaulting to 0', () => {
    expect(value('Ans + 1', { angleMode: 'deg', ans: 41 })).toBe(42);
    expect(value('2ans', { angleMode: 'deg', ans: 4 })).toBe(8);
    expect(value('M * 2', { angleMode: 'deg', memory: 5 })).toBe(10);
    expect(value('Ans + M')).toBe(0);
  });
});

describe('evaluateExpression: typed errors (never throws)', () => {
  it.each([
    ['', 'empty'],
    ['1 / 0', 'division-by-zero'],
    ['5 / (2 - 2)', 'division-by-zero'],
    ['0 ^ -1', 'division-by-zero'],
    ['sqrt(-1)', 'domain'],
    ['√(-4)', 'domain'],
    ['root(-16, 4)', 'domain'],
    ['root(8, 0)', 'domain'],
    ['ln(0)', 'domain'],
    ['ln(-1)', 'domain'],
    ['log(0)', 'domain'],
    ['log(8, 1)', 'domain'],
    ['log(8, -2)', 'domain'],
    ['asin(2)', 'domain'],
    ['acos(-1.5)', 'domain'],
    ['tan(90)', 'domain'],
    ['tan(-270)', 'domain'],
    ['(-8) ^ (1/3)', 'domain'],
    ['2.5!', 'domain'],
    ['(-1)!', 'domain'],
    ['nCr(2, 5)', 'domain'],
    ['nCr(2.5, 1)', 'domain'],
    ['nPr(3, 4)', 'domain'],
    ['171!', 'overflow'],
    ['10 ^ 400', 'overflow'],
    ['1E308 * 10', 'overflow'],
    ['exp(1000)', 'overflow'],
    ['foo', 'unknown-identifier'],
    ['foo(2)', 'unknown-identifier'],
    ['sin', 'syntax'],
    ['sin(1, 2)', 'wrong-arity'],
    ['log()', 'wrong-arity'],
    ['root(8)', 'wrong-arity'],
    ['1 +', 'syntax'],
    ['(1', 'syntax'],
    ['1 2', 'syntax'],
    ['2 # 2', 'syntax'],
  ])('%j → %s', (src, kind) => {
    const r = evaluateExpression(src, DEG);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.kind).toBe(kind);
      expect(r.error.message.length).toBeGreaterThan(0);
    }
  });

  it('gives a helpful message when brackets are missing after a function name', () => {
    const r = evaluateExpression('sin 30', DEG);
    expect(r).toMatchObject({
      ok: false,
      error: { kind: 'syntax', message: 'sin needs brackets, e.g. sin(30)' },
    });
  });

  it('describes arity in words', () => {
    const r = evaluateExpression('log(1, 2, 3)', DEG);
    expect(r).toMatchObject({ ok: false, error: { message: 'log takes 1 or 2 values' } });
  });

  it('reports deeply nested input as an error instead of crashing', () => {
    const deep = `${'('.repeat(100_000)}1${')'.repeat(100_000)}`;
    const r = evaluateExpression(deep, DEG);
    expect(r.ok).toBe(false);
  });
});

describe('display rule: 12 significant digits', () => {
  it.each([
    ['0.1 + 0.2', '0.3'],
    ['1 / 3', '0.333333333333'],
    ['2 / 3', '0.666666666667'],
    ['sin(30)', '0.5'],
    ['asin(0.5)', '30'],
    ['10 ^ 15', '1e+15'],
    ['1 / 3 * 1E-7', '3.33333333333e-8'],
    ['20!', '2.43290200818e+18'],
    ['123456789012', '123456789012'],
  ])('%s displays as %s', (src, expected) => {
    expect(formatNumber(value(src))).toBe(expected);
  });
});

describe('safety: no dynamic code execution', () => {
  it('calculator sources contain no eval or Function constructor', () => {
    const dir = import.meta.dirname;
    const sources = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
    expect(sources.length).toBeGreaterThan(0);
    for (const file of sources) {
      const text = readFileSync(join(dir, file), 'utf8');
      expect(text, file).not.toMatch(/\beval\s*\(/);
      expect(text, file).not.toMatch(/new\s+Function\b/);
      expect(text, file).not.toMatch(/(?<![\w.])Function\s*\(/);
    }
  });
});

describe('variables and parsed trees (function graph)', () => {
  it('evaluates extra names from own properties only', () => {
    const ctx = { angleMode: 'rad', variables: { x: 3 } } as const;
    expect(evaluateExpression('2x + 1', ctx)).toEqual({ ok: true, value: 7 });
    expect(evaluateExpression('y', ctx).ok).toBe(false);
    for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty'])
      expect(evaluateExpression(name, ctx).ok, name).toBe(false);
  });

  it('built-in names win over variables', () => {
    expect(evaluateExpression('pi', { angleMode: 'rad', variables: { pi: 3 } })).toEqual({
      ok: true,
      value: Math.PI,
    });
  });

  it('evaluateTree reuses one parse and never throws', () => {
    const tree = parse('sqrt(x)');
    expect(evaluateTree(tree, { angleMode: 'rad', variables: { x: 9 } })).toEqual({
      ok: true,
      value: 3,
    });
    expect(evaluateTree(tree, { angleMode: 'rad', variables: { x: -1 } }).ok).toBe(false);
  });
});
