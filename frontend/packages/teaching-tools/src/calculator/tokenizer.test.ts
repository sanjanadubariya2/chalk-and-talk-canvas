import { describe, expect, it } from 'vitest';
import { CalcFailure } from './errors';
import { tokenize } from './tokenizer';

const kinds = (s: string): string[] =>
  tokenize(s).map((t) =>
    t.type === 'number'
      ? `n:${t.value}`
      : t.type === 'ident'
        ? `i:${t.name}`
        : t.type === 'op'
          ? t.op
          : t.type,
  );

function tokenizeError(s: string): CalcFailure {
  try {
    tokenize(s);
  } catch (e) {
    if (e instanceof CalcFailure) return e;
    throw e;
  }
  throw new Error(`expected "${s}" to fail`);
}

describe('tokenize', () => {
  it('returns no tokens for empty or blank input', () => {
    expect(tokenize('')).toEqual([]);
    expect(tokenize('  \t\n')).toEqual([]);
  });

  it.each([
    ['12', ['n:12']],
    ['1.5', ['n:1.5']],
    ['.5', ['n:0.5']],
    ['3.', ['n:3']],
    ['1.5E3', ['n:1500']],
    ['2E-4', ['n:0.0002']],
    ['2E+2', ['n:200']],
  ])('reads number %s', (src, expected) => {
    expect(kinds(src)).toEqual(expected);
  });

  it('treats lower-case e as Euler’s number, not an exponent', () => {
    expect(kinds('2e')).toEqual(['n:2', 'i:e']);
    expect(kinds('2e3')).toEqual(['n:2', 'i:e3']);
  });

  it('reads identifiers, operators, parentheses and commas with positions', () => {
    const tokens = tokenize('sin(30) + log(8,2)');
    expect(kinds('sin(30) + log(8,2)')).toEqual([
      'i:sin',
      'lparen',
      'n:30',
      'rparen',
      '+',
      'i:log',
      'lparen',
      'n:8',
      'comma',
      'n:2',
      'rparen',
    ]);
    expect(tokens[0]!.pos).toBe(0);
    expect(tokens[4]!.pos).toBe(8);
  });

  it('accepts display glyphs × ÷ − · π √', () => {
    expect(kinds('2×3÷4−1·5')).toEqual(['n:2', '*', 'n:3', '/', 'n:4', '-', 'n:1', '*', 'n:5']);
    expect(kinds('π√4')).toEqual(['i:pi', 'sqrt', 'n:4']);
  });

  it('reads postfix and power operators', () => {
    expect(kinds('5!^2%')).toEqual(['n:5', '!', '^', 'n:2', '%']);
  });

  it.each([
    ['1.2.3', 'one decimal point', 3],
    ['1E', 'Exponent', 1],
    ['1E+', 'Exponent', 1],
    ['2 # 3', 'Unexpected character "#"', 2],
    ['.', 'decimal point', 0],
    ['2 $', 'Unexpected character', 2],
  ])('rejects %s with a syntax error', (src, message, position) => {
    const e = tokenizeError(src);
    expect(e.calcError.kind).toBe('syntax');
    expect(e.calcError.message).toContain(message);
    expect(e.calcError.position).toBe(position);
  });
});
