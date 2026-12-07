import {
  buildStrokeElements,
  indicesOnTop,
  round2,
  strokeChunkCount,
  type EngineCore,
  type LineElement,
  type PageId,
  type StrokeElement,
  type StrokeStyle,
} from '@cat/canvas-engine';
import type { Vec2 } from '@cat/contracts';

/**
 * The marks instruments make are ordinary core elements (schema §4.7: instruments are not
 * persisted): a `line` for a straight edge, a `stroke` for a compass arc. Each insert is one
 * undo step.
 */
export function lineElement(
  id: string,
  pageId: PageId,
  a: Vec2,
  b: Vec2,
  stroke: StrokeStyle,
): LineElement {
  const x = round2(Math.min(a.x, b.x));
  const y = round2(Math.min(a.y, b.y));
  return {
    id,
    type: 'line',
    pageId,
    index: '',
    x,
    y,
    rotation: 0,
    opacity: 1,
    locked: false,
    points: [round2(a.x - x), round2(a.y - y), round2(b.x - x), round2(b.y - y)],
    curve: 'straight',
    stroke: { ...stroke },
    startArrow: 'none',
    endArrow: 'none',
  };
}

export function insertLine(
  engine: EngineCore,
  pageId: PageId,
  a: Vec2,
  b: Vec2,
  stroke: StrokeStyle,
  label: string,
): LineElement {
  const [index] = indicesOnTop(engine.doc.elements, pageId, 1);
  const el = { ...lineElement(engine.newId(), pageId, a, b, stroke), index: index ?? 'a0' };
  engine.commands.insertElements([el], { label });
  return el;
}

export interface PenStyle {
  readonly color: string;
  readonly size: number;
}

/** Stroke elements for a polyline drawn with the pen (pressure 0.5, no smoothing). */
export function penStrokes(
  engine: EngineCore,
  pageId: PageId,
  points: readonly Vec2[],
  pen: PenStyle,
  ids?: readonly string[],
): StrokeElement[] {
  const absolute = points.flatMap((p) => [p.x, p.y, 0.5]);
  const chunks = strokeChunkCount(points.length);
  const chunkIds = ids ?? Array.from({ length: chunks }, () => engine.newId());
  const indices = indicesOnTop(engine.doc.elements, pageId, chunks);
  return buildStrokeElements(
    absolute,
    {
      type: 'stroke',
      tool: 'pen',
      pageId,
      rotation: 0,
      opacity: 1,
      locked: false,
      color: pen.color,
      size: pen.size,
      smoothing: 0,
    },
    chunkIds,
    indices,
  );
}

export function insertPenStroke(
  engine: EngineCore,
  pageId: PageId,
  points: readonly Vec2[],
  pen: PenStyle,
  label: string,
): StrokeElement[] {
  const els = penStrokes(engine, pageId, points, pen);
  engine.commands.insertElements(els, { label });
  return els;
}
