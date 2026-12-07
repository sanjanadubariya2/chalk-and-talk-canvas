/**
 * A small, closed subset of TeX maths for the `teaching-tools/math` element. The input is
 * untrusted (plugin-api.md §1.6). It is never handed to a TeX engine or to the DOM: this parser
 * accepts only the commands listed in `SYMBOLS`, `FUNCTIONS` and the structural commands below,
 * and every other command is an error. There are no macros, no `\href`, no `\style`, no HTML.
 */
import { err, ok, type Result } from '../shared/result';

export const MATH_LIMITS = {
  /** Characters of source. */
  maxLength: 500,
  /** Nodes in the parsed tree. */
  maxNodes: 500,
  /** Nesting of groups, scripts, fractions and roots. */
  maxDepth: 12,
} as const;

export type GlyphClass =
  'ordinary' | 'variable' | 'binary' | 'relation' | 'open' | 'close' | 'punct';

export type MathNode =
  | { readonly kind: 'row'; readonly items: readonly MathNode[] }
  | {
      readonly kind: 'glyph';
      readonly text: string;
      readonly cls: GlyphClass;
      /** Spoken form, such as "alpha" or "plus". */
      readonly speech: string;
      readonly bold?: boolean;
    }
  | { readonly kind: 'text'; readonly text: string; readonly bold?: boolean }
  | { readonly kind: 'space'; readonly em: number }
  | {
      readonly kind: 'scripts';
      readonly base: MathNode;
      readonly sup?: MathNode;
      readonly sub?: MathNode;
    }
  | { readonly kind: 'frac'; readonly num: MathNode; readonly den: MathNode }
  | { readonly kind: 'sqrt'; readonly body: MathNode; readonly index?: MathNode }
  | {
      readonly kind: 'fenced';
      readonly open: string;
      readonly close: string;
      readonly body: MathNode;
    }
  | { readonly kind: 'bigop'; readonly text: string; readonly speech: string };

export interface MathError {
  readonly message: string;
  /** Character offset in the source, when known. */
  readonly position?: number;
}

type Sym = readonly [text: string, cls: GlyphClass, speech: string];

/** Every symbol command the parser accepts. Anything else is an error. */
export const SYMBOLS: Readonly<Record<string, Sym>> = {
  alpha: ['α', 'variable', 'alpha'],
  beta: ['β', 'variable', 'beta'],
  gamma: ['γ', 'variable', 'gamma'],
  delta: ['δ', 'variable', 'delta'],
  epsilon: ['ε', 'variable', 'epsilon'],
  varepsilon: ['ε', 'variable', 'epsilon'],
  zeta: ['ζ', 'variable', 'zeta'],
  eta: ['η', 'variable', 'eta'],
  theta: ['θ', 'variable', 'theta'],
  iota: ['ι', 'variable', 'iota'],
  kappa: ['κ', 'variable', 'kappa'],
  lambda: ['λ', 'variable', 'lambda'],
  mu: ['μ', 'variable', 'mu'],
  nu: ['ν', 'variable', 'nu'],
  xi: ['ξ', 'variable', 'xi'],
  pi: ['π', 'variable', 'pi'],
  rho: ['ρ', 'variable', 'rho'],
  sigma: ['σ', 'variable', 'sigma'],
  tau: ['τ', 'variable', 'tau'],
  phi: ['φ', 'variable', 'phi'],
  varphi: ['φ', 'variable', 'phi'],
  chi: ['χ', 'variable', 'chi'],
  psi: ['ψ', 'variable', 'psi'],
  omega: ['ω', 'variable', 'omega'],
  Gamma: ['Γ', 'ordinary', 'capital gamma'],
  Delta: ['Δ', 'ordinary', 'capital delta'],
  Theta: ['Θ', 'ordinary', 'capital theta'],
  Lambda: ['Λ', 'ordinary', 'capital lambda'],
  Pi: ['Π', 'ordinary', 'capital pi'],
  Sigma: ['Σ', 'ordinary', 'capital sigma'],
  Phi: ['Φ', 'ordinary', 'capital phi'],
  Omega: ['Ω', 'ordinary', 'capital omega'],
  times: ['×', 'binary', 'times'],
  div: ['÷', 'binary', 'divided by'],
  pm: ['±', 'binary', 'plus or minus'],
  mp: ['∓', 'binary', 'minus or plus'],
  cdot: ['·', 'binary', 'times'],
  leq: ['≤', 'relation', 'is less than or equal to'],
  le: ['≤', 'relation', 'is less than or equal to'],
  geq: ['≥', 'relation', 'is greater than or equal to'],
  ge: ['≥', 'relation', 'is greater than or equal to'],
  neq: ['≠', 'relation', 'is not equal to'],
  ne: ['≠', 'relation', 'is not equal to'],
  approx: ['≈', 'relation', 'is approximately'],
  equiv: ['≡', 'relation', 'is equivalent to'],
  propto: ['∝', 'relation', 'is proportional to'],
  to: ['→', 'relation', 'tends to'],
  rightarrow: ['→', 'relation', 'gives'],
  Rightarrow: ['⇒', 'relation', 'implies'],
  leftrightarrow: ['↔', 'relation', 'is equivalent to'],
  in: ['∈', 'relation', 'is in'],
  infty: ['∞', 'ordinary', 'infinity'],
  partial: ['∂', 'ordinary', 'partial'],
  angle: ['∠', 'ordinary', 'angle'],
  triangle: ['△', 'ordinary', 'triangle'],
  degree: ['°', 'ordinary', 'degrees'],
  circ: ['°', 'ordinary', 'degrees'],
  prime: ['′', 'ordinary', 'prime'],
  ldots: ['…', 'ordinary', 'and so on'],
  cdots: ['⋯', 'ordinary', 'and so on'],
  percent: ['%', 'ordinary', 'percent'],
  '%': ['%', 'ordinary', 'percent'],
  '{': ['{', 'open', 'open brace'],
  '}': ['}', 'close', 'close brace'],
  '#': ['#', 'ordinary', 'hash'],
  '&': ['&', 'ordinary', 'and'],
  _: ['_', 'ordinary', 'underscore'],
  $: ['$', 'ordinary', 'dollar'],
};

const BIG_OPERATORS: Readonly<Record<string, Sym>> = {
  sum: ['∑', 'ordinary', 'the sum'],
  prod: ['∏', 'ordinary', 'the product'],
  int: ['∫', 'ordinary', 'the integral'],
};

/** Function names set upright, such as \sin x. */
export const FUNCTIONS = new Set([
  'sin',
  'cos',
  'tan',
  'sec',
  'csc',
  'cot',
  'arcsin',
  'arccos',
  'arctan',
  'sinh',
  'cosh',
  'tanh',
  'log',
  'ln',
  'exp',
  'lim',
  'max',
  'min',
]);

const SPACES: Readonly<Record<string, number>> = {
  ',': 0.17,
  ':': 0.22,
  ';': 0.28,
  quad: 1,
  qquad: 2,
  '!': -0.17,
  ' ': 0.25,
};

const CHAR_CLASS: Readonly<Record<string, Sym>> = {
  '+': ['+', 'binary', 'plus'],
  '-': ['−', 'binary', 'minus'],
  '*': ['×', 'binary', 'times'],
  '/': ['/', 'ordinary', 'over'],
  '=': ['=', 'relation', 'equals'],
  '<': ['<', 'relation', 'is less than'],
  '>': ['>', 'relation', 'is greater than'],
  '(': ['(', 'open', 'open bracket'],
  ')': [')', 'close', 'close bracket'],
  '[': ['[', 'open', 'open square bracket'],
  ']': [']', 'close', 'close square bracket'],
  '|': ['|', 'ordinary', 'bar'],
  ',': [',', 'punct', 'comma'],
  ';': [';', 'punct', 'semicolon'],
  ':': [':', 'relation', 'colon'],
  '.': ['.', 'ordinary', 'point'],
  '!': ['!', 'close', 'factorial'],
  "'": ['′', 'ordinary', 'prime'],
};

const FENCES: Readonly<Record<string, string>> = {
  '(': '(',
  ')': ')',
  '[': '[',
  ']': ']',
  '|': '|',
  '.': '',
  '\\{': '{',
  '\\}': '}',
};

class Fail extends Error {
  constructor(
    readonly position: number,
    message: string,
  ) {
    super(message);
  }
}

/** Parses the TeX subset. Never throws: returns a tree or a message with the position. */
export function parseMath(source: string): Result<MathNode, MathError> {
  if (source.length > MATH_LIMITS.maxLength)
    return err({ message: `Use at most ${MATH_LIMITS.maxLength} characters` });
  let i = 0;
  let nodes = 0;
  const count = <N extends MathNode>(n: N): N => {
    if (++nodes > MATH_LIMITS.maxNodes) throw new Fail(i, 'The formula is too long');
    return n;
  };
  const peek = () => source.charAt(i);
  const skipSpaces = () => {
    while (/\s/.test(peek())) i++;
  };

  function command(): string {
    // At a backslash. A command is letters, or one non-letter character.
    const start = i++;
    if (i >= source.length) throw new Fail(start, 'A backslash must be followed by a command');
    if (/[A-Za-z]/.test(peek())) {
      while (/[A-Za-z]/.test(peek())) i++;
    } else {
      i++;
    }
    return source.slice(start + 1, i);
  }

  /** One argument: a braced group or a single token. */
  function argument(depth: number): MathNode {
    skipSpaces();
    if (peek() === '{') return group(depth);
    const atom = atomOrNull(depth);
    if (!atom) throw new Fail(i, 'Expected an argument');
    return atom;
  }

  function group(depth: number): MathNode {
    const start = i++; // '{'
    const body = row(depth + 1, '}');
    if (peek() !== '}') throw new Fail(start, 'A { has no matching }');
    i++;
    return body;
  }

  function textArgument(bold: boolean): MathNode {
    skipSpaces();
    if (peek() !== '{') throw new Fail(i, '\\text needs {…}');
    const start = ++i;
    while (i < source.length && peek() !== '}') {
      if (peek() === '{' || peek() === '\\') throw new Fail(i, 'Text cannot contain { or \\');
      i++;
    }
    if (peek() !== '}') throw new Fail(start - 1, 'A { has no matching }');
    const text = source.slice(start, i);
    i++;
    return count({ kind: 'text', text, ...(bold ? { bold } : {}) });
  }

  function fence(): string {
    skipSpaces();
    let token = peek();
    if (token === '\\') {
      const start = i;
      token = `\\${command()}`;
      if (!Object.hasOwn(FENCES, token))
        throw new Fail(start, `${token} cannot be used with \\left or \\right`);
      return FENCES[token] ?? '';
    }
    if (!Object.hasOwn(FENCES, token)) throw new Fail(i, '\\left and \\right need ( ) [ ] | or .');
    i++;
    return FENCES[token] ?? '';
  }

  function atomOrNull(depth: number): MathNode | null {
    if (depth > MATH_LIMITS.maxDepth) throw new Fail(i, 'The formula is nested too deeply');
    skipSpaces();
    const c = peek();
    if (c === '' || c === '}') return null;
    if (c === '{') return group(depth);
    if (c === '\\') {
      const start = i;
      const name = command();
      if (name === 'right') {
        i = start;
        return null;
      }
      if (name === 'frac') {
        const num = argument(depth + 1);
        const den = argument(depth + 1);
        return count({ kind: 'frac', num, den });
      }
      if (name === 'sqrt') {
        skipSpaces();
        let index: MathNode | undefined;
        if (peek() === '[') {
          i++;
          index = row(depth + 1, ']');
          if (peek() !== ']') throw new Fail(start, 'A [ has no matching ]');
          i++;
        }
        const body = argument(depth + 1);
        return count({ kind: 'sqrt', body, ...(index ? { index } : {}) });
      }
      if (name === 'left') {
        const open = fence();
        const body = row(depth + 1, '\\right');
        if (!source.startsWith('\\right', i))
          throw new Fail(start, '\\left has no matching \\right');
        command();
        const close = fence();
        return count({ kind: 'fenced', open, close, body });
      }
      if (name === 'text' || name === 'mathrm' || name === 'textbf' || name === 'mathbf')
        return textArgument(name.endsWith('bf'));
      const space = Object.hasOwn(SPACES, name) ? SPACES[name] : undefined;
      if (space !== undefined) return count({ kind: 'space', em: space });
      const big = Object.hasOwn(BIG_OPERATORS, name) ? BIG_OPERATORS[name] : undefined;
      if (big) return count({ kind: 'bigop', text: big[0], speech: big[2] });
      if (FUNCTIONS.has(name))
        return count({ kind: 'glyph', text: name, cls: 'ordinary', speech: name });
      const sym = Object.hasOwn(SYMBOLS, name) ? SYMBOLS[name] : undefined;
      if (sym) return count({ kind: 'glyph', text: sym[0], cls: sym[1], speech: sym[2] });
      throw new Fail(start, `\\${name} is not supported`);
    }
    if (c === '^' || c === '_') throw new Fail(i, `${c} needs something before it`);
    if (c === '&' || c === '#' || c === '%' || c === '$' || c === '~')
      throw new Fail(i, `${c} is not supported; use \\${c} for the symbol`);
    i++;
    if (/[0-9]/.test(c)) {
      // A run of digits and decimal points is one number.
      const start = i - 1;
      while (/[0-9.]/.test(peek())) i++;
      const text = source.slice(start, i);
      return count({ kind: 'glyph', text, cls: 'ordinary', speech: text });
    }
    if (/[A-Za-z]/.test(c)) return count({ kind: 'glyph', text: c, cls: 'variable', speech: c });
    const sym = Object.hasOwn(CHAR_CLASS, c) ? CHAR_CLASS[c] : undefined;
    if (sym) return count({ kind: 'glyph', text: sym[0], cls: sym[1], speech: sym[2] });
    throw new Fail(i - 1, `"${c}" is not supported`);
  }

  function row(depth: number, until: '}' | ']' | '\\right' | null): MathNode {
    const items: MathNode[] = [];
    for (;;) {
      skipSpaces();
      if (i >= source.length) break;
      if (until === '}' && peek() === '}') break;
      if (until === ']' && peek() === ']') break;
      if (until === '\\right' && source.startsWith('\\right', i)) break;
      if (until !== '}' && peek() === '}') throw new Fail(i, 'A } has no matching {');
      const atom = atomOrNull(depth);
      if (!atom) break;
      let base = atom;
      let sup: MathNode | undefined;
      let sub: MathNode | undefined;
      for (;;) {
        skipSpaces();
        const s = peek();
        if (s !== '^' && s !== '_') break;
        const at = i++;
        if ((s === '^' && sup) || (s === '_' && sub))
          throw new Fail(at, `Two ${s} in a row; use braces`);
        const arg = argument(depth + 1);
        if (s === '^') sup = arg;
        else sub = arg;
      }
      if (sup || sub)
        base = count({ kind: 'scripts', base, ...(sup ? { sup } : {}), ...(sub ? { sub } : {}) });
      items.push(base);
    }
    return count({ kind: 'row', items });
  }

  try {
    if (source.trim() === '') return err({ message: 'Enter a formula' });
    const tree = row(0, null);
    if (i < source.length) throw new Fail(i, `Unexpected "${peek()}"`);
    return ok(tree);
  } catch (e) {
    if (e instanceof Fail) return err({ message: e.message, position: e.position });
    if (e instanceof RangeError) return err({ message: 'The formula is nested too deeply' });
    throw e;
  }
}
