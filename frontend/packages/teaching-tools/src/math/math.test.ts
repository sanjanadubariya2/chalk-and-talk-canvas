import { describe, expect, it } from 'vitest';
import { MathDataSchema, defaultMathData, describeMath, speakMath } from './data';
import { approximateMeasure, layoutMath, type MathBox, type MathOp } from './layout';
import { MATH_LIMITS, parseMath, type MathNode } from './parse';

function tree(source: string): MathNode {
  const r = parseMath(source);
  if (!r.ok) throw new Error(`${source}: ${r.error.message}`);
  return r.value;
}

const layout = (source: string, size = 20): MathBox =>
  layoutMath(tree(source), size, approximateMeasure);
const texts = (box: MathBox) =>
  box.ops.filter((o): o is Extract<MathOp, { kind: 'text' }> => o.kind === 'text');
const lines = (box: MathBox) =>
  box.ops.filter((o): o is Extract<MathOp, { kind: 'line' }> => o.kind === 'line');

describe('parseMath: a closed TeX subset', () => {
  it('accepts the classroom formulas the proposal lists', () => {
    for (const source of [
      'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
      'a^2 + b^2 = c^2',
      'E = mc^2',
      '\\sin^2\\theta + \\cos^2\\theta = 1',
      'x_1, x_2',
      '\\sqrt[3]{27} = 3',
      '\\left(\\frac{1}{2}\\right)^n',
      '\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}',
      '\\int_0^1 x^2 \\, dx = \\frac{1}{3}',
      '\\angle ABC = 90\\degree',
      'v = u + at \\quad \\text{(m/s)}',
      '\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1',
      '\\{1, 2, 3\\}',
      '50\\%',
      '\\left| x \\right| \\geq 0',
    ])
      expect(parseMath(source).ok, source).toBe(true);
  });

  it('rejects every command it does not know, including the dangerous ones', () => {
    for (const source of [
      '\\href{https://example.com}{x}',
      '\\url{x}',
      '\\style{color:red}{x}',
      '\\class{a}{x}',
      '\\html{<b>x</b>}',
      '\\def\\x{1}',
      '\\newcommand{\\x}{1}',
      '\\input{file}',
      '\\includegraphics{x}',
      '\\constructor',
      '\\toString',
      '\\__proto__',
    ])
      expect(parseMath(source).ok, source).toBe(false);
  });

  it('reports structural errors with a position', () => {
    const cases: [string, number | undefined][] = [
      ['{x', 0],
      ['x}', 1],
      ['^2', 0],
      ['x^2^3', 3],
      ['\\frac{1}', undefined],
      ['\\left( x', 0],
      ['\\text{a\\b}', undefined],
      ['', undefined],
      ['&', 0],
    ];
    for (const [source, position] of cases) {
      const r = parseMath(source);
      expect(r.ok, source).toBe(false);
      if (!r.ok && position !== undefined) expect(r.error.position, source).toBe(position);
    }
  });

  it('bounds the source length and the nesting depth', () => {
    expect(parseMath('x'.repeat(MATH_LIMITS.maxLength + 1)).ok).toBe(false);
    expect(parseMath('{'.repeat(20) + 'x' + '}'.repeat(20)).ok).toBe(false);
    expect(parseMath('{'.repeat(5) + 'x' + '}'.repeat(5)).ok).toBe(true);
  });

  it('markup in \\text is kept as literal text, never interpreted', () => {
    const t = tree('\\text{<img src=x onerror=alert(1)>}');
    expect(t).toEqual({
      kind: 'row',
      items: [{ kind: 'text', text: '<img src=x onerror=alert(1)>' }],
    });
  });
});

describe('layoutMath', () => {
  it('lays out a row left to right with operator spacing', () => {
    const box = layout('a+b');
    const [a, plus, b] = texts(box);
    expect(a?.text).toBe('a');
    expect(plus?.text).toBe('+');
    expect(b?.text).toBe('b');
    expect((plus?.x ?? 0) - (a?.x ?? 0)).toBeGreaterThan(approximateMeasure('a', 20, false));
    // A leading minus is unary: no space after it.
    const neg = texts(layout('-a'));
    expect((neg[1]?.x ?? 0) - (neg[0]?.x ?? 0)).toBeCloseTo(approximateMeasure('−', 20, false), 9);
  });

  it('raises superscripts, lowers subscripts and shrinks both', () => {
    const [, two] = texts(layout('x^2'));
    expect(two?.y).toBeLessThan(0);
    expect(two?.size).toBeLessThan(20);
    const [, one] = texts(layout('x_1'));
    expect(one?.y).toBeGreaterThan(0);
  });

  it('stacks a fraction around a bar on the maths axis', () => {
    const box = layout('\\frac{1}{2}');
    const [num, den] = texts(box);
    const [bar] = lines(box);
    const barY = bar?.points[0]?.y ?? 0;
    expect(num?.y).toBeLessThan(barY);
    expect(den?.y).toBeGreaterThan(barY);
    expect(box.ascent).toBeGreaterThan(20 * 0.75);
  });

  it('draws a radical over the body and fences as tall as their content', () => {
    const root = layout('\\sqrt{x}');
    expect(lines(root)).toHaveLength(1);
    const fenced = layout('\\left(\\frac{a}{b}\\right)');
    const brackets = lines(fenced).filter((l) => l.points.length > 2);
    expect(brackets).toHaveLength(2);
    const ys = brackets.flatMap((l) => l.points.map((p) => p.y));
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(fenced.ascent + fenced.descent, 6);
  });

  it('every operation lies within the box', () => {
    for (const source of [
      defaultMathData().latex,
      '\\sum_{k=1}^{n} k^2',
      '\\sqrt[3]{\\frac{a}{b}}',
      'x_{i}^{2}',
    ]) {
      const box = layout(source);
      for (const op of box.ops) {
        const pts = op.kind === 'text' ? [{ x: op.x, y: op.y }] : op.points;
        for (const p of pts) {
          expect(p.x, source).toBeGreaterThanOrEqual(-1e-9);
          expect(p.x, source).toBeLessThanOrEqual(box.width + 1e-9);
          expect(p.y, source).toBeGreaterThanOrEqual(-box.ascent - 1e-9);
          expect(p.y, source).toBeLessThanOrEqual(box.descent + 1e-9);
        }
      }
    }
  });
});

describe('MathDataSchema and speech', () => {
  it('accepts the default and rejects bad formulas, sizes, colours and extra fields', () => {
    expect(MathDataSchema.parse(defaultMathData())).toEqual(defaultMathData());
    const base = defaultMathData();
    for (const data of [
      { ...base, latex: '' },
      { ...base, latex: '\\href{x}{y}' },
      { ...base, fontSize: 4 },
      { ...base, fontSize: 500 },
      { ...base, color: 'red' },
      { ...base, html: '<b>' },
    ])
      expect(MathDataSchema.safeParse(data).success).toBe(false);
  });

  it('speaks formulas in words', () => {
    expect(speakMath(tree('a^2 + b^2 = c^2'))).toBe('a squared plus b squared equals c squared');
    expect(speakMath(tree('\\frac{1}{2}'))).toBe('the fraction 1 over 2, end fraction');
    expect(speakMath(tree('\\sqrt{x}'))).toBe('the square root of x, end root');
    expect(speakMath(tree('x^n'))).toBe('x to the power n,');
    expect(describeMath({ ...defaultMathData(), latex: 'E = mc^2' })).toBe(
      'Maths: E equals m c squared',
    );
  });
});
