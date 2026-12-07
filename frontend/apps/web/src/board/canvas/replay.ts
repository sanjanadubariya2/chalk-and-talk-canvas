import {
  pageElementsInOrder,
  type CanvasDocument,
  type ElementId,
  type PageId,
} from '@cat/canvas-engine';

/** What replay needs from the canvas: the view-only display filter (CR-A1-10). */
export interface ReplayView {
  setDisplayFilter(ids: Iterable<ElementId> | null): void;
}

/** A replay in progress (A1-T14). Only the view changes; nothing is saved. */
export interface ReplaySession {
  /** How many items the page has, in the order they were made. */
  readonly total: number;
  /** Shows the first `count` items (clamped to 0…total). */
  show(count: number): void;
  /** Draws everything again. Safe to call more than once. */
  end(): void;
}

const UUID_V7 = /^([0-9a-f]{8})-([0-9a-f]{4})-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** The creation time in a UUID v7 (its first 48 bits, in ms), or null for any other id. */
export function uuidV7Time(id: string): number | null {
  const m = UUID_V7.exec(id);
  return m?.[1] && m[2] ? Number.parseInt(m[1] + m[2], 16) : null;
}

/**
 * The page's items in the order they were made. The engine gives every new element a UUID v7,
 * whose first 48 bits are its creation time, so that time orders them. Items made in the same
 * millisecond, and ids that aren't v7 (which come last), keep their paint order. Groups draw
 * nothing themselves (their members do), so they are not steps.
 */
export function replayOrder(doc: CanvasDocument, pageId: PageId): ElementId[] {
  const steps = pageElementsInOrder(doc.elements, pageId)
    .filter((el) => el.type !== 'group')
    .map((el, paint) => ({ id: el.id, time: uuidV7Time(el.id) ?? Infinity, paint }));
  steps.sort((a, b) => (a.time === b.time ? a.paint - b.paint : a.time < b.time ? -1 : 1));
  return steps.map((s) => s.id);
}

/**
 * Starts replaying `order` on `view` with nothing shown. It uses only the display filter, so the
 * document, history, selection and saving are untouched; the canvas takes no edits meanwhile.
 */
export function startReplay(view: ReplayView, order: readonly ElementId[]): ReplaySession {
  let ended = false;
  view.setDisplayFilter([]);
  return {
    total: order.length,
    show(count) {
      if (ended) return;
      const n = Math.max(0, Math.min(order.length, Math.floor(count)));
      view.setDisplayFilter(order.slice(0, n));
    },
    end() {
      if (ended) return;
      ended = true;
      view.setDisplayFilter(null);
    },
  };
}
