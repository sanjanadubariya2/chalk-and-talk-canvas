import type { Vec2 } from '../math/geometry';
import {
  applyPinch,
  panBy,
  type PinchStart,
  type Viewport,
  type ZoomLimits,
} from '../viewport/viewport';
import type { CanvasPointerEvent } from './pointer';
import { must } from '../util/must';

/**
 * Decides, per pointer event, whether it goes to the active tool, drives the viewport, or is
 * ignored. Pure state machine: the binding feeds normalised events and executes the actions.
 *
 * Policy (documented in docs/modules/canvas-engine/engine-architecture.md §7):
 *  - Pen always goes to the tool and interrupts any touch gesture.
 *  - Palm rejection: once a pen has been seen in this session (`touchPolicy: 'auto'`), single
 *    touch pans instead of drawing, and touch is ignored entirely while a pen is down.
 *  - A second touch cancels the tool action of the first touch and starts pinch-zoom/pan.
 *  - Mouse: middle button, or left button while Space is held, pans. Right button is ignored.
 */
export type RouterAction =
  | { type: 'tool-down' | 'tool-move' | 'tool-up'; event: CanvasPointerEvent }
  | { type: 'tool-cancel' }
  | { type: 'viewport'; viewport: Viewport };

export type TouchPolicy =
  /** Touch draws until a pen is detected, then touch only navigates. */
  | 'auto'
  /** Touch always draws (single finger) and navigates (two fingers). */
  | 'draw'
  /** Touch only navigates. */
  | 'navigate';

export interface InputRouterOptions {
  touchPolicy?: TouchPolicy;
  zoomLimits?: ZoomLimits;
}

type Mode =
  | { kind: 'idle' }
  | { kind: 'tool'; pointerId: number }
  | { kind: 'pan'; pointerId: number; last: Vec2 }
  | { kind: 'pinch'; a: number; b: number; start: PinchStart }
  /** After a pinch: ignore remaining touches until all fingers lift. */
  | { kind: 'drain' };

export class InputRouter {
  private mode: Mode = { kind: 'idle' };
  private readonly touches = new Map<number, Vec2>();
  private penSeen = false;
  private penDown = false;
  private spaceHeld = false;
  private readonly touchPolicy: TouchPolicy;
  private readonly zoomLimits: ZoomLimits | undefined;

  constructor(
    private readonly getViewport: () => Viewport,
    options: InputRouterOptions = {},
  ) {
    this.touchPolicy = options.touchPolicy ?? 'auto';
    this.zoomLimits = options.zoomLimits;
  }

  setSpaceHeld(held: boolean): void {
    this.spaceHeld = held;
  }

  /** Whether single-finger touch currently draws. Exposed for UI (e.g. a "finger draws" toggle). */
  touchDraws(): boolean {
    return this.touchPolicy === 'draw' || (this.touchPolicy === 'auto' && !this.penSeen);
  }

  pointerDown(e: CanvasPointerEvent): RouterAction[] {
    if (e.pointerType === 'pen') {
      this.penSeen = true;
      this.penDown = true;
      const out = this.interruptTouch();
      this.mode = { kind: 'tool', pointerId: e.pointerId };
      return [...out, { type: 'tool-down', event: e }];
    }

    if (e.pointerType === 'touch') {
      if (this.penDown) return []; // palm resting while writing
      this.touches.set(e.pointerId, e.screen);
      if (this.touches.size === 2) {
        const out: RouterAction[] = this.mode.kind === 'tool' ? [{ type: 'tool-cancel' }] : [];
        const [a, b] = [...this.touches.keys()] as [number, number];
        this.mode = {
          kind: 'pinch',
          a,
          b,
          start: {
            viewport: this.getViewport(),
            a: must(this.touches.get(a)),
            b: must(this.touches.get(b)),
          },
        };
        return out;
      }
      if (this.touches.size > 2 || this.mode.kind !== 'idle') return [];
      if (this.touchDraws()) {
        this.mode = { kind: 'tool', pointerId: e.pointerId };
        return [{ type: 'tool-down', event: e }];
      }
      this.mode = { kind: 'pan', pointerId: e.pointerId, last: e.screen };
      return [];
    }

    // mouse
    if (this.mode.kind !== 'idle') return [];
    if (e.button === 1 || (e.button === 0 && this.spaceHeld)) {
      this.mode = { kind: 'pan', pointerId: e.pointerId, last: e.screen };
      return [];
    }
    if (e.button !== 0) return [];
    this.mode = { kind: 'tool', pointerId: e.pointerId };
    return [{ type: 'tool-down', event: e }];
  }

  pointerMove(e: CanvasPointerEvent): RouterAction[] {
    if (e.pointerType === 'touch' && this.touches.has(e.pointerId))
      this.touches.set(e.pointerId, e.screen);
    const m = this.mode;
    switch (m.kind) {
      case 'tool':
        return m.pointerId === e.pointerId ? [{ type: 'tool-move', event: e }] : [];
      case 'pan': {
        if (m.pointerId !== e.pointerId) return [];
        const delta = { x: e.screen.x - m.last.x, y: e.screen.y - m.last.y };
        m.last = e.screen;
        return [{ type: 'viewport', viewport: panBy(this.getViewport(), delta) }];
      }
      case 'pinch': {
        if (e.pointerId !== m.a && e.pointerId !== m.b) return [];
        const a = this.touches.get(m.a);
        const b = this.touches.get(m.b);
        if (!a || !b) return [];
        return [{ type: 'viewport', viewport: applyPinch(m.start, a, b, this.zoomLimits) }];
      }
      case 'drain':
      case 'idle':
        return [];
    }
  }

  pointerUp(e: CanvasPointerEvent): RouterAction[] {
    return this.end(e, false);
  }

  /** `pointercancel` (e.g. the OS took the touch for a system gesture). */
  pointerCancel(e: CanvasPointerEvent): RouterAction[] {
    return this.end(e, true);
  }

  private end(e: CanvasPointerEvent, cancelled: boolean): RouterAction[] {
    if (e.pointerType === 'pen') this.penDown = false;
    if (e.pointerType === 'touch') this.touches.delete(e.pointerId);
    const m = this.mode;
    switch (m.kind) {
      case 'tool':
        if (m.pointerId !== e.pointerId) return [];
        this.mode = { kind: 'idle' };
        return cancelled ? [{ type: 'tool-cancel' }] : [{ type: 'tool-up', event: e }];
      case 'pan':
        if (m.pointerId === e.pointerId) this.mode = { kind: 'idle' };
        return [];
      case 'pinch':
        // Lifting one finger ends the pinch. The remaining finger does nothing until lifted,
        // so a pinch never turns into an accidental stroke.
        if (e.pointerId === m.a || e.pointerId === m.b) {
          this.mode = this.touches.size === 0 ? { kind: 'idle' } : { kind: 'drain' };
        }
        return [];
      case 'drain':
        if (this.touches.size === 0) this.mode = { kind: 'idle' };
        return [];
      case 'idle':
        return [];
    }
  }

  private interruptTouch(): RouterAction[] {
    const wasTouchTool = this.mode.kind === 'tool' && this.touches.has(this.mode.pointerId);
    const wasGesture =
      this.mode.kind === 'pinch' ||
      this.mode.kind === 'drain' ||
      (this.mode.kind === 'pan' && this.touches.size > 0);
    this.touches.clear();
    if (wasTouchTool) {
      this.mode = { kind: 'idle' };
      return [{ type: 'tool-cancel' }];
    }
    if (wasGesture) this.mode = { kind: 'idle' };
    return [];
  }
}
