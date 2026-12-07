import { err, ok, type Result } from '../shared/result';
import { TRIG_SNAP_MAX_ARGUMENT, TRIG_SNAP_ULPS } from '../shared/tolerances';
import { CalcFailure, fail, type CalcError } from './errors';
import { FUNCTION_ARITY } from './functions';
import { parse, type Node } from './parser';

export type AngleMode = 'deg' | 'rad';

export interface EvaluationContext {
  readonly angleMode: AngleMode;
  /** Value of `Ans` (previous result). Defaults to 0. */
  readonly ans?: number;
  /** Value of `M` (memory register). Defaults to 0. */
  readonly memory?: number;
  /**
   * Values of extra names, such as `x` for the function graph. Checked with `Object.hasOwn`, so
   * names like `constructor` never reach JavaScript objects. Built-in names take precedence.
   */
  readonly variables?: Readonly<Record<string, number>>;
}

/** Largest n for which n! is finite in IEEE-754 double precision. */
export const MAX_FACTORIAL = 170;

const DEG = Math.PI / 180;

/** Euclidean modulo: result in [0, m). */
const mod = (a: number, m: number): number => ((a % m) + m) % m;

/** sin in degrees, exact at multiples of 30° so classroom answers are clean. */
function sinDeg(d: number): number {
  const r = mod(d, 360);
  const exact: Readonly<Record<number, number>> = {
    0: 0,
    30: 0.5,
    90: 1,
    150: 0.5,
    180: 0,
    210: -0.5,
    270: -1,
    330: -0.5,
  };
  return exact[r] ?? Math.sin(r * DEG);
}

function cosDeg(d: number): number {
  return sinDeg(mod(d, 360) + 90);
}

function tanDeg(d: number, pos: number): number {
  const r = mod(d, 180);
  if (r === 90) fail('domain', 'tan is undefined at 90° + k·180°', pos);
  const exact: Readonly<Record<number, number>> = { 0: 0, 45: 1, 135: -1 };
  return exact[r] ?? Math.tan(r * DEG);
}

const HALF_PI = Math.PI / 2;

/**
 * If radian `x` is (to within TRIG_SNAP_ULPS ulps) a multiple n of the double
 * `Math.PI / 2`, return n mod 4 (0 → 0, 1 → π/2, 2 → π, 3 → 3π/2); otherwise null.
 *
 * Why: typing `pi/2` gives the double nearest π/2, not π/2 itself, so a bare
 * `Math.tan` returns ±1.6e16 and `Math.sin(Math.PI)` returns 1.2e-16. Inputs
 * that are clearly meant as exact multiples of π/2 are treated as exact.
 */
function quarterTurn(x: number): number | null {
  const ax = Math.abs(x);
  if (ax > TRIG_SNAP_MAX_ARGUMENT) return null;
  const n = Math.round(x / HALF_PI);
  const tolerance = TRIG_SNAP_ULPS * Number.EPSILON * Math.max(1, ax);
  if (Math.abs(x - n * HALF_PI) > tolerance) return null;
  return mod(n, 4);
}

/** Exact sin and cos at 0, π/2, π and 3π/2, indexed by `quarterTurn`. */
const SIN_AT_QUARTER_TURN: readonly number[] = [0, 1, 0, -1];
const COS_AT_QUARTER_TURN: readonly number[] = [1, 0, -1, 0];

function sinRad(x: number): number {
  const q = quarterTurn(x);
  return q === null ? Math.sin(x) : (SIN_AT_QUARTER_TURN[q] ?? Math.sin(x));
}

function cosRad(x: number): number {
  const q = quarterTurn(x);
  return q === null ? Math.cos(x) : (COS_AT_QUARTER_TURN[q] ?? Math.cos(x));
}

function tanRad(x: number, pos: number): number {
  const q = quarterTurn(x);
  if (q === 1 || q === 3) fail('domain', 'tan is undefined at π/2 + kπ', pos);
  return q === null ? Math.tan(x) : 0;
}

function factorial(n: number, pos: number): number {
  if (!Number.isInteger(n) || n < 0) fail('domain', 'Factorial needs a whole number ≥ 0', pos);
  if (n > MAX_FACTORIAL) fail('overflow', `Factorial is too large (max ${MAX_FACTORIAL}!)`, pos);
  let result = 1;
  for (let i = 2; i <= n; i++) result *= i;
  return result;
}

function requireNonNegativeIntegers(name: string, pos: number, ...values: number[]): void {
  for (const v of values) {
    if (!Number.isInteger(v) || v < 0) fail('domain', `${name} needs whole numbers ≥ 0`, pos);
  }
}

function combinations(n: number, r: number, pos: number): number {
  requireNonNegativeIntegers('nCr', pos, n, r);
  if (r > n) fail('domain', 'nCr needs r ≤ n', pos);
  const k = Math.min(r, n - r);
  let result = 1;
  for (let i = 1; i <= k; i++) result = (result * (n - k + i)) / i;
  return Math.round(result);
}

function permutations(n: number, r: number, pos: number): number {
  requireNonNegativeIntegers('nPr', pos, n, r);
  if (r > n) fail('domain', 'nPr needs r ≤ n', pos);
  let result = 1;
  for (let i = n - r + 1; i <= n; i++) result *= i;
  return result;
}

function nthRoot(x: number, n: number, pos: number): number {
  if (n === 0) fail('domain', 'The 0th root is undefined', pos);
  if (n === 2) return squareRoot(x, pos);
  if (n === 3) return Math.cbrt(x);
  if (x < 0) {
    if (!Number.isInteger(n) || n % 2 === 0)
      fail('domain', 'Even roots of negative numbers are not real', pos);
    return -(Math.abs(x) ** (1 / n));
  }
  return x ** (1 / n);
}

function squareRoot(x: number, pos: number): number {
  if (x < 0) fail('domain', 'Square root of a negative number is not real', pos);
  return Math.sqrt(x);
}

function logarithm(x: number, pos: number, base?: number): number {
  if (x <= 0) fail('domain', 'Logarithm needs a number > 0', pos);
  if (base === undefined || base === 10) return Math.log10(x);
  if (base <= 0 || base === 1) fail('domain', 'Logarithm base must be > 0 and ≠ 1', pos);
  if (base === 2) return Math.log2(x);
  return Math.log(x) / Math.log(base);
}

function inverseTrig(
  fn: (x: number) => number,
  name: string,
  x: number,
  mode: AngleMode,
  pos: number,
): number {
  if ((name === 'asin' || name === 'acos') && (x < -1 || x > 1)) {
    fail('domain', `${name} needs a value between -1 and 1`, pos);
  }
  const radians = fn(x);
  return mode === 'deg' ? radians / DEG : radians;
}

const FUNCTION_ALIASES: Readonly<Record<string, string>> = {
  arcsin: 'asin',
  arccos: 'acos',
  arctan: 'atan',
};

export { FUNCTION_ARITY };
export const CONSTANT_NAMES = ['pi', 'e', 'Ans', 'ans', 'M'] as const;

/**
 * Argument `index`, or a typed `wrong-arity` error. Arity is already checked
 * against FUNCTION_ARITY before a call, so the error is a defensive invariant.
 */
function argAt(args: readonly number[], index: number, name: string, pos: number): number {
  return args[index] ?? fail('wrong-arity', `${name} is missing argument ${index + 1}`, pos);
}

function callFunction(
  rawName: string,
  args: readonly number[],
  ctx: EvaluationContext,
  pos: number,
): number {
  const name = FUNCTION_ALIASES[rawName] ?? rawName;
  const a = argAt(args, 0, rawName, pos);
  const b = args[1];
  const mode = ctx.angleMode;
  switch (name) {
    case 'sin':
      return mode === 'deg' ? sinDeg(a) : sinRad(a);
    case 'cos':
      return mode === 'deg' ? cosDeg(a) : cosRad(a);
    case 'tan':
      return mode === 'deg' ? tanDeg(a, pos) : tanRad(a, pos);
    case 'asin':
      return inverseTrig(Math.asin, name, a, mode, pos);
    case 'acos':
      return inverseTrig(Math.acos, name, a, mode, pos);
    case 'atan':
      return inverseTrig(Math.atan, name, a, mode, pos);
    case 'sinh':
      return Math.sinh(a);
    case 'cosh':
      return Math.cosh(a);
    case 'tanh':
      return Math.tanh(a);
    case 'ln':
      if (a <= 0) fail('domain', 'ln needs a number > 0', pos);
      return Math.log(a);
    case 'log':
      return logarithm(a, pos, b);
    case 'sqrt':
      return squareRoot(a, pos);
    case 'cbrt':
      return Math.cbrt(a);
    case 'root':
      return nthRoot(a, argAt(args, 1, rawName, pos), pos);
    case 'abs':
      return Math.abs(a);
    case 'exp':
      return Math.exp(a);
    case 'nCr':
      return combinations(a, argAt(args, 1, rawName, pos), pos);
    case 'nPr':
      return permutations(a, argAt(args, 1, rawName, pos), pos);
    default:
      return fail('unknown-identifier', `Unknown function "${rawName}"`, pos);
  }
}

function power(base: number, exponent: number, pos: number): number {
  if (base === 0 && exponent < 0)
    fail('division-by-zero', 'Cannot divide by zero (0 to a negative power)', pos);
  if (base < 0 && !Number.isInteger(exponent)) {
    fail(
      'domain',
      'A negative number to a fractional power is not real; use cbrt( ) or root( )',
      pos,
    );
  }
  return base ** exponent;
}

function checked(value: number, pos: number): number {
  if (Number.isNaN(value)) fail('domain', 'Result is undefined', pos);
  if (!Number.isFinite(value)) fail('overflow', 'Result is too large', pos);
  return value;
}

function evaluateNode(node: Node, ctx: EvaluationContext): number {
  switch (node.kind) {
    case 'number':
      return checked(node.value, node.pos);
    case 'ident':
      switch (node.name) {
        case 'pi':
          return Math.PI;
        case 'e':
          return Math.E;
        case 'Ans':
        case 'ans':
          return ctx.ans ?? 0;
        case 'M':
          return ctx.memory ?? 0;
        default: {
          const vars = ctx.variables;
          if (vars && Object.hasOwn(vars, node.name))
            return checked(vars[node.name] ?? NaN, node.pos);
          return fail('unknown-identifier', `Unknown name "${node.name}"`, node.pos);
        }
      }
    case 'negate':
      return -evaluateNode(node.operand, ctx);
    case 'postfix': {
      const v = evaluateNode(node.operand, ctx);
      return node.op === '!' ? factorial(v, node.pos) : v / 100;
    }
    case 'binary': {
      const l = evaluateNode(node.left, ctx);
      const r = evaluateNode(node.right, ctx);
      switch (node.op) {
        case '+':
          return checked(l + r, node.pos);
        case '-':
          return checked(l - r, node.pos);
        case '*':
          return checked(l * r, node.pos);
        case '/':
          if (r === 0) fail('division-by-zero', 'Cannot divide by zero', node.pos);
          return checked(l / r, node.pos);
        case '^':
          return checked(power(l, r, node.pos), node.pos);
      }
      // Unreachable: the switch above is exhaustive. Kept so a new operator cannot fall through silently.
      return fail('syntax', 'Invalid operator');
    }
    case 'call': {
      const arity = FUNCTION_ARITY[node.name];
      if (!arity) return fail('unknown-identifier', `Unknown function "${node.name}"`, node.pos);
      if (!arity.includes(node.args.length)) {
        const expected = arity.join(' or ');
        fail(
          'wrong-arity',
          `${node.name} takes ${expected} value${arity.length === 1 && arity[0] === 1 ? '' : 's'}`,
          node.pos,
        );
      }
      const args = node.args.map((a) => evaluateNode(a, ctx));
      return checked(callFunction(node.name, args, ctx, node.pos), node.pos);
    }
  }
}

/**
 * Parse and evaluate a scientific-calculator expression.
 *
 * Never throws. Returns a typed `CalcError` for malformed input, division by
 * zero, domain errors (sqrt(-1), ln(0), asin(2), tan(90°)) and overflow.
 * Uses only a hand-written tokenizer/parser — no `eval` or dynamic code.
 */
export function evaluateExpression(
  source: string,
  ctx: EvaluationContext,
): Result<number, CalcError> {
  try {
    return evaluateTree(parse(source), ctx);
  } catch (e) {
    if (e instanceof CalcFailure) return err(e.calcError);
    if (e instanceof RangeError)
      return err({ kind: 'syntax', message: 'Expression is too deeply nested' });
    return err({ kind: 'syntax', message: 'Could not evaluate expression' });
  }
}

/**
 * Evaluate an already parsed expression (`parse`), for callers that evaluate one expression many
 * times, such as the function graph. Never throws.
 */
export function evaluateTree(tree: Node, ctx: EvaluationContext): Result<number, CalcError> {
  try {
    const value = evaluateNode(tree, ctx);
    return ok(value === 0 ? 0 : value);
  } catch (e) {
    if (e instanceof CalcFailure) return err(e.calcError);
    if (e instanceof RangeError)
      return err({ kind: 'syntax', message: 'Expression is too deeply nested' });
    return err({ kind: 'syntax', message: 'Could not evaluate expression' });
  }
}
