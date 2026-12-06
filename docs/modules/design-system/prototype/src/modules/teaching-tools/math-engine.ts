/**
 * Expression evaluator for the calculators and the function graph. A tokenizer plus a precedence-climbing
 * parser: no eval, no Function, no dynamic code (the A4-T6 rule). Errors are returned, never thrown to the UI.
 *
 * Supports + − × ÷ ^ % !, parentheses, implicit multiplication (2π, 3(4+1), 2x), unary minus,
 * √ sqrt cbrt abs ln log sin cos tan asin acos atan, π pi e, degrees or radians, and the variable x.
 */
export type AngleMode = 'deg' | 'rad';
export type EvalResult = { ok: true; value: number } | { ok: false; error: string };

type Tok = { t: 'num'; v: number } | { t: 'id'; v: string } | { t: 'op'; v: string } | { t: '('; } | { t: ')' };

const FUNCS = ['sqrt', 'cbrt', 'abs', 'ln', 'log', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan'];

function tokenize(src: string): Tok[] | string {
  const s = src.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/π/g, 'pi').replace(/√/g, 'sqrt').replace(/\s+/g, '');
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    if (/[0-9.]/.test(c)) {
      let j = i; while (j < s.length && /[0-9.]/.test(s[j]!)) j++;
      if (s[j] === 'e' && /[0-9+-]/.test(s[j + 1] ?? '') && !/[a-z]/i.test(s[j + 1] ?? '')) { j++; if (/[+-]/.test(s[j]!)) j++; while (j < s.length && /[0-9]/.test(s[j]!)) j++; }
      const n = Number(s.slice(i, j));
      if (!Number.isFinite(n)) return `"${s.slice(i, j)}" is not a number`;
      out.push({ t: 'num', v: n }); i = j; continue;
    }
    if (/[a-z]/i.test(c)) {
      let j = i; while (j < s.length && /[a-z]/i.test(s[j]!)) j++;
      let word = s.slice(i, j).toLowerCase();
      // Split runs like "2xsin" or "pix" into known identifiers.
      while (word) {
        const fn = [...FUNCS, 'pi', 'e', 'x'].sort((a, b) => b.length - a.length).find((f) => word.startsWith(f));
        if (!fn) return `Unknown name "${word}"`;
        out.push({ t: 'id', v: fn }); word = word.slice(fn.length);
      }
      i = j; continue;
    }
    if ('+-*/^%!'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    if (c === '(') { out.push({ t: '(' }); i++; continue; }
    if (c === ')') { out.push({ t: ')' }); i++; continue; }
    return `Unexpected "${c}"`;
  }
  // Implicit multiplication: 2π, 2(…), )(, x(…), 2x, )x
  const res: Tok[] = [];
  for (let k = 0; k < out.length; k++) {
    const a = res[res.length - 1], b = out[k]!;
    const aEnds = a && (a.t === 'num' || a.t === ')' || (a.t === 'id' && !FUNCS.includes(a.v)) || (a.t === 'op' && a.v === '!'));
    const bStarts = b.t === 'num' || b.t === '(' || b.t === 'id';
    if (aEnds && bStarts) res.push({ t: 'op', v: '*' });
    res.push(b);
  }
  return res;
}

function factorial(n: number): number | string {
  if (n < 0 || !Number.isInteger(n)) return 'Factorial needs a whole number of 0 or more';
  if (n > 170) return 'That factorial is too large';
  let r = 1; for (let i = 2; i <= n; i++) r *= i; return r;
}

export function evaluate(expr: string, opts: { mode?: AngleMode; x?: number } = {}): EvalResult {
  const mode = opts.mode ?? 'rad';
  const tokenized = tokenize(expr);
  if (typeof tokenized === 'string') return { ok: false, error: tokenized };
  if (!tokenized.length) return { ok: false, error: 'Type an expression' };
  const toks: Tok[] = tokenized;
  let p = 0;
  const toRad = (v: number) => (mode === 'deg' ? (v * Math.PI) / 180 : v);
  const fromRad = (v: number) => (mode === 'deg' ? (v * 180) / Math.PI : v);
  const fail = (m: string): never => { throw new CalcError(m); };

  // expr := term (('+'|'-') term)*
  function parseExpr(): number {
    let v = parseTerm();
    while (toks[p]?.t === 'op' && ((toks[p] as { v: string }).v === '+' || (toks[p] as { v: string }).v === '-')) {
      const op = (toks[p++] as { v: string }).v; const r = parseTerm(); v = op === '+' ? v + r : v - r;
    }
    return v;
  }
  // term := unary (('*'|'/'|'%') unary)*
  function parseTerm(): number {
    let v = parseUnary();
    while (toks[p]?.t === 'op' && '*/%'.includes((toks[p] as { v: string }).v)) {
      const op = (toks[p++] as { v: string }).v; const r = parseUnary();
      if (op === '*') v *= r;
      else if (op === '/') { if (r === 0) fail('Division by zero'); v /= r; }
      else v = v * r / 100; // a % b  → a × b%
    }
    return v;
  }
  // unary := '-' unary | power
  function parseUnary(): number {
    if (toks[p]?.t === 'op' && (toks[p] as { v: string }).v === '-') { p++; return -parseUnary(); }
    if (toks[p]?.t === 'op' && (toks[p] as { v: string }).v === '+') { p++; return parseUnary(); }
    return parsePower();
  }
  // power := postfix ('^' unary)?   (right-associative)
  function parsePower(): number {
    const base = parsePostfix();
    if (toks[p]?.t === 'op' && (toks[p] as { v: string }).v === '^') { p++; const e = parseUnary(); const r = Math.pow(base, e); if (Number.isNaN(r)) fail('That power is not a real number'); return r; }
    return base;
  }
  function parsePostfix(): number {
    let v = parsePrimary();
    while (toks[p]?.t === 'op' && ((toks[p] as { v: string }).v === '!' || (toks[p] as { v: string }).v === '%')) {
      const op = (toks[p++] as { v: string }).v;
      if (op === '!') { const f = factorial(v); if (typeof f === 'string') fail(f); v = f as number; }
      else v = v / 100;
    }
    return v;
  }
  function parsePrimary(): number {
    const t = toks[p];
    if (!t) return fail('The expression ends too early');
    if (t.t === 'num') { p++; return t.v; }
    if (t.t === '(') { p++; const v = parseExpr(); if (toks[p]?.t !== ')') fail('A bracket is not closed'); p++; return v; }
    if (t.t === 'id') {
      p++;
      if (t.v === 'pi') return Math.PI;
      if (t.v === 'e') return Math.E;
      if (t.v === 'x') { if (opts.x === undefined) fail('x only works in the graph'); return opts.x!; }
      const arg = parseUnaryArg();
      switch (t.v) {
        case 'sqrt': if (arg < 0) fail('Square root of a negative number'); return Math.sqrt(arg);
        case 'cbrt': return Math.cbrt(arg);
        case 'abs': return Math.abs(arg);
        case 'ln': if (arg <= 0) fail('ln needs a number above 0'); return Math.log(arg);
        case 'log': if (arg <= 0) fail('log needs a number above 0'); return Math.log10(arg);
        case 'sin': return Math.sin(toRad(arg));
        case 'cos': return Math.cos(toRad(arg));
        case 'tan': { const c = Math.cos(toRad(arg)); if (Math.abs(c) < 1e-12) fail('tan is undefined there'); return Math.tan(toRad(arg)); }
        case 'asin': if (arg < -1 || arg > 1) fail('asin needs a value from −1 to 1'); return fromRad(Math.asin(arg));
        case 'acos': if (arg < -1 || arg > 1) fail('acos needs a value from −1 to 1'); return fromRad(Math.acos(arg));
        case 'atan': return fromRad(Math.atan(arg));
      }
    }
    return fail('Something is missing here');
  }
  // Function argument: bracketed expression, or a single unary term (sin30, √9).
  function parseUnaryArg(): number {
    if (toks[p]?.t === '(') { p++; const v = parseExpr(); if (toks[p]?.t !== ')') fail('A bracket is not closed'); p++; return v; }
    return parseUnary();
  }

  try {
    const v = parseExpr();
    if (p < toks.length) return { ok: false, error: 'Check the expression near the end' };
    if (!Number.isFinite(v)) return { ok: false, error: 'The answer is too large' };
    return { ok: true, value: v };
  } catch (e) {
    return { ok: false, error: e instanceof CalcError ? e.message : 'Could not work that out' };
  }
}
class CalcError extends Error {}

/** Shows up to 12 significant digits so 0.1 + 0.2 displays as 0.3. */
export function formatNumber(v: number): string {
  if (Object.is(v, -0)) v = 0;
  const r = Number(v.toPrecision(12));
  if (Math.abs(r) >= 1e12 || (Math.abs(r) < 1e-9 && r !== 0)) return r.toExponential(6).replace(/\.?0+e/, 'e');
  return String(r);
}
