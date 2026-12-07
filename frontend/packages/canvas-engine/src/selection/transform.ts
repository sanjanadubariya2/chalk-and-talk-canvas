import {
  boxCenter,
  clamp,
  normalizeAngle,
  rotateAbout,
  rotatedBoxBounds,
  unionBoxes,
  type Box,
  type Vec2,
} from '../math/geometry';
import { LIMITS, type Element } from '../model/types';
import type { ElementUpdate } from '../commands/commands';
import { localBox, type GeometryContext } from '../geometry/element-geometry';
import { must } from '../util/must';

/**
 * Selection frame: the box the transform handles are drawn on.
 *  - One non-group element: its own local box and rotation. Handles rotate with it.
 *  - Several elements or a group: the axis-aligned union of the members' rotated local boxes,
 *    with rotation 0.
 * Frames exclude visual padding (ink width), so handles hug the geometry.
 */
export interface SelectionFrame {
  box: Box;
  rotation: number;
  /**
   * Which resize handles apply (custom element `resize`, plugin-api.md §4): `'free'` (default,
   * also when absent), `'keep-aspect'` (all handles, proportional), `'width-only'` (e and w
   * only) or `'none'` (rotate only).
   */
  resize?: ResizeMode;
}

export type ResizeMode = 'free' | 'keep-aspect' | 'width-only' | 'none';

/**
 * The resize mode of a selection. A single custom element uses its definition's `resize`; in a
 * multi-selection, an element that cannot be resized freely in both directions (`width-only`,
 * `none`) disables resizing, and `keep-aspect` makes the whole frame proportional.
 */
export function resizeModeOf(leaves: readonly Element[], ctx: GeometryContext): ResizeMode {
  const modes = leaves.map((el) =>
    el.type === 'custom' ? (ctx.customElement?.(el)?.model.resize ?? 'free') : 'free',
  );
  if (modes.length === 1) return must(modes[0]);
  if (modes.some((m) => m === 'none' || m === 'width-only')) return 'none';
  return modes.includes('keep-aspect') ? 'keep-aspect' : 'free';
}

/** The resize handles shown and hit-tested for a frame. */
export function resizeHandlesFor(frame: SelectionFrame): readonly ResizeHandle[] {
  switch (frame.resize) {
    case 'none':
      return [];
    case 'width-only':
      return ['e', 'w'];
    default:
      return RESIZE_HANDLES;
  }
}

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export type Handle = ResizeHandle | 'rotate';

export const RESIZE_HANDLES: readonly ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

/** Smallest frame size a resize can produce, in world units. Flipping is not supported in v1. */
export const MIN_FRAME_SIZE = 1;

export function selectionFrame(
  leaves: readonly Element[],
  ctx: GeometryContext,
): SelectionFrame | null {
  if (leaves.length === 0) return null;
  const resize = resizeModeOf(leaves, ctx);
  const mode = resize === 'free' ? {} : { resize };
  if (leaves.length === 1 && must(leaves[0]).groupId === undefined) {
    const el = must(leaves[0]);
    const b = localBox(el, ctx);
    return b ? { box: b, rotation: el.rotation, ...mode } : null;
  }
  const boxes = leaves
    .map((el) => {
      const b = localBox(el, ctx);
      return b ? rotatedBoxBounds(b, el.rotation) : null;
    })
    .filter((b): b is Box => b !== null);
  const box = unionBoxes(boxes);
  return box ? { box, rotation: 0, ...mode } : null;
}

/** Unit position of each handle in the frame box (0..1). */
const HANDLE_UNIT: Record<ResizeHandle, Vec2> = {
  nw: { x: 0, y: 0 },
  n: { x: 0.5, y: 0 },
  ne: { x: 1, y: 0 },
  e: { x: 1, y: 0.5 },
  se: { x: 1, y: 1 },
  s: { x: 0.5, y: 1 },
  sw: { x: 0, y: 1 },
  w: { x: 0, y: 0.5 },
};

/** World positions of handles. `rotateOffset` is the world distance of the rotate handle above the top edge. */
export function handlePositions(frame: SelectionFrame, rotateOffset: number): Record<Handle, Vec2> {
  const c = boxCenter(frame.box);
  const out = {} as Record<Handle, Vec2>;
  for (const h of RESIZE_HANDLES) {
    const u = HANDLE_UNIT[h];
    out[h] = rotateAbout(
      { x: frame.box.x + u.x * frame.box.width, y: frame.box.y + u.y * frame.box.height },
      c,
      frame.rotation,
    );
  }
  out.rotate = rotateAbout({ x: c.x, y: frame.box.y - rotateOffset }, c, frame.rotation);
  return out;
}

/**
 * Which handle (if any) is under `p`. Each handle's target is a square of side `2 * halfSize`
 * (world units) aligned with the frame; at `halfSize = 22 / zoom` that is the 44 × 44 CSS px touch
 * target of ADR-025. Where targets overlap, the nearest handle wins (rotate on a tie). Inside the
 * frame a target reaches inward at most a quarter of the frame's side, so the middle of a small
 * selection stays a move target.
 */
export function hitTestHandles(
  frame: SelectionFrame,
  p: Vec2,
  halfSize: number,
  rotateOffset: number,
): Handle | null {
  const { x, y, width, height } = frame.box;
  const c = boxCenter(frame.box);
  const q = rotateAbout(p, c, -frame.rotation);
  const inside = q.x > x && q.x < x + width && q.y > y && q.y < y + height;
  const reachX = inside ? Math.min(halfSize, width / 4) : halfSize;
  const reachY = inside ? Math.min(halfSize, height / 4) : halfSize;

  const candidates: [Handle, Vec2][] = [
    ['rotate', { x: c.x, y: y - rotateOffset }],
    ...resizeHandlesFor(frame).map((h): [Handle, Vec2] => {
      const u = HANDLE_UNIT[h];
      return [h, { x: x + u.x * width, y: y + u.y * height }];
    }),
  ];
  let best: Handle | null = null;
  let bestDistance = Infinity;
  for (const [h, pos] of candidates) {
    const dx = Math.abs(q.x - pos.x);
    const dy = Math.abs(q.y - pos.y);
    if (dx > reachX || dy > reachY) continue;
    const d = Math.hypot(dx, dy);
    if (d < bestDistance) {
      best = h;
      bestDistance = d;
    }
  }
  return best;
}

export interface ResizeOptions {
  /** Keep the frame's aspect ratio (Shift, or forced for mixed rotations). */
  keepAspect?: boolean;
  /** Resize symmetrically about the centre (Alt). */
  fromCenter?: boolean;
}

/**
 * New frame box (in the frame's own unrotated space) when `handle` is dragged to world point
 * `pointer`. The opposite edge or corner stays fixed unless `fromCenter`.
 */
export function resizeFrame(
  frame: SelectionFrame,
  handle: ResizeHandle,
  pointer: Vec2,
  options: ResizeOptions = {},
): SelectionFrame {
  const { box, rotation } = frame;
  const c = boxCenter(box);
  const p = rotateAbout(pointer, c, -rotation); // into the frame's local space
  const u = HANDLE_UNIT[handle];
  const movesX = u.x !== 0.5;
  const movesY = u.y !== 0.5;

  let left = box.x;
  let right = box.x + box.width;
  let top = box.y;
  let bottom = box.y + box.height;

  if (options.fromCenter) {
    if (movesX) {
      const half = Math.max(MIN_FRAME_SIZE / 2, Math.abs(p.x - c.x));
      left = c.x - half;
      right = c.x + half;
    }
    if (movesY) {
      const half = Math.max(MIN_FRAME_SIZE / 2, Math.abs(p.y - c.y));
      top = c.y - half;
      bottom = c.y + half;
    }
  } else {
    if (u.x === 0) left = Math.min(p.x, right - MIN_FRAME_SIZE);
    if (u.x === 1) right = Math.max(p.x, left + MIN_FRAME_SIZE);
    if (u.y === 0) top = Math.min(p.y, bottom - MIN_FRAME_SIZE);
    if (u.y === 1) bottom = Math.max(p.y, top + MIN_FRAME_SIZE);
  }

  let w = right - left;
  let h = bottom - top;
  if (options.keepAspect && box.width > 0 && box.height > 0) {
    const sx = w / box.width;
    const sy = h / box.height;
    // Edge handles drive the scale on their axis; corners use the larger change.
    const s = !movesY ? sx : !movesX ? sy : Math.max(sx, sy);
    w = Math.max(MIN_FRAME_SIZE, box.width * s);
    h = Math.max(MIN_FRAME_SIZE, box.height * s);
    if (options.fromCenter) {
      left = c.x - w / 2;
      top = c.y - h / 2;
    } else {
      // Anchor at the fixed side; centre the axis the handle does not move.
      left = u.x === 0 ? right - w : u.x === 1 ? left : c.x - w / 2;
      top = u.y === 0 ? bottom - h : u.y === 1 ? top : c.y - h / 2;
    }
  }

  // The new local box is expressed in the OLD frame's local space. Re-centre it in world space
  // so that the fixed anchor stays put after rotation.
  const newLocalCenter = { x: left + w / 2, y: top + h / 2 };
  const newWorldCenter = rotateAbout(newLocalCenter, c, rotation);
  return {
    box: { x: newWorldCenter.x - w / 2, y: newWorldCenter.y - h / 2, width: w, height: h },
    rotation,
  };
}

/** Whether every leaf can follow a non-uniform scale of this frame without skewing. */
export function supportsFreeAspect(frame: SelectionFrame, leaves: readonly Element[]): boolean {
  return leaves.every((el) => isRightAngle(el.rotation - frame.rotation));
}

function isRightAngle(a: number): boolean {
  const q = Math.abs(normalizeAngle(a)) / (Math.PI / 2);
  return Math.abs(q - Math.round(q)) < 1e-6;
}

/**
 * Updates that map each leaf from `from` to `to` (two frames with the same rotation).
 * Positions scale in the frame's local space. Sizes scale on the leaf's own axes; for a leaf
 * rotated by an odd multiple of 90° relative to the frame, x and y swap. Callers must pass
 * frames with uniform scale when `supportsFreeAspect` is false.
 *
 * Text: corner and vertical handles scale `fontSize` (and a fixed width); with `textWidthOnly`
 * (e/w handles on a single text element) only the wrap width changes.
 */
export function scaleLeaves(
  leaves: readonly Element[],
  from: SelectionFrame,
  to: SelectionFrame,
  ctx: GeometryContext,
  options: { textWidthOnly?: boolean } = {},
): ElementUpdate[] {
  const sx = from.box.width > 0 ? to.box.width / from.box.width : 1;
  const sy = from.box.height > 0 ? to.box.height / from.box.height : 1;
  const fromC = boxCenter(from.box);
  const toC = boxCenter(to.box);
  const updates: ElementUpdate[] = [];

  for (const el of leaves) {
    if (el.type === 'group') continue;
    const lb = localBox(el, ctx);
    if (!lb) continue;
    // Leaf centre → frame-local → scaled → back to world.
    const centre = boxCenter(lb);
    const local = rotateAbout(centre, fromC, -from.rotation);
    const scaledLocal = {
      x: toC.x + (local.x - fromC.x) * sx,
      y: toC.y + (local.y - fromC.y) * sy,
    };
    const newCentre = rotateAbout(scaledLocal, toC, to.rotation);

    const rel = normalizeAngle(el.rotation - from.rotation);
    const swap = Math.abs(Math.abs(rel) - Math.PI / 2) < 1e-6;
    const ex = swap ? sy : sx;
    const ey = swap ? sx : sy;
    const uniform = Math.sqrt(Math.abs(ex * ey));

    switch (el.type) {
      case 'shape':
      case 'image':
      case 'custom': {
        const w = Math.max(MIN_FRAME_SIZE, el.width * ex);
        const h = Math.max(MIN_FRAME_SIZE, el.height * ey);
        updates.push({
          id: el.id,
          changes: { x: newCentre.x - w / 2, y: newCentre.y - h / 2, width: w, height: h },
        });
        break;
      }
      case 'text': {
        if (options.textWidthOnly) {
          const w = Math.max(MIN_FRAME_SIZE, lb.width * ex);
          // x/y shift so the text's centre follows the frame; height is re-measured by layout.
          updates.push({
            id: el.id,
            changes: { x: newCentre.x - w / 2, y: el.y + (newCentre.y - centre.y), width: w },
          });
        } else {
          const fontSize = clamp(el.fontSize * ey, LIMITS.minFontSize, LIMITS.maxFontSize);
          const k = fontSize / el.fontSize;
          const w = lb.width * k;
          const h = lb.height * k;
          updates.push({
            id: el.id,
            changes: {
              x: newCentre.x - w / 2,
              y: newCentre.y - h / 2,
              fontSize,
              ...(el.width !== null ? { width: el.width * k } : {}),
            },
          });
        }
        break;
      }
      case 'stroke':
      case 'line': {
        const stride = el.type === 'stroke' ? 3 : 2;
        const minX = lb.x - el.x;
        const minY = lb.y - el.y;
        const points = el.points.map((v, i) => {
          const axis = i % stride;
          if (axis === 0) return (v - minX) * ex;
          if (axis === 1) return (v - minY) * ey;
          return v; // pressure
        });
        const w = lb.width * ex;
        const h = lb.height * ey;
        const base = { x: newCentre.x - w / 2, y: newCentre.y - h / 2, points };
        if (el.type === 'stroke') {
          const size = clamp(el.size * uniform, LIMITS.minStrokeSize, LIMITS.maxStrokeSize);
          updates.push({ id: el.id, changes: { ...base, size } });
        } else {
          updates.push({ id: el.id, changes: base });
        }
        break;
      }
    }
  }
  return updates;
}

/** Translate leaves by a world delta. */
export function moveLeaves(leaves: readonly Element[], delta: Vec2): ElementUpdate[] {
  return leaves
    .filter((el) => el.type !== 'group')
    .map((el) => ({ id: el.id, changes: { x: el.x + delta.x, y: el.y + delta.y } }));
}

/** Rotate leaves by `delta` radians about `pivot` (normally the frame centre). */
export function rotateLeaves(
  leaves: readonly Element[],
  pivot: Vec2,
  delta: number,
  ctx: GeometryContext,
): ElementUpdate[] {
  const updates: ElementUpdate[] = [];
  for (const el of leaves) {
    if (el.type === 'group') continue;
    const lb = localBox(el, ctx);
    if (!lb) continue;
    const c = boxCenter(lb);
    const nc = rotateAbout(c, pivot, delta);
    updates.push({
      id: el.id,
      changes: {
        x: el.x + (nc.x - c.x),
        y: el.y + (nc.y - c.y),
        rotation: normalizeAngle(el.rotation + delta),
      },
    });
  }
  return updates;
}

/** Angle of `p` around `pivot`, measured so that "straight up" is 0 (the rotate handle). */
export function angleFromPivot(pivot: Vec2, p: Vec2): number {
  return Math.atan2(p.y - pivot.y, p.x - pivot.x) + Math.PI / 2;
}

export function snapAngle(a: number, step = Math.PI / 12): number {
  return Math.round(a / step) * step;
}
