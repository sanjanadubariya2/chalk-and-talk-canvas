import type { CanvasPointerEvent, PointerSample } from '../input/pointer';
import type { Vec2 } from '../math/geometry';
import type { SnapInfo, SnapProvider } from '../plugins/plugin-api';
import { guarded } from '../util/guarded';

/**
 * Snapping (plugin-api.md §5.1, decision D7). When a pen, line or shape gesture starts, the
 * providers are asked in registration order; the first one that returns a point locks for the
 * rest of the gesture, and every later point goes through it alone. A gesture that does not
 * start on a provider is never pulled onto one. A provider that throws or returns a non-finite
 * point counts as no answer, so a plugin bug cannot break drawing.
 */
export class SnapSession {
  private locked: SnapProvider | null = null;

  constructor(
    private readonly providers: readonly SnapProvider[],
    private readonly info: Omit<SnapInfo, 'phase'>,
  ) {}

  /** Snaps the gesture's first point and locks the first provider that answers. */
  start(p: Vec2): Vec2 {
    for (const provider of this.providers) {
      const q = ask(provider, p, { ...this.info, phase: 'start' });
      if (q) {
        this.locked = provider;
        return q;
      }
    }
    return p;
  }

  /** Later points: through the locked provider only, unchanged otherwise. */
  move(p: Vec2): Vec2 {
    if (!this.locked) return p;
    return ask(this.locked, p, { ...this.info, phase: 'move' }) ?? p;
  }

  get active(): boolean {
    return this.locked !== null;
  }

  /** The event with its world point and samples passed through `move`. */
  mapEvent(e: CanvasPointerEvent): CanvasPointerEvent {
    if (!this.locked) return e;
    const map = <T extends PointerSample>(s: T): T => ({ ...s, world: this.move(s.world) });
    return { ...map(e), samples: e.samples.map(map) };
  }
}

/** First provider answer for `p`, for plugin tools (`ToolContext.snap`); no locking. */
export function snapPoint(
  providers: readonly SnapProvider[],
  p: Vec2,
  info: SnapInfo,
): Vec2 | null {
  for (const provider of providers) {
    const q = ask(provider, p, info);
    if (q) return q;
  }
  return null;
}

function ask(provider: SnapProvider, p: Vec2, info: SnapInfo): Vec2 | null {
  const q = guarded(() => provider.snap(p, info));
  return q && Number.isFinite(q.x) && Number.isFinite(q.y) ? { x: q.x, y: q.y } : null;
}
