import { CANVAS_SCHEMA_VERSION, DEFAULT_PAGE_BACKGROUND } from '@cat/contracts';
import type { CanvasDocument, Page, PageBackground, PageId } from './types';

export function createPage(id: PageId, init: Partial<Omit<Page, 'id'>> = {}): Page {
  return {
    id,
    title: init.title ?? '',
    background: { ...(init.background ?? DEFAULT_PAGE_BACKGROUND) },
  };
}

/** A new, valid, one-page document. */
export function createDocument(init: {
  boardId: string;
  firstPageId: PageId;
  now: string;
  background?: PageBackground;
}): CanvasDocument {
  const page = createPage(init.firstPageId, init.background ? { background: init.background } : {});
  return {
    schemaVersion: CANVAS_SCHEMA_VERSION,
    boardId: init.boardId,
    pages: { [page.id]: page },
    pageOrder: [page.id],
    elements: {},
    meta: { createdAt: init.now, updatedAt: init.now },
  };
}
