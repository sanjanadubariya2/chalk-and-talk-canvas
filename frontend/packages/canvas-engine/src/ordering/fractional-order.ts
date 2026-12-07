import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing';
import type { Element, ElementId, PageId } from '../model/types';
import { must } from '../util/must';

/**
 * Z-order helpers over schema `index` strings (schema §1.3). Indices are unique per page
 * (invariant §5.4). These functions compute new index values; they never mutate.
 */

/** Elements of a page in paint order (bottom first). */
export function pageElementsInOrder(
  elements: Readonly<Record<ElementId, Element>>,
  pageId: PageId,
): Element[] {
  return Object.values(elements)
    .filter((e) => e.pageId === pageId)
    .sort((a, b) => (a.index < b.index ? -1 : a.index > b.index ? 1 : 0));
}

/** `n` fresh indices above everything currently on the page. */
export function indicesOnTop(
  elements: Readonly<Record<ElementId, Element>>,
  pageId: PageId,
  n: number,
): string[] {
  // One pass for the top key: no need to sort the page (this runs at every stroke end).
  let top: string | null = null;
  for (const e of Object.values(elements)) {
    if (e.pageId === pageId && (top === null || e.index > top)) top = e.index;
  }
  return generateNKeysBetween(top, null, n);
}

export function indexBetween(below: string | null, above: string | null): string {
  return generateKeyBetween(below, above);
}

export type ReorderOp = 'bringToFront' | 'sendToBack' | 'bringForward' | 'sendBackward';

/**
 * New indices for `ids` after a reorder operation, preserving their relative order.
 * Returns a map of id → new index for the elements whose index changes. Unknown ids and
 * ids on other pages are ignored. All ids must be on `pageId`.
 */
export function reorderIndices(
  elements: Readonly<Record<ElementId, Element>>,
  pageId: PageId,
  ids: readonly ElementId[],
  op: ReorderOp,
): Map<ElementId, string> {
  const ordered = pageElementsInOrder(elements, pageId);
  const moving = new Set(ids.filter((id) => elements[id]?.pageId === pageId));
  const result = new Map<ElementId, string>();
  if (moving.size === 0) return result;
  const movingOrdered = ordered.filter((e) => moving.has(e.id));
  const rest = ordered.filter((e) => !moving.has(e.id));

  let below: string | null;
  let above: string | null;
  switch (op) {
    case 'bringToFront':
      below = rest.length > 0 ? must(rest[rest.length - 1]).index : null;
      above = null;
      break;
    case 'sendToBack':
      below = null;
      above = rest.length > 0 ? must(rest[0]).index : null;
      break;
    case 'bringForward': {
      // Jump above the first non-moving element that sits above the top-most moving element.
      const topMoving = must(movingOrdered[movingOrdered.length - 1]).index;
      const nextIdx = rest.findIndex((e) => e.index > topMoving);
      if (nextIdx === -1) return result; // already on top
      below = must(rest[nextIdx]).index;
      above = rest[nextIdx + 1]?.index ?? null;
      break;
    }
    case 'sendBackward': {
      const bottomMoving = must(movingOrdered[0]).index;
      let prevIdx = -1;
      for (let i = rest.length - 1; i >= 0; i--) {
        if (must(rest[i]).index < bottomMoving) {
          prevIdx = i;
          break;
        }
      }
      if (prevIdx === -1) return result; // already at bottom
      above = must(rest[prevIdx]).index;
      below = rest[prevIdx - 1]?.index ?? null;
      break;
    }
  }
  const keys = generateNKeysBetween(below, above, movingOrdered.length);
  movingOrdered.forEach((e, i) => {
    if (e.index !== keys[i]) result.set(e.id, must(keys[i]));
  });
  return result;
}
