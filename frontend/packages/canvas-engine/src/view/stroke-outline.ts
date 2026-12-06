import { getStroke } from 'perfect-freehand';
import type { StrokeElement } from '../model/types';

/**
 * Ink outline polygon for a stroke element, in WORLD coordinates (flattened x, y pairs).
 * Pen strokes thin with pressure. Highlighter strokes have constant width (no thinning).
 * When every sample has pressure exactly 0.5 (mouse or touch, see `normalizePressure`),
 * perfect-freehand simulates pressure from speed instead.
 */
export function strokeOutline(el: StrokeElement): number[] {
  const pts: [number, number, number][] = [];
  let allMid = true;
  for (let i = 0; i + 2 < el.points.length; i += 3) {
    const x = el.points[i] ?? 0;
    const y = el.points[i + 1] ?? 0;
    const p = el.points[i + 2] ?? 0.5;
    if (p !== 0.5) allMid = false;
    pts.push([el.x + x, el.y + y, p]);
  }
  if (pts.length === 0) return [];
  const highlighter = el.tool === 'highlighter';
  const outline = getStroke(pts, {
    size: el.size,
    thinning: highlighter ? 0 : 0.6,
    smoothing: el.smoothing,
    streamline: 0.5,
    simulatePressure: !highlighter && allMid,
    last: el.isComplete,
  });
  const flat: number[] = [];
  for (const [x, y] of outline) flat.push(x ?? 0, y ?? 0);
  return flat;
}
