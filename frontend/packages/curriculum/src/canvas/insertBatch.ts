/**
 * Insert batches for imported documents (A5-T2, A5-T3).
 *
 * The import functions return `InsertOperation[]`: elements that are fully formed, validated and
 * already keyed above the page's current top element. The shell applies them in one undo step,
 * with `engine.applyOperations(pageId, operations)` once that is available (plugin-api.md §7), or
 * with `engine.commands.insertElements(operations.map((o) => o.element))` until then.
 *
 * Bounded (plugin-api.md §1.7): a batch is refused here, before it reaches the engine, when it
 * would push the page past `LIMITS.maxElementsPerPage` or the document past
 * `LIMITS.maxDocumentBytes`. The engine checks both again when it applies the batch.
 */
import { indicesOnTop, validateElement } from '@cat/canvas-engine';
import { LIMITS, type CanvasDocument, type CanvasElement, type PageId } from '@cat/contracts';

/**
 * One insert. Structurally the `insert` arm of the engine's `ElementOperation`
 * (plugin-api.md §7), which `@cat/canvas-engine` does not export yet (CR-A5-6).
 */
export interface InsertOperation {
  readonly op: 'insert';
  readonly element: CanvasElement;
}

export type DocumentImportErrorCode =
  | 'wrong-asset-kind'
  | 'asset-not-ready'
  | 'page-count-mismatch'
  | 'invalid-page-selection'
  | 'too-many-pages'
  | 'image-too-large'
  | 'invalid-size'
  | 'no-such-board-page'
  | 'too-many-elements'
  | 'document-too-large'
  | 'invalid-element';

/** A refused import. `message` is plain text, suitable for a toast. */
export class DocumentImportError extends Error {
  constructor(
    readonly code: DocumentImportErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'DocumentImportError';
  }
}

/** The element fields an import fills in; `id`, `pageId` and `index` are added here. */
export type ElementDraft = CanvasElement extends infer E
  ? E extends CanvasElement
    ? Omit<E, 'id' | 'pageId' | 'index'>
    : never
  : never;

export interface InsertTarget {
  /** The current document, read to find the page's top element and the remaining budget. */
  readonly doc: CanvasDocument;
  /** The board page the elements go on. */
  readonly pageId: PageId;
  /** Element ID generator: client-generated UUIDs, v7 preferred (schema §3). */
  readonly newId: () => string;
}

const encoder = new TextEncoder();
const utf8Bytes = (value: unknown): number => encoder.encode(JSON.stringify(value)).length;

/**
 * Turns drafts into an insert batch on `target.pageId`: assigns IDs and indices above the page's
 * top element (keeping draft order), validates every element against the canvas schema, and
 * checks the batch against `LIMITS`. Throws `DocumentImportError` and returns nothing on failure.
 */
export function buildInsertBatch(
  target: InsertTarget,
  drafts: readonly ElementDraft[],
): InsertOperation[] {
  const { doc, pageId } = target;
  if (!Object.hasOwn(doc.pages, pageId)) {
    throw new DocumentImportError('no-such-board-page', 'The board page no longer exists.');
  }

  const onPage = Object.values(doc.elements).filter((e) => e.pageId === pageId).length;
  if (onPage + drafts.length > LIMITS.maxElementsPerPage) {
    throw new DocumentImportError(
      'too-many-elements',
      `This page has room for ${Math.max(0, LIMITS.maxElementsPerPage - onPage)} more elements, ` +
        `and the import needs ${drafts.length}.`,
    );
  }

  const indices = indicesOnTop(doc.elements, pageId, drafts.length);
  const elements = drafts.map((draft, i) => {
    const element = {
      ...draft,
      id: target.newId(),
      pageId,
      index: indices[i] ?? '',
    } as CanvasElement;
    const issues = validateElement(element);
    if (issues.length > 0) {
      throw new DocumentImportError(
        'invalid-element',
        `The imported element is not valid: ${issues.map((x) => `${x.path} ${x.message}`).join('; ')}`,
      );
    }
    return element;
  });

  // The document grows by each element plus its key in `elements` ("id":…,).
  const added = elements.reduce((sum, el) => sum + utf8Bytes(el) + utf8Bytes(el.id) + 2, 0);
  if (utf8Bytes(doc) + added > LIMITS.maxDocumentBytes) {
    throw new DocumentImportError(
      'document-too-large',
      'The board would be larger than the 5 MB limit. Import fewer pages, or use another board.',
    );
  }

  return elements.map((element) => ({ op: 'insert', element }));
}
