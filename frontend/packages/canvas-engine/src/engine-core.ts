import { EngineCommands } from './commands/commands';
import type { HistoryOptions } from './history/history';
import { pickTopmost, marqueeHitsElement, type MarqueeMode } from './geometry/hit-test';
import type { GeometryContext } from './geometry/element-geometry';
import type { Box, Vec2 } from './math/geometry';
import type { IdGenerator } from './model/ids';
import type { CanvasDocument, Element, ElementId, PageId } from './model/types';
import { formatIssues, validateDocument } from './model/validate';
import { SelectionState } from './selection/selection';
import { SpatialIndex } from './spatial/spatial-index';
import { DocumentStore } from './store/document-store';

/**
 * Renderer-independent engine core: store + commands + history + spatial index + selection.
 * The renderer (ADR-004, pending) and the React binding sit on top of this and only read
 * from it, or call `commands`.
 */
export class EngineCore {
  readonly store: DocumentStore;
  readonly commands: EngineCommands;
  readonly index: SpatialIndex;
  readonly selection = new SelectionState();
  private readonly unsubscribe: () => void;

  constructor(
    doc: CanvasDocument,
    readonly geometry: GeometryContext,
    readonly newId: IdGenerator,
    options: { history?: HistoryOptions } = {},
  ) {
    const result = validateDocument(doc);
    if (!result.ok) throw new Error(`Invalid canvas document:\n${formatIssues(result.issues)}`);
    this.store = new DocumentStore(doc);
    this.commands = new EngineCommands(this.store, newId, options.history);
    this.index = new SpatialIndex(geometry);
    this.index.rebuild(doc.elements);
    this.unsubscribe = this.store.subscribe((d, changes) => {
      this.index.apply(changes.elements, d.elements);
      // Keep selection pointing at live elements (undo can remove them).
      const sel = this.selection.get();
      if ([...sel].some((id) => changes.elements.has(id) && !d.elements[id])) {
        this.selection.set([...sel].filter((id) => d.elements[id]));
      }
    });
  }

  get doc(): CanvasDocument {
    return this.store.getState();
  }

  /** Top-most unlocked element at world point `p` on `pageId`. */
  elementAt(
    pageId: PageId,
    p: Vec2,
    tolerance: number,
    filter?: (el: Element) => boolean,
  ): Element | null {
    const doc = this.doc;
    // Broad phase radius: tolerance only. Indexed bounds already include ink width.
    const candidates = this.index
      .searchPoint(pageId, p, tolerance)
      .map((id) => doc.elements[id])
      .filter((e): e is Element => e !== undefined);
    return pickTopmost(candidates, p, tolerance, this.geometry, filter ? { filter } : {});
  }

  /** Unlocked elements selected by a marquee on `pageId`. */
  elementsInBox(pageId: PageId, box: Box, mode: MarqueeMode = 'contain'): Element[] {
    const doc = this.doc;
    return this.index
      .searchBox(pageId, box)
      .map((id) => doc.elements[id])
      .filter((e): e is Element => e !== undefined && !e.locked)
      .filter((e) => marqueeHitsElement(e, box, mode, this.geometry));
  }

  /** Ids on `pageId` whose bounds intersect `box`, for viewport culling. */
  visibleIds(pageId: PageId, box: Box): ElementId[] {
    return this.index.searchBox(pageId, box);
  }

  dispose(): void {
    this.unsubscribe();
  }
}
