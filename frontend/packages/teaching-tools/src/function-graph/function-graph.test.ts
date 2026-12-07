import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Vec2 } from '@cat/contracts';
import { describe, expect, it } from 'vitest';
import { GRAPH_EXPRESSION_LIMITS, compileGraphExpression, type GraphFunction } from './compile';
import {
  FunctionGraphDataSchema,
  GRAPH_COLORS,
  defaultFunctionGraphData,
  describeFunctionGraph,
} from './data';
import { clipSegment, gridValues, niceStep, sampleGraph, SAMPLE_LIMITS } from './sample';

function compiled(source: string): GraphFunction {
  const r = compileGraphExpression(source);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}

const WINDOW = { x: { min: -10, max: 10 }, y: { min: -10, max: 10 } };

describe('compileGraphExpression: a safe parser, no eval', () => {
  it('evaluates expressions in x with precedence, implicit multiplication and radians', () => {
    expect(compiled('x^2')(3)).toBe(9);
    expect(compiled('y = 2x + 1')(4)).toBe(9);
    expect(compiled('-x^2')(3)).toBe(-9);
    expect(compiled('sin(x)')(Math.PI / 2)).toBeCloseTo(1, 12);
    expect(compiled('2pi x')(1)).toBeCloseTo(2 * Math.PI, 12);
    expect(compiled('e^x')(1)).toBeCloseTo(Math.E, 12);
    expect(compiled('sqrt(x) + abs(x - 4)')(9)).toBe(8);
    expect(compiled('log(x, 2)')(8)).toBeCloseTo(3, 12);
  });

  it('returns NaN where the function is undefined, instead of throwing', () => {
    expect(compiled('sqrt(x)')(-1)).toBeNaN();
    expect(compiled('1/x')(0)).toBeNaN();
    expect(compiled('ln(x)')(0)).toBeNaN();
    expect(compiled('x!')(0.5)).toBeNaN();
  });

  it('rejects other names, unknown functions, wrong arity and syntax errors', () => {
    for (const bad of ['y + 1', 'Ans', 'M*x', 'foo(x)', 'sin(x, 2)', '2 +', 'x)', '', '   ']) {
      expect(compileGraphExpression(bad).ok, bad).toBe(false);
    }
  });

  it('does not reach JavaScript: names like constructor or __proto__ are just unknown', () => {
    for (const name of ['constructor', '__proto__', 'toString', 'alert(1)', 'window', 'globalThis'])
      expect(compileGraphExpression(name).ok, name).toBe(false);
  });

  it('bounds the size of an expression', () => {
    expect(compileGraphExpression('x+'.repeat(150) + 'x').ok).toBe(false);
    const nodes = 'x+'.repeat(99) + 'x'; // 199 nodes, 199 characters
    expect(nodes.length).toBeLessThanOrEqual(GRAPH_EXPRESSION_LIMITS.maxLength);
    expect(compileGraphExpression(nodes).ok).toBe(true);
    expect(compileGraphExpression('(('.repeat(60) + 'x' + '))'.repeat(60)).ok).toBe(false);
  });
});

describe('sampling and clipping', () => {
  const allPoints = (runs: Vec2[][]) => runs.flat();

  it('y = x is one straight run across the window', () => {
    const runs = sampleGraph(compiled('x'), WINDOW, 200);
    expect(runs).toHaveLength(1);
    expect(runs[0]?.[0]).toEqual({ x: -10, y: -10 });
    expect(runs[0]?.at(-1)).toEqual({ x: 10, y: 10 });
  });

  it('every point stays inside the window, so nothing draws outside the element', () => {
    for (const expr of ['x^3', 'tan(x)', '1/x', '100 sin(x)', 'e^x', 'sqrt(x)']) {
      for (const p of allPoints(sampleGraph(compiled(expr), WINDOW, 500))) {
        expect(p.x, expr).toBeGreaterThanOrEqual(-10);
        expect(p.x, expr).toBeLessThanOrEqual(10);
        expect(p.y, expr).toBeGreaterThanOrEqual(-10 - 1e-9);
        expect(p.y, expr).toBeLessThanOrEqual(10 + 1e-9);
      }
    }
  });

  it('breaks at asymptotes instead of joining them: tan(x) has one run per branch', () => {
    // Branches of tan in [-10, 10]: the asymptotes are at π/2 + kπ, six of them in range.
    const runs = sampleGraph(compiled('tan(x)'), WINDOW, 2000);
    expect(runs).toHaveLength(7);
    // 1/x: two branches, no vertical line through the origin.
    expect(sampleGraph(compiled('1/x'), WINDOW, 2000)).toHaveLength(2);
  });

  it('breaks where the function is undefined', () => {
    const runs = sampleGraph(compiled('sqrt(x)'), WINDOW, 200);
    expect(runs).toHaveLength(1);
    expect(runs[0]?.[0]?.x).toBeGreaterThanOrEqual(0);
    expect(sampleGraph(compiled('sqrt(-1 - x^2)'), WINDOW, 200)).toEqual([]);
  });

  it('a steep continuous function is not mistaken for a jump', () => {
    const runs = sampleGraph(compiled('1000x'), WINDOW, 200);
    expect(runs).toHaveLength(1);
  });

  it('clips segments at the window edge with the right x', () => {
    expect(clipSegment({ x: 0, y: 0 }, { x: 2, y: 20 }, -10, 10)).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 10 },
    ]);
    expect(clipSegment({ x: 0, y: 20 }, { x: 1, y: 30 }, -10, 10)).toBeNull();
  });

  it('bounds the number of samples', () => {
    let calls = 0;
    const counting: GraphFunction = (x) => {
      calls++;
      return x;
    };
    sampleGraph(counting, WINDOW, 1e9);
    expect(calls).toBeLessThanOrEqual(2 * (SAMPLE_LIMITS.maxSamples + 1));
    calls = 0;
    sampleGraph(counting, WINDOW, 1);
    expect(calls).toBe(SAMPLE_LIMITS.minSamples + 1);
  });

  it('nice grid steps', () => {
    expect(niceStep(20)).toBe(2);
    expect(niceStep(100)).toBe(10);
    expect(niceStep(0.5)).toBeCloseTo(0.05, 12);
    expect(niceStep(7)).toBe(1);
    expect(gridValues({ min: -10, max: 10 }, 2)).toEqual([-10, -8, -6, -4, -2, 0, 2, 4, 6, 8, 10]);
    expect(gridValues({ min: 0.5, max: 3.5 }, 1)).toEqual([1, 2, 3]);
    for (const span of [0.1, 0.37, 1, 13, 999, 2_000_000])
      expect(gridValues({ min: 0, max: span }, niceStep(span)).length).toBeLessThanOrEqual(41);
  });
});

describe('FunctionGraphDataSchema', () => {
  it('accepts the default data and every palette colour', () => {
    expect(FunctionGraphDataSchema.parse(defaultFunctionGraphData())).toEqual(
      defaultFunctionGraphData(),
    );
    const expressions = GRAPH_COLORS.map((color, i) => ({ expr: `x + ${i}`, color }));
    expect(
      FunctionGraphDataSchema.safeParse({ ...defaultFunctionGraphData(), expressions }).success,
    ).toBe(true);
  });

  it('rejects invalid expressions, too many curves, bad ranges and extra fields', () => {
    const base = defaultFunctionGraphData();
    const bad = [
      { ...base, expressions: [] },
      { ...base, expressions: [{ expr: 'foo(x)', color: '#000000' }] },
      { ...base, expressions: [{ expr: 'x', color: 'red' }] },
      {
        ...base,
        expressions: Array.from({ length: 7 }, () => ({ expr: 'x', color: '#000000' })),
      },
      { ...base, xRange: { min: 1, max: 1 } },
      { ...base, xRange: { min: 2, max: 1 } },
      { ...base, yRange: { min: -1e7, max: 0 } },
      { ...base, yRange: { min: 0, max: Number.NaN } },
      { ...base, url: 'https://example.com' },
      { ...base, expressions: [{ expr: 'x', color: '#000000', html: '<b>x</b>' }] },
    ];
    for (const data of bad) expect(FunctionGraphDataSchema.safeParse(data).success).toBe(false);
  });

  it('describes the graph in words', () => {
    expect(describeFunctionGraph(defaultFunctionGraphData())).toBe(
      'Graph of y = x^2, x from -10 to 10, y from -10 to 10',
    );
    expect(
      describeFunctionGraph({
        ...defaultFunctionGraphData(),
        expressions: [
          { expr: 'y = sin(x)', color: '#000000' },
          { expr: 'cos(x)', color: '#000000' },
          { expr: 'x', color: '#000000' },
        ],
      }),
    ).toBe('Graph of y = sin(x), y = cos(x) and y = x, x from -10 to 10, y from -10 to 10');
  });
});

describe('safety: no dynamic code execution', () => {
  it('function-graph sources contain no eval or Function constructor', () => {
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
