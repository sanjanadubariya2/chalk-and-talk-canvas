import type { Vec2 } from '../math/geometry';
import { screenToWorld, type Viewport } from '../viewport/viewport';

export type PointerKind = 'mouse' | 'pen' | 'touch';

/**
 * Structural subset of DOM `PointerEvent`. The React or DOM binding passes real events here.
 * The engine core never touches the DOM. `coalesced` is `event.getCoalescedEvents()` where
 * supported: high-rate pen and mouse samples the browser merged into one event.
 */
export interface RawPointerInput {
  pointerId: number;
  pointerType: string;
  clientX: number;
  clientY: number;
  pressure: number;
  button: number;
  buttons: number;
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  timeStamp: number;
  coalesced?: readonly { clientX: number; clientY: number; pressure: number; timeStamp: number }[];
}

export interface PointerSample {
  screen: Vec2;
  world: Vec2;
  /** 0..1. See `normalizePressure`. */
  pressure: number;
  time: number;
}

export interface CanvasPointerEvent extends PointerSample {
  pointerId: number;
  pointerType: PointerKind;
  button: number;
  buttons: number;
  shiftKey: boolean;
  altKey: boolean;
  /** ctrl on Windows/Linux, meta (Cmd) on macOS: the "primary modifier". */
  modKey: boolean;
  /** Coalesced samples ending with this event's own sample. Always at least one entry. */
  samples: PointerSample[];
}

/**
 * Pressure policy:
 *  - pen: hardware pressure, clamped to 0..1. Some digitisers report 0 on the first contact
 *    sample, so a pen in contact never goes below 0.05.
 *  - mouse and touch: a constant 0.5. The DOM reports 0.5 (pressed mouse) or 0/1 (touch), which
 *    is not real pressure. Renderers should use perfect-freehand `simulatePressure` when every
 *    pressure in a stroke is exactly 0.5.
 */
export function normalizePressure(kind: PointerKind, raw: number, inContact: boolean): number {
  if (kind !== 'pen') return 0.5;
  const p = Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : 0.5;
  return inContact ? Math.max(0.05, p) : p;
}

export function toPointerKind(t: string): PointerKind {
  return t === 'pen' || t === 'touch' ? t : 'mouse';
}

/**
 * Convert a raw event into engine coordinates. `origin` is the canvas element's client-space
 * top-left (`getBoundingClientRect()`), so screen coordinates are canvas-relative.
 */
export function normalizePointer(
  raw: RawPointerInput,
  vp: Viewport,
  origin: Vec2,
): CanvasPointerEvent {
  const kind = toPointerKind(raw.pointerType);
  const inContact = raw.buttons !== 0;
  const toSample = (s: {
    clientX: number;
    clientY: number;
    pressure: number;
    timeStamp: number;
  }): PointerSample => {
    const screen = { x: s.clientX - origin.x, y: s.clientY - origin.y };
    return {
      screen,
      world: screenToWorld(vp, screen),
      pressure: normalizePressure(kind, s.pressure, inContact),
      time: s.timeStamp,
    };
  };
  const own = toSample(raw);
  const coalesced = raw.coalesced && raw.coalesced.length > 0 ? raw.coalesced.map(toSample) : [];
  const last = coalesced[coalesced.length - 1];
  const samples =
    last && last.screen.x === own.screen.x && last.screen.y === own.screen.y
      ? coalesced
      : [...coalesced, own];
  return {
    ...own,
    pointerId: raw.pointerId,
    pointerType: kind,
    button: raw.button,
    buttons: raw.buttons,
    shiftKey: raw.shiftKey,
    altKey: raw.altKey,
    modKey: raw.ctrlKey || raw.metaKey,
    samples,
  };
}
