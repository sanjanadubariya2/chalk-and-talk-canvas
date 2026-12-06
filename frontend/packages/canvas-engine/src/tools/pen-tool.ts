import type { CanvasPointerEvent } from '../input/pointer';
import { round2 } from '../math/geometry';
import { LIMITS, type ElementId, type PageId, type StrokeElement } from '../model/types';
import { indicesOnTop } from '../ordering/fractional-order';
import { worldTolerance, type Tool, type ToolContext } from './tool';
import { must } from '../util/must';

/** Minimum distance between stored samples, in screen pixels (decimation at any zoom). */
const MIN_SAMPLE_DISTANCE_PX = 0.75;

/**
 * Convert absolute world samples [x,y,p,...] into one or more stroke elements that respect
 * schema §2 (points relative to x/y, x/y = top-left of the point box, 2-dp rounding) and §4.1
 * (≤ 5,000 points per stroke). Consecutive chunks share their boundary point so the rendered
 * ink is continuous.
 */
export function buildStrokeElements(
  absolute: readonly number[],
  base: Omit<StrokeElement, 'id' | 'index' | 'x' | 'y' | 'points' | 'isComplete'>,
  ids: readonly ElementId[],
  indices: readonly string[],
): StrokeElement[] {
  const n = absolute.length / 3;
  const chunks: number[][] = [];
  const max = LIMITS.maxStrokePoints;
  for (let start = 0; start < n; start += max - 1) {
    const end = Math.min(n, start + max);
    chunks.push(absolute.slice(start * 3, end * 3));
    if (end === n) break;
  }
  return chunks.map((chunk, i) => {
    let minX = Infinity;
    let minY = Infinity;
    for (let j = 0; j < chunk.length; j += 3) {
      minX = Math.min(minX, must(chunk[j]));
      minY = Math.min(minY, must(chunk[j + 1]));
    }
    const x = round2(minX);
    const y = round2(minY);
    const points = chunk.map((v, j) =>
      j % 3 === 0 ? round2(v - x) : j % 3 === 1 ? round2(v - y) : round2(v),
    );
    return { ...base, id: must(ids[i]), index: must(indices[i]), x, y, points, isComplete: true };
  });
}

export function strokeChunkCount(sampleCount: number): number {
  const max = LIMITS.maxStrokePoints;
  return sampleCount <= max ? 1 : 1 + Math.ceil((sampleCount - max) / (max - 1));
}

/** Pen and highlighter. Highlighter is the same state machine with different style and `tool`. */
export class PenTool implements Tool {
  readonly id: 'pen' | 'highlighter';
  private active: { pointerId: number; id: ElementId; pageId: PageId; samples: number[] } | null =
    null;

  constructor(kind: 'pen' | 'highlighter' = 'pen') {
    this.id = kind;
  }

  onPointerDown(e: CanvasPointerEvent, ctx: ToolContext): void {
    if (this.active) return;
    this.active = {
      pointerId: e.pointerId,
      id: ctx.engine.newId(),
      pageId: ctx.pageId,
      samples: [],
    };
    this.addSamples(e, ctx);
  }

  onPointerMove(e: CanvasPointerEvent, ctx: ToolContext): void {
    if (!this.active || e.pointerId !== this.active.pointerId) return;
    this.addSamples(e, ctx);
  }

  onPointerUp(e: CanvasPointerEvent, ctx: ToolContext): void {
    const a = this.active;
    if (!a || e.pointerId !== a.pointerId) return;
    this.addSamples(e, ctx, true);
    this.active = null;
    ctx.setPreview(null);
    const n = a.samples.length / 3;
    if (n === 0) return;
    const chunks = strokeChunkCount(n);
    const ids = [a.id, ...Array.from({ length: chunks - 1 }, () => ctx.engine.newId())];
    const indices = indicesOnTop(ctx.engine.doc.elements, a.pageId, chunks);
    const els = buildStrokeElements(a.samples, this.styleBase(ctx, a.pageId), ids, indices);
    ctx.engine.commands.insertElements(els, { label: this.id === 'pen' ? 'Draw' : 'Highlight' });
  }

  onPointerCancel(ctx: ToolContext): void {
    this.active = null;
    ctx.setPreview(null);
  }

  private addSamples(e: CanvasPointerEvent, ctx: ToolContext, final = false): void {
    const a = must(this.active);
    const minDist = worldTolerance(ctx, MIN_SAMPLE_DISTANCE_PX);
    const s = a.samples;
    for (let i = 0; i < e.samples.length; i++) {
      const sample = must(e.samples[i]);
      const last = s.length >= 3 ? { x: must(s[s.length - 3]), y: must(s[s.length - 2]) } : null;
      const isLastOfFinal = final && i === e.samples.length - 1;
      if (last && Math.hypot(sample.world.x - last.x, sample.world.y - last.y) < minDist) {
        // Keep the true end point: replace the previous sample rather than dropping it.
        if (isLastOfFinal && s.length >= 6) {
          s.splice(s.length - 3, 3, sample.world.x, sample.world.y, sample.pressure);
        }
        continue;
      }
      s.push(sample.world.x, sample.world.y, sample.pressure);
    }
    if (!final) {
      ctx.setPreview({
        kind: 'stroke',
        element: {
          ...this.styleBase(ctx, a.pageId),
          id: a.id,
          index: '',
          x: 0,
          y: 0,
          points: [...s],
          isComplete: false,
        },
      });
    }
  }

  private styleBase(
    ctx: ToolContext,
    pageId: PageId,
  ): Omit<StrokeElement, 'id' | 'index' | 'x' | 'y' | 'points' | 'isComplete'> {
    const st = this.id === 'pen' ? ctx.style.pen : ctx.style.highlighter;
    return {
      type: 'stroke',
      tool: this.id,
      pageId,
      rotation: 0,
      opacity: this.id === 'highlighter' ? ctx.style.highlighter.opacity : 1,
      locked: false,
      color: st.color,
      size: st.size,
      smoothing: st.smoothing,
    };
  }
}
