import type { RouterAction } from '../input/input-router';
import type { CanvasPointerEvent } from '../input/pointer';
import type { Viewport } from '../viewport/viewport';
import { PenTool } from './pen-tool';
import { LineTool, ShapeTool } from './shape-tool';
import { SnapSession, snapPoint } from './snapping';
import type { Tool, ToolContext } from './tool';

/** Gestures the engine snaps itself (plugin-api.md §5.1): pen, line and shape. */
const snapsGestures = (tool: Tool): boolean =>
  tool instanceof PenTool || tool instanceof LineTool || tool instanceof ShapeTool;

/**
 * Connects InputRouter actions to the active tool and the viewport. It holds no DOM state.
 * The binding owns one controller per canvas view.
 */
export class ToolController {
  private tool: Tool;
  /** The snap session of the current pen, line or shape gesture. */
  private snap: { pointerId: number; session: SnapSession } | null = null;

  constructor(
    initial: Tool,
    private readonly ctx: ToolContext,
    private readonly setViewport: (vp: Viewport) => void,
  ) {
    this.tool = initial;
    ctx.snap ??= (point, options = {}) =>
      snapPoint(this.providers(), point, {
        pageId: ctx.pageId,
        zoom: ctx.viewport().zoom,
        phase: options.phase ?? 'move',
        pointerType: options.pointerType ?? 'mouse',
      }) ?? point;
  }

  private providers() {
    return this.ctx.engine.plugins?.snapProviders() ?? [];
  }

  /** Starts, applies or ends gesture snapping for a routed pointer event. */
  private snapped(type: 'down' | 'move' | 'up', e: CanvasPointerEvent): CanvasPointerEvent {
    if (type === 'down') {
      this.snap = null;
      const providers = this.providers();
      if (providers.length === 0 || !snapsGestures(this.tool)) return e;
      const session = new SnapSession(providers, {
        pageId: this.ctx.pageId,
        zoom: this.ctx.viewport().zoom,
        pointerType: e.pointerType,
      });
      const world = session.start(e.world);
      if (!session.active) return e;
      this.snap = { pointerId: e.pointerId, session };
      return {
        ...e,
        world,
        samples: e.samples.map((s, i) =>
          i === e.samples.length - 1 ? { ...s, world } : { ...s, world: session.move(s.world) },
        ),
      };
    }
    const s = this.snap;
    if (!s || s.pointerId !== e.pointerId) return e;
    if (type === 'up') this.snap = null;
    return s.session.mapEvent(e);
  }

  get active(): Tool {
    return this.tool;
  }

  setTool(next: Tool): void {
    if (next === this.tool) return;
    this.tool.onPointerCancel(this.ctx);
    this.tool.onDeactivate?.(this.ctx);
    this.ctx.engine.commands.history.seal();
    this.snap = null;
    this.tool = next;
  }

  dispatch(actions: readonly RouterAction[]): void {
    for (const a of actions) {
      switch (a.type) {
        case 'tool-down':
          this.tool.onPointerDown(this.snapped('down', a.event), this.ctx);
          break;
        case 'tool-move':
          this.tool.onPointerMove(this.snapped('move', a.event), this.ctx);
          break;
        case 'tool-up':
          this.tool.onPointerUp(this.snapped('up', a.event), this.ctx);
          break;
        case 'tool-cancel':
          this.snap = null;
          this.tool.onPointerCancel(this.ctx);
          break;
        case 'viewport':
          this.setViewport(a.viewport);
          break;
      }
    }
  }

  keyDown(key: string, mods: { shift: boolean; mod: boolean; alt: boolean }): boolean {
    // Undo/redo are global, not tool-specific.
    if (mods.mod && key.toLowerCase() === 'z') {
      this.tool.onPointerCancel(this.ctx);
      if (mods.shift) this.ctx.engine.commands.redo();
      else this.ctx.engine.commands.undo();
      return true;
    }
    if (mods.mod && key.toLowerCase() === 'y') {
      this.tool.onPointerCancel(this.ctx);
      this.ctx.engine.commands.redo();
      return true;
    }
    return this.tool.onKeyDown?.(key, mods, this.ctx) ?? false;
  }
}
