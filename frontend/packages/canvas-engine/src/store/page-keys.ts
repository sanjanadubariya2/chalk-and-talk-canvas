import type { Element, ElementId, PageId } from '../model/types';

interface PageEntry {
  /** Paint-order key (`index`) → the element holding it. */
  readonly owners: Map<string, ElementId>;
  /** Keys held by more than one element (only an invalid document has any). */
  readonly shared: Map<string, Set<ElementId>>;
  count: number;
  /** Highest key on the page; `undefined` until it is recomputed after the top one left. */
  top: string | null | undefined;
}

/**
 * Per-page bookkeeping of the elements' `index` keys: how many elements a page holds, which
 * element holds a key, and the top key. `DocumentStore` keeps one in step with every commit, so
 * the per-command invariant checks (`checkInvariants`) and "on top" index generation cost
 * O(changed elements) instead of a scan of the whole document (engine-architecture §14).
 *
 * `source` is the element map the bookkeeping describes; a caller must check it against the
 * document it is about to reason about.
 */
export class PageKeys {
  private readonly pages = new Map<PageId, PageEntry>();

  private constructor(public source: Readonly<Record<ElementId, Element>>) {}

  /** O(n): builds the bookkeeping for `elements`. */
  static build(elements: Readonly<Record<ElementId, Element>>): PageKeys {
    const keys = new PageKeys(elements);
    for (const el of Object.values(elements)) keys.add(el);
    return keys;
  }

  /** Number of elements on `pageId`. */
  count(pageId: PageId): number {
    return this.pages.get(pageId)?.count ?? 0;
  }

  /** Every element on `pageId` holding `key` (more than one only in an invalid document). */
  owners(pageId: PageId, key: string): readonly ElementId[] {
    const page = this.pages.get(pageId);
    if (!page) return [];
    const shared = page.shared.get(key);
    if (shared) return [...shared];
    const owner = page.owners.get(key);
    return owner === undefined ? [] : [owner];
  }

  /** Highest `index` key on `pageId`, or `null` for an empty page. */
  top(pageId: PageId): string | null {
    const page = this.pages.get(pageId);
    if (!page) return null;
    if (page.top === undefined) {
      let top: string | null = null;
      for (const key of page.owners.keys()) if (top === null || key > top) top = key;
      page.top = top;
    }
    return page.top;
  }

  /**
   * Moves the bookkeeping from `source` to `next`, which differs from it only in `changed`.
   * O(changed).
   */
  advance(next: Readonly<Record<ElementId, Element>>, changed: Iterable<ElementId>): void {
    const prev = this.source;
    for (const id of changed) {
      const before = prev[id];
      const after = next[id];
      if (before === after) continue;
      if (before) this.remove(before);
      if (after) this.add(after);
    }
    this.source = next;
  }

  private add(el: Element): void {
    let page = this.pages.get(el.pageId);
    if (!page) {
      page = { owners: new Map(), shared: new Map(), count: 0, top: null };
      this.pages.set(el.pageId, page);
    }
    page.count++;
    const owner = page.owners.get(el.index);
    if (owner === undefined) page.owners.set(el.index, el.id);
    else {
      const shared = page.shared.get(el.index) ?? new Set([owner]);
      shared.add(el.id);
      page.shared.set(el.index, shared);
    }
    if (page.top !== undefined && (page.top === null || el.index > page.top)) page.top = el.index;
  }

  private remove(el: Element): void {
    const page = this.pages.get(el.pageId);
    if (!page) return;
    page.count--;
    const shared = page.shared.get(el.index);
    if (shared) {
      shared.delete(el.id);
      const [rest] = shared;
      if (shared.size === 1 && rest !== undefined) {
        page.shared.delete(el.index);
        page.owners.set(el.index, rest);
      } else if (page.owners.get(el.index) === el.id && rest !== undefined) {
        page.owners.set(el.index, rest);
      }
      return;
    }
    if (page.owners.get(el.index) !== el.id) return;
    page.owners.delete(el.index);
    if (page.top === el.index) page.top = undefined;
  }
}
