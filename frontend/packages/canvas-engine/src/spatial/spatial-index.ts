import RBush from 'rbush';
import type { Box, Vec2 } from '../math/geometry';
import type { Element, ElementId, PageId } from '../model/types';
import { worldBounds, type GeometryContext } from '../geometry/element-geometry';

interface Entry {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  id: ElementId;
  pageId: PageId;
}

/**
 * R-tree over element world bounds, one tree per page. Used for viewport culling and as the
 * broad phase of hit-testing (precise tests live in hit-test.ts).
 *
 * Groups are not indexed (they have no geometry); their members are.
 * Keep it in sync by calling `apply(changedIds, elements)` with each store change set.
 */
export class SpatialIndex {
  private readonly trees = new Map<PageId, RBush<Entry>>();
  private readonly entries = new Map<ElementId, Entry>();

  constructor(private readonly ctx: GeometryContext) {}

  /** Rebuild from scratch (document load). Uses bulk loading. */
  rebuild(elements: Readonly<Record<ElementId, Element>>): void {
    this.trees.clear();
    this.entries.clear();
    const byPage = new Map<PageId, Entry[]>();
    for (const el of Object.values(elements)) {
      const entry = this.toEntry(el);
      if (!entry) continue;
      this.entries.set(el.id, entry);
      let list = byPage.get(el.pageId);
      if (!list) byPage.set(el.pageId, (list = []));
      list.push(entry);
    }
    for (const [pageId, list] of byPage) this.tree(pageId).load(list);
  }

  /** Incremental update for the given ids against the current element map. */
  apply(changedIds: Iterable<ElementId>, elements: Readonly<Record<ElementId, Element>>): void {
    for (const id of changedIds) {
      const prev = this.entries.get(id);
      if (prev) {
        this.trees.get(prev.pageId)?.remove(prev);
        this.entries.delete(id);
      }
      const el = elements[id];
      if (!el) continue;
      const entry = this.toEntry(el);
      if (!entry) continue;
      this.entries.set(id, entry);
      this.tree(el.pageId).insert(entry);
    }
  }

  /** Ids whose bounds intersect `box` on `pageId`. */
  searchBox(pageId: PageId, box: Box): ElementId[] {
    const tree = this.trees.get(pageId);
    if (!tree) return [];
    return tree
      .search({ minX: box.x, minY: box.y, maxX: box.x + box.width, maxY: box.y + box.height })
      .map((e) => e.id);
  }

  /** Ids whose bounds lie within `radius` of `p` (broad phase for point hit-tests). */
  searchPoint(pageId: PageId, p: Vec2, radius: number): ElementId[] {
    return this.searchBox(pageId, {
      x: p.x - radius,
      y: p.y - radius,
      width: 2 * radius,
      height: 2 * radius,
    });
  }

  boundsOf(id: ElementId): Box | null {
    const e = this.entries.get(id);
    return e ? { x: e.minX, y: e.minY, width: e.maxX - e.minX, height: e.maxY - e.minY } : null;
  }

  size(pageId?: PageId): number {
    if (pageId === undefined) return this.entries.size;
    return this.trees.get(pageId)?.all().length ?? 0;
  }

  private tree(pageId: PageId): RBush<Entry> {
    let t = this.trees.get(pageId);
    if (!t) this.trees.set(pageId, (t = new RBush<Entry>()));
    return t;
  }

  private toEntry(el: Element): Entry | null {
    if (el.type === 'group') return null;
    const b = worldBounds(el, this.ctx);
    if (!b) return null;
    return {
      minX: b.x,
      minY: b.y,
      maxX: b.x + b.width,
      maxY: b.y + b.height,
      id: el.id,
      pageId: el.pageId,
    };
  }
}
