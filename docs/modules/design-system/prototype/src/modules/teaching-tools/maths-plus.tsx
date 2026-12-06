/**
 * More maths tools: step-by-step solver (linear and quadratic), fractions, unit converter, statistics and
 * charts, hundred square and a teaching clock. All maths runs locally through math-engine (no eval).
 */
import { ArrowLeftRight, Minus, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { El } from '../canvas-engine/model';
import type { BoardApi } from '../canvas-engine/plugin';
import { Button, cx, Segmented } from '../ui';
import { buildBarChart, L, lookFor, R, T } from './builders';
import { evaluate, formatNumber } from './math-engine';
import { ElementsPreview } from './preview';

const f = (v: number) => formatNumber(Math.abs(v) < 1e-10 ? 0 : v);
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));
const isInt = (v: number) => Math.abs(v - Math.round(v)) < 1e-9;
/** Exact fraction text when num/den are integers, else a decimal. */
function frac(num: number, den: number): string {
  if (isInt(num) && isInt(den) && den !== 0) { let n = Math.round(num), d = Math.round(den); const g = gcd(n, d) || 1; n /= g; d /= g; if (d < 0) { n = -n; d = -d; } return d === 1 ? String(n) : `${n}/${d}`; }
  return f(num / den);
}
const norm = (s: string) => s.replace(/²/g, '^2').replace(/³/g, '^3').replace(/[−–]/g, '-').replace(/×/g, '*').replace(/÷/g, '/').replace(/\s+/g, ' ').trim();
const pretty = (s: string) => s.replace(/\^2/g, '²').replace(/\^3/g, '³').replace(/\*/g, '×').replace(/-/g, '−');
function lin(m: number, k: number): string {
  const xs = m === 0 ? '' : m === 1 ? 'x' : m === -1 ? '−x' : `${f(m).replace('-', '−')}x`;
  if (!xs) return f(k).replace('-', '−');
  return k === 0 ? xs : `${xs} ${k < 0 ? '−' : '+'} ${f(Math.abs(k))}`;
}
function quad(a: number, b: number, c: number): string {
  const parts: string[] = [];
  const term = (co: number, v: string, first: boolean) => { if (co === 0) return; const abs = Math.abs(co); const s = `${v && abs === 1 ? '' : f(abs)}${v}`; parts.push(first ? (co < 0 ? `−${s}` : s) : `${co < 0 ? '−' : '+'} ${s}`); };
  term(a, 'x²', true); term(b, 'x', !parts.length); term(c, '', !parts.length);
  return parts.join(' ') || '0';
}

export interface SolveResult { ok: boolean; steps: { say: string; math: string }[]; answer: string }
export function solveEquation(input: string): SolveResult {
  const fail = (msg: string): SolveResult => ({ ok: false, steps: [], answer: msg });
  const src = norm(input); if (!src) return fail('Type an equation in x, for example 3x + 5 = 20.');
  const sides = src.split('='); if (sides.length > 2) return fail('Use one equals sign.');
  const [Ls, Rs = '0'] = sides as [string, string?];
  const ev = (s: string, x: number) => { const r = evaluate(s, { x }); return r.ok ? r.value : NaN; };
  const Lf = (x: number) => ev(Ls, x), Rf = (x: number) => ev(Rs!, x);
  const g = [0, 1, 2, 3].map((x) => Lf(x) - Rf(x));
  if (g.some((v) => !Number.isFinite(v))) { const r = evaluate(Ls, { x: 1 }); return fail(r.ok ? 'One side could not be worked out. Check the brackets.' : `Left side: ${r.error}`); }
  const scale = Math.max(1, ...g.map(Math.abs));
  if (Math.abs(g[3]! - 3 * g[2]! + 3 * g[1]! - g[0]!) > 1e-7 * scale) return fail('This solver handles linear and quadratic equations in x (for example 2(x − 3) = 10 or x² − 5x + 6 = 0).');
  const a = (g[2]! - 2 * g[1]! + g[0]!) / 2;
  const steps: SolveResult['steps'] = [{ say: 'Start with the equation', math: `${pretty(Ls)} = ${pretty(Rs!)}` }];
  if (Math.abs(a) < 1e-9) {
    const linear = (fn: (x: number) => number) => Math.abs(fn(2) - 2 * fn(1) + fn(0)) < 1e-9;
    let m: number, k: number;
    if (linear(Lf) && linear(Rf)) {
      const mL = Lf(1) - Lf(0), kL = Lf(0), mR = Rf(1) - Rf(0), kR = Rf(0);
      steps.push({ say: 'Expand and simplify each side', math: `${lin(mL, kL)} = ${lin(mR, kR)}` });
      m = mL - mR; k = kR - kL;
      if (mR !== 0) steps.push({ say: `${mR > 0 ? 'Subtract' : 'Add'} ${lin(Math.abs(mR), 0)} ${mR > 0 ? 'from' : 'to'} both sides`, math: `${lin(m, kL)} = ${f(kR)}` });
      if (kL !== 0) steps.push({ say: `${kL > 0 ? 'Subtract' : 'Add'} ${f(Math.abs(kL))} ${kL > 0 ? 'from' : 'to'} both sides`, math: `${lin(m, 0)} = ${f(k)}` });
    } else {
      m = g[1]! - g[0]!; k = -g[0]!;
      steps.push({ say: 'Bring everything to one side and simplify (the x² terms cancel)', math: `${lin(m, -k)} = 0` });
    }
    if (Math.abs(m) < 1e-12) return { ok: true, steps: [...steps, { say: 'The x terms cancel', math: Math.abs(k) < 1e-9 ? '0 = 0' : `0 = ${f(k)}` }], answer: Math.abs(k) < 1e-9 ? 'Every value of x works (the two sides are always equal).' : 'No solution: the statement is never true.' };
    const x = k / m;
    if (m !== 1) steps.push({ say: `Divide both sides by ${f(m)}`, math: `x = ${f(k)} ÷ ${f(m)}` });
    steps.push({ say: 'So', math: `x = ${frac(k, m)}${isInt(x) || !(isInt(k) && isInt(m)) ? '' : ` ≈ ${f(x)}`}` });
    steps.push({ say: 'Check by substituting', math: `left ${f(Lf(x))}, right ${f(Rf(x))} ✓` });
    return { ok: true, steps, answer: `x = ${frac(k, m)}` };
  }
  const b = g[1]! - g[0]! - a, c = g[0]!;
  steps.push({ say: 'Rearrange to ax² + bx + c = 0', math: `${quad(a, b, c)} = 0` });
  steps.push({ say: 'Identify the coefficients', math: `a = ${f(a)},  b = ${f(b)},  c = ${f(c)}` });
  const D = b * b - 4 * a * c;
  steps.push({ say: 'Discriminant', math: `b² − 4ac = (${f(b)})² − 4 × ${f(a)} × ${f(c)} = ${f(D)}` });
  if (D < -1e-12) return { ok: true, steps: [...steps, { say: 'The discriminant is negative', math: 'no real solutions' }], answer: 'No real solutions (the graph does not cross the x-axis).' };
  if (Math.abs(D) < 1e-12) { steps.push({ say: 'One repeated root', math: `x = −b ÷ 2a = ${frac(-b, 2 * a)}` }); return { ok: true, steps, answer: `x = ${frac(-b, 2 * a)} (repeated)` }; }
  const sq = Math.sqrt(D), r1 = (-b + sq) / (2 * a), r2 = (-b - sq) / (2 * a);
  steps.push({ say: 'Quadratic formula', math: `x = (−b ± √(b² − 4ac)) ÷ 2a = (${f(-b)} ± √${f(D)}) ÷ ${f(2 * a)}` });
  const exact = isInt(sq) && isInt(a) && isInt(b);
  const s1 = exact ? frac(-b + sq, 2 * a) : f(Number(r1.toFixed(4))), s2 = exact ? frac(-b - sq, 2 * a) : f(Number(r2.toFixed(4)));
  const rel = exact ? '=' : '≈';
  if (exact) { const fx = (r: string) => (r.startsWith('-') ? `(x + ${r.slice(1)})` : `(x − ${r})`); steps.push({ say: 'Factorised', math: `${a === 1 ? '' : f(a)}${fx(s1)}${fx(s2)} = 0` }); }
  steps.push({ say: exact ? 'So' : 'So (to 4 decimal places)', math: `x ${rel} ${s1}  or  x ${rel} ${s2}` });
  return { ok: true, steps, answer: `x ${rel} ${s1} or x ${rel} ${s2}` };
}

export function SolverBody({ api }: { api: BoardApi }) {
  const [eq, setEq] = useState('3(x − 2) + 4 = 2x + 7');
  const res = useMemo(() => solveEquation(eq), [eq]);
  return (
    <div className="grid gap-3 p-3">
      <label className="grid gap-1 text-xs text-ink-3">Equation in x
        <input id="solver-eq" className="input font-mono text-base" value={eq} onChange={(e) => setEq(e.target.value)} spellCheck={false} /></label>
      <div className="flex flex-wrap gap-1">{['x²', '(', ')', '=', '−', '×', '÷'].map((s) => <button key={s} type="button" className="btn btn-ghost btn-sm font-mono" onMouseDown={(e) => e.preventDefault()} onClick={() => { document.getElementById('solver-eq')?.focus(); document.execCommand('insertText', false, s); }}>{s}</button>)}</div>
      {res.ok ? (
        <ol className="grid gap-2" aria-label="Working">
          {res.steps.map((s, i) => <li key={i} className="grid gap-0.5 border-l-2 border-primary pl-3"><span className="text-xs text-ink-3">{i + 1}. {s.say}</span><span className="font-mono text-sm">{s.math}</span></li>)}
        </ol>
      ) : null}
      <p className={cx('text-sm font-semibold', !res.ok && 'text-warning')} role="status">{res.answer}</p>
      {res.ok && <Button variant="primary" onClick={() => api.place([T(res.steps.map((s) => s.math).join('\n'), 0, 40, 32, api.ink, { font: 'print' })], 'Worked solution')}>Put working on board</Button>}
      <p className="text-xs text-ink-3">Solves linear and quadratic equations in x, with each step shown. Other equation types need a full algebra system, which is not included.</p>
    </div>
  );
}

/* ---------------- Fractions ---------------- */
type FOp = '+' | '−' | '×' | '÷' | 'compare';
export function FractionsBody({ api }: { api: BoardApi }) {
  const [a, setA] = useState({ n: 3, d: 4 }), [b, setB] = useState({ n: 2, d: 3 });
  const [op, setOp] = useState<FOp>('+');
  const look = lookFor(api.ink, api.surface);
  const work = useMemo(() => {
    const { n: an, d: ad } = a, { n: bn, d: bd } = b;
    if (!ad || !bd) return { steps: ['The bottom number cannot be 0.'], result: null as null | { n: number; d: number } };
    const steps: string[] = []; let n = 0, d = 1;
    if (op === '+' || op === '−') {
      const l = (ad * bd) / gcd(ad, bd); const ma = l / ad, mb = l / bd;
      steps.push(`Common denominator: ${l}`, `${an}/${ad} = ${an * ma}/${l},  ${bn}/${bd} = ${bn * mb}/${l}`);
      n = op === '+' ? an * ma + bn * mb : an * ma - bn * mb; d = l;
      steps.push(`${an * ma}/${l} ${op} ${bn * mb}/${l} = ${n}/${l}`);
    } else if (op === '×') { n = an * bn; d = ad * bd; steps.push(`Multiply tops and bottoms: (${an}×${bn})/(${ad}×${bd}) = ${n}/${d}`); }
    else if (op === '÷') { if (!bn) return { steps: ['Cannot divide by zero.'], result: null }; n = an * bd; d = ad * bn; steps.push(`Flip the second and multiply: ${an}/${ad} × ${bd}/${bn} = ${n}/${d}`); }
    else { const l = an * bd, r = bn * ad; steps.push(`Cross-multiply: ${an} × ${bd} = ${l} and ${bn} × ${ad} = ${r}`, l === r ? `${an}/${ad} = ${bn}/${bd}` : `${an}/${ad} ${l > r ? '>' : '<'} ${bn}/${bd}`); return { steps, result: null }; }
    const g = gcd(n, d) || 1; if (d < 0) { n = -n; d = -d; }
    if (g > 1) steps.push(`Simplify by ${g}: ${n / g}/${d / g}`);
    n /= g; d /= g;
    if (Math.abs(n) > d && d !== 1) steps.push(`As a mixed number: ${Math.trunc(n / d)} ${Math.abs(n % d)}/${d}`);
    steps.push(`As a decimal: ${f(n / d)}`);
    return { steps, result: { n, d } };
  }, [a, b, op]);
  const bar = (n: number, d: number, y: number, color: string, label: string): El[] => {
    const W = 480, els: El[] = []; const whole = Math.max(1, Math.ceil(Math.abs(n) / d));
    for (let w = 0; w < Math.min(whole, 3); w++) for (let k = 0; k < d && d <= 24; k++) { const filled = w * d + k < Math.abs(n); const x = w * (W + 16) + (k * W) / d; els.push(R(x, y, W / d, 44, color, { fill: filled ? look.tint(color) : undefined, strokeWidth: 2 })); }
    els.push(T(label, -20, y + 32, 28, look.ink, { align: 'right', bold: true }));
    return els;
  };
  const preview = [...bar(a.n, a.d, 0, look.palette[0]!, `${a.n}/${a.d}`), ...bar(b.n, b.d, 70, look.palette[1]!, `${b.n}/${b.d}`), ...(work.result ? bar(work.result.n, work.result.d, 160, look.palette[2]!, `${work.result.n}/${work.result.d}`) : [])];
  const Frac = ({ v, set, name }: { v: { n: number; d: number }; set: (v: { n: number; d: number }) => void; name: string }) => (
    <span className="inline-grid gap-1 justify-items-center">
      <input type="number" aria-label={`${name} numerator`} className="input w-16 text-center !min-h-0 h-9" value={v.n} onChange={(e) => set({ ...v, n: Math.trunc(Number(e.target.value)) })} />
      <span className="w-14 h-0.5 bg-ink" aria-hidden="true" />
      <input type="number" aria-label={`${name} denominator`} className="input w-16 text-center !min-h-0 h-9" value={v.d} onChange={(e) => set({ ...v, d: Math.trunc(Number(e.target.value)) })} />
    </span>
  );
  return (
    <div className="grid gap-3 p-3">
      <div className="flex items-center justify-center gap-3">
        <Frac v={a} set={setA} name="First fraction" />
        <select aria-label="Operation" className="input w-24" value={op} onChange={(e) => setOp(e.target.value as FOp)}>{(['+', '−', '×', '÷', 'compare'] as FOp[]).map((o) => <option key={o} value={o}>{o === 'compare' ? 'compare' : o}</option>)}</select>
        <Frac v={b} set={setB} name="Second fraction" />
      </div>
      <ElementsPreview els={preview} surface={api.surface} height={160} label="Fraction bars" />
      <ol className="grid gap-1 text-sm font-mono" aria-label="Working">{work.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
      <Button variant="primary" onClick={() => api.place([...preview, T(work.steps.join('\n'), 0, 280, 24, look.ink, { font: 'print' })], 'Fractions')}>Put on board</Button>
    </div>
  );
}

/* ---------------- Unit converter ---------------- */
const UNITS: Record<string, { label: string; units: [string, number][] }> = {
  length: { label: 'Length', units: [['mm', 0.001], ['cm', 0.01], ['m', 1], ['km', 1000], ['in', 0.0254], ['ft', 0.3048], ['yd', 0.9144], ['mile', 1609.344]] },
  mass: { label: 'Mass', units: [['mg', 1e-6], ['g', 0.001], ['kg', 1], ['tonne', 1000], ['oz', 0.028349523125], ['lb', 0.45359237]] },
  volume: { label: 'Volume', units: [['ml', 0.001], ['cl', 0.01], ['l', 1], ['cm³', 0.001], ['m³', 1000], ['gallon (UK)', 4.54609], ['pint (UK)', 0.56826125]] },
  area: { label: 'Area', units: [['mm²', 1e-6], ['cm²', 1e-4], ['m²', 1], ['hectare', 1e4], ['km²', 1e6], ['acre', 4046.8564224]] },
  time: { label: 'Time', units: [['s', 1], ['min', 60], ['h', 3600], ['day', 86400], ['week', 604800]] },
  speed: { label: 'Speed', units: [['m/s', 1], ['km/h', 1 / 3.6], ['mph', 0.44704], ['knot', 0.514444]] },
  temperature: { label: 'Temperature', units: [['°C', 0], ['°F', 0], ['K', 0]] },
};
const toC = (v: number, u: string) => (u === '°F' ? ((v - 32) * 5) / 9 : u === 'K' ? v - 273.15 : v);
const fromC = (c: number, u: string) => (u === '°F' ? (c * 9) / 5 + 32 : u === 'K' ? c + 273.15 : c);
export function UnitsBody({ api }: { api: BoardApi }) {
  const [kind, setKind] = useState('length');
  const [from, setFrom] = useState('km'), [to, setTo] = useState('m'), [v, setV] = useState(5);
  const units = UNITS[kind]!.units;
  const out = kind === 'temperature' ? fromC(toC(v, from), to) : (v * (units.find((u) => u[0] === from)?.[1] ?? 1)) / (units.find((u) => u[0] === to)?.[1] ?? 1);
  const pick = (k: string) => { setKind(k); setFrom(UNITS[k]!.units[0]![0]); setTo(UNITS[k]!.units[1]![0]); };
  const line = `${f(v)} ${from} = ${f(Number(out.toPrecision(10)))} ${to}`;
  return (
    <div className="grid gap-3 p-3">
      <div className="flex flex-wrap gap-1">{Object.entries(UNITS).map(([k, u]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => pick(k)} className={cx('btn btn-sm', kind === k ? 'bg-primary-soft text-primary' : 'btn-ghost')}>{u.label}</button>)}</div>
      <div className="grid grid-cols-[1fr_auto_1fr] gap-2 items-end">
        <label className="grid gap-1 text-xs text-ink-3">Value<input id="unit-v" type="number" className="input" value={v} onChange={(e) => setV(Number(e.target.value))} /></label><span />
        <span />
        <select aria-label="From unit" className="input" value={from} onChange={(e) => setFrom(e.target.value)}>{units.map(([u]) => <option key={u}>{u}</option>)}</select>
        <button type="button" className="icon-btn" aria-label="Swap units" onClick={() => { setFrom(to); setTo(from); }}><ArrowLeftRight /></button>
        <select aria-label="To unit" className="input" value={to} onChange={(e) => setTo(e.target.value)}>{units.map(([u]) => <option key={u}>{u}</option>)}</select>
      </div>
      <p className="text-2xl font-semibold tabular text-center" role="status">{line}</p>
      <Button variant="primary" onClick={() => api.place([T(line, 0, 40, 40, api.ink)], 'Conversion')}>Put on board</Button>
    </div>
  );
}

/* ---------------- Statistics and charts ---------------- */
export function StatsBody({ api }: { api: BoardApi }) {
  const [src, setSrc] = useState('Walk 12\nBus 8\nCar 5\nCycle 3');
  const data = useMemo(() => {
    const rows = src.split(/\r?\n|,/).map((l) => l.trim()).filter(Boolean);
    const labelled = rows.map((r) => /^(.*?)[\s:=]+(-?\d+(?:\.\d+)?)$/.exec(r)).filter(Boolean) as RegExpExecArray[];
    if (labelled.length === rows.length && rows.length && labelled.every((m) => m[1]!.trim())) return { labels: labelled.map((m) => m[1]!.trim()), values: labelled.map((m) => Number(m[2])) };
    const nums = rows.map(Number).filter((n) => Number.isFinite(n));
    const freq = new Map<number, number>(); nums.forEach((n) => freq.set(n, (freq.get(n) ?? 0) + 1));
    const keys = [...freq.keys()].sort((x, y) => x - y);
    return { labels: keys.map(String), values: keys.map((k) => freq.get(k)!), raw: nums };
  }, [src]);
  const vals = 'raw' in data && data.raw ? data.raw : data.values;
  const sorted = [...vals].sort((x, y) => x - y);
  const n = vals.length, sum = vals.reduce((s, v) => s + v, 0);
  const median = n ? (n % 2 ? sorted[(n - 1) / 2]! : (sorted[n / 2 - 1]! + sorted[n / 2]!) / 2) : 0;
  const counts = new Map<number, number>(); vals.forEach((v) => counts.set(v, (counts.get(v) ?? 0) + 1));
  const top = Math.max(0, ...counts.values()); const modes = top > 1 ? [...counts].filter(([, c]) => c === top).map(([v]) => v) : [];
  const stats = n ? [['Count', String(n)], ['Total', f(sum)], ['Mean', f(sum / n)], ['Median', f(median)], ['Mode', modes.length ? modes.map(f).join(', ') : 'none'], ['Range', f(sorted[n - 1]! - sorted[0]!)]] : [];
  const look = lookFor(api.ink, api.surface);
  const chart = buildBarChart(data.labels, data.values, look, 'raw' in data ? 'Frequency' : '');
  return (
    <div className="grid gap-3 p-3">
      <label className="grid gap-1 text-xs text-ink-3">Data: “label value” on each line, or a list of numbers
        <textarea id="stats-data" className="input font-mono text-sm min-h-[90px]" value={src} onChange={(e) => setSrc(e.target.value)} /></label>
      <ElementsPreview els={chart} surface={api.surface} height={170} label="Bar chart preview" />
      <dl className="grid grid-cols-3 gap-2 text-sm">{stats.map(([k, v]) => <div key={k} className="rounded-md bg-surface-2 p-2"><dt className="text-xs text-ink-3">{k}</dt><dd className="font-semibold tabular">{v}</dd></div>)}</dl>
      {'raw' in data && <p className="text-xs text-ink-3">Statistics use the numbers you typed; the chart shows how often each appears.</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="primary" disabled={!chart.length} onClick={() => api.place(chart, 'Bar chart')}>Chart on board</Button>
        <Button disabled={!n} onClick={() => api.place([T(stats.map(([k, v]) => `${k}: ${v}`).join('\n'), 0, 32, 28, api.ink)], 'Statistics')}>Summary on board</Button>
      </div>
    </div>
  );
}

/* ---------------- Hundred square ---------------- */
const isPrime = (n: number) => { if (n < 2) return false; for (let i = 2; i * i <= n; i++) if (n % i === 0) return false; return true; };
export function HundredBody({ api }: { api: BoardApi }) {
  const [mode, setMode] = useState<'multiples' | 'primes' | 'squares' | 'own'>('multiples');
  const [m, setM] = useState(3);
  const [own, setOwn] = useState<number[]>([]);
  const hit = (k: number) => (mode === 'multiples' ? k % m === 0 : mode === 'primes' ? isPrime(k) : mode === 'squares' ? isInt(Math.sqrt(k)) : own.includes(k));
  const look = lookFor(api.ink, api.surface);
  const board = (): El[] => {
    const s = 56, els: El[] = [];
    for (let k = 1; k <= 100; k++) { const x = ((k - 1) % 10) * s, y = Math.floor((k - 1) / 10) * s; if (hit(k)) els.push(R(x, y, s, s, look.palette[0]!, { fill: look.tint(look.palette[0]!), strokeWidth: 0.01 })); els.push(T(String(k), x + s / 2, y + s / 2 + 8, 22, look.ink, { align: 'center', bold: hit(k) })); }
    els.push(R(0, 0, s * 10, s * 10, look.ink, { strokeWidth: 3 }));
    for (let i = 1; i < 10; i++) els.push(L(i * s, 0, i * s, s * 10, look.ink, { strokeWidth: 1 }), L(0, i * s, s * 10, i * s, look.ink, { strokeWidth: 1 }));
    return els;
  };
  return (
    <div className="grid gap-3 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="Highlight" value={mode} onChange={(v) => setMode(v as typeof mode)} options={[{ value: 'multiples', label: 'Multiples' }, { value: 'primes', label: 'Primes' }, { value: 'squares', label: 'Squares' }, { value: 'own', label: 'Tap' }]} />
        {mode === 'multiples' && <span className="flex items-center gap-1 text-sm">of <button type="button" className="icon-btn" aria-label="Smaller" onClick={() => setM(Math.max(2, m - 1))}><Minus /></button><b className="tabular w-6 text-center">{m}</b><button type="button" className="icon-btn" aria-label="Larger" onClick={() => setM(Math.min(12, m + 1))}><Plus /></button></span>}
      </div>
      <div className="grid grid-cols-10 gap-0.5" role="grid" aria-label="Hundred square">
        {Array.from({ length: 100 }, (_, i) => i + 1).map((k) => (
          <button key={k} type="button" role="gridcell" aria-pressed={hit(k)} onClick={() => { setMode('own'); setOwn((o) => (o.includes(k) ? o.filter((x) => x !== k) : [...o, k])); }}
            className={cx('aspect-square text-xs tabular rounded-sm', hit(k) ? 'bg-primary text-primary-on font-bold' : 'bg-surface-2 hover:bg-surface-3')}>{k}</button>
        ))}
      </div>
      <p className="text-xs text-ink-3" role="status">{Array.from({ length: 100 }, (_, i) => i + 1).filter(hit).length} highlighted</p>
      <Button variant="primary" onClick={() => api.place(board(), 'Hundred square')}>Put on board</Button>
    </div>
  );
}

/* ---------------- Teaching clock ---------------- */
const WORDS = ['twelve', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'];
export function timeInWords(h: number, m: number): string {
  const hr = (x: number) => WORDS[((x % 12) + 12) % 12]!;
  if (m === 0) return `${hr(h)} o’clock`;
  if (m === 15) return `quarter past ${hr(h)}`;
  if (m === 30) return `half past ${hr(h)}`;
  if (m === 45) return `quarter to ${hr(h + 1)}`;
  return m < 30 ? `${m} minute${m === 1 ? '' : 's'} past ${hr(h)}` : `${60 - m} minute${60 - m === 1 ? '' : 's'} to ${hr(h + 1)}`;
}
export function ClockBody({ api }: { api: BoardApi }) {
  const [t, setT] = useState(3 * 60 + 15);
  const h = Math.floor(t / 60) % 24, m = t % 60;
  const look = lookFor(api.ink, api.surface);
  const clockEls = (): El[] => {
    const r = 160, els: El[] = [R(-r, -r, r * 2, r * 2, look.ink, { shape: 'circle', strokeWidth: 5 })];
    for (let k = 0; k < 60; k++) { const a = (k / 60) * Math.PI * 2, o = k % 5 === 0 ? r - 22 : r - 10; els.push(L(Math.sin(a) * o, -Math.cos(a) * o, Math.sin(a) * (r - 4), -Math.cos(a) * (r - 4), look.ink, { strokeWidth: k % 5 === 0 ? 4 : 1.5 })); }
    for (let k = 1; k <= 12; k++) { const a = (k / 12) * Math.PI * 2; els.push(T(String(k), Math.sin(a) * (r - 46), -Math.cos(a) * (r - 46) + 10, 28, look.ink, { align: 'center', bold: true })); }
    const ha = (((h % 12) + m / 60) / 12) * Math.PI * 2, ma = (m / 60) * Math.PI * 2;
    els.push(L(0, 0, Math.sin(ha) * r * 0.5, -Math.cos(ha) * r * 0.5, look.palette[1]!, { strokeWidth: 9 }), L(0, 0, Math.sin(ma) * r * 0.78, -Math.cos(ma) * r * 0.78, look.palette[0]!, { strokeWidth: 6 }));
    els.push(R(-8, -8, 16, 16, look.ink, { shape: 'circle', fill: look.ink }));
    return els;
  };
  const digital = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  return (
    <div className="grid gap-3 p-3">
      <ElementsPreview els={clockEls()} surface={api.surface} height={220} label={`Clock showing ${digital}`} />
      <p className="text-center"><span className="text-2xl font-semibold tabular">{digital}</span><span className="block text-sm text-ink-2" role="status">{timeInWords(h, m)}</span></p>
      <div className="grid grid-cols-4 gap-1.5">
        {[[-60, '− 1 h'], [-5, '− 5 min'], [5, '+ 5 min'], [60, '+ 1 h']].map(([d, l]) => <Button key={l} size="sm" onClick={() => setT((x) => (x + (d as number) + 1440) % 1440)}>{l}</Button>)}
      </div>
      <label className="flex items-center gap-2 text-sm">Set time<input type="time" className="input" value={digital} onChange={(e) => { const [hh, mm] = e.target.value.split(':').map(Number); if (Number.isFinite(hh) && Number.isFinite(mm)) setT(hh! * 60 + mm!); }} /></label>
      <Button variant="primary" onClick={() => api.place(clockEls(), 'Clock')}>Put on board</Button>
    </div>
  );
}
