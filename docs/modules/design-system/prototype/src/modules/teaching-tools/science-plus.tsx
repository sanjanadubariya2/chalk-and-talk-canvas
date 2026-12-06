/**
 * More science tools: molar mass from a formula, lab equipment and circuit symbols, and two simulations
 * built in-house (pendulum, projectile). Physics is computed live; nothing is a canned animation.
 */
import { Pause, Play, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { handStroke, type El } from '../canvas-engine/model';
import type { BoardApi } from '../canvas-engine/plugin';
import { Button, cx, Segmented } from '../ui';
import { L, lookFor, R, T } from './builders';
import { formatNumber } from './math-engine';
import { ELEMENTS } from './science2d';

const f = (v: number, dp = 3) => formatNumber(Number(v.toFixed(dp)));

/* ---------------- Molar mass ---------------- */
export function parseFormula(src: string): { counts: Map<string, number>; error?: string } {
  const s = src.replace(/\s+/g, '').replace(/[·•.*]/g, '·');
  const mass = new Map(ELEMENTS.map((e) => [e.sym, e]));
  const total = new Map<string, number>();
  const parts = s.split('·');
  for (const part of parts) {
    const lead = /^(\d+)(.*)$/.exec(part); const mult = lead ? Number(lead[1]) : 1; const body = lead ? lead[2]! : part;
    let i = 0;
    const group = (): Map<string, number> | string => {
      const out = new Map<string, number>();
      while (i < body.length) {
        const ch = body[i]!;
        if (ch === '(' || ch === '[') { i++; const inner = group(); if (typeof inner === 'string') return inner; if (body[i] !== ')' && body[i] !== ']') return 'A bracket is not closed.'; i++; const n = num(); inner.forEach((v, k) => out.set(k, (out.get(k) ?? 0) + v * n)); continue; }
        if (ch === ')' || ch === ']') return out;
        const m = /^[A-Z][a-z]?/.exec(body.slice(i)); if (!m) return `Unexpected “${ch}”. Element symbols start with a capital letter.`;
        if (!mass.has(m[0])) return `“${m[0]}” is not an element symbol.`;
        i += m[0].length; const n = num(); out.set(m[0], (out.get(m[0]) ?? 0) + n);
      }
      return out;
    };
    const num = () => { const m = /^\d+/.exec(body.slice(i)); if (!m) return 1; i += m[0].length; return Number(m[0]); };
    const g = group(); if (typeof g === 'string') return { counts: total, error: g };
    if (i < body.length) return { counts: total, error: 'A closing bracket has no opening bracket.' };
    g.forEach((v, k) => total.set(k, (total.get(k) ?? 0) + v * mult));
  }
  if (!total.size) return { counts: total, error: 'Type a formula such as H2SO4 or CuSO4·5H2O.' };
  return { counts: total };
}
const atomicMass = (sym: string) => Number((ELEMENTS.find((e) => e.sym === sym)?.mass ?? '0').replace(/[[\]]/g, ''));
export function MolarMassBody({ api }: { api: BoardApi }) {
  const [src, setSrc] = useState('CuSO4·5H2O');
  const { counts, error } = useMemo(() => parseFormula(src), [src]);
  const rows = [...counts].map(([sym, n]) => ({ sym, n, m: atomicMass(sym), name: ELEMENTS.find((e) => e.sym === sym)!.name }));
  const total = rows.reduce((s, r) => s + r.n * r.m, 0);
  const text = `M(${src}) = ${rows.map((r) => `${r.n} × ${f(r.m)}`).join(' + ')}\n= ${f(total, 2)} g/mol`;
  return (
    <div className="grid gap-3 p-3">
      <label className="grid gap-1 text-xs text-ink-3">Chemical formula<input id="molar-formula" className="input font-mono text-lg" value={src} onChange={(e) => setSrc(e.target.value)} spellCheck={false} /></label>
      <div className="flex flex-wrap gap-1">{['H2O', 'CO2', 'NaCl', 'H2SO4', 'C6H12O6', 'Ca(OH)2', 'CuSO4·5H2O'].map((x) => <button key={x} type="button" className="btn btn-ghost btn-sm font-mono" onClick={() => setSrc(x)}>{x}</button>)}</div>
      {error ? <p className="text-sm text-warning font-semibold" role="status">{error}</p> : (<>
        <table className="text-sm w-full">
          <thead><tr className="text-left text-xs text-ink-3"><th className="font-semibold py-1">Element</th><th className="font-semibold">Atoms</th><th className="font-semibold">Mass</th><th className="font-semibold text-right">Share</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.sym} className="border-t border-line"><td className="py-1"><b>{r.sym}</b> <span className="text-ink-3">{r.name}</span></td><td className="tabular">{r.n}</td><td className="tabular">{f(r.n * r.m, 2)}</td><td className="tabular text-right">{f((100 * r.n * r.m) / total, 1)}%</td></tr>)}</tbody>
        </table>
        <p className="text-xl font-semibold tabular" role="status">{f(total, 2)} g/mol</p>
        <Button variant="primary" onClick={() => api.place([T(text, 0, 32, 28, api.ink, { font: 'print' })], 'Molar mass')}>Put working on board</Button>
        <p className="text-xs text-ink-3">Standard atomic weights (IUPAC, abridged). Values in brackets are mass numbers of the most stable isotope.</p>
      </>)}
    </div>
  );
}

/* ---------------- Lab equipment and circuit symbols ---------------- */
interface Sym { id: string; label: string; w: number; h: number; d: string; extra?: string }
const LAB: Sym[] = [
  { id: 'beaker', label: 'Beaker', w: 100, h: 120, d: 'M22 14 L22 104 Q22 112 30 112 L70 112 Q78 112 78 104 L78 14 M16 14 L24 14 M78 14 L86 10 M30 40 L40 40 M30 60 L46 60 M30 80 L40 80' },
  { id: 'flask', label: 'Conical flask', w: 100, h: 120, d: 'M40 8 L40 44 L14 104 Q11 112 20 112 L80 112 Q89 112 86 104 L60 44 L60 8 M35 8 L65 8' },
  { id: 'rbflask', label: 'Round-bottom flask', w: 100, h: 120, d: 'M43 8 L43 46 A30 30 0 1 0 57 46 L57 8 M38 8 L62 8' },
  { id: 'tube', label: 'Test tube', w: 60, h: 120, d: 'M18 8 L18 98 A12 12 0 0 0 42 98 L42 8 M13 8 L47 8' },
  { id: 'cylinder', label: 'Measuring cylinder', w: 70, h: 120, d: 'M22 10 L22 108 L48 108 L48 10 M12 112 L58 112 M18 10 L28 10 M22 30 L32 30 M22 50 L36 50 M22 70 L32 70 M22 90 L36 90' },
  { id: 'funnel', label: 'Filter funnel', w: 100, h: 120, d: 'M12 14 L88 14 L56 60 L56 112 L44 112 L44 60 Z' },
  { id: 'burner', label: 'Bunsen burner', w: 90, h: 130, d: 'M15 124 L75 124 L75 114 L15 114 Z M38 114 L38 50 L52 50 L52 114 M45 48 Q30 30 45 6 Q60 30 45 48 M45 44 Q38 34 45 20 Q52 34 45 44 M38 92 L52 92' },
  { id: 'tripod', label: 'Tripod and gauze', w: 110, h: 120, d: 'M10 36 L100 36 M14 30 L96 30 M14 30 L14 36 M96 30 L96 36 M28 36 L16 112 M82 36 L94 112 M55 36 L55 112 M24 30 L32 36 M40 30 L48 36 M56 30 L64 36 M72 30 L80 36' },
  { id: 'thermometer', label: 'Thermometer', w: 40, h: 130, d: 'M15 10 L15 98 A11 11 0 1 0 25 98 L25 10 A5 5 0 0 0 15 10 M25 30 L30 30 M25 50 L30 50 M25 70 L30 70', extra: '<circle cx="20" cy="107" r="7" fill="#dc2626" stroke="none"/><path d="M20 100 L20 50" stroke="#dc2626" stroke-width="4"/>' },
  { id: 'magnet', label: 'Bar magnet', w: 160, h: 60, d: 'M10 15 L150 15 L150 45 L10 45 Z M80 15 L80 45', extra: '<path d="M10 15 L80 15 L80 45 L10 45 Z" fill="#dc2626" fill-opacity="0.25" stroke="none"/><path d="M80 15 L150 15 L150 45 L80 45 Z" fill="#2563eb" fill-opacity="0.25" stroke="none"/><text x="45" y="38" font-size="20" font-weight="700" text-anchor="middle" fill="CURRENT" stroke="none">N</text><text x="115" y="38" font-size="20" font-weight="700" text-anchor="middle" fill="CURRENT" stroke="none">S</text>' },
  { id: 'dish', label: 'Petri dish', w: 120, h: 60, d: 'M10 26 A50 14 0 1 0 110 26 A50 14 0 1 0 10 26 M10 26 L10 38 A50 14 0 0 0 110 38 L110 26' },
];
const W = 'M0 30 L40 30 M80 30 L120 30';
const CIRCUIT: Sym[] = [
  { id: 'cell', label: 'Cell', w: 120, h: 60, d: 'M0 30 L54 30 M54 12 L54 48 M66 20 L66 40 M66 30 L120 30' },
  { id: 'battery', label: 'Battery', w: 120, h: 60, d: 'M0 30 L42 30 M42 12 L42 48 M52 20 L52 40 M68 12 L68 48 M78 20 L78 40 M78 30 L120 30 M52 30 L68 30', extra: '' },
  { id: 'lamp', label: 'Lamp', w: 120, h: 60, d: `${W} M40 30 A20 20 0 1 0 80 30 A20 20 0 1 0 40 30 M46 16 L74 44 M74 16 L46 44` },
  { id: 'switch-open', label: 'Switch (open)', w: 120, h: 60, d: 'M0 30 L40 30 M40 30 L76 12 M80 30 L120 30', extra: '<circle cx="40" cy="30" r="3" fill="CURRENT"/><circle cx="80" cy="30" r="3" fill="CURRENT"/>' },
  { id: 'switch-closed', label: 'Switch (closed)', w: 120, h: 60, d: 'M0 30 L120 30', extra: '<circle cx="40" cy="30" r="3" fill="CURRENT"/><circle cx="80" cy="30" r="3" fill="CURRENT"/>' },
  { id: 'resistor', label: 'Resistor', w: 120, h: 60, d: `${W} M40 20 L80 20 L80 40 L40 40 Z` },
  { id: 'variable', label: 'Variable resistor', w: 120, h: 60, d: `${W} M40 20 L80 20 L80 40 L40 40 Z M34 50 L86 8 M86 8 L76 9 M86 8 L84 18` },
  { id: 'ammeter', label: 'Ammeter', w: 120, h: 60, d: `${W} M40 30 A20 20 0 1 0 80 30 A20 20 0 1 0 40 30`, extra: '<text x="60" y="38" font-size="22" font-weight="700" text-anchor="middle" fill="CURRENT" stroke="none">A</text>' },
  { id: 'voltmeter', label: 'Voltmeter', w: 120, h: 60, d: `${W} M40 30 A20 20 0 1 0 80 30 A20 20 0 1 0 40 30`, extra: '<text x="60" y="38" font-size="22" font-weight="700" text-anchor="middle" fill="CURRENT" stroke="none">V</text>' },
  { id: 'diode', label: 'Diode', w: 120, h: 60, d: 'M0 30 L44 30 M76 30 L120 30 M44 14 L44 46 L76 30 Z M76 14 L76 46' },
  { id: 'led', label: 'LED', w: 120, h: 60, d: 'M0 30 L44 30 M76 30 L120 30 M44 14 L44 46 L76 30 Z M76 14 L76 46 M64 10 L76 0 M76 0 L69 1 M76 0 L75 7 M74 14 L86 4 M86 4 L79 5 M86 4 L85 11' },
  { id: 'fuse', label: 'Fuse', w: 120, h: 60, d: `${W} M40 22 L80 22 L80 38 L40 38 Z M40 30 L80 30` },
  { id: 'motor', label: 'Motor', w: 120, h: 60, d: `${W} M40 30 A20 20 0 1 0 80 30 A20 20 0 1 0 40 30`, extra: '<text x="60" y="38" font-size="22" font-weight="700" text-anchor="middle" fill="CURRENT" stroke="none">M</text>' },
  { id: 'buzzer', label: 'Buzzer', w: 120, h: 60, d: 'M0 30 L44 30 M44 30 L44 44 M76 30 L76 44 M76 30 L120 30 M40 44 L80 44 A20 20 0 0 0 40 44' },
];
export function symbolSvg(s: Sym, ink: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s.w} ${s.h}" width="${s.w * 2}" height="${s.h * 2}"><g fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${(s.extra ?? '').replace(/CURRENT/g, ink)}<path d="${s.d}"/></g></svg>`;
}
export function LabBody({ api }: { api: BoardApi }) {
  const [set, setSet] = useState<'lab' | 'circuit'>('lab');
  const list = set === 'lab' ? LAB : CIRCUIT;
  return (
    <div className="grid gap-3 p-3">
      <Segmented label="Symbol set" value={set} onChange={(v) => setSet(v as 'lab' | 'circuit')} options={[{ value: 'lab', label: 'Lab equipment' }, { value: 'circuit', label: 'Circuit symbols' }]} />
      <div className="grid grid-cols-3 gap-2">
        {list.map((s) => { const svg = symbolSvg(s, api.ink); return (
          <button key={s.id} type="button" className="rounded-lg border border-line hover:bg-surface-2 p-2 grid justify-items-center gap-1" aria-label={`Add ${s.label}`}
            onClick={() => api.placeImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, s.w * 2, s.h * 2, s.label)}>
            <span className="h-14 w-full grid place-items-center rounded-md" style={{ background: 'var(--cv-bg, transparent)' }}><img alt="" className="max-h-14 max-w-full" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(symbolSvg(s, '#1f2937'))}`} /></span>
            <span className="text-xs font-semibold text-center leading-tight">{s.label}</span>
          </button>
        ); })}
      </div>
      <p className="text-xs text-ink-3">Symbols follow common school conventions and are drawn in your current ink colour. Join them with the line tool to build a circuit diagram.</p>
    </div>
  );
}

/* ---------------- Simulations ---------------- */
const GRAVITY: [string, number][] = [['Earth', 9.81], ['Moon', 1.62], ['Mars', 3.71], ['Jupiter', 24.79]];
function useRaf(run: boolean, step: (dt: number) => void) {
  const ref = useRef(step); ref.current = step;
  useEffect(() => {
    if (!run) return; let raf = 0, last = performance.now();
    const loop = (t: number) => { const dt = Math.min(0.05, (t - last) / 1000); last = t; ref.current(dt); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop); return () => cancelAnimationFrame(raf);
  }, [run]);
}
export function PendulumBody({ api }: { api: BoardApi }) {
  const [len, setLen] = useState(1), [amp, setAmp] = useState(20), [g, setG] = useState(9.81);
  const [run, setRun] = useState(false);
  const st = useRef({ th: (20 * Math.PI) / 180, w: 0, t: 0, lastCross: -1, period: 0, prevSign: 1 });
  const [, force] = useState(0);
  const reset = (a = amp) => { st.current = { th: (a * Math.PI) / 180, w: 0, t: 0, lastCross: -1, period: 0, prevSign: 1 }; force((n) => n + 1); };
  useRaf(run, (dt) => {
    const s = st.current; const n = 20; const h = dt / n;
    for (let i = 0; i < n; i++) { s.w += (-(g / len) * Math.sin(s.th)) * h; s.th += s.w * h; s.t += h;
      const sign = Math.sign(s.th) || s.prevSign;
      if (sign > 0 && s.prevSign < 0) { if (s.lastCross >= 0) s.period = s.t - s.lastCross; s.lastCross = s.t; }
      s.prevSign = sign; }
    force((x) => x + 1);
  });
  const theory = 2 * Math.PI * Math.sqrt(len / g);
  const s = st.current; const Lpx = 60 + len * 45, bx = 150 + Math.sin(s.th) * Lpx, by = 20 + Math.cos(s.th) * Lpx;
  const look = lookFor(api.ink, api.surface);
  const toBoard = (): El[] => { const th = (amp * Math.PI) / 180, P = 300; return [L(-120, 0, 120, 0, look.ink, { strokeWidth: 5 }), L(0, 0, Math.sin(th) * P, Math.cos(th) * P, look.ink), R(Math.sin(th) * P - 22, Math.cos(th) * P - 22, 44, 44, look.palette[0]!, { shape: 'circle', fill: look.palette[0] }), L(0, 0, 0, P + 30, look.ink, { strokeWidth: 1.5, dash: true }),
    T(`T = 2π√(L ÷ g)\n= 2π√(${len} ÷ ${g})\n= ${f(theory, 2)} s`, 180, 120, 26, look.ink, { font: 'print' })]; };
  return (
    <div className="grid gap-3 p-3">
      <svg viewBox="0 0 300 220" className="w-full rounded-md border border-line bg-surface-2" role="img" aria-label={`Pendulum at ${f((s.th * 180) / Math.PI, 0)} degrees`}>
        <line x1="90" y1="20" x2="210" y2="20" stroke="currentColor" strokeWidth="4" />
        <line x1="150" y1="20" x2="150" y2={20 + Lpx + 20} stroke="currentColor" strokeOpacity="0.3" strokeDasharray="4 4" />
        <line x1="150" y1="20" x2={bx} y2={by} stroke="currentColor" strokeWidth="2" />
        <circle cx={bx} cy={by} r="12" fill="var(--c-primary)" />
      </svg>
      <div className="grid grid-cols-3 gap-2 text-xs text-ink-3">
        <label className="grid gap-1">Length {len} m<input type="range" min={0.2} max={3} step={0.1} value={len} onChange={(e) => { setLen(Number(e.target.value)); reset(); }} className="accent-[var(--c-primary)]" aria-label="Length in metres" /></label>
        <label className="grid gap-1">Release {amp}°<input type="range" min={5} max={80} step={5} value={amp} onChange={(e) => { setAmp(Number(e.target.value)); reset(Number(e.target.value)); }} className="accent-[var(--c-primary)]" aria-label="Release angle in degrees" /></label>
        <label className="grid gap-1">Gravity<select className="input !min-h-0 h-8 text-sm" value={g} onChange={(e) => { setG(Number(e.target.value)); reset(); }} aria-label="Gravity">{GRAVITY.map(([n, v]) => <option key={n} value={v}>{n} {v}</option>)}</select></label>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-sm">
        <div className="rounded-md bg-surface-2 p-2"><dt className="text-xs text-ink-3">Formula (small swings)</dt><dd className="font-semibold tabular">{f(theory, 2)} s</dd></div>
        <div className="rounded-md bg-surface-2 p-2"><dt className="text-xs text-ink-3">Measured period</dt><dd className="font-semibold tabular" aria-live="polite">{s.period ? `${f(s.period, 2)} s` : '…'}</dd></div>
        <div className="rounded-md bg-surface-2 p-2"><dt className="text-xs text-ink-3">Time</dt><dd className="font-semibold tabular">{f(s.t, 1)} s</dd></div>
      </dl>
      <p className="text-xs text-ink-3">The swing is simulated from the full equation of motion, so at large angles the measured period is longer than the small-angle formula predicts.</p>
      <div className="grid grid-cols-3 gap-2">
        <Button variant="primary" icon={run ? <Pause /> : <Play />} onClick={() => setRun(!run)}>{run ? 'Pause' : 'Start'}</Button>
        <Button icon={<RotateCcw />} onClick={() => { setRun(false); reset(); }}>Reset</Button>
        <Button onClick={() => api.place(toBoard(), 'Pendulum')}>Put on board</Button>
      </div>
    </div>
  );
}

export function ProjectileBody({ api }: { api: BoardApi }) {
  const [v, setV] = useState(20), [ang, setAng] = useState(45), [h0, setH0] = useState(0), [g, setG] = useState(9.81);
  const [t, setT] = useState(0), [run, setRun] = useState(false);
  const vx = v * Math.cos((ang * Math.PI) / 180), vy = v * Math.sin((ang * Math.PI) / 180);
  const T_ = (vy + Math.sqrt(vy * vy + 2 * g * h0)) / g, range = vx * T_, H = h0 + (vy * vy) / (2 * g);
  useRaf(run, (dt) => setT((x) => { const n = x + dt; if (n >= T_) { setRun(false); return T_; } return n; }));
  const W = 300, Hh = 170, sx = (W - 30) / Math.max(1, range), sy = (Hh - 30) / Math.max(1, H), s = Math.min(sx, sy);
  const pt = (tt: number) => [15 + vx * tt * s, Hh - 10 - (h0 + vy * tt - 0.5 * g * tt * tt) * s] as const;
  const path = Array.from({ length: 41 }, (_, i) => pt((T_ * i) / 40)).map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const [bx, by] = pt(Math.min(t, T_));
  const look = lookFor(api.ink, api.surface);
  const toBoard = (): El[] => {
    const S = 640 / Math.max(range, H * 2, 1);
    const pts = Array.from({ length: 60 }, (_, i) => { const tt = (T_ * i) / 59; return [vx * tt * S, -(h0 + vy * tt - 0.5 * g * tt * tt) * S] as [number, number]; });
    return [L(-20, 0, range * S + 40, 0, look.ink, { strokeWidth: 4 }), handStroke(pts, look.palette[0]!, 4, 1), L(range * S, 14, range * S, 40, look.ink, { strokeWidth: 2 }),
      T(`Range ${f(range, 1)} m`, range * S, 70, 22, look.ink, { align: 'center' }), T(`Max height ${f(H, 1)} m`, (range * S) / 2, -H * S - 20, 22, look.ink, { align: 'center' }),
      T(`u = ${v} m/s at ${ang}°, g = ${g} m/s²\nTime of flight ${f(T_, 2)} s`, 0, 120, 22, look.ink, { font: 'print' })];
  };
  return (
    <div className="grid gap-3 p-3">
      <svg viewBox={`0 0 ${W} ${Hh}`} className="w-full rounded-md border border-line bg-surface-2" role="img" aria-label="Projectile path">
        <line x1="0" y1={Hh - 10} x2={W} y2={Hh - 10} stroke="currentColor" strokeWidth="2" />
        <path d={path} fill="none" stroke="var(--c-primary)" strokeWidth="2" strokeDasharray="5 4" />
        <circle cx={bx} cy={by} r="6" fill="var(--c-danger)" />
      </svg>
      <div className="grid grid-cols-2 gap-2 text-xs text-ink-3">
        <label className="grid gap-1">Speed {v} m/s<input type="range" min={5} max={60} value={v} onChange={(e) => { setV(Number(e.target.value)); setT(0); }} className="accent-[var(--c-primary)]" aria-label="Launch speed" /></label>
        <label className="grid gap-1">Angle {ang}°<input type="range" min={5} max={85} value={ang} onChange={(e) => { setAng(Number(e.target.value)); setT(0); }} className="accent-[var(--c-primary)]" aria-label="Launch angle" /></label>
        <label className="grid gap-1">Launch height {h0} m<input type="range" min={0} max={50} value={h0} onChange={(e) => { setH0(Number(e.target.value)); setT(0); }} className="accent-[var(--c-primary)]" aria-label="Launch height" /></label>
        <label className="grid gap-1">Gravity<select className="input !min-h-0 h-8 text-sm" value={g} onChange={(e) => { setG(Number(e.target.value)); setT(0); }} aria-label="Gravity">{GRAVITY.map(([n, gv]) => <option key={n} value={gv}>{n} {gv}</option>)}</select></label>
      </div>
      <dl className={cx('grid grid-cols-3 gap-2 text-sm')}>
        {[['Range', `${f(range, 1)} m`], ['Max height', `${f(H, 1)} m`], ['Flight time', `${f(T_, 2)} s`]].map(([k, val]) => <div key={k} className="rounded-md bg-surface-2 p-2"><dt className="text-xs text-ink-3">{k}</dt><dd className="font-semibold tabular">{val}</dd></div>)}
      </dl>
      <p className="text-xs text-ink-3">No air resistance. Try 30° and 60°: the same speed gives the same range from ground level.</p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="primary" icon={<Play />} onClick={() => { setT(0); setRun(true); }} disabled={run}>Launch</Button>
        <Button onClick={() => api.place(toBoard(), 'Projectile')}>Put on board</Button>
      </div>
    </div>
  );
}
