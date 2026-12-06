/**
 * Prototype of @cat/teaching-tools. Exposes: the catalogue, instrument overlays (ruler, protractor),
 * the timer widget, and the function-graph custom element renderer. Each kind maps to the
 * canvas-document-schema rule: instruments and widgets are not persisted; elements are.
 */
import {
  Box, Calculator, Clock, Compass, Pause, Play, Pi, RotateCcw, Ruler, Search, Sigma, Spline, Timer, Triangle, X, GripHorizontal,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import type { Constrain } from '../canvas-engine/CanvasView';
import { Button, cx, IconButton, Segmented } from '../ui';

export type ToolKind = 'instrument' | 'widget' | 'element';
export interface CatalogueEntry {
  id: string; name: string; kind: ToolKind; icon: ReactNode; group: 'Measure and construct' | 'Classroom' | 'Visualise';
  summary: string; interaction: string; inPrototype: boolean;
}
export const KIND_COPY: Record<ToolKind, { label: string; hint: string; badge: string }> = {
  instrument: { label: 'Instrument', hint: 'Not saved; the lines you draw with it are', badge: 'badge-info' },
  widget: { label: 'Widget', hint: 'Floats over the board; not saved', badge: 'badge' },
  element: { label: 'Board element', hint: 'Saved on the page like any drawing', badge: 'badge-primary' },
};

export const CATALOGUE: CatalogueEntry[] = [
  { id: 'ruler', name: 'Ruler', kind: 'instrument', icon: <Ruler />, group: 'Measure and construct', inPrototype: true,
    summary: 'Draw perfectly straight lines and measure in centimetres.',
    interaction: 'Drag the body to move it. Drag the round handle to rotate (snaps to 15°). Start a pen stroke on the top edge and it locks to the edge.' },
  { id: 'protractor', name: 'Protractor', kind: 'instrument', icon: <Triangle />, group: 'Measure and construct', inPrototype: true,
    summary: 'Measure and construct angles from 0° to 180°.',
    interaction: 'Drag the base to move it. Drag the arm to read an angle; the readout updates live in large type for the back of the room.' },
  { id: 'compass', name: 'Compass', kind: 'instrument', icon: <Compass />, group: 'Measure and construct', inPrototype: false,
    summary: 'Draw arcs and circles with an exact radius.',
    interaction: 'Place the needle, drag the pencil leg to set the radius (shown in cm), then sweep to draw an arc. The arc is saved as normal ink.' },
  { id: 'set-square', name: 'Set square', kind: 'instrument', icon: <Triangle />, group: 'Measure and construct', inPrototype: false,
    summary: '45° and 30°/60° triangles for parallel and perpendicular lines.',
    interaction: 'Same handles as the ruler. A toggle switches between the two triangles. Both edges accept ink snapping.' },
  { id: 'timer', name: 'Timer', kind: 'widget', icon: <Timer />, group: 'Classroom', inPrototype: true,
    summary: 'Countdown with presets, readable across the room.',
    interaction: 'Pick a preset or type minutes, then start. It keeps time from timestamps, so it stays accurate when the tab is busy. Optional chime after a tap.' },
  { id: 'stopwatch', name: 'Stopwatch', kind: 'widget', icon: <Clock />, group: 'Classroom', inPrototype: false,
    summary: 'Count up with laps for experiments and races.',
    interaction: 'Start, lap and reset. Laps list below the time with differences.' },
  { id: 'calculator', name: 'Calculator', kind: 'widget', icon: <Calculator />, group: 'Classroom', inPrototype: false,
    summary: 'A basic four-function calculator.',
    interaction: 'Large keys for touch, full keyboard input, and the result is announced to screen readers.' },
  { id: 'sci-calc', name: 'Scientific calculator', kind: 'widget', icon: <Sigma />, group: 'Classroom', inPrototype: false,
    summary: 'Trigonometry, logarithms, powers and memory; degrees or radians.',
    interaction: 'Expression line on top, result below. Errors such as "√ of a negative number" are explained in words.' },
  { id: 'graph', name: 'Function graph', kind: 'element', icon: <Spline />, group: 'Visualise', inPrototype: true,
    summary: 'Plot one or more functions on a resizable grid.',
    interaction: 'Type y = …; the graph is inserted on the page and can be moved, resized and annotated like any element.' },
  { id: 'math', name: 'Equation', kind: 'element', icon: <Pi />, group: 'Visualise', inPrototype: false,
    summary: 'Typeset maths with a visual editor or LaTeX.',
    interaction: 'An equation editor with a symbol palette; the result renders crisply at any zoom.' },
  { id: 'model-3d', name: '3D model', kind: 'element', icon: <Box />, group: 'Visualise', inPrototype: false,
    summary: 'Rotate solids, molecules and anatomy models.',
    interaction: 'Drag to orbit, pinch to zoom. The camera angle is saved with the board so the lesson opens on the same view.' },
];

/* ---------- Library (panel content) ---------- */
export function ToolLibrary({ open, onPick }: { open: string[]; onPick: (id: string) => void }) {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'all' | ToolKind>('all');
  const list = CATALOGUE.filter((t) => (kind === 'all' || t.kind === kind) && (t.name + t.summary).toLowerCase().includes(q.toLowerCase()));
  const groups = [...new Set(list.map((t) => t.group))];
  return (
    <div className="grid gap-4 p-4">
      <label className="relative block">
        <span className="sr-only">Search teaching tools</span>
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-3" />
        <input id="tool-search" className="input pl-9" placeholder="Search tools" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <Segmented label="Filter by kind" value={kind} onChange={setKind}
        options={[{ value: 'all', label: 'All' }, { value: 'instrument', label: 'Instruments' }, { value: 'widget', label: 'Widgets' }, { value: 'element', label: 'Elements' }]} />
      {groups.map((g) => (
        <section key={g} className="grid gap-2">
          <h3 className="eyebrow">{g}</h3>
          <ul className="grid gap-2">
            {list.filter((t) => t.group === g).map((t) => {
              const isOpen = open.includes(t.id);
              return (
                <li key={t.id}>
                  <button type="button" onClick={() => onPick(t.id)} aria-pressed={isOpen}
                    className={cx('card card-interactive w-full text-left p-3 flex gap-3 items-start', isOpen && 'border-primary bg-primary-soft')}>
                    <span className="w-10 h-10 rounded-md grid place-items-center bg-surface-2 text-ink flex-none [&>svg]:w-5 [&>svg]:h-5">{t.icon}</span>
                    <span className="grid gap-1 min-w-0 flex-1">
                      <span className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm">{t.name}</span>
                        <span className={cx('badge', KIND_COPY[t.kind].badge)}>{KIND_COPY[t.kind].label}</span>
                        {isOpen && <span className="badge badge-success">On board</span>}
                      </span>
                      <span className="text-xs text-ink-2">{t.summary}</span>
                      {!t.inPrototype && <span className="text-xs text-ink-3 italic">Interaction spec only in this prototype</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <p className="text-xs text-ink-3">Instruments and widgets are not saved with the board. Marks made with them, and board elements, are.</p>
    </div>
  );
}

/* ---------- Ruler (world-space instrument) ---------- */
export interface RulerState { x: number; y: number; angle: number; length: number }
const PX_PER_CM = 37.8; // CSS px at 96 dpi, world units = CSS px at zoom 1

export function rulerConstraint(r: RulerState): (start: [number, number]) => Constrain | null {
  return ([sx, sy]) => {
    const c = Math.cos(r.angle), s = Math.sin(r.angle);
    const lx = (sx - r.x) * c + (sy - r.y) * s, ly = -(sx - r.x) * s + (sy - r.y) * c;
    if (Math.abs(ly) > 22 || lx < -10 || lx > r.length + 10) return null;
    return ([px, py]) => { const t = Math.max(0, Math.min(r.length, (px - r.x) * c + (py - r.y) * s)); return [r.x + t * c, r.y + t * s]; };
  };
}

function useWorldDrag(z: number, onDelta: (dx: number, dy: number, e: PointerEvent) => void) {
  return (e: React.PointerEvent) => {
    e.stopPropagation(); e.preventDefault();
    let lx = e.clientX, ly = e.clientY;
    const move = (ev: PointerEvent) => { onDelta((ev.clientX - lx) / z, (ev.clientY - ly) / z, ev); lx = ev.clientX; ly = ev.clientY; };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
}

export function RulerOverlay({ r, z, onChange, svgToWorld }: { r: RulerState; z: number; onChange: (r: RulerState) => void; svgToWorld: (cx: number, cy: number) => [number, number] }) {
  const H = 72;
  const startMove = useWorldDrag(z, (dx, dy) => onChange({ ...r, x: r.x + dx, y: r.y + dy }));
  const startRotate = (e: React.PointerEvent) => {
    e.stopPropagation(); e.preventDefault();
    const move = (ev: PointerEvent) => {
      const [wx, wy] = svgToWorld(ev.clientX, ev.clientY);
      let a = Math.atan2(wy - r.y, wx - r.x);
      if (!ev.shiftKey) { const step = Math.PI / 12; const snapped = Math.round(a / step) * step; if (Math.abs(snapped - a) < 0.05) a = snapped; }
      onChange({ ...r, angle: a });
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const cm = Math.floor(r.length / PX_PER_CM);
  const deg = ((Math.round((r.angle * 180) / Math.PI) % 360) + 360) % 360;
  return (
    <g transform={`translate(${r.x} ${r.y}) rotate(${(r.angle * 180) / Math.PI})`}>
      <rect x={-12} y={0} width={r.length + 24} height={H} rx={8} fill="var(--c-surface)" fillOpacity={0.82} stroke="var(--c-line-strong)" strokeWidth={1}
        style={{ cursor: 'move', filter: 'drop-shadow(0 4px 10px rgba(0,0,0,.18))' }} onPointerDown={startMove} />
      <line x1={0} x2={r.length} y1={0} y2={0} stroke="var(--c-primary)" strokeWidth={2} pointerEvents="none" />
      {Array.from({ length: cm * 10 + 1 }, (_, i) => {
        const x = (i * PX_PER_CM) / 10; const major = i % 10 === 0, half = i % 5 === 0;
        return <line key={i} x1={x} x2={x} y1={0} y2={major ? 22 : half ? 15 : 9} stroke="var(--c-ink)" strokeWidth={major ? 1.4 : 0.8} pointerEvents="none" />;
      })}
      {Array.from({ length: cm + 1 }, (_, i) => (
        <text key={i} x={i * PX_PER_CM} y={38} fontSize={13} textAnchor="middle" fill="var(--c-ink-2)" pointerEvents="none" style={{ fontFamily: 'var(--font-mono)' }}>{i}</text>
      ))}
      <text x={r.length / 2} y={60} fontSize={12} textAnchor="middle" fill="var(--c-ink-3)" pointerEvents="none" style={{ fontFamily: 'var(--font-ui)', fontWeight: 600 }}>
        cm · {deg}° · draw along the top edge
      </text>
      <g transform={`translate(${r.length + 34} ${H / 2})`} style={{ cursor: 'grab' }} onPointerDown={startRotate} role="button" aria-label="Rotate ruler">
        <circle r={18} fill="var(--c-primary)" />
        <path d="M -6 -3 A 7 7 0 1 1 -3 6" fill="none" stroke="var(--c-on-primary)" strokeWidth={2} strokeLinecap="round" />
        <path d="M -9 -6 L -6 -3 L -2 -6" fill="none" stroke="var(--c-on-primary)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </g>
  );
}

/* ---------- Protractor ---------- */
export interface ProtractorState { x: number; y: number; arm: number /* radians, 0..PI measured anticlockwise */ }
export function ProtractorOverlay({ p, z, onChange, svgToWorld }: { p: ProtractorState; z: number; onChange: (p: ProtractorState) => void; svgToWorld: (cx: number, cy: number) => [number, number] }) {
  const R = 200;
  const startMove = useWorldDrag(z, (dx, dy) => onChange({ ...p, x: p.x + dx, y: p.y + dy }));
  const startArm = (e: React.PointerEvent) => {
    e.stopPropagation(); e.preventDefault();
    const move = (ev: PointerEvent) => {
      const [wx, wy] = svgToWorld(ev.clientX, ev.clientY);
      let a = Math.atan2(-(wy - p.y), wx - p.x); a = Math.max(0, Math.min(Math.PI, a));
      onChange({ ...p, arm: Math.round((a * 180) / Math.PI) * (Math.PI / 180) });
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const deg = Math.round((p.arm * 180) / Math.PI);
  const ax = Math.cos(p.arm) * (R + 30), ay = -Math.sin(p.arm) * (R + 30);
  return (
    <g transform={`translate(${p.x} ${p.y})`}>
      <path d={`M ${-R} 0 A ${R} ${R} 0 0 1 ${R} 0 Z`} fill="var(--c-surface)" fillOpacity={0.8} stroke="var(--c-line-strong)"
        style={{ cursor: 'move', filter: 'drop-shadow(0 4px 10px rgba(0,0,0,.18))' }} onPointerDown={startMove} />
      {Array.from({ length: 181 }, (_, i) => {
        const a = (i * Math.PI) / 180; const len = i % 10 === 0 ? 18 : i % 5 === 0 ? 12 : 6;
        return <line key={i} x1={Math.cos(a) * R} y1={-Math.sin(a) * R} x2={Math.cos(a) * (R - len)} y2={-Math.sin(a) * (R - len)} stroke="var(--c-ink)" strokeWidth={i % 10 === 0 ? 1.3 : 0.7} pointerEvents="none" />;
      })}
      {Array.from({ length: 19 }, (_, i) => { const a = (i * 10 * Math.PI) / 180; return (
        <text key={i} x={Math.cos(a) * (R - 34)} y={-Math.sin(a) * (R - 34) + 4} fontSize={11} textAnchor="middle" fill="var(--c-ink-2)" pointerEvents="none" style={{ fontFamily: 'var(--font-mono)' }}>{i * 10}</text>
      ); })}
      <path d={`M ${R * 0.42} 0 A ${R * 0.42} ${R * 0.42} 0 0 0 ${Math.cos(p.arm) * R * 0.42} ${-Math.sin(p.arm) * R * 0.42}`} fill="none" stroke="var(--c-chalk)" strokeWidth={6} strokeLinecap="round" pointerEvents="none" />
      <line x1={0} y1={0} x2={ax} y2={ay} stroke="var(--c-primary)" strokeWidth={3} pointerEvents="none" />
      <circle cx={ax} cy={ay} r={16} fill="var(--c-primary)" style={{ cursor: 'grab' }} onPointerDown={startArm} aria-label="Protractor arm" />
      <circle r={5} fill="var(--c-primary)" pointerEvents="none" />
      <text x={0} y={-R * 0.55} textAnchor="middle" fontSize={40} fontWeight={700} fill="var(--c-ink)" pointerEvents="none" style={{ fontFamily: 'var(--font-mono)' }}>{deg}°</text>
    </g>
  );
}

/* ---------- Timer widget (screen space, floating) ---------- */
export function TimerWidget({ onClose, large }: { onClose: () => void; large: boolean }) {
  const [duration, setDuration] = useState(5 * 60_000);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [remainingPaused, setRemainingPaused] = useState<number>(5 * 60_000);
  const [, force] = useState(0);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!endsAt) return; const t = window.setInterval(() => force((n) => n + 1), 200); return () => window.clearInterval(t); }, [endsAt]);
  const remaining = endsAt ? Math.max(0, endsAt - Date.now()) : remainingPaused;
  const done = endsAt !== null && remaining === 0;
  const mm = Math.floor(remaining / 60000), ss = Math.floor((remaining % 60000) / 1000);
  const pct = duration ? remaining / duration : 0;
  const preset = (m: number) => { setDuration(m * 60_000); setRemainingPaused(m * 60_000); setEndsAt(null); };
  const startDrag = (e: React.PointerEvent) => {
    const box = ref.current!.getBoundingClientRect(); const ox = e.clientX - box.left, oy = e.clientY - box.top;
    const move = (ev: PointerEvent) => setPos({ x: ev.clientX - ox, y: ev.clientY - oy });
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const live = done ? 'Time is up' : `${mm} minutes remaining`;
  return (
    <div ref={ref} role="dialog" aria-label="Timer" className={cx('tray fixed slide-in-up grid gap-3 p-3', done && 'ring-4 ring-[var(--c-chalk)]')}
      style={{ zIndex: 25, width: large ? 360 : 280, ...(pos ? { left: pos.x, top: pos.y } : { right: 'max(16px, env(safe-area-inset-right))', top: 76 }) }}>
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Move timer" className="icon-btn cursor-grab touch-none" onPointerDown={startDrag}><GripHorizontal /></button>
        <span className="font-semibold text-sm flex-1">Timer</span>
        <IconButton label="Close timer" onClick={onClose}><X /></IconButton>
      </div>
      <div className="relative grid place-items-center py-1">
        <svg viewBox="0 0 120 120" className="w-full max-w-[200px]" aria-hidden="true">
          <circle cx={60} cy={60} r={52} fill="none" stroke="var(--c-surface-3)" strokeWidth={8} />
          <circle cx={60} cy={60} r={52} fill="none" stroke={done ? 'var(--c-chalk)' : 'var(--c-primary)'} strokeWidth={8} strokeLinecap="round"
            strokeDasharray={`${pct * 326.7} 326.7`} transform="rotate(-90 60 60)" />
        </svg>
        <div className="absolute font-mono tabular font-semibold" style={{ fontSize: large ? 52 : 40 }}>{String(mm).padStart(2, '0')}:{String(ss).padStart(2, '0')}</div>
      </div>
      <div className="sr-only" aria-live="polite">{live}</div>
      <div className="flex flex-wrap gap-1.5 justify-center">
        {[1, 3, 5, 10, 15].map((m) => <Button key={m} size="sm" variant={duration === m * 60_000 ? 'primary' : 'secondary'} onClick={() => preset(m)}>{m} min</Button>)}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {endsAt && !done
          ? <Button variant="primary" icon={<Pause />} onClick={() => { setRemainingPaused(remaining); setEndsAt(null); }}>Pause</Button>
          : <Button variant="primary" icon={<Play />} disabled={remaining === 0 && !done} onClick={() => setEndsAt(Date.now() + (done ? duration : remaining))}>{done ? 'Restart' : 'Start'}</Button>}
        <Button icon={<RotateCcw />} onClick={() => { setEndsAt(null); setRemainingPaused(duration); }}>Reset</Button>
      </div>
    </div>
  );
}

// The function-graph element renderer lives in graph.tsx (imported for its side effect).
import './graph';
