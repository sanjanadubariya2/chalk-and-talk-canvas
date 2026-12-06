import type { CanvasPointerEvent } from '../input/pointer';
import { round2, snapAngleVec, type Vec2 } from './tool-math';
import type { ArrowHead, LineElement, ShapeElement, ShapeKind } from '../model/types';
import { indicesOnTop } from '../ordering/fractional-order';
import { worldTolerance, type Tool, type ToolContext } from './tool';
import { must } from '../util/must';

/** Drags shorter than this (screen px) create a default-size shape at the click point. */
const CLICK_THRESHOLD_PX = 3;
/** Default size for click-to-place shapes, in world units. */
export const DEFAULT_SHAPE_SIZE = 120;

/**
 * Box for a shape drag. Shift = equal width and height; Alt = drag from centre.
 */
export function dragBox(
  anchor: Vec2,
  current: Vec2,
  opts: { square: boolean; fromCenter: boolean },
) {
  let dx = current.x - anchor.x;
  let dy = current.y - anchor.y;
  if (opts.square) {
    const s = Math.max(Math.abs(dx), Math.abs(dy));
    dx = Math.sign(dx || 1) * s;
    dy = Math.sign(dy || 1) * s;
  }
  if (opts.fromCenter) {
    return {
      x: anchor.x - Math.abs(dx),
      y: anchor.y - Math.abs(dy),
      width: 2 * Math.abs(dx),
      height: 2 * Math.abs(dy),
    };
  }
  return {
    x: Math.min(anchor.x, anchor.x + dx),
    y: Math.min(anchor.y, anchor.y + dy),
    width: Math.abs(dx),
    height: Math.abs(dy),
  };
}

export class ShapeTool implements Tool {
  readonly id: string;
  private active: {
    pointerId: number;
    anchor: Vec2;
    screenAnchor: Vec2;
    element: ShapeElement | null;
  } | null = null;

  constructor(
    readonly shape: ShapeKind,
    private readonly sides?: number,
  ) {
    this.id = `shape:${shape}`;
  }

  onPointerDown(e: CanvasPointerEvent): void {
    if (this.active) return;
    this.active = {
      pointerId: e.pointerId,
      anchor: e.world,
      screenAnchor: e.screen,
      element: null,
    };
  }

  onPointerMove(e: CanvasPointerEvent, ctx: ToolContext): void {
    const a = this.active;
    if (!a || e.pointerId !== a.pointerId) return;
    const b = dragBox(a.anchor, e.world, { square: e.shiftKey, fromCenter: e.altKey });
    if (b.width <= 0 || b.height <= 0) return;
    a.element = this.makeShape(ctx, b, a.element?.id ?? ctx.engine.newId());
    ctx.setPreview({ kind: 'shape', element: a.element });
  }

  onPointerUp(e: CanvasPointerEvent, ctx: ToolContext): void {
    const a = this.active;
    if (!a || e.pointerId !== a.pointerId) return;
    this.active = null;
    ctx.setPreview(null);
    const dragged =
      Math.hypot(e.screen.x - a.screenAnchor.x, e.screen.y - a.screenAnchor.y) >=
      CLICK_THRESHOLD_PX;
    const el =
      dragged && a.element
        ? this.makeShape(
            ctx,
            dragBox(a.anchor, e.world, { square: e.shiftKey, fromCenter: e.altKey }),
            a.element.id,
          )
        : this.makeShape(
            ctx,
            {
              x: a.anchor.x - DEFAULT_SHAPE_SIZE / 2,
              y: a.anchor.y - DEFAULT_SHAPE_SIZE / 2,
              width: DEFAULT_SHAPE_SIZE,
              height: DEFAULT_SHAPE_SIZE,
            },
            a.element?.id ?? ctx.engine.newId(),
          );
    if (el.width <= 0 || el.height <= 0) return;
    const [index] = indicesOnTop(ctx.engine.doc.elements, ctx.pageId, 1);
    ctx.engine.commands.insertElements([{ ...el, index: must(index) }], { label: 'Add shape' });
    ctx.engine.selection.set([el.id]);
  }

  onPointerCancel(ctx: ToolContext): void {
    this.active = null;
    ctx.setPreview(null);
  }

  private makeShape(
    ctx: ToolContext,
    b: { x: number; y: number; width: number; height: number },
    id: string,
  ): ShapeElement {
    return {
      id,
      type: 'shape',
      pageId: ctx.pageId,
      index: '',
      x: round2(b.x),
      y: round2(b.y),
      width: Math.max(0.01, round2(b.width)),
      height: Math.max(0.01, round2(b.height)),
      rotation: 0,
      opacity: 1,
      locked: false,
      shape: this.shape,
      ...(this.shape === 'polygon' ? { sides: this.sides ?? 6 } : {}),
      stroke: ctx.style.shape.stroke ? { ...ctx.style.shape.stroke } : null,
      fill: ctx.style.shape.fill ? { ...ctx.style.shape.fill } : null,
    };
  }
}

/**
 * Two-point line and arrow tool. Shift snaps the angle to 15° steps. Click without drag does
 * nothing (a zero-length line is invisible and would be unselectable).
 */
export class LineTool implements Tool {
  readonly id: string;
  private active: { pointerId: number; anchor: Vec2; element: LineElement | null } | null = null;

  constructor(private readonly endArrow: ArrowHead = 'none') {
    this.id = endArrow === 'none' ? 'line' : 'arrow';
  }

  onPointerDown(e: CanvasPointerEvent): void {
    if (this.active) return;
    this.active = { pointerId: e.pointerId, anchor: e.world, element: null };
  }

  onPointerMove(e: CanvasPointerEvent, ctx: ToolContext): void {
    const a = this.active;
    if (!a || e.pointerId !== a.pointerId) return;
    a.element = this.makeLine(
      ctx,
      a.anchor,
      e.shiftKey ? snapAngleVec(a.anchor, e.world) : e.world,
      a.element?.id,
    );
    ctx.setPreview({ kind: 'shape', element: a.element });
  }

  onPointerUp(e: CanvasPointerEvent, ctx: ToolContext): void {
    const a = this.active;
    if (!a || e.pointerId !== a.pointerId) return;
    this.active = null;
    ctx.setPreview(null);
    const end = e.shiftKey ? snapAngleVec(a.anchor, e.world) : e.world;
    if (
      Math.hypot(end.x - a.anchor.x, end.y - a.anchor.y) < worldTolerance(ctx, CLICK_THRESHOLD_PX)
    )
      return;
    const el = this.makeLine(ctx, a.anchor, end, a.element?.id);
    const [index] = indicesOnTop(ctx.engine.doc.elements, ctx.pageId, 1);
    ctx.engine.commands.insertElements([{ ...el, index: must(index) }], {
      label: this.endArrow === 'none' ? 'Add line' : 'Add arrow',
    });
    ctx.engine.selection.set([el.id]);
  }

  onPointerCancel(ctx: ToolContext): void {
    this.active = null;
    ctx.setPreview(null);
  }

  private makeLine(ctx: ToolContext, a: Vec2, b: Vec2, id?: string): LineElement {
    const x = round2(Math.min(a.x, b.x));
    const y = round2(Math.min(a.y, b.y));
    return {
      id: id ?? ctx.engine.newId(),
      type: 'line',
      pageId: ctx.pageId,
      index: '',
      x,
      y,
      rotation: 0,
      opacity: 1,
      locked: false,
      points: [round2(a.x - x), round2(a.y - y), round2(b.x - x), round2(b.y - y)],
      curve: 'straight',
      stroke: { ...ctx.style.line.stroke },
      startArrow: 'none',
      endArrow: this.endArrow,
    };
  }
}
