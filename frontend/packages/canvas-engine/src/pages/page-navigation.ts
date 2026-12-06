import type { CanvasDocument, PageId } from '../model/types';
import { must } from '../util/must';

/**
 * Page navigation helpers (pure). The active page and per-page viewports are ephemeral UI
 * state. The shell keeps the active page in the URL (system-architecture §4.3) and the engine
 * binding keeps viewports in memory, keyed by page id.
 */

/** Page to show after `deleted` is removed: the next page, or the previous one if it was last. */
export function pageAfterDelete(pageOrder: readonly PageId[], deleted: PageId): PageId | null {
  const i = pageOrder.indexOf(deleted);
  if (i === -1) return pageOrder[0] ?? null;
  const rest = pageOrder.filter((p) => p !== deleted);
  return rest[Math.min(i, rest.length - 1)] ?? null;
}

/** Resolve a requested page (e.g. from the URL) to an existing one, falling back to the first. */
export function resolveActivePage(
  doc: CanvasDocument,
  requested: PageId | null | undefined,
): PageId {
  if (requested && doc.pages[requested]) return requested;
  return must(doc.pageOrder[0]);
}

export function adjacentPage(doc: CanvasDocument, current: PageId, step: -1 | 1): PageId | null {
  const i = doc.pageOrder.indexOf(current);
  if (i === -1) return null;
  return doc.pageOrder[i + step] ?? null;
}

/** Move one page to a new position, returning the new order (for `reorderPages`). */
export function movePage(pageOrder: readonly PageId[], id: PageId, toIndex: number): PageId[] {
  const order = pageOrder.filter((p) => p !== id);
  if (order.length === pageOrder.length) return [...pageOrder];
  order.splice(Math.max(0, Math.min(order.length, toIndex)), 0, id);
  return order;
}

export function pageElementCount(doc: CanvasDocument, pageId: PageId): number {
  let n = 0;
  for (const el of Object.values(doc.elements)) if (el.pageId === pageId) n++;
  return n;
}
