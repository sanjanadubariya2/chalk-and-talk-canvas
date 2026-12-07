import type { EngineCore } from '../engine-core';
import type { CanvasPointerEvent, PointerKind } from '../input/pointer';
import type { Box, Vec2 } from '../math/geometry';
import type {
  CustomElement,
  ElementId,
  FontFamily,
  LineElement,
  PageId,
  ShapeElement,
  StrokeElement,
  StrokeStyle,
  TextElement,
} from '../model/types';
import type { Viewport } from '../viewport/viewport';

/**
 * Tool contract (draft; becomes `ToolDefinition` in the plugin API, A2-T3, after Architect
 * approval). Tools are state machines driven by routed pointer events. They mutate the document
 * only through `ctx.engine.commands` and show in-progress work through `ctx.setPreview`. Previews
 * are an ephemeral overlay layer and are never stored in the document.
 */
export interface Tool {
  readonly id: string;
  onPointerDown(e: CanvasPointerEvent, ctx: ToolContext): void;
  onPointerMove(e: CanvasPointerEvent, ctx: ToolContext): void;
  onPointerUp(e: CanvasPointerEvent, ctx: ToolContext): void;
  /** Discard the in-progress action without committing (second finger, pointercancel, Esc). */
  onPointerCancel(ctx: ToolContext): void;
  /** Return true when the key was handled. `key` is DOM `KeyboardEvent.key`. */
  onKeyDown?(
    key: string,
    mods: { shift: boolean; mod: boolean; alt: boolean },
    ctx: ToolContext,
  ): boolean;
  onDeactivate?(ctx: ToolContext): void;
}

export type ToolPreview =
  | { kind: 'stroke'; element: StrokeElement }
  | { kind: 'shape'; element: ShapeElement | LineElement }
  | { kind: 'marquee'; box: Box }
  | { kind: 'eraser'; path: Vec2[]; radius: number; pendingIds: ElementId[] }
  | { kind: 'transform'; handle: string };

export interface ToolStyle {
  pen: { color: string; size: number; smoothing: number };
  highlighter: { color: string; size: number; opacity: number; smoothing: number };
  /** Eraser radius in screen pixels (constant on screen at any zoom). */
  eraserRadiusPx: number;
  shape: { stroke: StrokeStyle | null; fill: { color: string } | null };
  line: { stroke: StrokeStyle };
  text: { fontFamily: FontFamily; fontSize: number; color: string };
}

export const DEFAULT_TOOL_STYLE: ToolStyle = {
  pen: { color: '#1E1E1E', size: 4, smoothing: 0.5 },
  highlighter: { color: '#FFD400', size: 24, opacity: 0.4, smoothing: 0.5 },
  eraserRadiusPx: 10,
  shape: { stroke: { color: '#1E1E1E', width: 2, dash: 'solid' }, fill: null },
  line: { stroke: { color: '#1E1E1E', width: 2, dash: 'solid' } },
  text: { fontFamily: 'sans', fontSize: 24, color: '#1E1E1E' },
};

/** Request to the binding to open the DOM text editor overlay. */
export type TextEditRequest =
  | { mode: 'create'; pageId: PageId; position: Vec2; style: ToolStyle['text'] }
  | { mode: 'edit'; element: TextElement };

export interface ToolContext {
  engine: EngineCore;
  pageId: PageId;
  viewport(): Viewport;
  style: ToolStyle;
  setPreview(preview: ToolPreview | null): void;
  /** Optional: the binding opens the text editor overlay. Absent in headless use. */
  requestTextEdit?(req: TextEditRequest): void;
  /**
   * Optional: the binding opens a custom element's editor (`openEditor`, plugin-api.md §8).
   * Absent in headless use.
   */
  requestElementEdit?(el: CustomElement): void;
  /**
   * Snaps a world point through the registered snap providers (plugin-api.md §5.1): the first
   * provider that answers wins; the point comes back unchanged when none does. The engine
   * already snaps pen, line and shape gestures; plugin tools call this themselves.
   */
  snap?(point: Vec2, options?: { phase?: 'start' | 'move'; pointerType?: PointerKind }): Vec2;
  /** Hit slop in screen pixels for selection (default 6). */
  hitSlopPx?: number;
}

export function worldTolerance(ctx: ToolContext, px: number): number {
  return px / ctx.viewport().zoom;
}
