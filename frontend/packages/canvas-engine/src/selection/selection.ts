import type { CanvasDocument, Element, ElementId, PageId } from '../model/types';

/**
 * Selection is ephemeral editor state, never part of the document (schema §1.6).
 *
 * The selection holds top-level ids: a group id, or an ungrouped element id. Clicking a
 * grouped member selects its group. `resolveLeaves` expands groups into the members that
 * transforms actually change. Locked elements are never selectable through the pointer.
 */
export class SelectionState {
  private ids: ReadonlySet<ElementId> = new Set();
  private readonly listeners = new Set<(ids: ReadonlySet<ElementId>) => void>();

  get(): ReadonlySet<ElementId> {
    return this.ids;
  }

  has(id: ElementId): boolean {
    return this.ids.has(id);
  }

  set(ids: Iterable<ElementId>): void {
    const next = new Set(ids);
    if (next.size === this.ids.size && [...next].every((id) => this.ids.has(id))) return;
    this.ids = next;
    for (const l of [...this.listeners]) l(this.ids);
  }

  add(ids: Iterable<ElementId>): void {
    this.set([...this.ids, ...ids]);
  }

  toggle(id: ElementId): void {
    const next = new Set(this.ids);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.set(next);
  }

  clear(): void {
    this.set([]);
  }

  /** Drop ids that no longer exist or are not on `pageId` (after undo, delete or page switch). */
  prune(doc: CanvasDocument, pageId: PageId): void {
    this.set([...this.ids].filter((id) => doc.elements[id]?.pageId === pageId));
  }

  subscribe(listener: (ids: ReadonlySet<ElementId>) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

/** The id that a pointer hit on `el` selects: its group if grouped, otherwise itself. */
export function selectableIdFor(el: Element): ElementId {
  return el.groupId ?? el.id;
}

/** Expand groups to their members. Returns elements that exist, in a stable order. */
export function resolveLeaves(doc: CanvasDocument, ids: Iterable<ElementId>): Element[] {
  const out = new Map<ElementId, Element>();
  const wanted = new Set(ids);
  for (const id of wanted) {
    const el = doc.elements[id];
    if (!el) continue;
    if (el.type !== 'group') out.set(el.id, el);
  }
  const groups = new Set([...wanted].filter((id) => doc.elements[id]?.type === 'group'));
  if (groups.size > 0) {
    for (const el of Object.values(doc.elements)) {
      if (el.groupId !== undefined && groups.has(el.groupId)) out.set(el.id, el);
    }
  }
  return [...out.values()];
}
