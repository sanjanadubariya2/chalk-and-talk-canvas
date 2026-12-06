/**
 * Prototype renderer (SVG). The production renderer is PixiJS behind the engine's Renderer interface (ADR-004).
 * Custom element types are rendered through a plugin registry, the same shape as the CanvasPlugin API:
 * feature packages register renderers, the engine never imports them.
 */
import { getStroke } from 'perfect-freehand';
import type { ReactNode } from 'react';
import { bounds, centre, LINE_HEIGHT, PX_PER_CM, type El, type Page, type Pattern } from './model';
import { shapeMarks, shapePath, SolidShape } from './shapes';
import { fontDef, SURFACES, surfaceStyle } from './surfaces';

type CustomRenderer = (el: Extract<El, { type: 'custom' }>) => ReactNode;
const registry = new Map<string, CustomRenderer>();
export function registerCustomElement(customType: string, render: CustomRenderer) { registry.set(customType, render); }

/**
 * Pen strokes with real stylus pressure taper with it (thinning 0.6). Mouse and finger strokes record a
 * constant pressure, so they keep an even width instead of a fake taper. Highlighters never thin.
 */
export function strokePath(points: number[][], size: number, highlighter: boolean, pressure = false): string {
  const outline = getStroke(points, { size, thinning: highlighter ? 0 : pressure ? 0.6 : 0.12, smoothing: 0.6, streamline: 0.5, simulatePressure: false, last: true,
    start: { taper: false, cap: true }, end: { taper: false, cap: true } });
  if (!outline.length) return '';
  const d = outline.reduce<(string | number)[]>((acc, [x0, y0], i, arr) => {
    const [x1, y1] = arr[(i + 1) % arr.length]!;
    acc.push(x0!, y0!, (x0! + x1!) / 2, (y0! + y1!) / 2);
    return acc;
  }, ['M', ...outline[0]!, 'Q']);
  return d.join(' ') + ' Z';
}

export function ElementView({ el, ghost }: { el: El; ghost?: boolean }) {
  const body = elementBody(el, ghost);
  if (!el.rotation) return body;
  const [cx, cy] = centre(bounds(el));
  return <g transform={`rotate(${el.rotation} ${cx} ${cy})`}>{body}</g>;
}

function arrowHead(x1: number, y1: number, x2: number, y2: number, w: number) {
  const ang = Math.atan2(y2 - y1, x2 - x1); const L = 8 + w * 2.5;
  return `${x2 - L * Math.cos(ang - 0.45)},${y2 - L * Math.sin(ang - 0.45)} ${x2},${y2} ${x2 - L * Math.cos(ang + 0.45)},${y2 - L * Math.sin(ang + 0.45)}`;
}

function elementBody(el: El, ghost?: boolean) {
  const g = ghost ? { opacity: 0.55 } : undefined;
  switch (el.type) {
    case 'stroke': {
      const hl = el.tool === 'highlighter';
      return <path d={strokePath(el.points, el.size, hl, el.pressure)} fill={el.color} opacity={hl ? 0.32 : 1} style={g} />;
    }
    case 'shape': {
      const stroke = ghost ? 'var(--c-chalk)' : el.stroke;
      return (
        <g transform={`translate(${el.x} ${el.y})`} stroke={stroke} strokeWidth={el.strokeWidth} strokeLinejoin="round" strokeLinecap="round"
          strokeDasharray={ghost ? '10 8' : el.dash ? `${el.strokeWidth * 3} ${el.strokeWidth * 2}` : undefined} style={g}>
          <path d={shapePath(el.shape, el.w, el.h, el.sides)} fill={el.fill ?? 'none'} fillRule="evenodd" />
          <g fill="none">{shapeMarks(el.shape, el.w, el.h)}</g>
        </g>
      );
    }
    case 'solid':
      return <g transform={`translate(${el.x} ${el.y})`} style={g}><SolidShape solid={el.solid} w={el.w} h={el.h} stroke={el.stroke} fill={el.fill} strokeWidth={el.strokeWidth} /></g>;
    case 'line': {
      const len = Math.hypot(el.x2 - el.x1, el.y2 - el.y1);
      const mx = (el.x1 + el.x2) / 2, my = (el.y1 + el.y2) / 2;
      let ang = (Math.atan2(el.y2 - el.y1, el.x2 - el.x1) * 180) / Math.PI;
      if (ang > 90 || ang < -90) ang += 180; // keep the label upright
      return (
        <g stroke={el.stroke} strokeWidth={el.strokeWidth} strokeLinecap="round" fill="none" style={g}>
          <line x1={el.x1} y1={el.y1} x2={el.x2} y2={el.y2} strokeDasharray={el.dash ? `${el.strokeWidth * 3} ${el.strokeWidth * 2.5}` : undefined} />
          {(el.arrow || el.dimension) && <polyline points={arrowHead(el.x1, el.y1, el.x2, el.y2, el.strokeWidth)} strokeLinejoin="round" />}
          {(el.arrowStart || el.dimension) && <polyline points={arrowHead(el.x2, el.y2, el.x1, el.y1, el.strokeWidth)} strokeLinejoin="round" />}
          {el.dimension && (
            <g transform={`translate(${mx} ${my}) rotate(${ang})`}>
              <rect x={-44} y={-34} width={88} height={26} rx={6} fill="var(--cv-bg)" stroke="none" />
              <text y={-15} textAnchor="middle" fontSize={18} fill={el.stroke} stroke="none" style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                {(len / PX_PER_CM).toFixed(1)} cm
              </text>
            </g>
          )}
        </g>
      );
    }
    case 'text': {
      const f = fontDef(el.font);
      const anchor = el.align === 'center' ? 'middle' : el.align === 'right' ? 'end' : 'start';
      return (
        <text x={el.x} y={el.y} fill={el.color} fontSize={el.size} textAnchor={anchor}
          textDecoration={el.underline ? 'underline' : undefined}
          style={{ ...g, fontFamily: f.family, fontWeight: el.bold ? 700 : f.weight, fontStyle: el.italic ? 'italic' : undefined, whiteSpace: 'pre' }}>
          {el.text.split(/\r?\n/).map((line, i) => <tspan key={i} x={el.x} dy={i === 0 ? 0 : el.size * LINE_HEIGHT}>{line || ' '}</tspan>)}
        </text>
      );
    }
    case 'image':
      return <image href={el.href} x={el.x} y={el.y} width={el.w} height={el.h} preserveAspectRatio="xMidYMid meet" style={g}><title>{el.alt}</title></image>;
    case 'note': {
      const lines = wrap(el.text, Math.max(6, Math.floor(el.w / 13)));
      return (
        <g style={g}>
          <rect x={el.x + 3} y={el.y + 5} width={el.w} height={el.h} rx={6} fill="#000" opacity={0.12} />
          <rect x={el.x} y={el.y} width={el.w} height={el.h} rx={6} fill={el.paper} />
          <rect x={el.x} y={el.y} width={el.w} height={14} rx={6} fill="#000" opacity={0.06} />
          <text x={el.x + 16} y={el.y + 42} fontSize={22} fill={el.ink} style={{ fontFamily: "'Playpen Sans', var(--font-ui)" }}>
            {lines.slice(0, Math.max(1, Math.floor((el.h - 30) / 28))).map((l, i) => <tspan key={i} x={el.x + 16} dy={i === 0 ? 0 : 28}>{l}</tspan>)}
          </text>
        </g>
      );
    }
    case 'custom': {
      const r = registry.get(el.customType);
      if (r) return <g style={g}>{r(el)}</g>;
      // Unknown custom types are preserved and shown as a labelled placeholder (schema principle 5).
      return (
        <g>
          <rect x={el.x} y={el.y} width={el.w} height={el.h} fill="var(--cv-card)" stroke="var(--cv-line)" strokeDasharray="6 6" rx={8} />
          <text x={el.x + 16} y={el.y + 32} fontSize={18} fill="var(--cv-muted)">Unsupported element: {(el as { customType: string }).customType}</text>
        </g>
      );
    }
  }
}

/** Greedy word wrap for sticky notes. */
function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    let line = '';
    for (const word of para.split(' ')) {
      if ((line + ' ' + word).trim().length > width && line) { out.push(line); line = word; } else line = (line + ' ' + word).trim();
    }
    out.push(line);
  }
  return out;
}

export function PatternDefs({ id, pattern, transform }: { id: string; pattern: Pattern; transform?: string }) {
  const c = 'var(--cv-pattern)';
  const sp = 32;
  const common = { id, patternUnits: 'userSpaceOnUse' as const, patternTransform: transform };
  if (pattern === 'grid') return <pattern {...common} width={sp} height={sp}><path d={`M ${sp} 0 L 0 0 0 ${sp}`} fill="none" stroke={c} strokeWidth={1} vectorEffect="non-scaling-stroke" /></pattern>;
  if (pattern === 'dots') return <pattern {...common} width={sp} height={sp}><circle cx={1.5} cy={1.5} r={1.6} fill={c} /></pattern>;
  if (pattern === 'lines') return <pattern {...common} width={sp * 4} height={sp * 1.25}><line x1={0} x2={sp * 4} y1={sp * 1.25 - 0.5} y2={sp * 1.25 - 0.5} stroke={c} strokeWidth={1.2} vectorEffect="non-scaling-stroke" /></pattern>;
  if (pattern === 'music-staff') {
    const gap = 14, period = gap * 4 + 70;
    return (
      <pattern {...common} width={400} height={period}>
        {[0, 1, 2, 3, 4].map((i) => <line key={i} x1={0} x2={400} y1={40 + i * gap} y2={40 + i * gap} stroke={c} strokeWidth={1.4} vectorEffect="non-scaling-stroke" />)}
      </pattern>
    );
  }
  return null;
}

/** Page surface colour. Fixed per surface: it never follows the app theme. */
export const pageFill = (p: Pick<Page, 'surface'>) => SURFACES[p.surface].bg;
/** Put on the <svg> root so pattern, card and accent variables resolve for the page's surface. */
export const pageStyle = (p: Pick<Page, 'surface'>) => surfaceStyle(p.surface);

/** Static thumbnail used by the board list and the page navigator. */
export function PageThumb({ page, className, idPrefix }: { page: Page; className?: string; idPrefix: string }) {
  const pid = `${idPrefix}-pat`;
  return (
    <svg viewBox="80 60 900 560" preserveAspectRatio="xMidYMid slice" className={className} style={pageStyle(page)} aria-hidden="true">
      <defs><PatternDefs id={pid} pattern={page.pattern} /></defs>
      <rect x={-2000} y={-2000} width={6000} height={6000} fill={pageFill(page)} />
      {page.pattern !== 'none' && <rect x={-2000} y={-2000} width={6000} height={6000} fill={`url(#${pid})`} />}
      <g>{page.elements.map((el) => <ElementView key={el.id} el={el} />)}</g>
    </svg>
  );
}
