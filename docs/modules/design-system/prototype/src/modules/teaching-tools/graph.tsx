/** teaching-tools/function-graph custom element: plots y = f(x) using the safe evaluator. */
import { registerCustomElement } from '../canvas-engine/render';
import { evaluate } from './math-engine';

/** Earlier sample boards stored names instead of expressions. */
const LEGACY: Record<string, string> = { parabola: 'x^2 - 2', sine: '2sin(x)', line: 'x' };
export const graphExpr = (e: string) => LEGACY[e] ?? e;

export function plotPoints(expr: string, xr: [number, number], yr: [number, number], sx: (v: number) => number, sy: (v: number) => number, n = 240): string[] {
  const segs: string[] = []; let cur: string[] = [];
  for (let i = 0; i <= n; i++) {
    const t = xr[0] + ((xr[1] - xr[0]) * i) / n;
    const r = evaluate(graphExpr(expr), { x: t, mode: 'rad' });
    if (r.ok && r.value >= yr[0] - (yr[1] - yr[0]) && r.value <= yr[1] + (yr[1] - yr[0])) cur.push(`${sx(t).toFixed(1)},${sy(r.value).toFixed(1)}`);
    else { if (cur.length > 1) segs.push(cur.join(' ')); cur = []; }
  }
  if (cur.length > 1) segs.push(cur.join(' '));
  return segs;
}

registerCustomElement('teaching-tools/function-graph', (el) => {
  if (el.customType !== 'teaching-tools/function-graph') return null;
  const { x, y, w, h } = el;
  const xr = el.xRange ?? [-5, 5], yr = el.yRange ?? [-4, 6];
  const sx = (v: number) => x + ((v - xr[0]) / (xr[1] - xr[0])) * w;
  const sy = (v: number) => y + h - ((v - yr[0]) / (yr[1] - yr[0])) * h;
  const segs = plotPoints(el.expr, xr, yr, sx, sy);
  const xs = Array.from({ length: xr[1] - xr[0] + 1 }, (_, i) => xr[0] + i);
  const ys = Array.from({ length: yr[1] - yr[0] + 1 }, (_, i) => yr[0] + i);
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={10} fill="var(--cv-card)" stroke="var(--cv-line)" />
      <clipPath id={`clip-${el.id}`}><rect x={x} y={y} width={w} height={h} rx={10} /></clipPath>
      <g clipPath={`url(#clip-${el.id})`}>
        {xs.map((v) => <line key={`v${v}`} x1={sx(v)} x2={sx(v)} y1={y} y2={y + h} stroke="var(--cv-line)" />)}
        {ys.map((v) => <line key={`h${v}`} y1={sy(v)} y2={sy(v)} x1={x} x2={x + w} stroke="var(--cv-line)" />)}
        <line x1={sx(0)} x2={sx(0)} y1={y} y2={y + h} stroke="var(--cv-muted)" strokeWidth={1.5} />
        <line y1={sy(0)} y2={sy(0)} x1={x} x2={x + w} stroke="var(--cv-muted)" strokeWidth={1.5} />
        {xs.filter((v) => v !== 0).map((v) => <text key={`xl${v}`} x={sx(v)} y={sy(0) + 16} fontSize={11} textAnchor="middle" fill="var(--cv-muted)" style={{ fontFamily: 'var(--font-mono)' }}>{v}</text>)}
        {ys.filter((v) => v !== 0).map((v) => <text key={`yl${v}`} x={sx(0) - 6} y={sy(v) + 4} fontSize={11} textAnchor="end" fill="var(--cv-muted)" style={{ fontFamily: 'var(--font-mono)' }}>{v}</text>)}
        {segs.map((pts, i) => <polyline key={i} points={pts} fill="none" stroke="var(--cv-curve)" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />)}
      </g>
      <rect x={x + 10} y={y + 10} width={Math.max(90, graphExpr(el.expr).length * 9 + 40)} height={26} rx={6} fill="var(--cv-card)" opacity={0.92} />
      <text x={x + 18} y={y + 28} fontSize={16} fill="var(--cv-ink)" style={{ fontFamily: 'var(--font-mono)' }}>y = {graphExpr(el.expr)}</text>
    </g>
  );
});
