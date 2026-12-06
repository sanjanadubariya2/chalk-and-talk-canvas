/**
 * Geometry tools: triangle solver (draws to scale), area and volume with formulas, coordinate geometry,
 * and nets of solids. Lengths are centimetres on the board (1 cm = 37.8 px at 100 %).
 */
import { useMemo, useState } from 'react';
import { arc, handStroke, PX_PER_CM, uid, type El, type GraphEl } from '../canvas-engine/model';
import type { BoardApi } from '../canvas-engine/plugin';
import { Button, cx } from '../ui';
import { L, lookFor, R, T } from './builders';
import { formatNumber } from './math-engine';
import { ElementsPreview } from './preview';

const f = (v: number, dp = 2) => formatNumber(Number(v.toFixed(dp)));
const rad = (d: number) => (d * Math.PI) / 180, deg = (r: number) => (r * 180) / Math.PI;
const Num = ({ label, value, set, unit }: { label: string; value: number; set: (v: number) => void; unit?: string }) => (
  <label className="grid gap-0.5 text-xs text-ink-3">{label}<span className="flex items-center gap-1"><input type="number" min={0} step="any" aria-label={label} className="input !min-h-0 h-9 font-mono text-sm w-full" value={value} onChange={(e) => set(Number(e.target.value))} />{unit && <span aria-hidden="true">{unit}</span>}</span></label>
);

/* ---------------- Triangle solver ---------------- */
type TriMode = 'sss' | 'sas' | 'asa' | 'right';
interface Tri { a: number; b: number; c: number; A: number; B: number; C: number }
export function solveTriangle(mode: TriMode, v: Record<string, number>): { tri?: Tri; steps: string[]; error?: string } {
  const steps: string[] = [];
  let a = v.a ?? 0, b = v.b ?? 0, c = v.c ?? 0, A = v.A ?? 0, B = v.B ?? 0, C = v.C ?? 0;
  if (mode === 'sss') {
    if (!(a > 0 && b > 0 && c > 0)) return { steps, error: 'Enter three positive sides.' };
    if (a + b <= c || a + c <= b || b + c <= a) return { steps, error: 'These sides do not make a triangle: any two sides must add up to more than the third.' };
    A = deg(Math.acos((b * b + c * c - a * a) / (2 * b * c))); B = deg(Math.acos((a * a + c * c - b * b) / (2 * a * c))); C = 180 - A - B;
    steps.push(`Cosine rule: cos A = (b² + c² − a²) ÷ 2bc → A = ${f(A, 1)}°`, `cos B = (a² + c² − b²) ÷ 2ac → B = ${f(B, 1)}°`, `C = 180° − A − B = ${f(C, 1)}°`);
  } else if (mode === 'sas') {
    if (!(a > 0 && b > 0 && C > 0 && C < 180)) return { steps, error: 'Enter sides a and b and the angle C between them (under 180°).' };
    c = Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(rad(C)));
    steps.push(`Cosine rule: c² = a² + b² − 2ab cos C → c = ${f(c)}`);
    A = deg(Math.acos((b * b + c * c - a * a) / (2 * b * c))); B = 180 - A - C;
    steps.push(`cos A = (b² + c² − a²) ÷ 2bc → A = ${f(A, 1)}°`, `B = 180° − A − C = ${f(B, 1)}°`);
  } else if (mode === 'asa') {
    if (!(A > 0 && B > 0 && A + B < 180 && c > 0)) return { steps, error: 'Enter angles A and B (together under 180°) and the side c between them.' };
    C = 180 - A - B;
    a = (c * Math.sin(rad(A))) / Math.sin(rad(C)); b = (c * Math.sin(rad(B))) / Math.sin(rad(C));
    steps.push(`C = 180° − A − B = ${f(C, 1)}°`, `Sine rule: a = c sin A ÷ sin C = ${f(a)}`, `b = c sin B ÷ sin C = ${f(b)}`);
  } else {
    C = 90;
    const known = [a > 0, b > 0, c > 0].filter(Boolean).length;
    if (known !== 2) return { steps, error: 'Enter exactly two of: leg a, leg b, hypotenuse c.' };
    if (c > 0 && (a >= c || b >= c)) return { steps, error: 'The hypotenuse must be the longest side.' };
    if (!(c > 0)) { c = Math.hypot(a, b); steps.push(`Pythagoras: c² = a² + b² = ${f(a * a)} + ${f(b * b)} → c = ${f(c)}`); }
    else if (!(a > 0)) { a = Math.sqrt(c * c - b * b); steps.push(`Pythagoras: a² = c² − b² = ${f(c * c)} − ${f(b * b)} → a = ${f(a)}`); }
    else { b = Math.sqrt(c * c - a * a); steps.push(`Pythagoras: b² = c² − a² = ${f(c * c)} − ${f(a * a)} → b = ${f(b)}`); }
    A = deg(Math.asin(a / c)); B = 90 - A;
    steps.push(`sin A = a ÷ c → A = ${f(A, 1)}°`, `B = 90° − A = ${f(B, 1)}°`);
  }
  const area = 0.5 * a * b * Math.sin(rad(C));
  const sides = [a, b, c].map((x) => Number(x.toFixed(4))), angles = [A, B, C];
  const kind = new Set(sides).size === 1 ? 'equilateral' : new Set(sides).size === 2 ? 'isosceles' : 'scalene';
  const angleKind = angles.some((x) => Math.abs(x - 90) < 1e-6) ? 'right-angled' : angles.some((x) => x > 90) ? 'obtuse' : 'acute';
  steps.push(`Area = ½ab sin C = ${f(area)}`, `Perimeter = ${f(a + b + c)}`, `An ${angleKind === 'acute' || angleKind === 'obtuse' ? angleKind : angleKind}, ${kind} triangle`.replace('An right', 'A right'));
  return { tri: { a, b, c, A, B, C }, steps };
}
function triangleEls(t: Tri, ink: string, accent: string, unit: string): { els: El[]; scaleNote: string } {
  const max = Math.max(t.a, t.b, t.c); const cm = max > 14 ? 14 / max : 1; const s = cm * PX_PER_CM;
  const Ax = 0, Ay = 0, Bx = t.c * s, By = 0, Cx = t.b * Math.cos(rad(t.A)) * s, Cy = -t.b * Math.sin(rad(t.A)) * s;
  const els: El[] = [L(Ax, Ay, Bx, By, ink), L(Bx, By, Cx, Cy, ink), L(Cx, Cy, Ax, Ay, ink)];
  const gx = (Ax + Bx + Cx) / 3, gy = (Ay + By + Cy) / 3;
  const out = (x: number, y: number, d: number): [number, number] => { const dx = x - gx, dy = y - gy, n = Math.hypot(dx, dy) || 1; return [x + (dx / n) * d, y + (dy / n) * d]; };
  ([['A', Ax, Ay, t.A], ['B', Bx, By, t.B], ['C', Cx, Cy, t.C]] as const).forEach(([n, x, y, ang]) => { const [lx, ly] = out(x, y, 30); els.push(T(n, lx, ly + 10, 28, ink, { align: 'center', bold: true, italic: true })); const [ax, ay] = out(x, y, -52); els.push(T(`${f(ang, 1)}°`, ax, ay + 8, 18, accent, { align: 'center' })); });
  ([['a', Bx, By, Cx, Cy, t.a], ['b', Cx, Cy, Ax, Ay, t.b], ['c', Ax, Ay, Bx, By, t.c]] as const).forEach(([n, x1, y1, x2, y2, len]) => { const [mx, my] = out((x1 + x2) / 2, (y1 + y2) / 2, 26); els.push(T(`${n} = ${f(len)} ${unit}`, mx, my + 8, 20, accent, { align: 'center' })); });
  if (Math.abs(t.C - 90) < 1e-6) { const k = 18; const ux = (Ax - Cx) / Math.hypot(Ax - Cx, Ay - Cy), uy = (Ay - Cy) / Math.hypot(Ax - Cx, Ay - Cy), vx = (Bx - Cx) / Math.hypot(Bx - Cx, By - Cy), vy = (By - Cy) / Math.hypot(Bx - Cx, By - Cy); els.push(L(Cx + ux * k, Cy + uy * k, Cx + (ux + vx) * k, Cy + (uy + vy) * k, ink, { strokeWidth: 2 }), L(Cx + vx * k, Cy + vy * k, Cx + (ux + vx) * k, Cy + (uy + vy) * k, ink, { strokeWidth: 2 })); }
  return { els, scaleNote: cm === 1 ? `Drawn full size (1 ${unit} = 1 cm on the board at 100 %).` : `Drawn to scale: 1 ${unit} = ${f(cm, 2)} cm.` };
}
export function TriangleBody({ api }: { api: BoardApi }) {
  const [mode, setMode] = useState<TriMode>('sss');
  const [v, setV] = useState<Record<string, number>>({ a: 5, b: 6, c: 7, A: 50, B: 60, C: 40 });
  const [unit, setUnit] = useState('cm');
  const input = mode === 'sss' ? { a: v.a, b: v.b, c: v.c } : mode === 'sas' ? { a: v.a, b: v.b, C: v.C } : mode === 'asa' ? { A: v.A, B: v.B, c: v.c } : { a: v.a, b: v.b, c: mode === 'right' ? v.hyp ?? 0 : 0 };
  const res = useMemo(() => solveTriangle(mode, input as unknown as Record<string, number>), [mode, JSON.stringify(input)]); // eslint-disable-line react-hooks/exhaustive-deps
  const look = lookFor(api.ink, api.surface);
  const drawn = res.tri ? triangleEls(res.tri, look.ink, look.palette[0]!, unit) : null;
  const fields: [string, string, string][] = mode === 'sss' ? [['a', 'Side a', unit], ['b', 'Side b', unit], ['c', 'Side c', unit]] : mode === 'sas' ? [['a', 'Side a', unit], ['b', 'Side b', unit], ['C', 'Angle C (between)', '°']] : mode === 'asa' ? [['A', 'Angle A', '°'], ['B', 'Angle B', '°'], ['c', 'Side c (between)', unit]] : [['a', 'Leg a', unit], ['b', 'Leg b', unit], ['hyp', 'Hypotenuse c (or 0)', unit]];
  return (
    <div className="grid gap-3 p-3">
      <div className="flex flex-wrap gap-1">{([['sss', 'Three sides'], ['sas', 'Two sides and angle'], ['asa', 'Two angles and side'], ['right', 'Right triangle']] as const).map(([m, l]) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={cx('btn btn-sm', mode === m ? 'bg-primary-soft text-primary' : 'btn-ghost')}>{l}</button>)}</div>
      <div className="grid grid-cols-3 gap-2">{fields.map(([k, l, u]) => <Num key={k} label={l} unit={u} value={v[k] ?? 0} set={(x) => setV({ ...v, [k]: x })} />)}</div>
      <label className="flex items-center gap-2 text-xs text-ink-3">Unit<select aria-label="Unit" className="input !min-h-0 h-8 w-24 text-sm" value={unit} onChange={(e) => setUnit(e.target.value)}>{['cm', 'm', 'mm', 'units'].map((u) => <option key={u}>{u}</option>)}</select></label>
      {res.error ? <p className="text-sm text-warning font-semibold" role="status">{res.error}</p> : (<>
        {drawn && <ElementsPreview els={drawn.els} surface={api.surface} height={180} label="Triangle preview" />}
        <ol className="grid gap-1 text-sm font-mono" aria-label="Working">{res.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
        <p className="text-xs text-ink-3">{drawn?.scaleNote}</p>
        <div className="grid grid-cols-2 gap-2"><Button variant="primary" onClick={() => drawn && api.place(drawn.els, 'Triangle')}>Draw on board</Button><Button onClick={() => api.place([T(res.steps.join('\n'), 0, 30, 24, api.ink, { font: 'print' })], 'Triangle working')}>Working on board</Button></div>
      </>)}
    </div>
  );
}

/* ---------------- Area, perimeter and volume ---------------- */
interface Measure { name: string; formula: string; sub: string; value: number; dim: 1 | 2 | 3 }
type ShapeKey = 'rectangle' | 'triangle' | 'circle' | 'parallelogram' | 'trapezium' | 'polygon' | 'cuboid' | 'cylinder' | 'cone' | 'sphere' | 'pyramid';
const SHAPES: Record<ShapeKey, { label: string; fields: [string, string][]; calc: (v: Record<string, number>) => Measure[] }> = {
  rectangle: { label: 'Rectangle', fields: [['l', 'Length'], ['w', 'Width']], calc: ({ l = 0, w = 0 }) => [{ name: 'Area', formula: 'A = l × w', sub: `${l} × ${w}`, value: l * w, dim: 2 }, { name: 'Perimeter', formula: 'P = 2(l + w)', sub: `2(${l} + ${w})`, value: 2 * (l + w), dim: 1 }] },
  triangle: { label: 'Triangle', fields: [['b', 'Base'], ['h', 'Height']], calc: ({ b = 0, h = 0 }) => [{ name: 'Area', formula: 'A = ½ × b × h', sub: `½ × ${b} × ${h}`, value: 0.5 * b * h, dim: 2 }] },
  circle: { label: 'Circle', fields: [['r', 'Radius']], calc: ({ r = 0 }) => [{ name: 'Area', formula: 'A = πr²', sub: `π × ${r}²`, value: Math.PI * r * r, dim: 2 }, { name: 'Circumference', formula: 'C = 2πr', sub: `2 × π × ${r}`, value: 2 * Math.PI * r, dim: 1 }] },
  parallelogram: { label: 'Parallelogram', fields: [['b', 'Base'], ['h', 'Height']], calc: ({ b = 0, h = 0 }) => [{ name: 'Area', formula: 'A = b × h', sub: `${b} × ${h}`, value: b * h, dim: 2 }] },
  trapezium: { label: 'Trapezium', fields: [['a', 'Parallel side a'], ['b', 'Parallel side b'], ['h', 'Height']], calc: ({ a = 0, b = 0, h = 0 }) => [{ name: 'Area', formula: 'A = ½(a + b)h', sub: `½(${a} + ${b}) × ${h}`, value: 0.5 * (a + b) * h, dim: 2 }] },
  polygon: { label: 'Regular polygon', fields: [['n', 'Number of sides'], ['s', 'Side length']], calc: ({ n = 0, s = 0 }) => n < 3 ? [] : [
    { name: 'Interior angle sum', formula: 'S = (n − 2) × 180°', sub: `(${n} − 2) × 180°`, value: (n - 2) * 180, dim: 1 },
    { name: 'Each interior angle', formula: '(n − 2) × 180° ÷ n', sub: `${(n - 2) * 180}° ÷ ${n}`, value: ((n - 2) * 180) / n, dim: 1 },
    { name: 'Each exterior angle', formula: '360° ÷ n', sub: `360° ÷ ${n}`, value: 360 / n, dim: 1 },
    { name: 'Perimeter', formula: 'P = n × s', sub: `${n} × ${s}`, value: n * s, dim: 1 },
    { name: 'Area', formula: 'A = ns² ÷ (4 tan(180°/n))', sub: `${n} × ${s}² ÷ (4 tan(${f(180 / n)}°))`, value: (n * s * s) / (4 * Math.tan(Math.PI / n)), dim: 2 }] },
  cuboid: { label: 'Cuboid', fields: [['l', 'Length'], ['w', 'Width'], ['h', 'Height']], calc: ({ l = 0, w = 0, h = 0 }) => [{ name: 'Volume', formula: 'V = l × w × h', sub: `${l} × ${w} × ${h}`, value: l * w * h, dim: 3 }, { name: 'Surface area', formula: 'SA = 2(lw + lh + wh)', sub: `2(${l * w} + ${l * h} + ${w * h})`, value: 2 * (l * w + l * h + w * h), dim: 2 }] },
  cylinder: { label: 'Cylinder', fields: [['r', 'Radius'], ['h', 'Height']], calc: ({ r = 0, h = 0 }) => [{ name: 'Volume', formula: 'V = πr²h', sub: `π × ${r}² × ${h}`, value: Math.PI * r * r * h, dim: 3 }, { name: 'Surface area', formula: 'SA = 2πr² + 2πrh', sub: `2π × ${r}² + 2π × ${r} × ${h}`, value: 2 * Math.PI * r * r + 2 * Math.PI * r * h, dim: 2 }] },
  cone: { label: 'Cone', fields: [['r', 'Radius'], ['h', 'Height']], calc: ({ r = 0, h = 0 }) => { const l = Math.hypot(r, h); return [{ name: 'Slant height', formula: 'l = √(r² + h²)', sub: `√(${r}² + ${h}²)`, value: l, dim: 1 }, { name: 'Volume', formula: 'V = ⅓πr²h', sub: `⅓ × π × ${r}² × ${h}`, value: (Math.PI * r * r * h) / 3, dim: 3 }, { name: 'Surface area', formula: 'SA = πr² + πrl', sub: `π × ${r}² + π × ${r} × ${f(l)}`, value: Math.PI * r * r + Math.PI * r * l, dim: 2 }]; } },
  sphere: { label: 'Sphere', fields: [['r', 'Radius']], calc: ({ r = 0 }) => [{ name: 'Volume', formula: 'V = ⁴⁄₃πr³', sub: `⁴⁄₃ × π × ${r}³`, value: (4 / 3) * Math.PI * r ** 3, dim: 3 }, { name: 'Surface area', formula: 'SA = 4πr²', sub: `4 × π × ${r}²`, value: 4 * Math.PI * r * r, dim: 2 }] },
  pyramid: { label: 'Square pyramid', fields: [['b', 'Base side'], ['h', 'Height']], calc: ({ b = 0, h = 0 }) => { const sl = Math.hypot(b / 2, h); return [{ name: 'Volume', formula: 'V = ⅓b²h', sub: `⅓ × ${b}² × ${h}`, value: (b * b * h) / 3, dim: 3 }, { name: 'Surface area', formula: 'SA = b² + 2b × slant', sub: `${b}² + 2 × ${b} × ${f(sl)}`, value: b * b + 2 * b * sl, dim: 2 }]; } },
};
export function MensurationBody({ api }: { api: BoardApi }) {
  const [shape, setShape] = useState<ShapeKey>('cylinder');
  const [v, setV] = useState<Record<string, number>>({ l: 6, w: 4, h: 10, b: 8, r: 3, a: 5, n: 6, s: 4 });
  const [unit, setUnit] = useState('cm');
  const def = SHAPES[shape];
  const out = def.calc(v);
  const u = (m: Measure) => (m.name.includes('angle') || m.name.includes('Interior') ? '°' : m.dim === 1 ? ` ${unit}` : m.dim === 2 ? ` ${unit}²` : ` ${unit}³`);
  const lines = out.map((m) => `${m.name}: ${m.formula} = ${m.sub} = ${f(m.value)}${u(m)}`);
  return (
    <div className="grid gap-3 p-3">
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <label className="grid gap-1 text-xs text-ink-3">Shape<select id="mens-shape" className="input text-sm" value={shape} onChange={(e) => setShape(e.target.value as ShapeKey)}>
          <optgroup label="2D">{(['rectangle', 'triangle', 'circle', 'parallelogram', 'trapezium', 'polygon'] as ShapeKey[]).map((k) => <option key={k} value={k}>{SHAPES[k].label}</option>)}</optgroup>
          <optgroup label="3D">{(['cuboid', 'cylinder', 'cone', 'sphere', 'pyramid'] as ShapeKey[]).map((k) => <option key={k} value={k}>{SHAPES[k].label}</option>)}</optgroup></select></label>
        <label className="grid gap-1 text-xs text-ink-3">Unit<select aria-label="Unit" className="input text-sm" value={unit} onChange={(e) => setUnit(e.target.value)}>{['mm', 'cm', 'm', 'km'].map((x) => <option key={x}>{x}</option>)}</select></label>
      </div>
      <div className="grid grid-cols-3 gap-2">{def.fields.map(([k, l]) => <Num key={k} label={l} value={v[k] ?? 0} set={(x) => setV({ ...v, [k]: x })} />)}</div>
      <ul className="grid gap-2" aria-label="Results">{out.map((m) => (
        <li key={m.name} className="rounded-md bg-surface-2 p-2.5 grid gap-0.5"><span className="text-xs text-ink-3">{m.name}</span><span className="font-mono text-sm">{m.formula} = {m.sub}</span><b className="tabular">= {f(m.value)}{u(m)}</b></li>
      ))}</ul>
      <Button variant="primary" disabled={!out.length} onClick={() => api.place([T(`${def.label}\n${lines.join('\n')}`, 0, 30, 24, api.ink, { font: 'print' })], `${def.label} working`)}>Put working on board</Button>
    </div>
  );
}

/* ---------------- Coordinate geometry ---------------- */
export function CoordinatesBody({ api }: { api: BoardApi }) {
  const [p, setP] = useState({ x1: -2, y1: -1, x2: 4, y2: 3 });
  const dx = p.x2 - p.x1, dy = p.y2 - p.y1, d = Math.hypot(dx, dy);
  const vertical = dx === 0, m = vertical ? NaN : dy / dx, c = vertical ? NaN : p.y1 - m * p.x1;
  const eqn = vertical ? `x = ${p.x1}` : `y = ${m === 0 ? '' : `${f(m)}x`}${c === 0 && m !== 0 ? '' : `${m !== 0 && c >= 0 ? ' + ' : m !== 0 ? ' − ' : ''}${f(m !== 0 ? Math.abs(c) : c)}`}`;
  const steps = [
    `Distance AB = √((${p.x2} − ${p.x1})² + (${p.y2} − ${p.y1})²) = √${f(dx * dx + dy * dy)} = ${f(d)}`,
    `Midpoint = ((${p.x1} + ${p.x2}) ÷ 2, (${p.y1} + ${p.y2}) ÷ 2) = (${f((p.x1 + p.x2) / 2)}, ${f((p.y1 + p.y2) / 2)})`,
    vertical ? 'Gradient: undefined (vertical line)' : `Gradient m = (${p.y2} − ${p.y1}) ÷ (${p.x2} − ${p.x1}) = ${f(m)}`,
    vertical ? `Equation: ${eqn}` : `c = y₁ − m x₁ = ${p.y1} − ${f(m)} × ${p.x1} = ${f(c)}, so ${eqn}`,
  ];
  const span = Math.max(5, Math.ceil(Math.max(...[p.x1, p.x2, p.y1, p.y2].map(Math.abs)) + 1));
  const graph = (): El[] => {
    const g: GraphEl = { id: uid('g'), type: 'custom', customType: 'teaching-tools/function-graph', x: 0, y: 0, w: 520, h: 520, expr: vertical ? '0/0' : `${m}*x+${c}`, xRange: [-span, span], yRange: [-span, span] };
    return [g, T(steps.join('\n'), 560, 40, 22, api.ink, { font: 'print' })];
  };
  return (
    <div className="grid gap-3 p-3">
      <div className="grid grid-cols-4 gap-2">
        <Num label="A x" value={p.x1} set={(x) => setP({ ...p, x1: x })} /><Num label="A y" value={p.y1} set={(x) => setP({ ...p, y1: x })} />
        <Num label="B x" value={p.x2} set={(x) => setP({ ...p, x2: x })} /><Num label="B y" value={p.y2} set={(x) => setP({ ...p, y2: x })} />
      </div>
      <ol className="grid gap-1.5 text-sm font-mono" aria-label="Working">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
      <p className="font-semibold" role="status">Line AB: {eqn}</p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="primary" disabled={vertical} onClick={() => api.place(graph(), 'Line graph')}>Graph and working</Button>
        <Button onClick={() => api.place([T(steps.join('\n'), 0, 30, 24, api.ink, { font: 'print' })], 'Coordinate working')}>Working only</Button>
      </div>
      {vertical && <p className="text-xs text-ink-3">A vertical line cannot be drawn as y = f(x); put the working on the board and draw it with the ruler.</p>}
    </div>
  );
}

/* ---------------- Nets of solids ---------------- */
type NetKey = 'cube' | 'cuboid' | 'prism' | 'pyramid' | 'tetrahedron' | 'cylinder' | 'cone';
type Poly = [number, number][];
function netPolys(k: NetKey, s: number): { polys: Poly[]; circles: [number, number, number][]; arcs: { cx: number; cy: number; r: number; a0: number; a1: number }[]; faces: string } {
  const rect = (x: number, y: number, w: number, h: number): Poly => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const tri = (p: [number, number], q: [number, number], out: number): Poly => { const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, dx = q[0] - p[0], dy = q[1] - p[1], n = Math.hypot(dx, dy); return [p, q, [mx + (dy / n) * out, my - (dx / n) * out]]; };
  if (k === 'cube') return { polys: [[1, 0], [0, 1], [1, 1], [2, 1], [3, 1], [1, 2]].map(([c, r]) => rect(c! * s, r! * s, s, s)), circles: [], arcs: [], faces: '6 square faces, 12 edges, 8 vertices' };
  if (k === 'cuboid') { const l = s * 1.6, w = s * 0.8, h = s; return { polys: [rect(w, 0, l, w), rect(w, w, l, h), rect(w, w + h, l, w), rect(w, 2 * w + h, l, h), rect(0, w, w, h), rect(w + l, w, w, h)], circles: [], arcs: [], faces: '6 rectangular faces, 12 edges, 8 vertices' }; }
  if (k === 'prism') { const t = s, len = s * 1.8; const h = (Math.sqrt(3) / 2) * t; return { polys: [rect(0, 0, t, len), rect(t, 0, t, len), rect(2 * t, 0, t, len), tri([t, 0], [2 * t, 0], h), tri([2 * t, len], [t, len], h)], circles: [], arcs: [], faces: '2 triangles and 3 rectangles: 5 faces, 9 edges, 6 vertices' }; }
  if (k === 'pyramid') { const hgt = s * 1.1; return { polys: [rect(0, 0, s, s), tri([0, 0], [s, 0], hgt), tri([s, 0], [s, s], hgt), tri([s, s], [0, s], hgt), tri([0, s], [0, 0], hgt)], circles: [], arcs: [], faces: '1 square and 4 triangles: 5 faces, 8 edges, 5 vertices' }; }
  if (k === 'tetrahedron') { const S = s * 2, h = (Math.sqrt(3) / 2) * S; const A: [number, number] = [0, h], B: [number, number] = [S, h], C: [number, number] = [S / 2, 0]; const ab: [number, number] = [S / 2, h], bc: [number, number] = [(3 * S) / 4, h / 2], ca: [number, number] = [S / 4, h / 2]; return { polys: [[A, ab, ca], [ab, B, bc], [ca, bc, C], [ca, ab, bc]], circles: [], arcs: [], faces: '4 triangular faces, 6 edges, 4 vertices' }; }
  if (k === 'cylinder') { const r = s * 0.5, w = 2 * Math.PI * r, h = s * 1.4; return { polys: [rect(0, 0, w, h)], circles: [[w / 2, -r, r], [w / 2, h + r, r]], arcs: [], faces: '2 circles and 1 rectangle (its length is the circumference 2πr)' }; }
  const r = s * 0.5, l = s * 1.6, ang = (2 * Math.PI * r) / l;
  return { polys: [], circles: [[0, l + r, r]], arcs: [{ cx: 0, cy: 0, r: l, a0: Math.PI / 2 - ang / 2, a1: Math.PI / 2 + ang / 2 }], faces: `A sector (angle ${f(deg(ang), 0)}° = 360° × r ÷ l) and a circle` };
}
export function NetsBody({ api }: { api: BoardApi }) {
  const [k, setK] = useState<NetKey>('cube');
  const look = lookFor(api.ink, api.surface);
  const net = netPolys(k, 110);
  const els = useMemo(() => {
    const out: El[] = []; const seen = new Map<string, number>();
    const key = (a: [number, number], b: [number, number]) => { const p = [a, b].map(([x, y]) => `${Math.round(x)},${Math.round(y)}`).sort(); return p.join('|'); };
    for (const p of net.polys) for (let i = 0; i < p.length; i++) { const kk = key(p[i]!, p[(i + 1) % p.length]!); seen.set(kk, (seen.get(kk) ?? 0) + 1); }
    const drawn = new Set<string>();
    for (const p of net.polys) for (let i = 0; i < p.length; i++) { const a = p[i]!, b = p[(i + 1) % p.length]!; const kk = key(a, b); if (drawn.has(kk)) continue; drawn.add(kk); const fold = (seen.get(kk) ?? 0) > 1; out.push(L(a[0], a[1], b[0], b[1], fold ? look.palette[0]! : look.ink, { strokeWidth: fold ? 2 : 3, dash: fold })); }
    for (const [cx, cy, r] of net.circles) out.push(R(cx - r, cy - r, r * 2, r * 2, look.ink, { shape: 'circle' }));
    for (const a of net.arcs) { const pts = arc(a.cx, a.cy, a.r, a.a0, a.a1, 48); out.push(handStroke(pts, look.ink, 3, 1), L(a.cx, a.cy, pts[0]![0], pts[0]![1], look.ink), L(a.cx, a.cy, pts[pts.length - 1]![0], pts[pts.length - 1]![1], look.ink)); }
    return out;
  }, [k, api.ink, api.surface]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="grid gap-3 p-3">
      <div className="flex flex-wrap gap-1">{(['cube', 'cuboid', 'prism', 'pyramid', 'tetrahedron', 'cylinder', 'cone'] as NetKey[]).map((n) => <button key={n} type="button" aria-pressed={k === n} onClick={() => setK(n)} className={cx('btn btn-sm capitalize', k === n ? 'bg-primary-soft text-primary' : 'btn-ghost')}>{n === 'prism' ? 'Triangular prism' : n === 'pyramid' ? 'Square pyramid' : n}</button>)}</div>
      <ElementsPreview els={els} surface={api.surface} height={220} label={`Net of a ${k}`} />
      <p className="text-sm" role="status">{net.faces}</p>
      <p className="text-xs text-ink-3">Dashed lines are folds. Print the board page, cut along the solid lines and fold to build the solid.</p>
      <Button variant="primary" onClick={() => api.place(els.map((e) => ({ ...e, id: uid('net') }) as El), 'Net')}>Put on board</Button>
    </div>
  );
}
