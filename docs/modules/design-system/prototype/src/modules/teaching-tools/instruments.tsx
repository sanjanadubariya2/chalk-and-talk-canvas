/**
 * Set square and compass: world-space instruments (not saved with the board). Marks made with them are
 * ordinary strokes, as agreed in the catalogue (canvas-document-schema §4.7 note).
 */
import { useState } from 'react';
import type { Constrain } from '../canvas-engine/CanvasView';

const PX_PER_CM = 37.8;
type ToWorld = (cx: number, cy: number) => [number, number];

function drag(onMove: (ev: PointerEvent) => void, onEnd?: () => void) {
  return (e: React.PointerEvent) => {
    e.stopPropagation(); e.preventDefault();
    const move = (ev: PointerEvent) => onMove(ev);
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); onEnd?.(); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
}

/* ---------------- Set square ---------------- */
export interface SetSquareState { x: number; y: number; angle: number; size: number; kind: '45' | '30-60' }

function squarePoints(s: SetSquareState): [number, number][] {
  const a = s.size, b = s.kind === '45' ? s.size : s.size * Math.tan(Math.PI / 6) * 1.0;
  return [[0, 0], [a, 0], [0, -b]];
}
function toWorldPt(s: SetSquareState, [lx, ly]: [number, number]): [number, number] {
  const c = Math.cos(s.angle), sn = Math.sin(s.angle);
  return [s.x + lx * c - ly * sn, s.y + lx * sn + ly * c];
}
function toLocal(s: SetSquareState, x: number, y: number): [number, number] {
  const c = Math.cos(s.angle), sn = Math.sin(s.angle), dx = x - s.x, dy = y - s.y;
  return [dx * c + dy * sn, -dx * sn + dy * c];
}

/** Ink that starts within 22 units of any edge is projected onto that edge. */
export function setSquareConstraint(s: SetSquareState): (start: [number, number]) => Constrain | null {
  const [A, B, C] = squarePoints(s);
  const edges: [[number, number], [number, number]][] = [[A!, B!], [A!, C!], [B!, C!]];
  return ([sx, sy]) => {
    const p = toLocal(s, sx, sy);
    for (const [e0, e1] of edges) {
      const dx = e1[0] - e0[0], dy = e1[1] - e0[1], l2 = dx * dx + dy * dy;
      const t = ((p[0] - e0[0]) * dx + (p[1] - e0[1]) * dy) / l2;
      const qx = e0[0] + t * dx, qy = e0[1] + t * dy;
      if (t >= -0.05 && t <= 1.05 && Math.hypot(p[0] - qx, p[1] - qy) < 22) {
        return ([x, y]) => {
          const q = toLocal(s, x, y);
          const tt = Math.max(0, Math.min(1, ((q[0] - e0[0]) * dx + (q[1] - e0[1]) * dy) / l2));
          return toWorldPt(s, [e0[0] + tt * dx, e0[1] + tt * dy]);
        };
      }
    }
    return null;
  };
}

export function SetSquareOverlay({ s, z, onChange, toWorld }: { s: SetSquareState; z: number; onChange: (s: SetSquareState) => void; toWorld: ToWorld }) {
  const [A, B, C] = squarePoints(s);
  const deg = (s.angle * 180) / Math.PI;
  const inset = 0.32;
  const inner = [A!, B!, C!].map(([x, y]) => [x * (1 - inset) + (s.size * inset) / 3.2, y * (1 - inset) - (s.size * inset) / 5.2]);
  let last: [number, number] | null = null;
  const startMove = drag((ev) => {
    const w = toWorld(ev.clientX, ev.clientY);
    if (last) onChange({ ...s, x: s.x + w[0] - last[0], y: s.y + w[1] - last[1] });
    last = w;
  }, () => { last = null; });
  const startRotate = drag((ev) => {
    const [wx, wy] = toWorld(ev.clientX, ev.clientY);
    let a = Math.atan2(wy - s.y, wx - s.x);
    const step = Math.PI / 12, snap = Math.round(a / step) * step; if (Math.abs(snap - a) < 0.05) a = snap;
    onChange({ ...s, angle: a });
  });
  const ticks = Math.floor(s.size / PX_PER_CM);
  return (
    <g transform={`translate(${s.x} ${s.y}) rotate(${deg})`}>
      <path d={`M ${A![0]} ${A![1]} L ${B![0]} ${B![1]} L ${C![0]} ${C![1]} Z M ${inner.map((p) => p.join(' ')).join(' L ')} Z`}
        fillRule="evenodd" fill="var(--c-surface)" fillOpacity={0.78} stroke="var(--c-line-strong)" strokeWidth={1 / z}
        style={{ cursor: 'move', filter: 'drop-shadow(0 4px 10px rgba(0,0,0,.18))' }} onPointerDown={(e) => { last = toWorld(e.clientX, e.clientY); startMove(e); }} />
      {Array.from({ length: ticks + 1 }, (_, i) => (
        <g key={i} pointerEvents="none">
          <line x1={i * PX_PER_CM} x2={i * PX_PER_CM} y1={0} y2={-12} stroke="var(--c-ink)" strokeWidth={1.2} />
          <text x={i * PX_PER_CM} y={-18} fontSize={11} textAnchor="middle" fill="var(--c-ink-2)" style={{ fontFamily: 'var(--font-mono)' }}>{i}</text>
        </g>
      ))}
      <path d={`M 26 0 A 26 26 0 0 0 0 -26`} fill="none" stroke="var(--c-chalk)" strokeWidth={3} pointerEvents="none" />
      <text x={30} y={-30} fontSize={13} fill="var(--c-ink-2)" pointerEvents="none" style={{ fontFamily: 'var(--font-ui)', fontWeight: 700 }}>90°</text>
      <text x={B![0] - 64} y={-8} fontSize={13} fill="var(--c-ink-2)" pointerEvents="none" style={{ fontFamily: 'var(--font-ui)', fontWeight: 700 }}>{s.kind === '45' ? '45°' : '30°'}</text>
      <text x={8} y={C![1] + 40} fontSize={13} fill="var(--c-ink-2)" pointerEvents="none" style={{ fontFamily: 'var(--font-ui)', fontWeight: 700 }}>{s.kind === '45' ? '45°' : '60°'}</text>
      <g transform={`translate(${s.size * 0.18} ${C![1] * 0.5})`} style={{ cursor: 'pointer' }} role="button" aria-label="Switch set square between 45 degrees and 30-60 degrees"
        onPointerDown={(e) => { e.stopPropagation(); onChange({ ...s, kind: s.kind === '45' ? '30-60' : '45' }); }}>
        <rect x={-4} y={-15} width={74} height={22} rx={11} fill="var(--c-primary)" />
        <text x={33} y={1} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--c-on-primary)" style={{ fontFamily: 'var(--font-ui)' }}>{s.kind === '45' ? '→ 30/60' : '→ 45°'}</text>
      </g>
      <g transform={`translate(${B![0] + 26} 0)`} style={{ cursor: 'grab' }} onPointerDown={startRotate} role="button" aria-label="Rotate set square">
        <circle r={16} fill="var(--c-primary)" />
        <path d="M -5 -3 A 6 6 0 1 1 -3 5" fill="none" stroke="var(--c-on-primary)" strokeWidth={2} strokeLinecap="round" />
      </g>
    </g>
  );
}

/* ---------------- Compass ---------------- */
export interface CompassState { cx: number; cy: number; r: number; a: number; mode: 'draw' | 'radius' }

export function CompassOverlay({ c, z, onChange, toWorld, inkColor, inkSize, onArc }: {
  c: CompassState; z: number; onChange: (c: CompassState) => void; toWorld: ToWorld;
  inkColor: string; inkSize: number; onArc: (points: number[][]) => void;
}) {
  const [arcPts, setArcPts] = useState<number[][] | null>(null);
  const px = c.cx + Math.cos(c.a) * c.r, py = c.cy + Math.sin(c.a) * c.r;
  const hx = (c.cx + px) / 2 - Math.sin(c.a) * c.r * 0.25 - 0, hy = (c.cy + py) / 2 - Math.abs(Math.cos(c.a)) * c.r * 0.35 - c.r * 0.15;
  let last: [number, number] | null = null;
  const moveNeedle = drag((ev) => {
    const w = toWorld(ev.clientX, ev.clientY);
    if (last) onChange({ ...c, cx: c.cx + w[0] - last[0], cy: c.cy + w[1] - last[1] });
    last = w;
  }, () => { last = null; });
  const pencil = (e: React.PointerEvent) => {
    e.stopPropagation(); e.preventDefault();
    let prev = c.a, acc = c.a;
    const pts: number[][] = [[px, py, 0.5]];
    const move = (ev: PointerEvent) => {
      const [wx, wy] = toWorld(ev.clientX, ev.clientY);
      const ang = Math.atan2(wy - c.cy, wx - c.cx);
      if (c.mode === 'radius') { onChange({ ...c, a: ang, r: Math.max(20, Math.hypot(wx - c.cx, wy - c.cy)) }); return; }
      let d = ang - prev; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
      const steps = Math.max(1, Math.ceil(Math.abs(d) / 0.03));
      for (let i = 1; i <= steps; i++) { const t = acc + (d * i) / steps; pts.push([c.cx + Math.cos(t) * c.r, c.cy + Math.sin(t) * c.r, 0.5]); }
      acc += d; prev = ang;
      onChange({ ...c, a: ang });
      setArcPts([...pts]);
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      if (c.mode === 'draw' && pts.length > 3) onArc(pts);
      setArcPts(null);
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const cm = (c.r / PX_PER_CM).toFixed(1);
  return (
    <g>
      <circle cx={c.cx} cy={c.cy} r={c.r} fill="none" stroke="var(--c-primary)" strokeOpacity={0.35} strokeWidth={1 / z} strokeDasharray={`${6 / z} ${6 / z}`} pointerEvents="none" />
      {arcPts && <polyline points={arcPts.map((p) => `${p[0]},${p[1]}`).join(' ')} fill="none" stroke={inkColor} strokeWidth={inkSize} strokeLinecap="round" opacity={0.8} pointerEvents="none" />}
      {/* legs */}
      <line x1={c.cx} y1={c.cy} x2={hx} y2={hy} stroke="var(--c-ink-2)" strokeWidth={6} strokeLinecap="round" pointerEvents="none" />
      <line x1={px} y1={py} x2={hx} y2={hy} stroke="var(--c-ink-2)" strokeWidth={6} strokeLinecap="round" pointerEvents="none" />
      <circle cx={hx} cy={hy} r={9} fill="var(--c-surface)" stroke="var(--c-ink-2)" strokeWidth={3} pointerEvents="none" />
      {/* needle: drag to move */}
      <g style={{ cursor: 'move' }} onPointerDown={(e) => { last = toWorld(e.clientX, e.clientY); moveNeedle(e); }} role="button" aria-label="Compass needle: drag to move">
        <circle cx={c.cx} cy={c.cy} r={16} fill="var(--c-surface)" fillOpacity={0.9} stroke="var(--c-ink)" strokeWidth={2} />
        <circle cx={c.cx} cy={c.cy} r={3} fill="var(--c-ink)" />
      </g>
      {/* pencil: drag to draw (or to set the radius) */}
      <g style={{ cursor: 'crosshair' }} onPointerDown={pencil} role="button" aria-label={c.mode === 'draw' ? 'Compass pencil: drag around to draw an arc' : 'Compass pencil: drag to set the radius'}>
        <circle cx={px} cy={py} r={18} fill="var(--c-primary)" />
        <circle cx={px} cy={py} r={4} fill="var(--c-on-primary)" />
      </g>
      {/* readout and mode switch */}
      <g transform={`translate(${c.cx + 24} ${c.cy + 30}) scale(${1 / Math.max(0.6, z)})`}>
        <rect width={196} height={34} rx={17} fill="var(--c-surface)" stroke="var(--c-line-strong)" />
        <text x={14} y={22} fontSize={14} fontWeight={700} fill="var(--c-ink)" style={{ fontFamily: 'var(--font-mono)' }} pointerEvents="none">r = {cm} cm</text>
        <g style={{ cursor: 'pointer' }} role="button" aria-label={c.mode === 'draw' ? 'Switch to setting the radius' : 'Switch to drawing'}
          onPointerDown={(e) => { e.stopPropagation(); onChange({ ...c, mode: c.mode === 'draw' ? 'radius' : 'draw' }); }}>
          <rect x={96} y={4} width={94} height={26} rx={13} fill={c.mode === 'draw' ? 'var(--c-primary)' : 'var(--c-chalk)'} />
          <text x={143} y={22} textAnchor="middle" fontSize={12.5} fontWeight={700} fill={c.mode === 'draw' ? 'var(--c-on-primary)' : '#1d2416'} style={{ fontFamily: 'var(--font-ui)' }}>
            {c.mode === 'draw' ? 'Drawing' : 'Set radius'}
          </text>
        </g>
      </g>
    </g>
  );
}
