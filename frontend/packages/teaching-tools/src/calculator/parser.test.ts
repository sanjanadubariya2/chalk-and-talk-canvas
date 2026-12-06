import { describe, expect, it } from 'vitest';
import { CalcFailure } from './errors';
import { parse, type Node } from './parser';

/** Render an AST as a fully parenthesised string to make precedence visible. */
function show(n: Node): string {
  switch (n.kind) {
    case 'number':
      return String(n.value);
    case 'ident':
      return n.name;
    case 'negate':
      return `(-${show(n.operand)})`;
    case 'binary':
      return `(${show(n.left)} ${n.op} ${show(n.right)})`;
    case 'postfix':
      return `(${show(n.operand)}${n.op})`;
    case 'call':
      return `${n.name}[${n.args.map(show).join(', ')}]`;
  }
}

function parseError(s: string) {
  try {
    parse(s);
  } catch (e) {
    if (e instanceof CalcFailure) return e.calcError;
    throw e;
  }
  throw new Error(`expected "${s}" to fail`);
}

describe('parse: precedence and associativity', () => {
  it.each([
    ['1 + 2 * 3', '(1 + (2 * 3))'],
    ['1 - 2 - 3', '((1 - 2) - 3)'],
    ['8 / 4 / 2', '((8 / 4) / 2)'],
    ['2 ^ 3 ^ 2', '(2 ^ (3 ^ 2))'],
    ['-2 ^ 2', '(-(2 ^ 2))'],
    ['2 ^ -1', '(2 ^ (-1))'],
    ['--3', '(-(-3))'],
    ['+3', '3'],
    ['3!^2', '((3!) ^ 2)'],
    ['-3!', '(-(3!))'],
    ['50%', '(50%)'],
    ['3!!', '((3!)!)'],
    ['(1 + 2) * 3', '((1 + 2) * 3)'],
    ['2 * -3', '(2 * (-3))'],
  ])('%s → %s', (src, expected) => {
    expect(show(parse(src))).toBe(expected);
  });
});

describe('parse: implicit multiplication', () => {
  it.each([
    ['2π', '(2 * pi)'],
    ['2(3)', '(2 * 3)'],
    ['(1)(2)', '(1 * 2)'],
    ['3√4', '(3 * sqrt[4])'],
    ['2sin(30)', '(2 * sin[30])'],
    ['6/2(1+2)', '((6 / 2) * (1 + 2))'],
    ['2Ans', '(2 * Ans)'],
  ])('%s → %s', (src, expected) => {
    expect(show(parse(src))).toBe(expected);
  });

  it('does not multiply two bare numbers', () => {
    expect(parseError('2 3')).toMatchObject({ kind: 'syntax', position: 2 });
    expect(parseError('(2)3')).toMatchObject({
      kind: 'syntax',
      message: 'Missing operator before number',
    });
  });
});

describe('parse: functions', () => {
  it('parses calls with zero, one and two arguments', () => {
    expect(show(parse('f()'))).toBe('f[]');
    expect(show(parse('sin(30)'))).toBe('sin[30]');
    expect(show(parse('log(8, 2)'))).toBe('log[8, 2]');
    expect(show(parse('root(27, 1 + 2)'))).toBe('root[27, (1 + 2)]');
  });

  it('√ binds to the following operand including postfix', () => {
    expect(show(parse('√9'))).toBe('sqrt[9]');
    expect(show(parse('√(4+5)'))).toBe('sqrt[(4 + 5)]');
    expect(show(parse('√4!'))).toBe('sqrt[(4!)]');
    expect(show(parse('√4^2'))).toBe('(sqrt[4] ^ 2)');
  });
});

describe('parse: errors', () => {
  it.each([
    ['', 'empty'],
    ['   ', 'empty'],
    ['1 +', 'syntax'],
    ['(1 + 2', 'syntax'],
    ['1 + 2)', 'syntax'],
    ['*3', 'syntax'],
    ['sin(30', 'syntax'],
    ['1,2', 'syntax'],
    [')', 'syntax'],
    ['()', 'syntax'],
    ['2^', 'syntax'],
  ])('%j → %s error', (src, kind) => {
    expect(parseError(src).kind).toBe(kind);
  });

  it('reports the position of a stray closing parenthesis', () => {
    expect(parseError('1 + 2)')).toMatchObject({
      position: 5,
      message: 'Unexpected closing parenthesis',
    });
  });

  it('reports the end position for incomplete input', () => {
    expect(parseError('1 +')).toMatchObject({ position: 3 });
  });
});
