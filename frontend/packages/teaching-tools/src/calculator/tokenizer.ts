import { fail } from './errors';

export type Operator = '+' | '-' | '*' | '/' | '^' | '!' | '%';

export type Token =
  | { readonly type: 'number'; readonly value: number; readonly text: string; readonly pos: number }
  | { readonly type: 'ident'; readonly name: string; readonly pos: number }
  | { readonly type: 'op'; readonly op: Operator; readonly pos: number }
  | { readonly type: 'lparen'; readonly pos: number }
  | { readonly type: 'rparen'; readonly pos: number }
  | { readonly type: 'comma'; readonly pos: number }
  | { readonly type: 'sqrt'; readonly pos: number };

/** Display glyphs accepted as aliases for ASCII operators. */
const OPERATOR_ALIASES: Readonly<Record<string, Operator>> = {
  '+': '+',
  '-': '-',
  '−': '-', // − minus sign
  '*': '*',
  '×': '*', // ×
  '·': '*', // ·
  '/': '/',
  '÷': '/', // ÷
  '^': '^',
  '!': '!',
  '%': '%',
};

const isDigit = (c: string | undefined): boolean => c !== undefined && c >= '0' && c <= '9';
const isLetter = (c: string | undefined): boolean => c !== undefined && /^[A-Za-z]$/.test(c);

/**
 * Split an expression into tokens.
 *
 * Number syntax: `12`, `1.5`, `.5`, `1.` and scientific notation with an
 * UPPER-CASE `E` (`1.5E3`, `2E-4`). Lower-case `e` is always Euler's number,
 * so `2e` means 2·e. `π` and `√` are accepted as single-character tokens.
 */
export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const c = source.charAt(i);
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
      i++;
      continue;
    }
    if (isDigit(c) || (c === '.' && isDigit(source[i + 1]))) {
      const start = i;
      while (isDigit(source[i])) i++;
      if (source[i] === '.') {
        i++;
        while (isDigit(source[i])) i++;
      }
      if (source[i] === '.') fail('syntax', 'A number can only have one decimal point', i);
      if (source[i] === 'E') {
        const signOffset = source[i + 1] === '+' || source[i + 1] === '-' ? 1 : 0;
        if (!isDigit(source[i + 1 + signOffset]))
          fail('syntax', 'Exponent after E needs digits', i);
        i += 1 + signOffset;
        while (isDigit(source[i])) i++;
      }
      const text = source.slice(start, i);
      tokens.push({ type: 'number', value: Number(text), text, pos: start });
      continue;
    }
    if (c === '.') fail('syntax', 'A decimal point must be followed by digits', i);
    if (isLetter(c)) {
      const start = i;
      while (isLetter(source[i]) || isDigit(source[i])) i++;
      tokens.push({ type: 'ident', name: source.slice(start, i), pos: start });
      continue;
    }
    if (c === 'π') {
      // π
      tokens.push({ type: 'ident', name: 'pi', pos: i++ });
      continue;
    }
    if (c === '√') {
      // √
      tokens.push({ type: 'sqrt', pos: i++ });
      continue;
    }
    if (c === '(') {
      tokens.push({ type: 'lparen', pos: i++ });
      continue;
    }
    if (c === ')') {
      tokens.push({ type: 'rparen', pos: i++ });
      continue;
    }
    if (c === ',') {
      tokens.push({ type: 'comma', pos: i++ });
      continue;
    }
    const op = OPERATOR_ALIASES[c];
    if (op !== undefined) {
      tokens.push({ type: 'op', op, pos: i++ });
      continue;
    }
    fail('syntax', `Unexpected character "${c}"`, i);
  }
  return tokens;
}
