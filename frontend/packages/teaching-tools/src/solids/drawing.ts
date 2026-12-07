/**
 * The 2D drawing of a solid or its net, and its fit into an element's box.
 */
import type { Vec2 } from '@cat/contracts';
import { boxFromPoints, distToPolyline, pointInPolygon } from '@cat/canvas-engine';
import type { SolidData } from './data';
import { solidEdges } from './edges';
import { solidNet, type DrawnLine, type FlatDrawing } from './nets';
import { projectionFor } from './projection';

/** Monotone-chain convex hull, counter-clockwise in y-up terms, without repeated end point. */
export function convexHull(points: readonly Vec2[]): Vec2[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (sorted.length < 3) return sorted;
  const cross = (o: Vec2, a: Vec2, b: Vec2): number =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (pts: readonly Vec2[]): Vec2[] => {
    const out: Vec2[] = [];
    for (const q of pts) {
      let last = out[out.length - 1];
      let before = out[out.length - 2];
      while (last !== undefined && before !== undefined && cross(before, last, q) <= 0) {
        out.pop();
        last = out[out.length - 1];
        before = out[out.length - 2];
      }
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

/** The drawing in the solid's own units, before it is fitted to the element. */
export function drawSolid(data: SolidData): FlatDrawing {
  if (data.view === 'net') return solidNet(data.shape) ?? { lines: [], faces: [] };
  const projection = projectionFor(data.projection);
  const edges = solidEdges(data.shape, projection.toViewer);
  const lines: DrawnLine[] = edges
    .filter((e) => data.showHiddenEdges || !e.hidden)
    .map((e) => ({
      points: e.points.map((q) => projection.project(q)),
      role: e.hidden ? 'hidden' : 'visible',
    }));
  // Every solid is convex, so its outline is the hull of all its edge points.
  const all = edges.flatMap((e) => e.points.map((q) => projection.project(q)));
  return { lines, faces: [convexHull(all)] };
}

export interface FittedDrawing extends FlatDrawing {
  /** World units per unit of the solid. */
  readonly scale: number;
}

/**
 * Scales the drawing uniformly to fit inside a `width` × `height` box with `padding` on every
 * side, centred. Coordinates are local to the element (0, 0 is its top-left corner).
 */
export function fitDrawing(
  drawing: FlatDrawing,
  width: number,
  height: number,
  padding: number,
): FittedDrawing {
  const points = [...drawing.lines.flatMap((l) => l.points), ...drawing.faces.flat()];
  if (points.length === 0) return { ...drawing, scale: 1 };
  const bounds = boxFromPoints(points);
  const innerW = Math.max(width - 2 * padding, width * 0.01);
  const innerH = Math.max(height - 2 * padding, height * 0.01);
  const scale = Math.min(
    bounds.width > 0 ? innerW / bounds.width : Infinity,
    bounds.height > 0 ? innerH / bounds.height : Infinity,
  );
  const s = Number.isFinite(scale) ? scale : 1;
  const ox = (width - bounds.width * s) / 2 - bounds.x * s;
  const oy = (height - bounds.height * s) / 2 - bounds.y * s;
  const map = (q: Vec2): Vec2 => ({ x: q.x * s + ox, y: q.y * s + oy });
  return {
    scale: s,
    lines: drawing.lines.map((l) => ({ role: l.role, points: l.points.map(map) })),
    faces: drawing.faces.map((f) => f.map(map)),
  };
}

/** True when `point` (element-local) is inside a face or within `tolerance` of a drawn line. */
export function drawingContains(drawing: FlatDrawing, point: Vec2, tolerance: number): boolean {
  return (
    drawing.faces.some((f) => f.length >= 3 && pointInPolygon(point, f)) ||
    drawing.lines.some((l) => distToPolyline(point, l.points) <= tolerance)
  );
}
