/**
 * Maths and classroom tool windows (prototype of @cat/teaching-tools widgets, A4-T1/A4-T6).
 * Every control here works; "Put on board" creates ordinary, undoable board elements.
 */
import { Dices, Flag, Minus, Pause, Play, Plus, RotateCcw, Shuffle, Trash2, Users } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { arc, handStroke, uid, type El } from '../canvas-engine/model';
import type { BoardApi } from '../canvas-engine/plugin';
import { inkHex } from '../canvas-engine/surfaces';
import { Button, cx, Segmented } from '../ui';
import { plotPoints, graphExpr } from './graph';
import { evaluate, formatNumber, type AngleMode } from './math-engine';

const text = (t: string, x: number, y: number, size: number, color: string, extra: Partial<Extract<El, { type: 'text' }>> = {}): El =>
  ({ id: uid('t'), type: 'text', x, y, text: t, size, color, font: 'regular', ...extra });

/* ---------------- Calculator ---------------- */
export function CalculatorBody({ api }: { api: BoardApi }) {
  const [expr, setExpr] = useState('');
  const [shown, setShown] = useState<{ expr: string; result: string } | null>(null);
  const press = (k: string) => {
    if (k === 'C') { setExpr(''); setShown(null); return; }
    if (k === '⌫') { setExpr((e) => e.slice(0, -1)); return; }
    if (k === '±') { setExpr((e) => (e.startsWith('-(') && e.endsWith(')') ? e.slice(2, -1) : e ? `-(${e})` : '-')); return; }
    if (k === '=') {
      const r = evaluate(expr);
      setShown({ expr, result: r.ok ? formatNumber(r.value) : r.error });
      if (r.ok) setExpr(formatNumber(r.value));
      return;
    }
    if (shown && !'+−×÷%'.includes(k) && expr === shown.result) setExpr(k); else setExpr((e) => e + k);
    setShown(null);
  };
  const keys = ['C', '⌫', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '±', '0', '.', '='];
  return (
    <div className="grid gap-3 p-3" onKeyDown={(e) => {
      const map: Record<string, string> = { '*': '×', '/': '÷', '-': '−', Enter: '=', Backspace: '⌫', Escape: 'C' };
      const k = map[e.key] ?? e.key;
      if (keys.includes(k)) { e.preventDefault(); press(k); }
    }}>
      <div className="rounded-md bg-surface-2 px-3 py-2 text-right min-h-[76px] grid content-end" aria-live="polite">
        <div className="text-xs text-ink-3 font-mono truncate">{shown ? `${shown.expr} =` : ' '}</div>
        <div className="font-mono text-3xl tabular truncate">{expr || '0'}</div>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {keys.map((k) => (
          <button key={k} type="button" onClick={() => press(k)} aria-label={k === '⌫' ? 'Delete last' : k === '±' ? 'Change sign' : k === 'C' ? 'Clear' : k}
            className={cx('btn !px-0 text-lg', k === '=' ? 'btn-primary' : '+−×÷%'.includes(k) || k === 'C' || k === '⌫' ? 'btn-secondary' : 'btn-ghost bg-surface-2')}
            style={{ minHeight: 'calc(var(--target) * 1.15)' }}>{k}</button>
        ))}
      </div>
      <Button size="sm" disabled={!shown || shown.result === '' || !evaluate(shown.expr).ok}
        onClick={() => shown && api.place([text(`${shown.expr} = ${shown.result}`, 0, 40, 40, api.ink)], 'Calculation')}>Put on board</Button>
    </div>
  );
}

/* ---------------- Scientific calculator ---------------- */
export function ScientificBody({ api }: { api: BoardApi }) {
  const [expr, setExpr] = useState('');
  const [mode, setMode] = useState<AngleMode>('deg');
  const [history, setHistory] = useState<{ expr: string; value: string }[]>([]);
  const result = useMemo(() => (expr.trim() ? evaluate(expr, { mode }) : null), [expr, mode]);
  const ins = (s: string) => setExpr((e) => e + s);
  const commit = () => { if (result?.ok) { setHistory((h) => [{ expr, value: formatNumber(result.value) }, ...h].slice(0, 6)); setExpr(formatNumber(result.value)); } };
  const fn = ['sin(', 'cos(', 'tan(', 'asin(', 'acos(', 'atan(', 'ln(', 'log(', '√(', 'cbrt(', '^', '^2', 'π', 'e', '!', 'abs('];
  return (
    <div className="grid gap-3 p-3">
      <div className="flex items-center justify-between gap-2">
        <Segmented label="Angle unit" value={mode} onChange={setMode} options={[{ value: 'deg', label: 'Degrees' }, { value: 'rad', label: 'Radians' }]} />
        <span className="text-xs text-ink-3">No eval: parsed safely</span>
      </div>
      <label className="grid gap-1">
        <span className="sr-only">Expression</span>
        <input id="sci-expr" className="input font-mono text-lg" value={expr} onChange={(e) => setExpr(e.target.value)} placeholder="e.g. 2sin(30)+√16"
          onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} />
      </label>
      <div className={cx('font-mono text-2xl tabular text-right min-h-[36px]', result && !result.ok && '!text-base text-danger')} aria-live="polite">
        {result ? (result.ok ? `= ${formatNumber(result.value)}` : result.error) : ' '}
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {fn.map((k) => <button key={k} type="button" className="btn btn-secondary btn-sm !px-0 font-mono" onClick={() => ins(k)}>{k.replace('(', '')}</button>)}
      </div>
      <div className="grid grid-cols-5 gap-1.5">
        {['7', '8', '9', '(', ')', '4', '5', '6', '×', '÷', '1', '2', '3', '+', '−', '0', '.', '%'].map((k) => <button key={k} type="button" className="btn btn-ghost bg-surface-2 btn-sm !px-0 font-mono" onClick={() => ins(k)}>{k}</button>)}
        <button type="button" className="btn btn-secondary btn-sm !px-0" onClick={() => setExpr((e) => e.slice(0, -1))} aria-label="Delete last">⌫</button>
        <button type="button" className="btn btn-primary btn-sm !px-0" onClick={commit}>=</button>
      </div>
      {history.length > 0 && (
        <ul className="grid gap-1 text-sm max-h-28 overflow-auto scroll-thin border-t border-line pt-2">
          {history.map((h, i) => (
            <li key={i} className="flex items-center gap-2">
              <span className="font-mono text-ink-2 truncate flex-1">{h.expr} = {h.value}</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => api.place([text(`${h.expr} = ${h.value}`, 0, 40, 36, api.ink)], 'Calculation')}>Put on board</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------- Timer and stopwatch ---------------- */
function useTick(active: boolean) { const [, f] = useState(0); useEffect(() => { if (!active) return; const t = window.setInterval(() => f((n) => n + 1), 100); return () => window.clearInterval(t); }, [active]); }
const mmss = (ms: number, tenths = false) => {
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000), d = Math.floor((ms % 1000) / 100);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}${tenths ? `.${d}` : ''}`;
};

/** initial: "start:<seconds>" (from a voice command) sets the time and starts it. */
export function TimerBody({ initial }: { initial?: string } = {}) {
  const [duration, setDuration] = useState(5 * 60_000);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [paused, setPaused] = useState(5 * 60_000);
  useEffect(() => {
    const m = /^start:(\d+)$/.exec(initial ?? ''); if (!m) return;
    const ms = Number(m[1]) * 1000; setDuration(ms); setPaused(ms); setEndsAt(Date.now() + ms);
  }, [initial]);
  useTick(endsAt !== null);
  const remaining = endsAt ? Math.max(0, endsAt - Date.now()) : paused;
  const done = endsAt !== null && remaining === 0;
  const pct = duration ? remaining / duration : 0;
  const preset = (m: number) => { setDuration(m * 60_000); setPaused(m * 60_000); setEndsAt(null); };
  return (
    <div className="grid gap-3 p-3 justify-items-center">
      <div className="relative grid place-items-center w-full">
        <svg viewBox="0 0 120 120" className="w-full max-w-[220px]" aria-hidden="true">
          <circle cx={60} cy={60} r={52} fill="none" stroke="var(--c-surface-3)" strokeWidth={8} />
          <circle cx={60} cy={60} r={52} fill="none" stroke={done ? 'var(--c-chalk)' : 'var(--c-primary)'} strokeWidth={8} strokeLinecap="round" strokeDasharray={`${pct * 326.7} 326.7`} transform="rotate(-90 60 60)" />
        </svg>
        <div className="absolute font-mono tabular font-semibold" style={{ fontSize: 'calc(var(--ui-scale) * 44px)' }}>{mmss(remaining)}</div>
      </div>
      <div className="sr-only" aria-live="polite">{done ? 'Time is up' : `${Math.floor(remaining / 60000)} minutes remaining`}</div>
      <div className="flex flex-wrap gap-1.5 justify-center">{[1, 2, 3, 5, 10, 15].map((m) => <Button key={m} size="sm" variant={duration === m * 60_000 ? 'primary' : 'secondary'} onClick={() => preset(m)}>{m} min</Button>)}</div>
      <div className="grid grid-cols-2 gap-2 w-full">
        {endsAt && !done
          ? <Button variant="primary" icon={<Pause />} onClick={() => { setPaused(remaining); setEndsAt(null); }}>Pause</Button>
          : <Button variant="primary" icon={<Play />} onClick={() => setEndsAt(Date.now() + (done ? duration : remaining))}>{done ? 'Restart' : 'Start'}</Button>}
        <Button icon={<RotateCcw />} onClick={() => { setEndsAt(null); setPaused(duration); }}>Reset</Button>
      </div>
    </div>
  );
}

export function StopwatchBody() {
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [acc, setAcc] = useState(0);
  const [laps, setLaps] = useState<number[]>([]);
  useTick(startedAt !== null);
  const elapsed = acc + (startedAt ? Date.now() - startedAt : 0);
  return (
    <div className="grid gap-3 p-3">
      <div className="font-mono tabular font-semibold text-center" style={{ fontSize: 'calc(var(--ui-scale) * 48px)' }} aria-live="off">{mmss(elapsed, true)}</div>
      <div className="grid grid-cols-3 gap-2">
        {startedAt
          ? <Button variant="primary" icon={<Pause />} onClick={() => { setAcc(elapsed); setStartedAt(null); }}>Stop</Button>
          : <Button variant="primary" icon={<Play />} onClick={() => setStartedAt(Date.now())}>{elapsed ? 'Resume' : 'Start'}</Button>}
        <Button icon={<Flag />} disabled={!startedAt} onClick={() => setLaps((l) => [elapsed, ...l])}>Lap</Button>
        <Button icon={<RotateCcw />} onClick={() => { setStartedAt(null); setAcc(0); setLaps([]); }}>Reset</Button>
      </div>
      {laps.length > 0 && (
        <ol className="grid gap-1 text-sm max-h-40 overflow-auto scroll-thin">
          {laps.map((t, i) => {
            const prev = laps[i + 1] ?? 0;
            return <li key={i} className="flex justify-between font-mono tabular border-b border-line py-1"><span>Lap {laps.length - i}</span><span>{mmss(t, true)}</span><span className="text-ink-3">+{mmss(t - prev, true)}</span></li>;
          })}
        </ol>
      )}
    </div>
  );
}

/* ---------------- Dice and random numbers ---------------- */
const PIPS: Record<number, [number, number][]> = { 1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [2, 0], [0, 2], [2, 2]], 5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]], 6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]] };
function Die({ v }: { v: number }) {
  return (
    <svg viewBox="0 0 60 60" className="w-16 h-16" role="img" aria-label={`Die showing ${v}`}>
      <rect x={2} y={2} width={56} height={56} rx={12} fill="var(--c-surface)" stroke="var(--c-ink)" strokeWidth={3} />
      {PIPS[v]!.map(([c, r], i) => <circle key={i} cx={15 + c * 15} cy={15 + r * 15} r={5} fill="var(--c-ink)" />)}
    </svg>
  );
}
const rand = (n: number) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0]! % n; };

export function DiceBody({ api }: { api: BoardApi }) {
  const [count, setCount] = useState(2);
  const [faces, setFaces] = useState<number[]>([3, 5]);
  const [rolling, setRolling] = useState(false);
  const [min, setMin] = useState(1), [max, setMax] = useState(100);
  const [num, setNum] = useState<number | null>(null);
  const roll = () => {
    setRolling(true); let k = 0;
    const t = window.setInterval(() => {
      setFaces(Array.from({ length: count }, () => 1 + rand(6)));
      if (++k > 8) { window.clearInterval(t); setRolling(false); }
    }, 60);
  };
  const total = faces.reduce((a, b) => a + b, 0);
  return (
    <div className="grid gap-4 p-3">
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold flex-1">Dice</span>
        <Segmented label="Number of dice" value={String(count)} onChange={(v) => { setCount(Number(v)); setFaces(Array.from({ length: Number(v) }, () => 1 + rand(6))); }}
          options={['1', '2', '3', '4'].map((v) => ({ value: v, label: v }))} />
      </div>
      <div className={cx('flex flex-wrap gap-3 justify-center', rolling && 'animate-pulse')}>{faces.map((f, i) => <Die key={i} v={f} />)}</div>
      <div className="text-center text-sm" aria-live="polite">{rolling ? 'Rolling…' : <>Total <b className="text-lg tabular">{total}</b></>}</div>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="primary" icon={<Dices />} onClick={roll} disabled={rolling}>Roll</Button>
        <Button disabled={rolling} onClick={() => api.place([text(`Dice: ${faces.join(' + ')} = ${total}`, 0, 40, 36, api.ink)], 'Dice roll')}>Put on board</Button>
      </div>
      <div className="border-t border-line pt-3 grid gap-2">
        <span className="text-sm font-semibold">Random number</span>
        <div className="flex items-center gap-2 text-sm">
          <label htmlFor="rmin">From</label><input id="rmin" type="number" className="input w-20" value={min} onChange={(e) => setMin(Number(e.target.value))} />
          <label htmlFor="rmax">to</label><input id="rmax" type="number" className="input w-24" value={max} onChange={(e) => setMax(Number(e.target.value))} />
          <Button size="sm" icon={<Shuffle />} disabled={max < min} onClick={() => setNum(min + rand(max - min + 1))}>Pick</Button>
        </div>
        {num !== null && <div className="text-center font-mono text-4xl tabular" aria-live="polite">{num}</div>}
      </div>
    </div>
  );
}

/* ---------------- Name picker and teams ---------------- */
export function PickerBody() {
  const [raw, setRaw] = useState('Group A\nGroup B\nGroup C\nGroup D\nGroup E\nGroup F');
  const [removePicked, setRemovePicked] = useState(true);
  const [picked, setPicked] = useState<string[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [teams, setTeams] = useState<string[][] | null>(null);
  const [teamCount, setTeamCount] = useState(2);
  const names = raw.split('\n').map((s) => s.trim()).filter(Boolean);
  const pool = removePicked ? names.filter((n) => !picked.includes(n)) : names;
  const pick = () => { if (!pool.length) return; const n = pool[rand(pool.length)]!; setCurrent(n); setPicked((p) => [...p, n]); };
  const makeTeams = () => {
    const shuffled = [...names].sort(() => rand(1000) - 500);
    setTeams(Array.from({ length: teamCount }, (_, t) => shuffled.filter((_, i) => i % teamCount === t)));
  };
  return (
    <div className="grid gap-3 p-3">
      <label className="grid gap-1">
        <span className="field-label">Names or groups, one per line</span>
        <textarea id="picker-names" className="input font-mono text-sm" rows={5} value={raw} onChange={(e) => { setRaw(e.target.value); setPicked([]); setTeams(null); }} />
        <span className="field-hint">Kept on this device for this lesson only; never saved with the board or sent anywhere.</span>
      </label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="w-4 h-4 accent-[var(--c-primary)]" checked={removePicked} onChange={(e) => setRemovePicked(e.target.checked)} />Give everyone a turn before repeating</label>
      <div className="rounded-lg bg-primary-soft text-primary grid place-items-center min-h-[84px] text-3xl font-display font-semibold text-center px-3" aria-live="polite">
        {current ?? 'Press Pick'}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="primary" icon={<Shuffle />} onClick={pick} disabled={!pool.length}>{pool.length ? 'Pick' : 'Everyone picked'}</Button>
        <Button icon={<RotateCcw />} onClick={() => { setPicked([]); setCurrent(null); }}>Start again</Button>
      </div>
      <div className="border-t border-line pt-3 grid gap-2">
        <div className="flex items-center gap-2 text-sm">
          <Users className="w-4 h-4" /><span className="font-semibold flex-1">Teams</span>
          <input aria-label="Number of teams" type="number" min={2} max={8} className="input w-16" value={teamCount} onChange={(e) => setTeamCount(Math.max(2, Math.min(8, Number(e.target.value))))} />
          <Button size="sm" onClick={makeTeams} disabled={names.length < teamCount}>Make teams</Button>
        </div>
        {teams && <div className="grid grid-cols-2 gap-2">{teams.map((t, i) => <div key={i} className="card p-2 text-sm"><b>Team {i + 1}</b><div className="text-ink-2">{t.join(', ')}</div></div>)}</div>}
      </div>
    </div>
  );
}

/* ---------------- Team points ---------------- */
export function PointsBody() {
  const [teams, setTeams] = useState([{ name: 'Team 1', pts: 0 }, { name: 'Team 2', pts: 0 }, { name: 'Team 3', pts: 0 }]);
  const set = (i: number, d: Partial<{ name: string; pts: number }>) => setTeams((t) => t.map((x, k) => (k === i ? { ...x, ...d } : x)));
  const top = Math.max(...teams.map((t) => t.pts));
  return (
    <div className="grid gap-2 p-3">
      {teams.map((t, i) => (
        <div key={i} className={cx('flex items-center gap-2 rounded-lg border p-2', t.pts === top && top > 0 ? 'border-chalk bg-chalk-soft' : 'border-line')}>
          <input aria-label={`Team ${i + 1} name`} className="input flex-1 font-semibold" value={t.name} onChange={(e) => set(i, { name: e.target.value })} />
          <button type="button" className="icon-btn" aria-label={`Take a point from ${t.name}`} onClick={() => set(i, { pts: t.pts - 1 })}><Minus /></button>
          <span className="font-mono tabular text-3xl w-14 text-center" aria-live="polite">{t.pts}</span>
          <button type="button" className="btn btn-primary !px-0" style={{ width: 'calc(var(--target) * 1.3)' }} aria-label={`Give a point to ${t.name}`} onClick={() => set(i, { pts: t.pts + 1 })}><Plus /></button>
          {teams.length > 2 && <button type="button" className="icon-btn" aria-label={`Remove ${t.name}`} onClick={() => setTeams((x) => x.filter((_, k) => k !== i))}><Trash2 /></button>}
        </div>
      ))}
      <div className="flex gap-2">
        <Button size="sm" icon={<Plus />} disabled={teams.length >= 6} onClick={() => setTeams((t) => [...t, { name: `Team ${t.length + 1}`, pts: 0 }])}>Add team</Button>
        <Button size="sm" icon={<RotateCcw />} onClick={() => setTeams((t) => t.map((x) => ({ ...x, pts: 0 })))}>Reset scores</Button>
      </div>
    </div>
  );
}

/* ---------------- Number line ---------------- */
interface Jump { from: number; by: number }
export function NumberLineBody({ api }: { api: BoardApi }) {
  const [min, setMin] = useState(0), [max, setMax] = useState(10), [denom, setDenom] = useState(1);
  const [points, setPoints] = useState<number[]>([3]);
  const [jumps, setJumps] = useState<Jump[]>([{ from: 3, by: 4 }]);
  const [jf, setJf] = useState(3), [jb, setJb] = useState(4);
  const W = 520, pad = 30;
  const sx = (v: number) => pad + ((v - min) / (max - min || 1)) * (W - pad * 2);
  const ticks: number[] = [];
  for (let k = Math.ceil(min * denom); k <= max * denom + 1e-9; k++) ticks.push(k / denom);
  const label = (v: number) => {
    if (denom === 1 || Number.isInteger(v)) return String(v);
    const n = Math.round(v * denom); const g = gcd(Math.abs(n), denom);
    return `${n / g}/${denom / g}`;
  };
  const svgRef = useRef<SVGSVGElement>(null);
  const red = inkHex({ kind: 'slot', slot: 'red' }, api.surface), blue = inkHex({ kind: 'slot', slot: 'blue' }, api.surface);
  const place = () => {
    const ox = 0, oy = 130, scale = 1.6, X = (v: number) => ox + sx(v) * scale;
    const els: El[] = [{ id: uid('l'), type: 'line', x1: X(min) - 30, y1: oy, x2: X(max) + 30, y2: oy, stroke: api.ink, strokeWidth: 4, arrow: true, arrowStart: true }];
    for (const t of ticks) {
      const major = Number.isInteger(t);
      els.push({ id: uid('l'), type: 'line', x1: X(t), y1: oy - (major ? 14 : 8), x2: X(t), y2: oy + (major ? 14 : 8), stroke: api.ink, strokeWidth: major ? 3 : 2 });
      if (major || ticks.length < 24) els.push(text(label(t), X(t), oy + 46, major ? 26 : 20, api.ink, { align: 'center' }));
    }
    for (const p of points) els.push({ id: uid('s'), type: 'shape', shape: 'circle', x: X(p) - 9, y: oy - 9, w: 18, h: 18, stroke: red, fill: red, strokeWidth: 2 });
    for (const j of jumps) {
      const a = X(j.from), b = X(j.from + j.by), r = Math.abs(b - a) / 2, cx0 = (a + b) / 2;
      const pts = arc(cx0, oy, r, Math.PI, 2 * Math.PI, 30).map(([x, y]) => [x, oy - (oy - y) * 0.8] as [number, number]);
      els.push(handStroke(pts, blue, 4));
      els.push(text(`${j.by > 0 ? '+' : ''}${j.by}`, cx0, oy - r * 0.8 - 14, 24, blue, { align: 'center' }));
    }
    api.place(els, 'Number line');
  };
  return (
    <div className="grid gap-3 p-3">
      <div className="flex flex-wrap items-end gap-2 text-sm">
        <label className="grid gap-0.5">From<input type="number" className="input w-20" value={min} onChange={(e) => setMin(Number(e.target.value))} /></label>
        <label className="grid gap-0.5">To<input type="number" className="input w-20" value={max} onChange={(e) => setMax(Number(e.target.value))} /></label>
        <label className="grid gap-0.5">Steps
          <select className="input w-32" value={denom} onChange={(e) => setDenom(Number(e.target.value))}>
            <option value={1}>Whole numbers</option><option value={2}>Halves</option><option value={4}>Quarters</option><option value={10}>Tenths</option><option value={3}>Thirds</option>
          </select>
        </label>
      </div>
      <svg ref={svgRef} viewBox={`0 0 ${W} 150`} className="w-full rounded-md bg-canvas border border-line" role="img" aria-label={`Number line from ${min} to ${max}`}
        onClick={(e) => {
          const r = svgRef.current!.getBoundingClientRect(); const vx = ((e.clientX - r.left) / r.width) * W;
          const v = Math.round((min + ((vx - pad) / (W - pad * 2)) * (max - min)) * denom) / denom;
          if (v >= min && v <= max) setPoints((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]));
        }}>
        <line x1={pad - 16} x2={W - pad + 16} y1={100} y2={100} stroke="var(--c-ink)" strokeWidth={2} />
        {ticks.map((t) => <g key={t}><line x1={sx(t)} x2={sx(t)} y1={Number.isInteger(t) ? 90 : 94} y2={Number.isInteger(t) ? 110 : 106} stroke="var(--c-ink)" strokeWidth={1.5} />{(Number.isInteger(t) || ticks.length < 24) && <text x={sx(t)} y={128} fontSize={Number.isInteger(t) ? 13 : 10} textAnchor="middle" fill="var(--c-ink-2)" style={{ fontFamily: 'var(--font-mono)' }}>{label(t)}</text>}</g>)}
        {jumps.map((j, i) => { const a = sx(j.from), b = sx(j.from + j.by); const r = Math.abs(b - a) / 2; return <g key={i}><path d={`M ${a} 100 A ${r} ${r * 0.8} 0 0 ${b > a ? 1 : 0} ${b} 100`} fill="none" stroke="var(--c-info)" strokeWidth={2.5} /><text x={(a + b) / 2} y={100 - r * 0.8 - 6} textAnchor="middle" fontSize={13} fontWeight={700} fill="var(--c-info)">{j.by > 0 ? '+' : ''}{j.by}</text></g>; })}
        {points.map((p) => <circle key={p} cx={sx(p)} cy={100} r={6} fill="var(--c-danger)" />)}
      </svg>
      <p className="text-xs text-ink-3">Tap the line to add or remove a point.</p>
      <div className="flex flex-wrap items-end gap-2 text-sm">
        <label className="grid gap-0.5">Jump from<input type="number" className="input w-20" value={jf} onChange={(e) => setJf(Number(e.target.value))} /></label>
        <label className="grid gap-0.5">by<input type="number" className="input w-20" value={jb} onChange={(e) => setJb(Number(e.target.value))} /></label>
        <Button size="sm" onClick={() => setJumps((j) => [...j, { from: jf, by: jb }])}>Add jump</Button>
        <Button size="sm" variant="ghost" onClick={() => { setJumps([]); setPoints([]); }}>Clear</Button>
      </div>
      <Button variant="primary" onClick={place}>Put on board</Button>
    </div>
  );
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/* ---------------- Function graph plotter ---------------- */
export function GraphBody({ api }: { api: BoardApi }) {
  const [expr, setExpr] = useState('x^2 - 2');
  const [xr, setXr] = useState<[number, number]>([-5, 5]);
  const [yr, setYr] = useState<[number, number]>([-4, 6]);
  const W = 360, H = 260;
  const probe = evaluate(graphExpr(expr), { x: 0.7071 });
  const err = !probe.ok && !/real|zero|undefined|negative|above/.test(probe.error) ? probe.error : null;
  const sx = (v: number) => ((v - xr[0]) / (xr[1] - xr[0])) * W, sy = (v: number) => H - ((v - yr[0]) / (yr[1] - yr[0])) * H;
  const segs = err ? [] : plotPoints(expr, xr, yr, sx, sy);
  return (
    <div className="grid gap-3 p-3">
      <label className="flex items-center gap-2 font-mono">
        <span className="text-lg">y =</span>
        <input id="graph-expr" className="input font-mono text-lg flex-1" value={expr} onChange={(e) => setExpr(e.target.value)} aria-invalid={!!err} aria-label="Function of x" />
      </label>
      {err && <span className="field-error">{err}</span>}
      <div className="flex flex-wrap gap-1.5">
        {['x^2 - 2', '2x + 1', 'sin(x)', 'x^3 - 3x', '1/x', 'abs(x)', 'sqrt(x)', '2^x'].map((f) => <button key={f} type="button" className="badge cursor-pointer hover:bg-surface-3 font-mono" onClick={() => setExpr(f)}>{f}</button>)}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-md border border-line bg-canvas" role="img" aria-label={`Graph of y = ${expr}`}>
        {Array.from({ length: xr[1] - xr[0] + 1 }, (_, i) => xr[0] + i).map((v) => <line key={`v${v}`} x1={sx(v)} x2={sx(v)} y1={0} y2={H} stroke="var(--c-line)" />)}
        {Array.from({ length: yr[1] - yr[0] + 1 }, (_, i) => yr[0] + i).map((v) => <line key={`h${v}`} y1={sy(v)} y2={sy(v)} x1={0} x2={W} stroke="var(--c-line)" />)}
        <line x1={sx(0)} x2={sx(0)} y1={0} y2={H} stroke="var(--c-ink-2)" strokeWidth={1.5} /><line y1={sy(0)} y2={sy(0)} x1={0} x2={W} stroke="var(--c-ink-2)" strokeWidth={1.5} />
        {segs.map((p, i) => <polyline key={i} points={p} fill="none" stroke="var(--c-info)" strokeWidth={3} strokeLinejoin="round" />)}
      </svg>
      <div className="flex flex-wrap gap-3 text-sm items-center">
        <span>x from</span><input aria-label="x minimum" type="number" className="input w-16" value={xr[0]} onChange={(e) => setXr([Math.min(Number(e.target.value), xr[1] - 1), xr[1]])} />
        <span>to</span><input aria-label="x maximum" type="number" className="input w-16" value={xr[1]} onChange={(e) => setXr([xr[0], Math.max(Number(e.target.value), xr[0] + 1)])} />
        <span>y from</span><input aria-label="y minimum" type="number" className="input w-16" value={yr[0]} onChange={(e) => setYr([Math.min(Number(e.target.value), yr[1] - 1), yr[1]])} />
        <span>to</span><input aria-label="y maximum" type="number" className="input w-16" value={yr[1]} onChange={(e) => setYr([yr[0], Math.max(Number(e.target.value), yr[0] + 1)])} />
      </div>
      <Button variant="primary" disabled={!!err} onClick={() => api.place([{ id: uid('g'), type: 'custom', customType: 'teaching-tools/function-graph', x: 0, y: 0, w: 520, h: 380, expr, xRange: xr, yRange: yr }], 'Graph')}>Put graph on board</Button>
      <p className="text-xs text-ink-3">Uses the same safe evaluator as the calculators. Tap a suggestion or type your own function of x.</p>
    </div>
  );
}
