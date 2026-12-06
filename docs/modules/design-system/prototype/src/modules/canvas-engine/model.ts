/**
 * Prototype canvas model. It is a deliberately simplified mirror of canvas-document-schema v1
 * (flat elements per page, page background, custom element types). It exists only to make the
 * prototype clickable. The real engine (A2-T2) owns the document store; nothing here is a contract.
 *
 * Mapping notes for the schema owner: 2D shapes extend ShapeElement.shape; 3D solids, sticky notes and
 * dimension lines would be custom elements ("teaching-tools/solid", "core/note", "teaching-tools/dimension")
 * unless the Architect promotes them. Rotation is in degrees here; the schema stores radians.
 */
export type Pattern = 'none' | 'grid' | 'dots' | 'lines' | 'music-staff';
import { measureLine, resolveColor, type Surface, type TextFont } from './surfaces';
export type { Surface } from './surfaces';

export type Shape2D =
  | 'rectangle' | 'square' | 'rounded' | 'circle' | 'ellipse' | 'semicircle' | 'sector' | 'ring'
  | 'triangle' | 'right-triangle' | 'isosceles' | 'scalene'
  | 'rhombus' | 'parallelogram' | 'trapezium' | 'kite'
  | 'polygon' | 'star' | 'heart' | 'cross' | 'arrow-block' | 'cloud' | 'speech';
export type Solid =
  | 'cube' | 'cuboid' | 'sphere' | 'hemisphere' | 'cone' | 'cylinder'
  | 'pyramid' | 'tetrahedron' | 'tri-prism' | 'hex-prism' | 'octahedron';

interface Base { id: string; rotation?: number /* degrees, clockwise about the centre */ }
/** pressure: true when the points carry real stylus pressure; mouse and finger input record a constant 0.5. */
export interface StrokeEl extends Base { type: 'stroke'; tool: 'pen' | 'highlighter'; color: string; size: number; points: number[][]; pressure?: boolean }
export interface ShapeEl extends Base { type: 'shape'; shape: Shape2D | 'rectangle' | 'ellipse'; sides?: number; x: number; y: number; w: number; h: number; stroke: string; fill?: string; strokeWidth: number; dash?: boolean }
export interface SolidEl extends Base { type: 'solid'; solid: Solid; x: number; y: number; w: number; h: number; stroke: string; fill?: string; strokeWidth: number }
/** dimension: a measurement line labelled with its length in cm. */
export interface LineEl extends Base { type: 'line'; x1: number; y1: number; x2: number; y2: number; stroke: string; strokeWidth: number; arrow?: boolean; arrowStart?: boolean; dash?: boolean; dimension?: boolean }
/** Multi-line text: lines split on newlines. x is the anchor for the alignment (left edge, centre or right edge). */
export interface TextEl extends Base { type: 'text'; x: number; y: number; text: string; size: number; color: string; font?: TextFont; align?: 'left' | 'center' | 'right'; bold?: boolean; italic?: boolean; underline?: boolean }
export interface ImageEl extends Base { type: 'image'; href: string; x: number; y: number; w: number; h: number; alt: string }
export interface NoteEl extends Base { type: 'note'; x: number; y: number; w: number; h: number; text: string; paper: string; ink: string }
export interface PdfPageEl extends Base { type: 'custom'; customType: 'curriculum/pdf-page'; x: number; y: number; w: number; h: number; resourceId: string; pageNumber: number }
export interface GraphEl extends Base { type: 'custom'; customType: 'teaching-tools/function-graph'; x: number; y: number; w: number; h: number; expr: string; xRange?: [number, number]; yRange?: [number, number] }
export type El = StrokeEl | ShapeEl | SolidEl | LineEl | TextEl | ImageEl | NoteEl | PdfPageEl | GraphEl;

export interface Page { id: string; title: string; pattern: Pattern; surface: Surface; elements: El[] }
export interface Board { id: string; title: string; updatedAt: string; lessonId?: string; subject: string; pages: Page[] }

export const LINE_HEIGHT = 1.25;
/** CSS px per cm at 96 dpi; world units are CSS px at 100 % zoom. */
export const PX_PER_CM = 37.8;

let counter = 0;
export const uid = (p = 'el') => `${p}-${Date.now().toString(36)}-${(counter++).toString(36)}`;

export interface Box { x: number; y: number; w: number; h: number }

/** Bounds before rotation. */
export function bounds(el: El): Box {
  switch (el.type) {
    case 'stroke': {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x = 0, y = 0] of el.points) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      const pad = el.size / 2;
      return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
    }
    case 'line': return { x: Math.min(el.x1, el.x2), y: Math.min(el.y1, el.y2), w: Math.abs(el.x2 - el.x1), h: Math.abs(el.y2 - el.y1) };
    case 'text': {
      const lines = el.text.split(/\r?\n/);
      const w = Math.max(40, Math.max(...lines.map((l) => measureLine(l, el.font ?? 'regular', el.size, el.bold))));
      const x = el.align === 'center' ? el.x - w / 2 : el.align === 'right' ? el.x - w : el.x;
      return { x, y: el.y - el.size, w, h: el.size * (1.3 + (lines.length - 1) * LINE_HEIGHT) };
    }
    default: return { x: el.x, y: el.y, w: el.w, h: el.h };
  }
}
export const centre = (b: Box): [number, number] => [b.x + b.w / 2, b.y + b.h / 2];

export function translate(el: El, dx: number, dy: number): El {
  switch (el.type) {
    case 'stroke': return { ...el, points: el.points.map(([x = 0, y = 0, p = 0.5]) => [x + dx, y + dy, p]) };
    case 'line': return { ...el, x1: el.x1 + dx, y1: el.y1 + dy, x2: el.x2 + dx, y2: el.y2 + dy };
    default: return { ...el, x: el.x + dx, y: el.y + dy };
  }
}

/** Scales an element's geometry about (ox, oy). Text scales its font size; strokes scale their points. */
export function scaleEl(el: El, sx: number, sy: number, ox: number, oy: number): El {
  const fx = (x: number) => ox + (x - ox) * sx, fy = (y: number) => oy + (y - oy) * sy;
  switch (el.type) {
    case 'stroke': return { ...el, points: el.points.map(([x = 0, y = 0, p = 0.5]) => [fx(x), fy(y), p]) };
    case 'line': return { ...el, x1: fx(el.x1), y1: fy(el.y1), x2: fx(el.x2), y2: fy(el.y2) };
    case 'text': return { ...el, x: fx(el.x), y: fy(el.y), size: Math.max(8, Math.round(el.size * Math.min(sx, sy) * 10) / 10) };
    default: {
      const x1 = fx(el.x), y1 = fy(el.y), x2 = fx(el.x + el.w), y2 = fy(el.y + el.h);
      return { ...el, x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.max(8, Math.abs(x2 - x1)), h: Math.max(8, Math.abs(y2 - y1)) };
    }
  }
}

/** Rotates a point about (cx, cy) by deg degrees. */
export function rotatePt(x: number, y: number, cx: number, cy: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c];
}

export function hitTest(el: El, x: number, y: number, tol: number): boolean {
  // Undo the element's rotation so every test below works in its own frame.
  if (el.rotation) { const [cx, cy] = centre(bounds(el)); [x, y] = rotatePt(x, y, cx, cy, -el.rotation); }
  if (el.type === 'stroke') {
    const r = el.size / 2 + tol;
    for (let i = 1; i < el.points.length; i++) {
      const [ax = 0, ay = 0] = el.points[i - 1]!; const [bx = 0, by = 0] = el.points[i]!;
      if (distToSeg(x, y, ax, ay, bx, by) <= r) return true;
    }
    return el.points.length === 1 && Math.hypot(x - (el.points[0]?.[0] ?? 0), y - (el.points[0]?.[1] ?? 0)) <= r;
  }
  if (el.type === 'line') return distToSeg(x, y, el.x1, el.y1, el.x2, el.y2) <= el.strokeWidth / 2 + tol + (el.dimension ? 10 : 0);
  const b = bounds(el);
  return x >= b.x - tol && x <= b.x + b.w + tol && y >= b.y - tol && y <= b.y + b.h + tol;
}

function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay; const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** A hand-drawn looking polyline for sample content (deterministic jitter). */
export function handStroke(pts: [number, number][], color: string, size = 4, step = 6): StrokeEl {
  const out: number[][] = [];
  let seed = pts.length * 13 + Math.round(pts[0]?.[0] ?? 0);
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 - 0.5; };
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1]!; const [bx, by] = pts[i]!;
    const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 0; k < n; k++) { const t = k / n; out.push([ax + (bx - ax) * t + rnd() * 1.2, ay + (by - ay) * t + rnd() * 1.2, 0.5 + rnd() * 0.2]); }
  }
  const last = pts[pts.length - 1]!; out.push([last[0], last[1], 0.4]);
  return { id: uid('s'), type: 'stroke', tool: 'pen', color, size, points: out };
}

export function arc(cx: number, cy: number, r: number, a0: number, a1: number, n = 40): [number, number][] {
  return Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as [number, number]; });
}

/** Deep-copies elements with fresh ids (duplicate page, duplicate selection). */
export function cloneEls(els: El[], dx = 0, dy = 0): El[] {
  return els.map((e) => ({ ...translate(structuredClone(e), dx, dy), id: uid(e.type) }) as El);
}

/**
 * Returns the element with every colour as a concrete hex for the given surface. Used when content is
 * created (sample boards, accepted Copilot proposals), so a later background change never recolours it.
 */
export function withResolvedInk(el: El, surface: Surface): El {
  const c = (v: string) => resolveColor(v, surface);
  switch (el.type) {
    case 'stroke': return { ...el, color: c(el.color) };
    case 'text': return { ...el, color: c(el.color) };
    case 'line': return { ...el, stroke: c(el.stroke) };
    case 'shape': case 'solid': return { ...el, stroke: c(el.stroke), ...(el.fill ? { fill: c(el.fill) } : {}) };
    default: return el;
  }
}
