import type { LiveEdit } from '../commands/commands';
import type { CanvasPointerEvent } from '../input/pointer';
import { boxCenter, boxFromCorners, type Vec2 } from '../math/geometry';
import type { Element, ElementId } from '../model/types';
import { resolveLeaves, selectableIdFor } from '../selection/selection';
import {
  angleFromPivot,
  hitTestHandles,
  moveLeaves,
  resizeFrame,
  rotateLeaves,
  scaleLeaves,
  selectionFrame,
  snapAngle,
  supportsFreeAspect,
  type ResizeHandle,
  type SelectionFrame,
} from '../selection/transform';
import { worldTolerance, type Tool, type ToolContext } from './tool';
import { must } from '../util/must';

/** Screen-pixel constants for the selection UI. The renderer draws handles with the same values. */
export const SELECT_UI = {
  dragThresholdPx: 3,
  /** Half the side of a handle's hit target: 44 × 44 CSS px touch targets (ADR-025). */
  handleHitPx: 22,
  /** Half the side of a handle as drawn. The target is larger than what is drawn. */
  handleDrawPx: 6,
  /** Rotate handle distance above the top edge; clears the top-edge handle's target. */
  rotateHandleOffsetPx: 44,
  doubleClickMs: 400,
  nudge: 1,
  nudgeShift: 10,
} as const;

type State =
  | { kind: 'idle' }
  | {
      kind: 'pressing';
      pointerId: number;
      world: Vec2;
      screen: Vec2;
      hit: ElementId | null;
      additive: boolean;
    }
  | { kind: 'moving'; pointerId: number; start: Vec2; leaves: Element[]; live: LiveEdit }
  | { kind: 'marquee'; pointerId: number; start: Vec2; base: ElementId[] }
  | {
      kind: 'resizing';
      pointerId: number;
      handle: ResizeHandle;
      frame: SelectionFrame;
      leaves: Element[];
      live: LiveEdit;
      forceAspect: boolean;
      textWidthOnly: boolean;
    }
  | {
      kind: 'rotating';
      pointerId: number;
      pivot: Vec2;
      startAngle: number;
      frame: SelectionFrame;
      leaves: Element[];
      live: LiveEdit;
    };

/**
 * Selection tool: click and shift-click selection, marquee (fully contained), drag-move,
 * resize and rotate handles, keyboard delete/nudge/select-all/group. Transforms use a live edit
 * (one undo step per gesture, Esc cancels). Locked elements are not selectable.
 */
export class SelectTool implements Tool {
  readonly id = 'select';
  private state: State = { kind: 'idle' };
  private lastClick: { id: ElementId; time: number } | null = null;

  onPointerDown(e: CanvasPointerEvent, ctx: ToolContext): void {
    if (this.state.kind !== 'idle') return;
    const { engine } = ctx;
    const zoom = ctx.viewport().zoom;

    const leaves = this.selectedLeaves(ctx);
    const frame = selectionFrame(leaves, engine.geometry);
    if (frame) {
      const handle = hitTestHandles(
        frame,
        e.world,
        SELECT_UI.handleHitPx / zoom,
        SELECT_UI.rotateHandleOffsetPx / zoom,
      );
      if (handle === 'rotate') {
        const pivot = boxCenter(frame.box);
        this.state = {
          kind: 'rotating',
          pointerId: e.pointerId,
          pivot,
          startAngle: angleFromPivot(pivot, e.world),
          frame,
          leaves,
          live: engine.commands.beginLiveEdit({ label: 'Rotate' }),
        };
        return;
      }
      if (handle) {
        const single = leaves.length === 1 ? must(leaves[0]) : null;
        const textWidthOnly = single?.type === 'text' && (handle === 'e' || handle === 'w');
        this.state = {
          kind: 'resizing',
          pointerId: e.pointerId,
          handle,
          frame,
          leaves,
          live: engine.commands.beginLiveEdit({ label: 'Resize' }),
          forceAspect:
            !textWidthOnly &&
            (frame.resize === 'keep-aspect' ||
              !supportsFreeAspect(frame, leaves) ||
              leaves.some((l) => l.type === 'text')),
          textWidthOnly,
        };
        return;
      }
    }

    const hit = engine.elementAt(ctx.pageId, e.world, worldTolerance(ctx, ctx.hitSlopPx ?? 6));
    const hitId = hit ? selectableIdFor(hit) : null;
    if (hitId) {
      if (e.shiftKey) engine.selection.toggle(hitId);
      else if (!engine.selection.has(hitId)) engine.selection.set([hitId]);
    } else if (!e.shiftKey) {
      engine.selection.clear();
    }
    this.state = {
      kind: 'pressing',
      pointerId: e.pointerId,
      world: e.world,
      screen: e.screen,
      hit: hitId,
      additive: e.shiftKey,
    };
  }

  onPointerMove(e: CanvasPointerEvent, ctx: ToolContext): void {
    const s = this.state;
    if (s.kind === 'idle' || s.pointerId !== e.pointerId) return;
    const { engine } = ctx;
    switch (s.kind) {
      case 'pressing': {
        if (
          Math.hypot(e.screen.x - s.screen.x, e.screen.y - s.screen.y) < SELECT_UI.dragThresholdPx
        )
          return;
        if (s.hit && engine.selection.has(s.hit)) {
          const leaves = this.selectedLeaves(ctx);
          if (leaves.length === 0) {
            this.state = { kind: 'idle' };
            return;
          }
          this.state = {
            kind: 'moving',
            pointerId: s.pointerId,
            start: s.world,
            leaves,
            live: engine.commands.beginLiveEdit({ label: 'Move' }),
          };
        } else {
          this.state = {
            kind: 'marquee',
            pointerId: s.pointerId,
            start: s.world,
            base: s.additive ? [...engine.selection.get()] : [],
          };
        }
        this.onPointerMove(e, ctx);
        return;
      }
      case 'moving': {
        let delta = { x: e.world.x - s.start.x, y: e.world.y - s.start.y };
        if (e.shiftKey)
          delta =
            Math.abs(delta.x) >= Math.abs(delta.y) ? { x: delta.x, y: 0 } : { x: 0, y: delta.y };
        s.live.update(moveLeaves(s.leaves, delta));
        return;
      }
      case 'marquee': {
        const box = boxFromCorners(s.start, e.world);
        ctx.setPreview({ kind: 'marquee', box });
        const ids = engine.elementsInBox(ctx.pageId, box, 'contain').map(selectableIdFor);
        engine.selection.set([...s.base, ...ids]);
        return;
      }
      case 'resizing': {
        const next = resizeFrame(s.frame, s.handle, e.world, {
          keepAspect: e.shiftKey || s.forceAspect,
          fromCenter: e.altKey,
        });
        s.live.update(
          scaleLeaves(s.leaves, s.frame, next, engine.geometry, { textWidthOnly: s.textWidthOnly }),
        );
        ctx.setPreview({ kind: 'transform', handle: s.handle });
        return;
      }
      case 'rotating': {
        let delta = angleFromPivot(s.pivot, e.world) - s.startAngle;
        if (e.shiftKey) delta = snapAngle(s.frame.rotation + delta) - s.frame.rotation;
        s.live.update(rotateLeaves(s.leaves, s.pivot, delta, engine.geometry));
        ctx.setPreview({ kind: 'transform', handle: 'rotate' });
        return;
      }
    }
  }

  onPointerUp(e: CanvasPointerEvent, ctx: ToolContext): void {
    const s = this.state;
    if (s.kind === 'idle' || s.pointerId !== e.pointerId) return;
    this.state = { kind: 'idle' };
    ctx.setPreview(null);
    switch (s.kind) {
      case 'pressing': {
        if (!s.hit) return;
        const sel = ctx.engine.selection;
        // Plain click on one member of a multi-selection narrows to it.
        if (!s.additive && sel.get().size > 1) sel.set([s.hit]);
        const el = ctx.engine.doc.elements[s.hit];
        const now = e.time;
        if (
          el &&
          this.lastClick?.id === s.hit &&
          now - this.lastClick.time <= SELECT_UI.doubleClickMs &&
          requestEdit(el, ctx)
        ) {
          this.lastClick = null;
        } else {
          this.lastClick = { id: s.hit, time: now };
        }
        return;
      }
      case 'moving':
      case 'resizing':
      case 'rotating':
        s.live.commit();
        return;
      case 'marquee':
        return;
    }
  }

  onPointerCancel(ctx: ToolContext): void {
    const s = this.state;
    if (s.kind === 'moving' || s.kind === 'resizing' || s.kind === 'rotating') s.live.cancel();
    this.state = { kind: 'idle' };
    ctx.setPreview(null);
  }

  onDeactivate(ctx: ToolContext): void {
    this.onPointerCancel(ctx);
  }

  onKeyDown(
    key: string,
    mods: { shift: boolean; mod: boolean; alt: boolean },
    ctx: ToolContext,
  ): boolean {
    const { engine } = ctx;
    const sel = [...engine.selection.get()];
    if (key === 'Escape') {
      if (this.state.kind !== 'idle') this.onPointerCancel(ctx);
      else engine.selection.clear();
      return true;
    }
    if (this.state.kind !== 'idle') return false;
    if (key === 'Enter' && !mods.mod && sel.length === 1) {
      const el = engine.doc.elements[must(sel[0])];
      return el !== undefined && !el.locked && requestEdit(el, ctx);
    }
    if ((key === 'Delete' || key === 'Backspace') && sel.length > 0) {
      engine.commands.deleteElements(sel, { label: 'Delete' });
      engine.selection.clear();
      return true;
    }
    if (mods.mod && key.toLowerCase() === 'a') {
      const all = Object.values(engine.doc.elements).filter(
        (el) => el.pageId === ctx.pageId && !el.locked && el.type !== 'group',
      );
      engine.selection.set(new Set(all.map(selectableIdFor)));
      return true;
    }
    if (mods.mod && key.toLowerCase() === 'g') {
      if (mods.shift) {
        const groups = sel.filter((id) => engine.doc.elements[id]?.type === 'group');
        if (groups.length === 0) return false;
        const members = resolveLeaves(engine.doc, groups).map((m) => m.id);
        engine.commands.transaction(() => groups.forEach((g) => engine.commands.ungroup(g)), {
          label: 'Ungroup',
        });
        engine.selection.set(members);
      } else {
        const leaves = resolveLeaves(engine.doc, sel);
        if (leaves.length < 2 || sel.some((id) => engine.doc.elements[id]?.type === 'group'))
          return false;
        engine.selection.set([engine.commands.group(leaves.map((l) => l.id))]);
      }
      return true;
    }
    const arrows: Record<string, Vec2> = {
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 },
    };
    const dir = arrows[key];
    if (dir && sel.length > 0) {
      const step = mods.shift ? SELECT_UI.nudgeShift : SELECT_UI.nudge;
      engine.commands.updateElements(
        moveLeaves(resolveLeaves(engine.doc, sel), { x: dir.x * step, y: dir.y * step }),
        {
          label: 'Nudge',
          coalesceKey: 'nudge',
        },
      );
      return true;
    }
    return false;
  }

  private selectedLeaves(ctx: ToolContext): Element[] {
    return resolveLeaves(ctx.engine.doc, ctx.engine.selection.get()).filter((el) => !el.locked);
  }
}

/**
 * Opens the editor for `el` (double-click, or Enter with one element selected): the text editor
 * overlay for text, the plugin's `openEditor` for custom elements (plugin-api.md §8). Returns
 * whether an editor was requested.
 */
function requestEdit(el: Element, ctx: ToolContext): boolean {
  if (el.type === 'text' && ctx.requestTextEdit) {
    ctx.requestTextEdit({ mode: 'edit', element: el });
    return true;
  }
  if (el.type === 'custom' && ctx.requestElementEdit) {
    ctx.requestElementEdit(el);
    return true;
  }
  return false;
}
