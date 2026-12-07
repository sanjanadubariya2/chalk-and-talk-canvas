import type { CanvasPointerEvent, Tool, ToolContext, ToolDefinition } from '@cat/canvas-engine';
import type { Vec2 } from '@cat/contracts';
import { arcPoints, beginArc, updateArc, type CompassArc } from '../geometry/compass';
import { projectOntoEdge, type Edge } from '../geometry/set-square';
import { angleOf, sub } from '../transitional/vec2';
import { insertLine, insertPenStroke, lineElement, penStrokes } from './elements';
import { lockEdge } from './snap';
import type { InstrumentStore } from './store';

/** Below this many screen pixels a drag is a tap and draws nothing. */
const TAP_PX = 3;

/**
 * "Draw along" (ruler, protractor baseline, set square): a drag that starts on an instrument edge
 * draws a straight `line` on that edge, from the projected start to the projected end. A drag that
 * starts elsewhere draws a straight line between its ends. One undo step per line.
 */
export class DrawAlongTool implements Tool {
  private active: { pointerId: number; anchor: Vec2; edge: Edge | null; id: string } | null = null;

  constructor(
    readonly id: string,
    private readonly store: InstrumentStore,
  ) {}

  private end(e: CanvasPointerEvent): Vec2 {
    const a = this.active;
    return a?.edge ? projectOntoEdge(a.edge, e.world).point : e.world;
  }

  onPointerDown(e: CanvasPointerEvent, ctx: ToolContext): void {
    if (this.active) return;
    const edge = lockEdge(this.store, ctx.pageId, e.world, ctx.viewport().zoom);
    this.active = {
      pointerId: e.pointerId,
      anchor: edge ? projectOntoEdge(edge, e.world).point : e.world,
      edge,
      id: ctx.engine.newId(),
    };
  }

  onPointerMove(e: CanvasPointerEvent, ctx: ToolContext): void {
    const a = this.active;
    if (!a || e.pointerId !== a.pointerId) return;
    ctx.setPreview({
      kind: 'shape',
      element: lineElement(a.id, ctx.pageId, a.anchor, this.end(e), ctx.style.line.stroke),
    });
  }

  onPointerUp(e: CanvasPointerEvent, ctx: ToolContext): void {
    const a = this.active;
    if (!a || e.pointerId !== a.pointerId) return;
    const end = this.end(e);
    this.active = null;
    ctx.setPreview(null);
    if (Math.hypot(end.x - a.anchor.x, end.y - a.anchor.y) * ctx.viewport().zoom < TAP_PX) return;
    insertLine(ctx.engine, ctx.pageId, a.anchor, end, ctx.style.line.stroke, 'Draw along edge');
  }

  onPointerCancel(ctx: ToolContext): void {
    this.active = null;
    ctx.setPreview(null);
  }

  onKeyDown(key: string, _mods: unknown, ctx: ToolContext): boolean {
    if (key !== 'Escape' || !this.active) return false;
    this.onPointerCancel(ctx);
    return true;
  }

  onDeactivate(ctx: ToolContext): void {
    this.onPointerCancel(ctx);
  }
}

/**
 * Compass arc: with the compass on the page, a drag sweeps the pencil round the needle at the
 * compass's opening, starting at the pointer's direction. The arc is a pen stroke whose every
 * vertex lies on the circle (`arcPoints`). Without the compass on the page, a tap places the
 * needle there.
 */
export class CompassTool implements Tool {
  private active: { pointerId: number; arc: CompassArc; id: string } | null = null;

  constructor(
    readonly id: string,
    private readonly store: InstrumentStore,
  ) {}

  onPointerDown(e: CanvasPointerEvent, ctx: ToolContext): void {
    if (this.active) return;
    const compass = this.store.get().compass;
    if (compass.pageId !== ctx.pageId) {
      this.store.update('compass', {
        pageId: ctx.pageId,
        pose: { ...compass.pose, pivot: e.world },
      });
      return;
    }
    const { pivot, radius } = compass.pose;
    const rel = sub(e.world, pivot);
    const angle = rel.x === 0 && rel.y === 0 ? compass.pose.startAngle : angleOf(rel);
    const pencil = { x: pivot.x + Math.cos(angle) * radius, y: pivot.y + Math.sin(angle) * radius };
    this.active = { pointerId: e.pointerId, arc: beginArc(pivot, pencil), id: ctx.engine.newId() };
    this.store.update('compass', { pose: { ...compass.pose, startAngle: angle } });
  }

  onPointerMove(e: CanvasPointerEvent, ctx: ToolContext): void {
    const a = this.active;
    if (!a || e.pointerId !== a.pointerId) return;
    a.arc = updateArc(a.arc, e.world);
    this.followPencil(a.arc);
    const [preview] = penStrokes(ctx.engine, ctx.pageId, points(a.arc), ctx.style.pen, [a.id]);
    if (preview) ctx.setPreview({ kind: 'stroke', element: preview });
  }

  onPointerUp(e: CanvasPointerEvent, ctx: ToolContext): void {
    const a = this.active;
    if (!a || e.pointerId !== a.pointerId) return;
    a.arc = updateArc(a.arc, e.world);
    this.active = null;
    ctx.setPreview(null);
    this.followPencil(a.arc);
    if (Math.abs(a.arc.sweep) * a.arc.radius * ctx.viewport().zoom < TAP_PX) return;
    insertPenStroke(ctx.engine, ctx.pageId, points(a.arc), ctx.style.pen, 'Draw arc');
  }

  onPointerCancel(ctx: ToolContext): void {
    this.active = null;
    ctx.setPreview(null);
  }

  onKeyDown(key: string, _mods: unknown, ctx: ToolContext): boolean {
    if (key !== 'Escape' || !this.active) return false;
    this.onPointerCancel(ctx);
    return true;
  }

  onDeactivate(ctx: ToolContext): void {
    this.onPointerCancel(ctx);
  }

  private followPencil(arc: CompassArc): void {
    const compass = this.store.get().compass;
    this.store.update('compass', {
      pose: { ...compass.pose, startAngle: arc.startAngle + arc.sweep },
    });
  }
}

const points = (arc: CompassArc) => arcPoints(arc.pivot, arc.radius, arc.startAngle, arc.sweep);

export function instrumentTools(store: InstrumentStore): ToolDefinition[] {
  return [
    {
      id: 'teaching-tools/ruler',
      label: 'Ruler',
      create: () => new DrawAlongTool('teaching-tools/ruler', store),
    },
    {
      id: 'teaching-tools/protractor',
      label: 'Protractor',
      create: () => new DrawAlongTool('teaching-tools/protractor', store),
    },
    {
      id: 'teaching-tools/set-square',
      label: 'Set square',
      create: () => new DrawAlongTool('teaching-tools/set-square', store),
    },
    {
      id: 'teaching-tools/compass',
      label: 'Compass',
      create: () => new CompassTool('teaching-tools/compass', store),
    },
  ];
}
