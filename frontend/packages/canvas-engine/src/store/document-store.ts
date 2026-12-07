import type { CanvasDocument } from '../model/types';
import { PageKeys } from './page-keys';
import {
  applyPatches,
  emptyChangeSet,
  isEmptyChangeSet,
  mergeChangeSets,
  type ApplyResult,
  type ChangeSet,
  type Patch,
} from './patches';

export type StoreListener = (doc: CanvasDocument, changes: ChangeSet) => void;

/**
 * Framework-agnostic document store. It lives outside React (CLAUDE.md state placement);
 * the React binding (A2-T2) subscribes through `select`.
 *
 * Notifications can be batched: between `beginBatch()` and `endBatch()` patches apply
 * immediately (reads see them) but listeners fire once at the end with the merged change
 * set. Transactions use this, so a 500-element paste is one render.
 */
export class DocumentStore {
  private doc: CanvasDocument;
  private readonly listeners = new Set<StoreListener>();
  private batchDepth = 0;
  private pending: ChangeSet = emptyChangeSet();
  /** Built on first use, then advanced on every commit (`pageKeys`). */
  private keys: PageKeys | null = null;

  constructor(initial: CanvasDocument) {
    this.doc = initial;
  }

  getState(): CanvasDocument {
    return this.doc;
  }

  /** Apply patches and return their inverse. Low-level: commands and history call this. */
  apply(patches: readonly Patch[]): Patch[] {
    return this.commit(applyPatches(this.doc, patches), this.doc);
  }

  /**
   * Install a result already computed with `applyPatches(base, …)`, so a caller that had to
   * apply the patches to validate them does not apply them twice. `base` must be the current
   * document; a stale result is rejected.
   */
  commit(result: ApplyResult, base: CanvasDocument): Patch[] {
    if (base !== this.doc)
      throw new Error('DocumentStore.commit: result is based on a stale document');
    if (isEmptyChangeSet(result.changes)) return [];
    this.doc = result.doc;
    if (this.keys?.source === base.elements)
      this.keys.advance(result.doc.elements, result.changes.elements);
    else this.keys = null;
    mergeChangeSets(this.pending, result.changes);
    if (this.batchDepth === 0) this.flush();
    return result.inverse;
  }

  /** Replace the whole document (load, migration, conflict resolution). Not undoable. */
  replace(doc: CanvasDocument): void {
    const changes: ChangeSet = {
      elements: new Set([...Object.keys(this.doc.elements), ...Object.keys(doc.elements)]),
      pages: new Set([...Object.keys(this.doc.pages), ...Object.keys(doc.pages)]),
      pageOrder: true,
    };
    this.doc = doc;
    this.keys = null;
    mergeChangeSets(this.pending, changes);
    if (this.batchDepth === 0) this.flush();
  }

  /**
   * Per-page `index` bookkeeping for the current document (count, key owners, top key). Built on
   * first use (O(n)), then kept in step with every commit at O(changed elements). Read-only for
   * callers.
   */
  pageKeys(): PageKeys {
    if (this.keys?.source !== this.doc.elements) this.keys = PageKeys.build(this.doc.elements);
    return this.keys;
  }

  beginBatch(): void {
    this.batchDepth++;
  }

  endBatch(): void {
    if (this.batchDepth === 0) throw new Error('endBatch() without beginBatch()');
    this.batchDepth--;
    if (this.batchDepth === 0) this.flush();
  }

  subscribe(listener: StoreListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Subscribe to a derived value. The listener fires only when `equals(prev, next)` is false.
   * Because patches preserve identity of untouched slots, reference equality is the default.
   */
  select<T>(
    selector: (doc: CanvasDocument) => T,
    listener: (value: T, prev: T) => void,
    equals: (a: T, b: T) => boolean = Object.is,
  ): () => void {
    let current = selector(this.doc);
    return this.subscribe((doc) => {
      const next = selector(doc);
      if (!equals(current, next)) {
        const prev = current;
        current = next;
        listener(next, prev);
      }
    });
  }

  private flush(): void {
    if (isEmptyChangeSet(this.pending)) return;
    const changes = this.pending;
    this.pending = emptyChangeSet();
    for (const l of [...this.listeners]) l(this.doc, changes);
  }
}
