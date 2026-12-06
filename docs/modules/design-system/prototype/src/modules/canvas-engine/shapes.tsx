/**
 * Shape geometry for the prototype: 2D outlines and 3D solids drawn in the oblique style used in
 * school textbooks (visible edges solid, hidden edges dashed). Every shape is drawn inside its own
 * box (0..w, 0..h), so move, resize and rotate work the same way for all of them.
 */
import type { ReactNode } from 'react';
import type { Shape2D, Solid } from './model';

const P = (pts: [number, number][]) => `M ${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L ')} Z`;

/** Regular polygon inscribed in the box. */
function regular(n: number, w: number, h: number, rot = -Math.PI / 2): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const a = rot + (i * 2 * Math.PI) / n;
    return [w / 2 + (Math.cos(a) * w) / 2, h / 2 + (Math.sin(a) * h) / 2] as [number, number];
  });
}

export function shapePath(shape: Shape2D | 'rectangle' | 'ellipse', w: number, h: number, sides = 6): string {
  switch (shape) {
    case 'rectangle': case 'square': return P([[0, 0], [w, 0], [w, h], [0, h]]);
    case 'rounded': { const r = Math.min(w, h) * 0.18; return `M ${r} 0 H ${w - r} A ${r} ${r} 0 0 1 ${w} ${r} V ${h - r} A ${r} ${r} 0 0 1 ${w - r} ${h} H ${r} A ${r} ${r} 0 0 1 0 ${h - r} V ${r} A ${r} ${r} 0 0 1 ${r} 0 Z`; }
    case 'circle': case 'ellipse': return `M 0 ${h / 2} A ${w / 2} ${h / 2} 0 1 0 ${w} ${h / 2} A ${w / 2} ${h / 2} 0 1 0 0 ${h / 2} Z`;
    case 'semicircle': return `M 0 ${h} A ${w / 2} ${h} 0 0 1 ${w} ${h} Z`;
    case 'sector': return `M 0 ${h} L 0 0 A ${w} ${h} 0 0 1 ${w} ${h} Z`;
    case 'ring': {
      const o = `M 0 ${h / 2} A ${w / 2} ${h / 2} 0 1 0 ${w} ${h / 2} A ${w / 2} ${h / 2} 0 1 0 0 ${h / 2} Z`;
      const iw = w * 0.3, ih = h * 0.3;
      return `${o} M ${iw} ${h / 2} A ${w / 2 - iw} ${h / 2 - ih} 0 1 1 ${w - iw} ${h / 2} A ${w / 2 - iw} ${h / 2 - ih} 0 1 1 ${iw} ${h / 2} Z`;
    }
    case 'triangle': case 'isosceles': return P([[w / 2, 0], [w, h], [0, h]]);
    case 'right-triangle': return P([[0, 0], [0, h], [w, h]]);
    case 'scalene': return P([[w * 0.28, 0], [w, h], [0, h]]);
    case 'rhombus': return P([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]);
    case 'parallelogram': return P([[w * 0.25, 0], [w, 0], [w * 0.75, h], [0, h]]);
    case 'trapezium': return P([[w * 0.22, 0], [w * 0.78, 0], [w, h], [0, h]]);
    case 'kite': return P([[w / 2, 0], [w, h * 0.33], [w / 2, h], [0, h * 0.33]]);
    case 'polygon': return P(regular(Math.max(3, Math.min(12, sides)), w, h));
    case 'star': {
      const pts: [number, number][] = [];
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.4 : 1;
        pts.push([w / 2 + (Math.cos(a) * w * r) / 2, h / 2 + (Math.sin(a) * h * r) / 2 + h * 0.05]);
      }
      return P(pts);
    }
    case 'heart': return `M ${w / 2} ${h} C ${w * 0.1} ${h * 0.68} 0 ${h * 0.4} 0 ${h * 0.28} C 0 ${h * 0.06} ${w * 0.22} 0 ${w * 0.32} 0 C ${w * 0.42} 0 ${w / 2} ${h * 0.12} ${w / 2} ${h * 0.2} C ${w / 2} ${h * 0.12} ${w * 0.58} 0 ${w * 0.68} 0 C ${w * 0.78} 0 ${w} ${h * 0.06} ${w} ${h * 0.28} C ${w} ${h * 0.4} ${w * 0.9} ${h * 0.68} ${w / 2} ${h} Z`;
    case 'cross': { const a = w / 3, b = h / 3; return P([[a, 0], [2 * a, 0], [2 * a, b], [w, b], [w, 2 * b], [2 * a, 2 * b], [2 * a, h], [a, h], [a, 2 * b], [0, 2 * b], [0, b], [a, b]]); }
    case 'arrow-block': return P([[0, h * 0.3], [w * 0.62, h * 0.3], [w * 0.62, 0], [w, h / 2], [w * 0.62, h], [w * 0.62, h * 0.7], [0, h * 0.7]]);
    case 'cloud': return `M ${w * 0.25} ${h * 0.85} C ${w * 0.02} ${h * 0.85} ${w * 0.02} ${h * 0.5} ${w * 0.2} ${h * 0.48} C ${w * 0.15} ${h * 0.2} ${w * 0.45} ${h * 0.08} ${w * 0.55} ${h * 0.3} C ${w * 0.65} ${h * 0.12} ${w * 0.92} ${h * 0.2} ${w * 0.85} ${h * 0.48} C ${w * 1.02} ${h * 0.55} ${w * 0.98} ${h * 0.85} ${w * 0.75} ${h * 0.85} Z`;
    case 'speech': return `M ${w * 0.1} 0 H ${w * 0.9} Q ${w} 0 ${w} ${h * 0.12} V ${h * 0.62} Q ${w} ${h * 0.74} ${w * 0.9} ${h * 0.74} H ${w * 0.42} L ${w * 0.22} ${h} L ${w * 0.26} ${h * 0.74} H ${w * 0.1} Q 0 ${h * 0.74} 0 ${h * 0.62} V ${h * 0.12} Q 0 0 ${w * 0.1} 0 Z`;
  }
}

/** Right-angle marker for right triangles: drawn as part of the shape, as on a textbook diagram. */
export function shapeMarks(shape: string, w: number, h: number): ReactNode {
  if (shape !== 'right-triangle') return null;
  const s = Math.min(w, h) * 0.12;
  return <path d={`M 0 ${h - s} H ${s} V ${h}`} fill="none" />;
}

/* ---------------- 3D solids ---------------- */
type Seg = [[number, number], [number, number]];
interface SolidDrawing { faces: [number, number][][]; visible: Seg[]; hidden: Seg[]; ellipses?: { cx: number; cy: number; rx: number; ry: number; front: boolean; back: 'solid' | 'dashed' | 'none' }[]; outline?: string }

function solidGeometry(solid: Solid, w: number, h: number): SolidDrawing {
  const ox = w * 0.28, oy = h * 0.28;
  switch (solid) {
    case 'cube': case 'cuboid': {
      const FL: [number, number] = [0, h], FR: [number, number] = [w - ox, h], FTL: [number, number] = [0, oy], FTR: [number, number] = [w - ox, oy];
      const BTL: [number, number] = [ox, 0], BTR: [number, number] = [w, 0], BBR: [number, number] = [w, h - oy], BBL: [number, number] = [ox, h - oy];
      return {
        faces: [[FL, FR, FTR, FTL], [FTL, FTR, BTR, BTL], [FR, BBR, BTR, FTR]],
        visible: [[FL, FR], [FR, FTR], [FTR, FTL], [FTL, FL], [FTL, BTL], [BTL, BTR], [BTR, FTR], [BTR, BBR], [BBR, FR]],
        hidden: [[BBL, BTL], [BBL, BBR], [BBL, FL]],
      };
    }
    case 'pyramid': {
      const FL: [number, number] = [0, h], FR: [number, number] = [w - ox, h], BR: [number, number] = [w, h - oy], BL: [number, number] = [ox, h - oy], A: [number, number] = [w / 2, 0];
      return { faces: [[FL, FR, A], [FR, BR, A]], visible: [[FL, FR], [FR, BR], [A, FL], [A, FR], [A, BR]], hidden: [[BL, FL], [BL, BR], [A, BL]] };
    }
    case 'tetrahedron': {
      const L: [number, number] = [0, h], R: [number, number] = [w * 0.78, h], B: [number, number] = [w, h * 0.62], A: [number, number] = [w * 0.42, 0];
      return { faces: [[L, R, A], [R, B, A]], visible: [[L, R], [R, B], [A, L], [A, R], [A, B]], hidden: [[L, B]] };
    }
    case 'tri-prism': {
      const FL: [number, number] = [0, h], FR: [number, number] = [w * 0.56, h], FT: [number, number] = [w * 0.28, h * 0.36];
      const d: [number, number] = [w * 0.44, -h * 0.36];
      const add = (p: [number, number]): [number, number] => [p[0] + d[0], p[1] + d[1]];
      const BL = add(FL), BR = add(FR), BT = add(FT);
      return { faces: [[FL, FR, FT], [FR, BR, BT, FT]], visible: [[FL, FR], [FR, FT], [FT, FL], [FT, BT], [FR, BR], [BR, BT]], hidden: [[FL, BL], [BL, BR], [BL, BT]] };
    }
    case 'hex-prism': {
      const ry = h * 0.12, top = ry, bot = h - ry;
      const ring = (cy: number) => Array.from({ length: 6 }, (_, i) => { const a = (i * Math.PI) / 3; return [w / 2 + (Math.cos(a) * w) / 2, cy + Math.sin(a) * ry] as [number, number]; });
      const T = ring(top), Bt = ring(bot);
      const vis: Seg[] = [], hid: Seg[] = [];
      for (let i = 0; i < 6; i++) {
        const j = (i + 1) % 6;
        vis.push([T[i]!, T[j]!]);
        const frontEdge = Math.sin(((i + 0.5) * Math.PI) / 3) > 0;
        (frontEdge ? vis : hid).push([Bt[i]!, Bt[j]!]);
        const frontVertex = Math.sin((i * Math.PI) / 3) >= -1e-9;
        (frontVertex ? vis : hid).push([T[i]!, Bt[i]!]);
      }
      return { faces: [[...T], [T[0]!, T[1]!, T[2]!, T[3]!, Bt[3]!, Bt[2]!, Bt[1]!, Bt[0]!]], visible: vis, hidden: hid };
    }
    case 'octahedron': {
      const Tp: [number, number] = [w / 2, 0], Bm: [number, number] = [w / 2, h], L: [number, number] = [0, h / 2], R: [number, number] = [w, h / 2], F: [number, number] = [w * 0.4, h * 0.6], K: [number, number] = [w * 0.6, h * 0.4];
      return { faces: [[Tp, L, F], [Tp, F, R], [Bm, L, F], [Bm, F, R]], visible: [[Tp, L], [Tp, R], [Tp, F], [Bm, L], [Bm, R], [Bm, F], [L, F], [F, R]], hidden: [[L, K], [K, R], [Tp, K], [Bm, K]] };
    }
    case 'cylinder': {
      const ry = h * 0.12;
      return { faces: [], visible: [[[0, ry], [0, h - ry]], [[w, ry], [w, h - ry]]], hidden: [],
        ellipses: [{ cx: w / 2, cy: ry, rx: w / 2, ry, front: true, back: 'solid' }, { cx: w / 2, cy: h - ry, rx: w / 2, ry, front: true, back: 'dashed' }],
        outline: `M 0 ${ry} V ${h - ry} A ${w / 2} ${ry} 0 0 0 ${w} ${h - ry} V ${ry} A ${w / 2} ${ry} 0 0 0 0 ${ry} Z` };
    }
    case 'cone': {
      const ry = h * 0.12;
      return { faces: [], visible: [[[w / 2, 0], [0, h - ry]], [[w / 2, 0], [w, h - ry]]], hidden: [],
        ellipses: [{ cx: w / 2, cy: h - ry, rx: w / 2, ry, front: true, back: 'dashed' }],
        outline: `M ${w / 2} 0 L 0 ${h - ry} A ${w / 2} ${ry} 0 0 0 ${w} ${h - ry} Z` };
    }
    case 'sphere': {
      const ry = h * 0.14;
      return { faces: [], visible: [], hidden: [], ellipses: [{ cx: w / 2, cy: h / 2, rx: w / 2, ry, front: true, back: 'dashed' }],
        outline: `M 0 ${h / 2} A ${w / 2} ${h / 2} 0 1 0 ${w} ${h / 2} A ${w / 2} ${h / 2} 0 1 0 0 ${h / 2} Z` };
    }
    case 'hemisphere': {
      const ry = h * 0.18;
      return { faces: [], visible: [], hidden: [], ellipses: [{ cx: w / 2, cy: h - ry, rx: w / 2, ry, front: true, back: 'dashed' }],
        outline: `M 0 ${h - ry} A ${w / 2} ${h - ry} 0 0 1 ${w} ${h - ry} A ${w / 2} ${ry} 0 0 1 0 ${h - ry} Z` };
    }
  }
}

/** Draws a solid in its box. fill is optional; the top and side faces get a darker tint so the solid reads as 3D. */
export function SolidShape({ solid, w, h, stroke, fill, strokeWidth }: { solid: Solid; w: number; h: number; stroke: string; fill?: string; strokeWidth: number }) {
  const g = solidGeometry(solid, w, h);
  const line = (s: Seg, k: string, dash?: boolean) => <line key={k} x1={s[0][0]} y1={s[0][1]} x2={s[1][0]} y2={s[1][1]} strokeDasharray={dash ? `${strokeWidth * 2.5} ${strokeWidth * 2}` : undefined} />;
  return (
    <g stroke={stroke} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {fill && g.outline && <path d={g.outline} fill={fill} stroke="none" />}
      {fill && g.faces.map((f, i) => <path key={`f${i}`} d={P(f)} fill={fill} stroke="none" opacity={i === 0 ? 1 : 0.78} />)}
      {fill && g.faces.length > 1 && g.faces.slice(1).map((f, i) => <path key={`s${i}`} d={P(f)} fill="#000" fillOpacity={0.12 + i * 0.06} stroke="none" />)}
      {g.outline && !g.ellipses?.length && <path d={g.outline} fill="none" />}
      {(solid === 'sphere' || solid === 'hemisphere' || solid === 'cylinder' || solid === 'cone') && g.outline && <path d={g.outline} fill="none" />}
      {g.ellipses?.map((e, i) => (
        <g key={`e${i}`} fill="none">
          {/* front half */}
          <path d={`M ${e.cx - e.rx} ${e.cy} A ${e.rx} ${e.ry} 0 0 0 ${e.cx + e.rx} ${e.cy}`} />
          {/* back half */}
          {e.back !== 'none' && <path d={`M ${e.cx - e.rx} ${e.cy} A ${e.rx} ${e.ry} 0 0 1 ${e.cx + e.rx} ${e.cy}`} strokeDasharray={e.back === 'dashed' ? `${strokeWidth * 2.5} ${strokeWidth * 2}` : undefined} />}
        </g>
      ))}
      {g.hidden.map((s, i) => line(s, `h${i}`, true))}
      {g.visible.map((s, i) => line(s, `v${i}`))}
    </g>
  );
}

/* ---------------- Library ---------------- */
export type LibItem =
  | { id: string; label: string; kind: 'shape'; shape: Shape2D; sides?: number; ratio?: number; keywords?: string }
  | { id: string; label: string; kind: 'solid'; solid: Solid; ratio?: number; keywords?: string }
  | { id: string; label: string; kind: 'line'; arrow: boolean; arrowStart?: boolean; dash?: boolean; keywords?: string };

export const SHAPE_GROUPS: { id: string; label: string; items: LibItem[] }[] = [
  { id: 'lines', label: 'Lines and arrows', items: [
    { id: 'line', label: 'Line', kind: 'line', arrow: false },
    { id: 'arrow', label: 'Arrow', kind: 'line', arrow: true },
    { id: 'double-arrow', label: 'Double arrow', kind: 'line', arrow: true, arrowStart: true },
    { id: 'dashed', label: 'Dashed line', kind: 'line', arrow: false, dash: true },
  ] },
  { id: 'basic', label: 'Basic shapes', items: [
    { id: 'square', label: 'Square', kind: 'shape', shape: 'square', ratio: 1 },
    { id: 'rectangle', label: 'Rectangle', kind: 'shape', shape: 'rectangle', ratio: 0.6 },
    { id: 'rounded', label: 'Rounded rectangle', kind: 'shape', shape: 'rounded', ratio: 0.6 },
    { id: 'circle', label: 'Circle', kind: 'shape', shape: 'circle', ratio: 1 },
    { id: 'ellipse', label: 'Ellipse', kind: 'shape', shape: 'ellipse', ratio: 0.6 },
    { id: 'semicircle', label: 'Semicircle', kind: 'shape', shape: 'semicircle', ratio: 0.5 },
    { id: 'sector', label: 'Sector (quarter circle)', kind: 'shape', shape: 'sector', ratio: 1 },
    { id: 'ring', label: 'Ring (annulus)', kind: 'shape', shape: 'ring', ratio: 1 },
  ] },
  { id: 'triangles', label: 'Triangles', items: [
    { id: 'equilateral', label: 'Equilateral triangle', kind: 'shape', shape: 'triangle', ratio: 0.866 },
    { id: 'isosceles', label: 'Isosceles triangle', kind: 'shape', shape: 'isosceles', ratio: 1.3 },
    { id: 'right-triangle', label: 'Right-angled triangle', kind: 'shape', shape: 'right-triangle', ratio: 0.75 },
    { id: 'scalene', label: 'Scalene triangle', kind: 'shape', shape: 'scalene', ratio: 0.7 },
  ] },
  { id: 'quads', label: 'Quadrilaterals', items: [
    { id: 'rhombus', label: 'Rhombus', kind: 'shape', shape: 'rhombus', ratio: 1.3 },
    { id: 'parallelogram', label: 'Parallelogram', kind: 'shape', shape: 'parallelogram', ratio: 0.55 },
    { id: 'trapezium', label: 'Trapezium (trapezoid)', kind: 'shape', shape: 'trapezium', ratio: 0.55, keywords: 'trapezoid' },
    { id: 'kite', label: 'Kite', kind: 'shape', shape: 'kite', ratio: 1.3 },
  ] },
  { id: 'polygons', label: 'Polygons', items: [
    { id: 'pentagon', label: 'Pentagon', kind: 'shape', shape: 'polygon', sides: 5, ratio: 1 },
    { id: 'hexagon', label: 'Hexagon', kind: 'shape', shape: 'polygon', sides: 6, ratio: 1 },
    { id: 'heptagon', label: 'Heptagon', kind: 'shape', shape: 'polygon', sides: 7, ratio: 1 },
    { id: 'octagon', label: 'Octagon', kind: 'shape', shape: 'polygon', sides: 8, ratio: 1 },
    { id: 'nonagon', label: 'Nonagon', kind: 'shape', shape: 'polygon', sides: 9, ratio: 1 },
    { id: 'decagon', label: 'Decagon', kind: 'shape', shape: 'polygon', sides: 10, ratio: 1 },
    { id: 'dodecagon', label: 'Dodecagon (12 sides)', kind: 'shape', shape: 'polygon', sides: 12, ratio: 1 },
  ] },
  { id: 'solids', label: '3D solids', items: [
    { id: 'cube', label: 'Cube', kind: 'solid', solid: 'cube', ratio: 1 },
    { id: 'cuboid', label: 'Cuboid', kind: 'solid', solid: 'cuboid', ratio: 0.62, keywords: 'rectangular prism box' },
    { id: 'sphere', label: 'Sphere', kind: 'solid', solid: 'sphere', ratio: 1 },
    { id: 'hemisphere', label: 'Hemisphere', kind: 'solid', solid: 'hemisphere', ratio: 0.62 },
    { id: 'cone', label: 'Cone', kind: 'solid', solid: 'cone', ratio: 1.3 },
    { id: 'cylinder', label: 'Cylinder', kind: 'solid', solid: 'cylinder', ratio: 1.3 },
    { id: 'pyramid', label: 'Square pyramid', kind: 'solid', solid: 'pyramid', ratio: 1 },
    { id: 'tetrahedron', label: 'Tetrahedron (triangular pyramid)', kind: 'solid', solid: 'tetrahedron', ratio: 1 },
    { id: 'tri-prism', label: 'Triangular prism', kind: 'solid', solid: 'tri-prism', ratio: 0.8 },
    { id: 'hex-prism', label: 'Hexagonal prism', kind: 'solid', solid: 'hex-prism', ratio: 1.2 },
    { id: 'octahedron', label: 'Octahedron', kind: 'solid', solid: 'octahedron', ratio: 1.2 },
  ] },
  { id: 'more', label: 'Symbols and callouts', items: [
    { id: 'star', label: 'Star', kind: 'shape', shape: 'star', ratio: 1 },
    { id: 'heart', label: 'Heart', kind: 'shape', shape: 'heart', ratio: 0.9 },
    { id: 'cross', label: 'Plus / cross', kind: 'shape', shape: 'cross', ratio: 1 },
    { id: 'arrow-block', label: 'Block arrow', kind: 'shape', shape: 'arrow-block', ratio: 0.6 },
    { id: 'speech', label: 'Speech bubble', kind: 'shape', shape: 'speech', ratio: 0.7 },
    { id: 'cloud', label: 'Thought cloud', kind: 'shape', shape: 'cloud', ratio: 0.7 },
  ] },
];
export const ALL_SHAPES = SHAPE_GROUPS.flatMap((g) => g.items);
export const findShape = (id: string) => ALL_SHAPES.find((s) => s.id === id);

/** Small preview for the library and toolbar. */
export function ShapeIcon({ item, size = 28 }: { item: LibItem; size?: number }) {
  const w = size, h = item.kind === 'line' ? size : Math.min(size, Math.max(10, size * (item.ratio ?? 1)));
  const sw = 1.6;
  return (
    <svg width={size} height={size} viewBox={`-2 -2 ${size + 4} ${size + 4}`} aria-hidden="true" className="overflow-visible">
      <g transform={`translate(0 ${(size - h) / 2})`} fill="none" stroke="currentColor" strokeWidth={sw} strokeLinejoin="round" strokeLinecap="round">
        {item.kind === 'shape' && <><path d={shapePath(item.shape, w, h, item.sides)} fillRule="evenodd" />{shapeMarks(item.shape, w, h)}</>}
        {item.kind === 'solid' && <SolidShape solid={item.solid} w={w} h={h} stroke="currentColor" strokeWidth={sw} />}
        {item.kind === 'line' && (
          <>
            <line x1={2} y1={h - 4} x2={w - 2} y2={4} strokeDasharray={item.dash ? '4 3' : undefined} />
            {item.arrow && <polyline points={`${w - 10} 4 ${w - 2} 4 ${w - 2} 12`} />}
            {item.arrowStart && <polyline points={`10 ${h - 4} 2 ${h - 4} 2 ${h - 12}`} />}
          </>
        )}
      </g>
    </svg>
  );
}
