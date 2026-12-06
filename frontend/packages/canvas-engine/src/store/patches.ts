import type { CanvasDocument, Element, ElementId, Page, PageId } from '../model/types';

/**
 * A patch sets one addressable slot of the document to a value; `undefined` removes it.
 * Because a patch carries the whole new value of its slot, the inverse is simply the
 * previous value of that slot, so undo restores exact equality by construction.
 *
 * Granularity is per element and per page. That matches the flat element map (schema §1.1),
 * keeps change sets cheap, and lines up with a future CRDT layer (ADR-008), where each
 * element is one map entry.
 */
export type Patch =
  | { kind: 'element'; id: ElementId; value: Element | undefined }
  | { kind: 'page'; id: PageId; value: Page | undefined }
  | { kind: 'pageOrder'; value: PageId[] };

/** What changed in one notification. Consumers (renderer, spatial index, autosave) diff by id. */
export interface ChangeSet {
  elements: Set<ElementId>;
  pages: Set<PageId>;
  pageOrder: boolean;
}

export function emptyChangeSet(): ChangeSet {
  return { elements: new Set(), pages: new Set(), pageOrder: false };
}

export function mergeChangeSets(into: ChangeSet, from: ChangeSet): ChangeSet {
  for (const id of from.elements) into.elements.add(id);
  for (const id of from.pages) into.pages.add(id);
  into.pageOrder ||= from.pageOrder;
  return into;
}

export function isEmptyChangeSet(c: ChangeSet): boolean {
  return c.elements.size === 0 && c.pages.size === 0 && !c.pageOrder;
}

export interface ApplyResult {
  doc: CanvasDocument;
  /** Patches that undo this application, already in the order they must be applied. */
  inverse: Patch[];
  changes: ChangeSet;
}

/**
 * Apply patches immutably with structural sharing: untouched elements and pages keep their
 * object identity, so selector subscriptions and renderers can compare by reference.
 * Values are stored as given and must be treated as immutable by everyone.
 */
export function applyPatches(doc: CanvasDocument, patches: readonly Patch[]): ApplyResult {
  let elements = doc.elements;
  let pages = doc.pages;
  let pageOrder = doc.pageOrder;
  let elementsCopied = false;
  let pagesCopied = false;
  const inverse: Patch[] = [];
  const changes = emptyChangeSet();

  for (const patch of patches) {
    switch (patch.kind) {
      case 'element': {
        if (!elementsCopied) {
          elements = { ...elements };
          elementsCopied = true;
        }
        const prev = elements[patch.id];
        if (prev === patch.value) break;
        inverse.push({ kind: 'element', id: patch.id, value: prev });
        if (patch.value === undefined) Reflect.deleteProperty(elements, patch.id);
        else elements[patch.id] = patch.value;
        changes.elements.add(patch.id);
        break;
      }
      case 'page': {
        if (!pagesCopied) {
          pages = { ...pages };
          pagesCopied = true;
        }
        const prev = pages[patch.id];
        if (prev === patch.value) break;
        inverse.push({ kind: 'page', id: patch.id, value: prev });
        if (patch.value === undefined) Reflect.deleteProperty(pages, patch.id);
        else pages[patch.id] = patch.value;
        changes.pages.add(patch.id);
        break;
      }
      case 'pageOrder': {
        if (pageOrder === patch.value) break;
        inverse.push({ kind: 'pageOrder', value: pageOrder });
        pageOrder = patch.value;
        changes.pageOrder = true;
        break;
      }
    }
  }
  inverse.reverse();
  if (isEmptyChangeSet(changes)) return { doc, inverse: [], changes };
  return { doc: { ...doc, elements, pages, pageOrder }, inverse, changes };
}
