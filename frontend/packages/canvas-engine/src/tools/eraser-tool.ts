import { eraserSegmentHitsStroke } from '../geometry/hit-test';
import type { CanvasPointerEvent } from '../input/pointer';
import type { Vec2 } from '../math/geometry';
import type { ElementId } from '../model/types';
import { worldTolerance, type Tool, type ToolContext } from './tool';
import { must } from '../util/must';

/**
 * Stroke eraser (schema §4.1: whole-stroke erase in v1). Strokes touched by the swept path are
 * marked during the drag (the preview shows them faded) and deleted together on pointer-up as
 * one undo step. Locked strokes and non-stroke elements are never erased.
 */
export class EraserTool implements Tool {
  readonly id = 'eraser';
  private active: { pointerId: number; path: Vec2[]; hits: Set<ElementId> } | null = null;

  onPointerDown(e: CanvasPointerEvent, ctx: ToolContext): void {
    if (this.active) return;
    this.active = { pointerId: e.pointerId, path: [e.world], hits: new Set() };
    this.sweep(e.world, e.world, ctx);
  }

  onPointerMove(e: CanvasPointerEvent, ctx: ToolContext): void {
    const a = this.active;
    if (!a || e.pointerId !== a.pointerId) return;
    for (const s of e.samples) {
      const prev = must(a.path[a.path.length - 1]);
      a.path.push(s.world);
      this.sweep(prev, s.world, ctx);
    }
  }

  onPointerUp(e: CanvasPointerEvent, ctx: ToolContext): void {
    const a = this.active;
    if (!a || e.pointerId !== a.pointerId) return;
    this.active = null;
    ctx.setPreview(null);
    if (a.hits.size > 0) ctx.engine.commands.deleteElements([...a.hits], { label: 'Erase' });
  }

  onPointerCancel(ctx: ToolContext): void {
    this.active = null;
    ctx.setPreview(null);
  }

  private sweep(from: Vec2, to: Vec2, ctx: ToolContext): void {
    const a = must(this.active);
    const radius = worldTolerance(ctx, ctx.style.eraserRadiusPx);
    const box = {
      x: Math.min(from.x, to.x) - radius,
      y: Math.min(from.y, to.y) - radius,
      width: Math.abs(from.x - to.x) + 2 * radius,
      height: Math.abs(from.y - to.y) + 2 * radius,
    };
    const doc = ctx.engine.doc;
    for (const id of ctx.engine.index.searchBox(ctx.pageId, box)) {
      if (a.hits.has(id)) continue;
      const el = doc.elements[id];
      if (!el || el.type !== 'stroke' || el.locked) continue;
      if (eraserSegmentHitsStroke(el, from, to, radius, ctx.engine.geometry)) a.hits.add(id);
    }
    ctx.setPreview({ kind: 'eraser', path: [...a.path], radius, pendingIds: [...a.hits] });
  }
}
