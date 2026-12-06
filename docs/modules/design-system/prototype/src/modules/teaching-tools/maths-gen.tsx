/**
 * Generative maths tools: everything is computed from what the teacher types or chooses, nothing is a stored
 * example. Graph studio, practice questions with answers, prime factor trees, sequences, probability trees,
 * written methods, and handwriting tracing sheets.
 */
import { RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { handStroke, type El } from '../canvas-engine/model';
import type { BoardApi } from '../canvas-engine/plugin';
import { Button, cx, Segmented } from '../ui';
import { L, lookFor, R, T, type Look } from './builders';
import { evaluate, formatNumber } from './math-engine';
import { ElementsPreview } from './preview';

const f = (v: number, dp = 3) => formatNumber(Number(v.toFixed(dp)));
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));
function rng(seed: number) { let s = seed % 2147483647 || 1; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

/* ================= Graph studio ================= */
const KNOWN = new Set(['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sqrt', 'abs', 'log', 'ln', 'exp', 'pi', 'e', 'x']);
/** Splits unknown letter runs into single-letter parameters ("ax" → "a*x") and reports the parameters. */
export function prepare(expr: string): { expr: string; params: string[] } {
  const params = new Set<string>();
  const out = expr.replace(/[a-zA-Z]+/g, (w) => {
    const lw = w.toLowerCase();
    if (KNOWN.has(lw)) return lw;
    // Split into known names and single letters, greedily.
    const parts: string[] = []; let i = 0;
    while (i < lw.length) {
      const k = [...KNOWN].filter((n) => n.length > 1 && lw.startsWith(n, i)).sort((a, b) => b.length - a.length)[0];
      if (k) { parts.push(k); i += k.length; } else { parts.push(lw[i]!); if (lw[i] !== 'x' && lw[i] !== 'e') params.add(lw[i]!); i++; }
    }
    return parts.join('*');
  });
  return { expr: out, params: [...params].sort() };
}
const withParams = (e: string, p: Record<string, number>) => e.replace(/\b([a-df-wyz])\b/g, (m) => (m in p ? `(${p[m]})` : m));
const valueAt = (e: string, x: number) => { const r = evaluate(e, { x, mode: 'rad' }); return r.ok ? r.value : NaN; };
export function keyPoints(e: string, xr: [number, number]): { roots: number[]; turning: [number, number][]; yInt: number | null } {
  const n = 800, dx = (xr[1] - xr[0]) / n; const roots: number[] = []; const turning: [number, number][] = [];
  const bis = (a: number, b: number, g: (x: number) => number) => { let fa = g(a); for (let k = 0; k < 50; k++) { const m = (a + b) / 2, fm = g(m); if (Math.sign(fm) === Math.sign(fa)) { a = m; fa = fm; } else b = m; } return (a + b) / 2; };
  const d = (x: number) => (valueAt(e, x + 1e-5) - valueAt(e, x - 1e-5)) / 2e-5;
  for (let i = 0; i < n; i++) {
    const a = xr[0] + i * dx, b = a + dx; const fa = valueAt(e, a), fb = valueAt(e, b);
    if (Number.isFinite(fa) && Number.isFinite(fb)) {
      if (fa === 0) roots.push(a);
      else if (fa * fb < 0 && Math.abs(fa - fb) < 1e3 * Math.max(1, Math.abs(fa))) roots.push(bis(a, b, (x) => valueAt(e, x)));
      const da = d(a), db = d(b); if (Number.isFinite(da) && Number.isFinite(db) && Math.sign(db) !== 0 && Math.sign(da) !== Math.sign(db)) { const x = Math.abs(da) < 1e-7 ? a : bis(a, b, d); if (!turning.some(([t]) => Math.abs(t - x) < 1e-4)) turning.push([x, valueAt(e, x)]); }
    }
  }
  const y0 = valueAt(e, 0);
  const uniq = (v: number[]) => v.filter((x, k) => v.findIndex((y) => Math.abs(y - x) < 1e-6) === k);
  return { roots: uniq(roots).slice(0, 8), turning: turning.slice(0, 8), yInt: xr[0] <= 0 && xr[1] >= 0 && Number.isFinite(y0) ? y0 : null };
}
export function GraphStudioBody({ api }: { api: BoardApi }) {
  const [exprs, setExprs] = useState<string[]>(['a(x - h)^2 + k', '']);
  const [vals, setVals] = useState<Record<string, number>>({ a: 1, h: 1, k: -2, m: 2, c: 1, b: 1 });
  const [xr, setXr] = useState<[number, number]>([-5, 5]); const [yr, setYr] = useState<[number, number]>([-5, 5]);
  const look = lookFor(api.ink, api.surface);
  const prepared = exprs.map((e) => (e.trim() ? prepare(e) : null));
  const params = [...new Set(prepared.flatMap((p) => p?.params ?? []))];
  const live = prepared.map((p) => (p ? withParams(p.expr, vals) : null));
  const errs = live.map((e) => { if (!e) return null; const r = evaluate(e, { x: 0.731, mode: 'rad' }); return r.ok || /real|zero|undefined|negative|above/.test(r.error) ? null : r.error; });
  const W = 380, H = 280; const sx = (v: number) => ((v - xr[0]) / (xr[1] - xr[0])) * W, sy = (v: number) => H - ((v - yr[0]) / (yr[1] - yr[0])) * H;
  const curves = live.map((e, k) => (e && !errs[k] ? curve(e, xr, yr, sx, sy) : []));
  const kp = live[0] && !errs[0] ? keyPoints(live[0], xr) : null;
  const inter = live[0] && live[1] && !errs[0] && !errs[1] ? keyPoints(`(${live[0]}) - (${live[1]})`, xr).roots.map((x) => [x, valueAt(live[0]!, x)] as [number, number]) : [];
  const col = (k: number) => look.palette[[0, 1, 2][k]!]!;
  const board = (): El[] => {
    const S = 48, bx = (v: number) => (v - xr[0]) * S, by = (v: number) => (yr[1] - v) * S; const els: El[] = [];
    for (let v = Math.ceil(xr[0]); v <= xr[1]; v++) els.push(L(bx(v), by(yr[1]), bx(v), by(yr[0]), '#94a3b8', { strokeWidth: 0.8 }));
    for (let v = Math.ceil(yr[0]); v <= yr[1]; v++) els.push(L(bx(xr[0]), by(v), bx(xr[1]), by(v), '#94a3b8', { strokeWidth: 0.8 }));
    els.push(L(bx(xr[0]), by(0), bx(xr[1]) + 14, by(0), look.ink, { strokeWidth: 2.5, arrow: true }), L(bx(0), by(yr[0]), bx(0), by(yr[1]) - 14, look.ink, { strokeWidth: 2.5, arrow: true }));
    for (let v = Math.ceil(xr[0]); v <= xr[1]; v++) if (v) els.push(T(String(v), bx(v), by(0) + 20, 14, look.ink, { align: 'center' }));
    for (let v = Math.ceil(yr[0]); v <= yr[1]; v++) if (v) els.push(T(String(v), bx(0) - 8, by(v) + 5, 14, look.ink, { align: 'right' }));
    live.forEach((e, k) => {
      if (!e || errs[k]) return;
      let seg: [number, number][] = [];
      const flush = () => { if (seg.length > 1) els.push(handStroke(seg, col(k), 4, 1)); seg = []; };
      for (let i = 0; i <= 300; i++) { const x = xr[0] + ((xr[1] - xr[0]) * i) / 300, y = valueAt(e, x); if (Number.isFinite(y) && y >= yr[0] - 1 && y <= yr[1] + 1) seg.push([bx(x), by(Math.max(yr[0], Math.min(yr[1], y)))]); else flush(); }
      flush();
      els.push(T(`y = ${exprs[k]}${prepared[k]!.params.length ? `  (${prepared[k]!.params.map((p) => `${p} = ${vals[p] ?? 1}`).join(', ')})` : ''}`, bx(xr[1]) + 16, by(yr[1]) + 24 + k * 30, 20, col(k)));
    });
    const dot = (x: number, y: number, label: string) => { if (y < yr[0] || y > yr[1]) return; els.push(R(bx(x) - 5, by(y) - 5, 10, 10, look.ink, { shape: 'circle', fill: look.ink }), T(label, bx(x) + 8, by(y) - 8, 14, look.ink)); };
    kp?.roots.forEach((x) => dot(x, 0, `(${f(x, 2)}, 0)`)); kp?.turning.forEach(([x, y]) => dot(x, y, `(${f(x, 2)}, ${f(y, 2)})`)); inter.forEach(([x, y]) => dot(x, y, `(${f(x, 2)}, ${f(y, 2)})`));
    return els;
  };
  return (
    <div className="grid gap-3 p-3">
      {exprs.map((e, k) => (
        <label key={k} className="flex items-center gap-2 font-mono">
          <span className="w-3 h-3 rounded-full flex-none" style={{ background: col(k) }} aria-hidden="true" /><span>y =</span>
          <input id={`gs-expr-${k}`} aria-label={`Function ${k + 1}`} className="input flex-1 font-mono" value={e} placeholder={k ? 'Optional second function' : ''} onChange={(ev) => setExprs(exprs.map((x, j) => (j === k ? ev.target.value : x)))} aria-invalid={!!errs[k]} />
        </label>
      ))}
      {errs.map((er, k) => er && <span key={k} className="field-error">Function {k + 1}: {er}</span>)}
      <div className="flex flex-wrap gap-1">{['a(x - h)^2 + k', 'mx + c', 'a sin(bx)', 'x^3 - 3x', 'a/x', '2^x', 'sqrt(x)'].map((x) => <button key={x} type="button" className="badge cursor-pointer hover:bg-surface-3 font-mono !text-xs" onClick={() => setExprs([x, exprs[1] ?? ''])}>{x}</button>)}</div>
      {params.length > 0 && (
        <div className="grid gap-1.5" aria-label="Parameters">
          {params.map((p) => (
            <label key={p} className="grid grid-cols-[2rem_1fr_3.5rem] items-center gap-2 text-sm font-mono">
              <span>{p} =</span>
              <input type="range" min={-10} max={10} step={0.1} value={vals[p] ?? 1} aria-label={`Parameter ${p}`} onChange={(e) => setVals({ ...vals, [p]: Number(e.target.value) })} className="accent-[var(--c-primary)]" />
              <span className="tabular text-right">{f(vals[p] ?? 1, 1)}</span>
            </label>
          ))}
        </div>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-md border border-line bg-canvas" role="img" aria-label={`Graph of ${exprs.filter(Boolean).join(' and ')}`}>
        {Array.from({ length: xr[1] - xr[0] + 1 }, (_, i) => xr[0] + i).map((v) => <line key={`v${v}`} x1={sx(v)} x2={sx(v)} y1={0} y2={H} stroke="var(--c-line)" />)}
        {Array.from({ length: yr[1] - yr[0] + 1 }, (_, i) => yr[0] + i).map((v) => <line key={`h${v}`} y1={sy(v)} y2={sy(v)} x1={0} x2={W} stroke="var(--c-line)" />)}
        <line x1={sx(0)} x2={sx(0)} y1={0} y2={H} stroke="var(--c-ink-2)" strokeWidth={1.5} /><line y1={sy(0)} y2={sy(0)} x1={0} x2={W} stroke="var(--c-ink-2)" strokeWidth={1.5} />
        {curves.map((segs, k) => segs.map((pts, i) => <polyline key={`${k}-${i}`} points={pts} fill="none" stroke={col(k)} strokeWidth={3} strokeLinejoin="round" />))}
        {kp?.roots.map((x, i) => <circle key={`r${i}`} cx={sx(x)} cy={sy(0)} r={4.5} fill="var(--c-ink)" />)}
        {kp?.turning.map(([x, y], i) => <circle key={`t${i}`} cx={sx(x)} cy={sy(y)} r={4.5} fill="var(--c-ink)" />)}
        {inter.map(([x, y], i) => <circle key={`i${i}`} cx={sx(x)} cy={sy(y)} r={5} fill="none" stroke="var(--c-ink)" strokeWidth={2} />)}
      </svg>
      <dl className="grid gap-1 text-sm" aria-live="polite">
        {kp && <div><dt className="inline font-semibold">Crosses the x-axis: </dt><dd className="inline tabular">{kp.roots.length ? kp.roots.map((x) => `x = ${f(x)}`).join(', ') : 'not in this window'}</dd></div>}
        {kp && kp.yInt !== null && <div><dt className="inline font-semibold">Crosses the y-axis: </dt><dd className="inline tabular">y = {f(kp.yInt)}</dd></div>}
        {kp && kp.turning.length > 0 && <div><dt className="inline font-semibold">Turning points: </dt><dd className="inline tabular">{kp.turning.map(([x, y]) => `(${f(x)}, ${f(y)})`).join(', ')}</dd></div>}
        {inter.length > 0 && <div><dt className="inline font-semibold">Intersections: </dt><dd className="inline tabular">{inter.map(([x, y]) => `(${f(x)}, ${f(y)})`).join(', ')}</dd></div>}
      </dl>
      <div className="flex flex-wrap gap-2 text-sm items-center">
        <span>x</span><input aria-label="x minimum" type="number" className="input w-16" value={xr[0]} onChange={(e) => setXr([Math.min(Number(e.target.value), xr[1] - 1), xr[1]])} /><span>to</span><input aria-label="x maximum" type="number" className="input w-16" value={xr[1]} onChange={(e) => setXr([xr[0], Math.max(Number(e.target.value), xr[0] + 1)])} />
        <span>y</span><input aria-label="y minimum" type="number" className="input w-16" value={yr[0]} onChange={(e) => setYr([Math.min(Number(e.target.value), yr[1] - 1), yr[1]])} /><span>to</span><input aria-label="y maximum" type="number" className="input w-16" value={yr[1]} onChange={(e) => setYr([yr[0], Math.max(Number(e.target.value), yr[0] + 1)])} />
      </div>
      <Button variant="primary" disabled={!!errs[0] || !live[0]} onClick={() => api.place(board(), 'Graph')}>Put on board as editable ink</Button>
      <p className="text-xs text-ink-3">Any letter other than x becomes a slider. Roots, turning points and intersections are found numerically and are shown to 3 decimal places.</p>
    </div>
  );
}
function curve(e: string, xr: [number, number], yr: [number, number], sx: (v: number) => number, sy: (v: number) => number): string[] {
  const out: string[] = []; let cur: string[] = [];
  for (let i = 0; i <= 300; i++) { const t = xr[0] + ((xr[1] - xr[0]) * i) / 300; const y = valueAt(e, t); if (Number.isFinite(y) && y >= yr[0] - (yr[1] - yr[0]) && y <= yr[1] + (yr[1] - yr[0])) cur.push(`${sx(t).toFixed(1)},${sy(y).toFixed(1)}`); else { if (cur.length > 1) out.push(cur.join(' ')); cur = []; } }
  if (cur.length > 1) out.push(cur.join(' ')); return out;
}

/* ================= Practice questions ================= */
type Level = 'easy' | 'medium' | 'hard';
interface Q { q: string; a: string }
const TOPICS: { id: string; label: string; make: (r: () => number, lv: Level) => Q }[] = [
  { id: 'add', label: 'Addition and subtraction', make: (r, lv) => { const d = lv === 'easy' ? 2 : lv === 'medium' ? 3 : 4; const x = int(r, 10 ** (d - 1), 10 ** d - 1), y = int(r, 10 ** (d - 1), 10 ** d - 1); return r() < 0.5 ? { q: `${x} + ${y}`, a: String(x + y) } : { q: `${Math.max(x, y)} − ${Math.min(x, y)}`, a: String(Math.abs(x - y)) }; } },
  { id: 'times', label: 'Times tables', make: (r, lv) => { const top = lv === 'easy' ? 5 : lv === 'medium' ? 10 : 12; const x = int(r, 2, top), y = int(r, 2, 12); return r() < 0.3 && lv !== 'easy' ? { q: `${x * y} ÷ ${x}`, a: String(y) } : { q: `${x} × ${y}`, a: String(x * y) }; } },
  { id: 'div', label: 'Division with remainders', make: (r, lv) => { const d = int(r, 2, lv === 'easy' ? 5 : 9), n = int(r, lv === 'easy' ? 10 : 50, lv === 'hard' ? 999 : 99); return { q: `${n} ÷ ${d}`, a: `${Math.floor(n / d)} r ${n % d}` }; } },
  { id: 'frac', label: 'Adding fractions', make: (r, lv) => { const b = int(r, 2, lv === 'easy' ? 6 : 10), d = lv === 'easy' ? b : int(r, 2, 10), a = int(r, 1, b - 1), c = int(r, 1, d - 1); const n = a * d + c * b, m = b * d, g = gcd(n, m); return { q: `${a}/${b} + ${c}/${d}`, a: `${n / g}/${m / g}` }; } },
  { id: 'percent', label: 'Percentages of amounts', make: (r, lv) => { const p = pick(r, lv === 'easy' ? [10, 25, 50, 75] : lv === 'medium' ? [5, 15, 20, 30, 40, 60] : [12.5, 17.5, 35, 45, 85]); const n = int(r, 2, 40) * (lv === 'easy' ? 4 : 20); return { q: `${p}% of ${n}`, a: f((p * n) / 100) }; } },
  { id: 'linear', label: 'Solving linear equations', make: (r, lv) => { const x = int(r, -9, 12), a = int(r, 2, lv === 'easy' ? 5 : 9), b = int(r, -15, 20); if (lv === 'hard') { const c = int(r, 1, a - 1) || 1, d = a * x + b - c * x; return { q: `${a}x ${b < 0 ? '−' : '+'} ${Math.abs(b)} = ${c}x ${d < 0 ? '−' : '+'} ${Math.abs(d)}`, a: `x = ${x}` }; } const rhs = a * x + b; return { q: `${a}x ${b < 0 ? '−' : '+'} ${Math.abs(b)} = ${rhs}`, a: `x = ${x}` }; } },
  { id: 'expand', label: 'Expanding brackets', make: (r, lv) => { const a = int(r, 2, 9), b = int(r, -9, 9) || 3; if (lv === 'hard') { const c = int(r, -9, 9) || 2; return { q: `(x ${b < 0 ? '−' : '+'} ${Math.abs(b)})(x ${c < 0 ? '−' : '+'} ${Math.abs(c)})`, a: `x² ${b + c < 0 ? '−' : '+'} ${Math.abs(b + c)}x ${b * c < 0 ? '−' : '+'} ${Math.abs(b * c)}` }; } return { q: `${a}(x ${b < 0 ? '−' : '+'} ${Math.abs(b)})`, a: `${a}x ${a * b < 0 ? '−' : '+'} ${Math.abs(a * b)}` }; } },
  { id: 'round', label: 'Rounding', make: (r, lv) => { const dp = lv === 'easy' ? 0 : lv === 'medium' ? 1 : 2; const v = int(r, 100, 99999) / 1000; return { q: `Round ${v} to ${dp === 0 ? 'the nearest whole number' : `${dp} decimal place${dp > 1 ? 's' : ''}`}`, a: v.toFixed(dp) }; } },
  { id: 'area', label: 'Area of shapes', make: (r, lv) => { const a = int(r, 2, 15), b = int(r, 2, 15); const kind = lv === 'easy' ? 0 : int(r, 0, lv === 'hard' ? 2 : 1); return kind === 0 ? { q: `Area of a rectangle ${a} cm by ${b} cm`, a: `${a * b} cm²` } : kind === 1 ? { q: `Area of a triangle, base ${a} cm, height ${b} cm`, a: `${f((a * b) / 2)} cm²` } : { q: `Area of a circle, radius ${a} cm (to 1 d.p.)`, a: `${(Math.PI * a * a).toFixed(1)} cm²` }; } },
  { id: 'angles', label: 'Angles in a triangle', make: (r) => { const a = int(r, 20, 100), b = int(r, 20, 160 - a); return { q: `A triangle has angles ${a}° and ${b}°. Find the third angle.`, a: `${180 - a - b}°` }; } },
  { id: 'pythag', label: 'Pythagoras', make: (r, lv) => { const t = pick(r, [[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25], [6, 8, 10], [9, 12, 15]]); const k = lv === 'hard' ? int(r, 2, 3) : 1; const [a, b, c] = t.map((v) => v * k) as [number, number, number]; return r() < 0.5 ? { q: `Right triangle with legs ${a} and ${b}. Find the hypotenuse.`, a: String(c) } : { q: `Hypotenuse ${c}, one leg ${a}. Find the other leg.`, a: String(b) }; } },
];
function int(r: () => number, a: number, b: number) { return a + Math.floor(r() * (b - a + 1)); }
function pick<T>(r: () => number, xs: T[]) { return xs[Math.floor(r() * xs.length)]!; }
export function makeQuestions(topic: string, lv: Level, n: number, seed: number): Q[] {
  const t = TOPICS.find((x) => x.id === topic) ?? TOPICS[0]!; const r = rng(seed); const out: Q[] = []; const seen = new Set<string>();
  for (let k = 0; out.length < n && k < n * 20; k++) { const q = t.make(r, lv); if (!seen.has(q.q)) { seen.add(q.q); out.push(q); } }
  return out;
}
export function PracticeBody({ api }: { api: BoardApi }) {
  const [topic, setTopic] = useState('linear'); const [lv, setLv] = useState<Level>('medium'); const [n, setN] = useState(8);
  const [seed, setSeed] = useState(() => Date.now() % 100000); const [show, setShow] = useState(false);
  const qs = useMemo(() => makeQuestions(topic, lv, n, seed), [topic, lv, n, seed]);
  const label = TOPICS.find((t) => t.id === topic)!.label;
  return (
    <div className="grid gap-3 p-3">
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <label className="grid gap-1 text-xs text-ink-3">Topic<select id="practice-topic" className="input text-sm" value={topic} onChange={(e) => setTopic(e.target.value)}>{TOPICS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
        <label className="grid gap-1 text-xs text-ink-3">Questions<select aria-label="Number of questions" className="input text-sm" value={n} onChange={(e) => setN(Number(e.target.value))}>{[4, 6, 8, 10, 12, 16, 20].map((x) => <option key={x}>{x}</option>)}</select></label>
      </div>
      <div className="flex items-center gap-2"><Segmented label="Difficulty" value={lv} onChange={(v) => setLv(v as Level)} options={[{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }]} />
        <Button size="sm" icon={<RefreshCw />} className="ml-auto" onClick={() => setSeed((s) => s + 7919)}>New set</Button></div>
      <ol className="grid gap-1 text-sm list-decimal pl-6" aria-label="Questions">{qs.map((q, i) => <li key={i}><span>{q.q}</span>{show && <span className="text-success font-semibold"> → {q.a}</span>}</li>)}</ol>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="w-4 h-4 accent-[var(--c-primary)]" checked={show} onChange={(e) => setShow(e.target.checked)} />Show answers here</label>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="primary" onClick={() => api.place([T(`${label}\n${qs.map((q, i) => `${i + 1}.  ${q.q}`).join('\n')}`, 0, 32, 28, api.ink, { font: 'print' })], 'Practice questions')}>Questions on board</Button>
        <Button onClick={() => api.addPages([{ title: `Answers: ${label}`, elements: [T(`Answers: ${label}\n${qs.map((q, i) => `${i + 1}.  ${q.a}`).join('\n')}`, 80, 120, 28, api.ink, { font: 'print' })] }], 'Answer page')}>Answers on a new page</Button>
      </div>
      <p className="text-xs text-ink-3">Every set is generated and checked by calculation, so each “New set” is different. The answers go on their own page, to reveal when you are ready.</p>
    </div>
  );
}

/* ================= Prime factors, HCF and LCM ================= */
export function primeFactors(n: number): number[] { const out: number[] = []; let m = n; for (let p = 2; p * p <= m; p++) while (m % p === 0) { out.push(p); m /= p; } if (m > 1) out.push(m); return out; }
const indexForm = (fs: number[]) => [...new Set(fs)].map((p) => { const k = fs.filter((x) => x === p).length; return k > 1 ? `${p}${String(k).split('').map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]).join('')}` : String(p); }).join(' × ');
export function FactorTreeBody({ api }: { api: BoardApi }) {
  const [a, setA] = useState(360), [b, setB] = useState(84);
  const ok = Number.isInteger(a) && a >= 2 && a <= 10_000_000 && Number.isInteger(b) && b >= 0 && b <= 10_000_000;
  const fa = ok ? primeFactors(a) : [], fb = ok && b >= 2 ? primeFactors(b) : [];
  const hcf = b >= 1 ? gcd(a, b) : null, lcm = hcf ? (a / hcf) * b : null;
  const look = lookFor(api.ink, api.surface);
  const tree = (n: number, fs: number[]): El[] => {
    const els: El[] = []; let cur = n, x = 0, y = 0; const dx = 70, dy = 80;
    els.push(T(String(n), x, y, 30, look.ink, { align: 'center', bold: true }));
    for (const p of fs.slice(0, -1)) {
      const next = cur / p;
      els.push(L(x - 10, y + 10, x - dx + 10, y + dy - 28, look.ink, { strokeWidth: 2 }), L(x + 10, y + 10, x + dx - 10, y + dy - 28, look.ink, { strokeWidth: 2 }));
      els.push(R(x - dx - 26, y + dy - 26, 52, 40, look.palette[0]!, { shape: 'circle', fill: look.tint(look.palette[0]!), strokeWidth: 2 }), T(String(p), x - dx, y + dy, 26, look.ink, { align: 'center', bold: true }));
      els.push(T(String(next), x + dx, y + dy, 26, look.ink, { align: 'center' }));
      cur = next; x += dx; y += dy;
    }
    els.push(R(x - 26, y - 26, 52, 40, look.palette[0]!, { shape: 'circle', fill: look.tint(look.palette[0]!), strokeWidth: 2 }));
    els.push(T(`${n} = ${indexForm(fs)}`, 0, y + 80, 26, look.ink, { bold: true }));
    return fs.length === 1 ? [T(`${n} is prime`, 0, 0, 30, look.ink, { bold: true })] : els;
  };
  const preview = ok ? tree(a, fa) : [];
  return (
    <div className="grid gap-3 p-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-xs text-ink-3">Number<input id="ft-a" type="number" className="input text-base" value={a} onChange={(e) => setA(Math.trunc(Number(e.target.value)))} /></label>
        <label className="grid gap-1 text-xs text-ink-3">Second number (for HCF and LCM)<input id="ft-b" type="number" className="input text-base" value={b} onChange={(e) => setB(Math.trunc(Number(e.target.value)))} /></label>
      </div>
      {!ok ? <p className="text-sm text-warning font-semibold">Use whole numbers from 2 to 10,000,000.</p> : (<>
        <ElementsPreview els={preview} surface={api.surface} height={200} label={`Factor tree of ${a}`} />
        <dl className="grid gap-1 text-sm">
          <div><dt className="inline font-semibold">{a} = </dt><dd className="inline" role="status">{fa.length === 1 ? 'prime' : indexForm(fa)}</dd></div>
          {fb.length > 0 && <div><dt className="inline font-semibold">{b} = </dt><dd className="inline">{fb.length === 1 ? 'prime' : indexForm(fb)}</dd></div>}
          {hcf && <div><dt className="inline font-semibold">HCF = </dt><dd className="inline tabular">{hcf}</dd><span className="text-ink-3"> (the primes they share)</span></div>}
          {lcm && <div><dt className="inline font-semibold">LCM = </dt><dd className="inline tabular">{lcm}</dd><span className="text-ink-3"> (every prime, the most times it appears)</span></div>}
        </dl>
        <div className="grid grid-cols-2 gap-2"><Button variant="primary" onClick={() => api.place(preview, 'Factor tree')}>Tree on board</Button>
          <Button disabled={!hcf} onClick={() => api.place([T(`${a} = ${indexForm(fa)}\n${b} = ${indexForm(fb)}\nHCF = ${hcf}    LCM = ${lcm}`, 0, 30, 28, api.ink, { font: 'print' })], 'HCF and LCM')}>HCF and LCM on board</Button></div>
      </>)}
    </div>
  );
}

/* ================= Sequences ================= */
export function analyseSequence(terms: number[]): { kind: string; rule: string; next: number[]; nth: (n: number) => number; diffs: number[][] } | null {
  if (terms.length < 3) return null;
  const d1 = terms.slice(1).map((t, i) => t - terms[i]!), d2 = d1.slice(1).map((t, i) => t - d1[i]!);
  const same = (xs: number[]) => xs.every((x) => Math.abs(x - xs[0]!) < 1e-9);
  const sgn = (v: number) => (v < 0 ? `− ${f(Math.abs(v))}` : `+ ${f(v)}`);
  if (same(d1)) { const d = d1[0]!, c = terms[0]! - d; return { kind: 'Arithmetic (linear)', rule: `${f(d)}n ${c ? sgn(c) : ''}`.trim(), next: [1, 2, 3].map((k) => terms[terms.length - 1]! + d * k), nth: (n) => d * n + c, diffs: [d1] }; }
  if (terms.every((t) => t !== 0)) { const r = terms.slice(1).map((t, i) => t / terms[i]!); if (same(r)) { const q = r[0]!, a = terms[0]!; return { kind: 'Geometric', rule: `${f(a)} × ${f(q)}ⁿ⁻¹`, next: [1, 2, 3].map((k) => terms[terms.length - 1]! * q ** k), nth: (n) => a * q ** (n - 1), diffs: [d1] }; } }
  if (same(d2) && terms.length >= 4) { const a = d2[0]! / 2, b = d1[0]! - 3 * a, c = terms[0]! - a - b; return { kind: 'Quadratic', rule: `${f(a)}n² ${b ? sgn(b) + 'n' : ''} ${c ? sgn(c) : ''}`.replace(/\s+/g, ' ').trim(), next: [1, 2, 3].map((k) => { const n = terms.length + k; return a * n * n + b * n + c; }), nth: (n) => a * n * n + b * n + c, diffs: [d1, d2] }; }
  if (terms.slice(2).every((t, i) => Math.abs(t - terms[i]! - terms[i + 1]!) < 1e-9)) { const nx: number[] = []; let [p, q] = terms.slice(-2) as [number, number]; for (let k = 0; k < 3; k++) { [p, q] = [q, p + q]; nx.push(q); } return { kind: 'Fibonacci-type (add the two before)', rule: 'tₙ = tₙ₋₁ + tₙ₋₂', next: nx, nth: () => NaN, diffs: [d1] }; }
  return null;
}
export function SequenceBody({ api }: { api: BoardApi }) {
  const [src, setSrc] = useState('3, 7, 11, 15, 19');
  const terms = src.split(/[,\s]+/).filter(Boolean).map(Number);
  const bad = terms.some((t) => !Number.isFinite(t));
  const res = bad ? null : analyseSequence(terms);
  const [n, setN] = useState(100);
  const text = res ? `${terms.join(', ')}, …\n${res.kind}\nnth term: ${res.rule}${Number.isFinite(res.nth(n)) ? `\nTerm ${n}: ${f(res.nth(n))}` : ''}` : '';
  return (
    <div className="grid gap-3 p-3">
      <label className="grid gap-1 text-xs text-ink-3">Terms, separated by commas<input id="seq-terms" className="input font-mono text-base" value={src} onChange={(e) => setSrc(e.target.value)} /></label>
      <div className="flex flex-wrap gap-1">{['3, 7, 11, 15, 19', '2, 6, 18, 54', '2, 5, 10, 17, 26', '1, 1, 2, 3, 5', '20, 14, 8, 2'].map((x) => <button key={x} type="button" className="badge cursor-pointer hover:bg-surface-3 font-mono !text-xs" onClick={() => setSrc(x)}>{x}</button>)}</div>
      {!res ? <p className="text-sm text-warning font-semibold" role="status">{bad ? 'Use numbers only.' : terms.length < 3 ? 'Type at least three terms (four for quadratic sequences).' : 'No linear, geometric, quadratic or Fibonacci-type rule fits these terms.'}</p> : (<>
        <div className="overflow-x-auto"><table className="text-sm font-mono"><tbody>
          <tr><th className="text-left pr-3 text-xs text-ink-3 font-sans">Terms</th>{terms.map((t, i) => <td key={i} className="px-2 text-center">{f(t)}</td>)}</tr>
          {res.diffs.map((d, k) => <tr key={k}><th className="text-left pr-3 text-xs text-ink-3 font-sans">{k ? 'Second difference' : 'Difference'}</th>{d.map((t, i) => <td key={i} className="px-2 text-center text-ink-2" style={{ paddingLeft: `${(k + 1) * 14}px` }}>{f(t)}</td>)}</tr>)}
        </tbody></table></div>
        <dl className="grid gap-1 text-sm"><div><dt className="inline font-semibold">Type: </dt><dd className="inline">{res.kind}</dd></div>
          <div><dt className="inline font-semibold">nth term: </dt><dd className="inline font-mono" role="status">{res.rule}</dd></div>
          <div><dt className="inline font-semibold">Next three: </dt><dd className="inline tabular">{res.next.map((x) => f(x)).join(', ')}</dd></div>
          {Number.isFinite(res.nth(n)) && <div className="flex items-center gap-2"><dt className="font-semibold">Term</dt><input aria-label="Term number" type="number" className="input w-20 !min-h-0 h-8" value={n} onChange={(e) => setN(Math.max(1, Math.trunc(Number(e.target.value))))} /><dd className="tabular">= {f(res.nth(n))}</dd></div>}</dl>
        <Button variant="primary" onClick={() => api.place([T(text, 0, 32, 28, api.ink, { font: 'print' })], 'Sequence')}>Put on board</Button>
      </>)}
    </div>
  );
}

/* ================= Probability trees from a bag ================= */
interface Frac { n: number; d: number }
const fr = (n: number, d: number): Frac => { const g = gcd(n, d) || 1; return { n: n / g, d: d / g }; };
const fs = (x: Frac) => (x.n === 0 ? '0' : x.d === 1 ? String(x.n) : `${x.n}/${x.d}`);
export function treeOutcomes(bag: [string, number][], draws: number, replace: boolean): { path: string[]; p: Frac }[] {
  const out: { path: string[]; p: Frac }[] = [];
  const go = (counts: number[], path: string[], p: Frac) => {
    if (path.length === draws) { out.push({ path, p }); return; }
    const total = counts.reduce((a, b) => a + b, 0);
    counts.forEach((c, i) => { if (!c) return; const np = fr(p.n * c, p.d * total); const nc = replace ? counts : counts.map((x, k) => (k === i ? x - 1 : x)); go(nc, [...path, bag[i]![0]], np); });
  };
  go(bag.map(([, c]) => c), [], { n: 1, d: 1 });
  return out;
}
export function ProbabilityTreeBody({ api }: { api: BoardApi }) {
  const [src, setSrc] = useState('red 3, blue 2'); const [draws, setDraws] = useState(2); const [replace, setReplace] = useState(false);
  const bag = src.split(',').map((s) => /^\s*([\p{L} ]+?)\s+(\d+)\s*$/u.exec(s)).filter(Boolean).map((m) => [m![1]!.trim(), Number(m![2])] as [string, number]).filter(([, c]) => c > 0).slice(0, 4);
  const total = bag.reduce((a, [, c]) => a + c, 0);
  const ok = bag.length >= 2 && total >= draws && (draws <= 3);
  const outs = ok ? treeOutcomes(bag, draws, replace) : [];
  const look = lookFor(api.ink, api.surface);
  const board = (): El[] => {
    const els: El[] = []; const colW = 220, H = Math.max(60, 420 / Math.max(1, bag.length ** (draws - 1)));
    const leaves = outs.length; const leafGap = Math.max(34, Math.min(70, 520 / leaves));
    const yOf = (_level: number, idx: number, count: number) => (idx + 0.5) * (leaves * leafGap) / count;
    void H;
    const walk = (level: number, prefix: string[], counts: number[], idx: number, count: number) => {
      if (level === draws) return;
      const tot = counts.reduce((a, b) => a + b, 0); const kids = bag.map((_, i) => i).filter((i) => counts[i]! > 0);
      const x0 = level * colW, y0 = level === 0 ? (leaves * leafGap) / 2 : yOf(level, idx, count);
      kids.forEach((i, k) => {
        const childIdx = idx * kids.length + k; const childCount = count * kids.length;
        const y1 = yOf(level + 1, childIdx, childCount), x1 = (level + 1) * colW;
        els.push(L(x0 + 6, y0, x1 - 70, y1, look.ink, { strokeWidth: 2 }), T(fs(fr(counts[i]!, tot)), (x0 + x1 - 64) / 2, (y0 + y1) / 2 - 8, 18, look.palette[0]!, { align: 'center', bold: true }), T(bag[i]![0], x1 - 64, y1 + 6, 18, look.ink));
        walk(level + 1, [...prefix, bag[i]![0]], replace ? counts : counts.map((c, j) => (j === i ? c - 1 : c)), childIdx, childCount);
      });
    };
    walk(0, [], bag.map(([, c]) => c), 0, 1);
    outs.forEach((o, k) => els.push(T(`${o.path.join(', ')}:  ${fs(o.p)}`, draws * colW + 20, (k + 0.5) * leafGap + 6, 16, look.ink)));
    return els;
  };
  const groups = new Map<string, Frac>(); outs.forEach((o) => { const key = [...o.path].sort().join(' and '); const g = groups.get(key) ?? { n: 0, d: 1 }; groups.set(key, fr(g.n * o.p.d + o.p.n * g.d, g.d * o.p.d)); });
  return (
    <div className="grid gap-3 p-3">
      <label className="grid gap-1 text-xs text-ink-3">What is in the bag (name and how many)<input id="pt-bag" className="input text-base" value={src} onChange={(e) => setSrc(e.target.value)} /></label>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Segmented label="Draws" value={String(draws)} onChange={(v) => setDraws(Number(v))} options={[{ value: '1', label: '1 draw' }, { value: '2', label: '2 draws' }, { value: '3', label: '3 draws' }]} />
        <label className="flex items-center gap-1.5"><input type="checkbox" className="w-4 h-4 accent-[var(--c-primary)]" checked={replace} onChange={(e) => setReplace(e.target.checked)} />With replacement</label>
      </div>
      {!ok ? <p className="text-sm text-warning">Describe at least two kinds, for example “red 3, blue 2”, with enough items for every draw.</p> : (<>
        <ElementsPreview els={board()} surface={api.surface} height={220} label="Probability tree" />
        <ul className="grid gap-0.5 text-sm" aria-label="Combined probabilities">{[...groups].map(([k, p]) => <li key={k} className="flex justify-between"><span>{k}</span><b className="tabular">{fs(p)}</b></li>)}</ul>
        <Button variant="primary" onClick={() => api.place(board(), 'Probability tree')}>Put on board</Button>
        <p className="text-xs text-ink-3">{replace ? 'With replacement, every draw has the same probabilities.' : 'Without replacement, each draw changes what is left in the bag.'} Fractions are exact.</p>
      </>)}
    </div>
  );
}

/* ================= Written methods ================= */
type Method = 'add' | 'sub' | 'mul' | 'div';
export function longDivision(n: number, d: number): { steps: string[]; q: string; r: number } {
  const digits = String(n).split('').map(Number); let rem = 0; let q = ''; const steps: string[] = [];
  digits.forEach((dg, i) => { const cur = rem * 10 + dg; const k = Math.floor(cur / d); q += String(k); steps.push(`Bring down ${dg}: ${cur} ÷ ${d} = ${k}${cur - k * d ? ` remainder ${cur - k * d}` : ''}${i === 0 ? '' : ''}`); rem = cur - k * d; });
  return { steps, q: String(Number(q)), r: rem };
}
function grid(cells: (string | null)[][], look: Look, highlight: number[] = []): El[] {
  const S = 40; const els: El[] = [];
  cells.forEach((row, r) => row.forEach((c, k) => { if (c !== null && c !== '') els.push(T(c, k * S + S / 2, r * S + S * 0.72, 28, highlight.includes(r) ? look.palette[0]! : look.ink, { align: 'center' })); }));
  return els;
}
export function WrittenMethodsBody({ api }: { api: BoardApi }) {
  const [m, setM] = useState<Method>('div'); const [a, setA] = useState(7452), [b, setB] = useState(6);
  const look = lookFor(api.ink, api.surface);
  const valid = Number.isInteger(a) && Number.isInteger(b) && a >= 0 && b >= (m === 'div' ? 1 : 0) && a < 1e9 && b < 1e6 && !(m === 'sub' && b > a);
  const build = (): { els: El[]; steps: string[]; answer: string } => {
    const S = 40;
    if (m === 'div') {
      const { steps, q, r } = longDivision(a, b); const ds = String(a); const off = String(b).length + 1;
      const cells: (string | null)[][] = [[...Array(off).fill(null), ...q.padStart(ds.length, ' ').split('').map((x) => (x === ' ' ? null : x))], [...String(b).split(''), null, ...ds.split('')]];
      const els = grid(cells, look, [0]);
      els.push(L((off - 0.6) * S, S * 1.05, (off + ds.length) * S, S * 1.05, look.ink, { strokeWidth: 3 }), L((off - 0.6) * S, S * 1.05, (off - 0.6) * S, S * 2, look.ink, { strokeWidth: 3 }));
      if (r) els.push(T(`r ${r}`, (off + ds.length) * S + 10, S * 0.72, 26, look.palette[0]!));
      return { els, steps, answer: `${a} ÷ ${b} = ${q}${r ? ` remainder ${r}` : ''}` };
    }
    const A = String(a), B = String(b);
    if (m === 'add' || m === 'sub') {
      const w = Math.max(A.length, B.length) + 1; const res = m === 'add' ? a + b : a - b; const R0 = String(res);
      const pad = (s: string) => Array(w - s.length).fill(null).concat(s.split(''));
      const steps: string[] = []; let carry = 0; const carries: (string | null)[] = Array(w).fill(null);
      for (let i = 0; i < w - 1; i++) {
        const da = Number(A[A.length - 1 - i] ?? 0), db = Number(B[B.length - 1 - i] ?? 0);
        if (m === 'add') { const s = da + db + carry; steps.push(`${da} + ${db}${carry ? ` + ${carry} carried` : ''} = ${s}: write ${s % 10}${s >= 10 ? ', carry 1' : ''}`); carry = s >= 10 ? 1 : 0; if (carry) carries[w - 2 - i] = '1'; }
        else { let x = da - carry; if (x < db) { steps.push(`${da}${carry ? ' (after exchanging)' : ''} is less than ${db}: exchange 1 from the next column, ${x + 10} − ${db} = ${x + 10 - db}`); carry = 1; carries[w - 2 - i] = '−1'; } else { steps.push(`${x} − ${db} = ${x - db}`); carry = 0; } }
      }
      const cells = [carries.map((c) => c), pad(A), [m === 'add' ? '+' : '−', ...pad(B).slice(1)], pad(R0)];
      const els = grid(cells.map((r, k) => (k === 0 ? r.map((c) => (c ? c : null)) : r)), look, [3]).map((e) => (e.type === 'text' && e.y < S ? { ...e, size: 16 } : e));
      els.push(L(0, S * 3.05, w * S, S * 3.05, look.ink, { strokeWidth: 2.5 }), L(0, S * 4.1, w * S, S * 4.1, look.ink, { strokeWidth: 2.5 }));
      return { els, steps, answer: `${a} ${m === 'add' ? '+' : '−'} ${b} = ${res}` };
    }
    // Long multiplication: partial products for each digit of the second number.
    const parts = B.split('').reverse().map((d, i) => Number(d) * a * 10 ** i); const res = a * b; const w = String(res).length + 1;
    const pad = (s: string) => Array(Math.max(0, w - s.length)).fill(null).concat(s.split(''));
    const cells = [pad(A), ['×', ...pad(B).slice(1)], ...parts.map((p) => pad(String(p))), pad(String(res))];
    const els = grid(cells, look, [cells.length - 1]);
    els.push(L(0, S * 2.05, w * S, S * 2.05, look.ink, { strokeWidth: 2.5 }), L(0, S * (2 + parts.length) + 2, w * S, S * (2 + parts.length) + 2, look.ink, { strokeWidth: 2.5 }));
    return { els, steps: parts.map((p, i) => `${a} × ${B[B.length - 1 - i]}${i ? ` × ${10 ** i}` : ''} = ${p}`).concat(parts.length > 1 ? [`Add the rows: ${res}`] : []), answer: `${a} × ${b} = ${res}` };
  };
  const out = valid ? build() : null;
  return (
    <div className="grid gap-3 p-3">
      <Segmented label="Method" value={m} onChange={(v) => setM(v as Method)} options={[{ value: 'add', label: 'Column +' }, { value: 'sub', label: 'Column −' }, { value: 'mul', label: 'Long ×' }, { value: 'div', label: 'Division' }]} />
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-xs text-ink-3">{m === 'div' ? 'Number to divide' : 'First number'}<input id="wm-a" type="number" className="input text-base" value={a} onChange={(e) => setA(Math.trunc(Number(e.target.value)))} /></label>
        <label className="grid gap-1 text-xs text-ink-3">{m === 'div' ? 'Divide by' : 'Second number'}<input id="wm-b" type="number" className="input text-base" value={b} onChange={(e) => setB(Math.trunc(Number(e.target.value)))} /></label>
      </div>
      {!out ? <p className="text-sm text-warning">Use whole numbers{m === 'sub' ? ', with the first at least as large as the second' : ''}{m === 'div' ? ' and a divisor of 1 or more' : ''}.</p> : (<>
        <ElementsPreview els={out.els} surface={api.surface} height={190} label={out.answer} />
        <p className="font-semibold" role="status">{out.answer}</p>
        <ol className="grid gap-0.5 text-sm list-decimal pl-5">{out.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
        <div className="grid grid-cols-2 gap-2"><Button variant="primary" onClick={() => api.place(out.els, 'Written method')}>Layout on board</Button><Button onClick={() => api.place([T(out.steps.join('\n'), 0, 30, 22, api.ink, { font: 'print' })], 'Steps')}>Steps on board</Button></div>
      </>)}
    </div>
  );
}

/* ================= Handwriting tracing sheets ================= */
export function TracingBody({ api }: { api: BoardApi }) {
  const [text, setText] = useState('The quick brown fox');
  const [font, setFont] = useState<'print' | 'cursive'>('cursive'); const [rows, setRows] = useState(4);
  const look = lookFor(api.ink, api.surface);
  const faint = api.surface === 'paper' ? '#b9c0c8' : '#5e706a';
  const els = useMemo(() => {
    const out: El[] = []; const size = 60, gap = 130, W = Math.max(600, text.length * size * 0.62);
    for (let r = 0; r < rows; r++) {
      const y = r * gap;
      out.push(L(0, y, W, y, look.palette[1]!, { strokeWidth: 1.5 }), L(0, y + 26, W, y + 26, look.palette[1]!, { strokeWidth: 1.2, dash: true }), L(0, y + 56, W, y + 56, look.palette[0]!, { strokeWidth: 2.5 }), L(0, y + 82, W, y + 82, look.palette[1]!, { strokeWidth: 1.5 }));
      if (r < rows - 1) out.push(T(text, 8, y + 56, size * 0.95, r === 0 ? look.ink : faint, { font }));
    }
    return out;
  }, [text, font, rows, look.ink, api.surface]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="grid gap-3 p-3">
      <label className="grid gap-1 text-xs text-ink-3">Words to practise<input id="trace-text" className="input text-base" value={text} onChange={(e) => setText(e.target.value.slice(0, 40))} /></label>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="Style" value={font} onChange={(v) => setFont(v as 'print' | 'cursive')} options={[{ value: 'print', label: 'Print' }, { value: 'cursive', label: 'Cursive' }]} />
        <Segmented label="Rows" value={String(rows)} onChange={(v) => setRows(Number(v))} options={['3', '4', '6'].map((v) => ({ value: v, label: `${v} rows` }))} />
      </div>
      <ElementsPreview els={els} surface={api.surface} height={200} label="Tracing sheet preview" />
      <Button variant="primary" disabled={!text.trim()} onClick={() => api.addPages([{ title: `Tracing: ${text}`, elements: els }], 'Tracing sheet')}>Add as a new page</Button>
      <p className={cx('text-xs text-ink-3')}>The first row is the model, the next rows are faint to trace over, and the last row is blank for writing alone. Uses the bundled school fonts.</p>
    </div>
  );
}
