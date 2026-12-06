import { degToRad, signedAngleDelta } from '../transitional/engine-geometry';
import { snapAngle } from '../geometry/angles';
import { add, angleOf, rotateAbout, sub, type Vec2 } from '../transitional/vec2';
import { COUNT_SLACK } from '../shared/tolerances';

/**
 * Pointer and keyboard manipulation of on-canvas instruments (ruler, protractor,
 * set square). Pure functions over a rigid pose; the A4-T2 overlay will call
 * them from pointer and key events once the plugin API (A2-T3) is approved.
 *
 * Every gesture is computed from the pose at gesture start plus the pointer
 * positions at start and now — never by accumulating per-event deltas — so
 * results do not drift on long drags.
 */
export interface InstrumentPose {
  /** World position of the instrument's anchor (e.g. a ruler's 0 mark, a protractor's centre). */
  readonly position: Vec2;
  /** World rotation, radians, clockwise on screen (schema convention). */
  readonly rotation: number;
}

/** One-finger / mouse drag on the instrument body. */
export function dragPose(
  start: InstrumentPose,
  pointerStart: Vec2,
  pointerNow: Vec2,
): InstrumentPose {
  return { ...start, position: add(start.position, sub(pointerNow, pointerStart)) };
}

export interface RotateOptions {
  /** Snap the rotation to multiples of this many radians (e.g. 15°) ... */
  readonly snapStep?: number;
  /** ... when within this many radians of a multiple. Omit to always snap. */
  readonly snapThreshold?: number;
}

/** Drag a rotation handle: rotate the pose about `pivot` following the pointer's angle around it. */
export function rotatePose(
  start: InstrumentPose,
  pivot: Vec2,
  pointerStart: Vec2,
  pointerNow: Vec2,
  options: RotateOptions = {},
): InstrumentPose {
  const a0 = sub(pointerStart, pivot);
  const a1 = sub(pointerNow, pivot);
  if ((a0.x === 0 && a0.y === 0) || (a1.x === 0 && a1.y === 0)) return start;
  let rotation = start.rotation + signedAngleDelta(angleOf(a0), angleOf(a1));
  if (options.snapStep !== undefined)
    rotation = snapAngle(rotation, options.snapStep, options.snapThreshold);
  const applied = rotation - start.rotation;
  return { position: rotateAbout(start.position, pivot, applied), rotation };
}

/**
 * Two-finger touch gesture: rigid move + rotate (no scaling — instruments keep
 * their true size). The midpoint of the fingers carries the instrument and the
 * line between them sets the rotation.
 */
export function twoPointerPose(
  start: InstrumentPose,
  startA: Vec2,
  startB: Vec2,
  nowA: Vec2,
  nowB: Vec2,
  options: RotateOptions = {},
): InstrumentPose {
  const midStart = { x: (startA.x + startB.x) / 2, y: (startA.y + startB.y) / 2 };
  const midNow = { x: (nowA.x + nowB.x) / 2, y: (nowA.y + nowB.y) / 2 };
  const s = sub(startB, startA);
  const n = sub(nowB, nowA);
  let delta =
    s.x === 0 && s.y === 0
      ? 0
      : n.x === 0 && n.y === 0
        ? 0
        : signedAngleDelta(angleOf(s), angleOf(n));
  let rotation = start.rotation + delta;
  if (options.snapStep !== undefined) {
    rotation = snapAngle(rotation, options.snapStep, options.snapThreshold);
    delta = rotation - start.rotation;
  }
  const rotated = rotateAbout(start.position, midStart, delta);
  return { position: add(rotated, sub(midNow, midStart)), rotation };
}

export interface NudgeOptions {
  /** World units per arrow press. Default 1. */
  readonly step?: number;
  /** World units per Shift+arrow press. Default 10. */
  readonly largeStep?: number;
  /** Radians per [ or ] press. Default 1°. */
  readonly rotateStep?: number;
  /** Radians per Shift+[ or Shift+] press. Default 15°. */
  readonly largeRotateStep?: number;
}

/**
 * Keyboard control for a focused instrument:
 * Arrow keys move (Shift = larger step); `[` / `]` rotate counter-clockwise /
 * clockwise on screen (Shift = 15°, snapping to multiples of 15°).
 * Returns null for keys it does not handle.
 */
export function nudgePose(
  pose: InstrumentPose,
  key: { readonly key: string; readonly shiftKey?: boolean },
  options: NudgeOptions = {},
): InstrumentPose | null {
  const shift = Boolean(key.shiftKey);
  const step = shift ? (options.largeStep ?? 10) : (options.step ?? 1);
  const p = pose.position;
  switch (key.key) {
    case 'ArrowLeft':
      return { ...pose, position: { x: p.x - step, y: p.y } };
    case 'ArrowRight':
      return { ...pose, position: { x: p.x + step, y: p.y } };
    case 'ArrowUp':
      return { ...pose, position: { x: p.x, y: p.y - step } };
    case 'ArrowDown':
      return { ...pose, position: { x: p.x, y: p.y + step } };
    case '[':
    case '{':
    case ']':
    case '}': {
      const direction = key.key === '[' || key.key === '{' ? -1 : 1;
      if (shift || key.key === '{' || key.key === '}') {
        const big = options.largeRotateStep ?? degToRad(15);
        // Move to the next multiple of the large step in the chosen direction.
        const k = pose.rotation / big;
        const nextK =
          direction > 0 ? Math.floor(k + COUNT_SLACK) + 1 : Math.ceil(k - COUNT_SLACK) - 1;
        return { ...pose, rotation: nextK * big };
      }
      return { ...pose, rotation: pose.rotation + direction * (options.rotateStep ?? degToRad(1)) };
    }
    default:
      return null;
  }
}
