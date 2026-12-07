import { richTextToPlainText, type CanvasDocument } from '@cat/canvas-engine';
import type { Element } from '@cat/contracts';

/** One element whose typed text matches, with the line that matched. */
export interface FindResult {
  readonly elementId: string;
  readonly pageId: string;
  /** 0-based position of the page in the board. */
  readonly pageIndex: number;
  /** The first line of the element's text that matches, trimmed. */
  readonly line: string;
}

/** Most results listed; a longer list would not help anyone find anything. */
export const MAX_RESULTS = 200;

/** Case and accents don't matter: "eleve" finds "Élève". */
export function foldForSearch(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
}

/** The typed text of an element: a text box, or a shape's label (sticky notes, table cells). */
function typedText(el: Element): string | null {
  if (el.type === 'text') return richTextToPlainText(el.text);
  if (el.type === 'shape' && el.label) return richTextToPlainText(el.label);
  return null;
}

/**
 * Finds typed text on every page (A1-T14 "Find on board"). Handwriting is ink, not text, so it is
 * not searched. Results follow the page order, then reading order on the page (top to bottom,
 * then left to right).
 */
export function findOnBoard(doc: CanvasDocument, query: string): FindResult[] {
  const q = foldForSearch(query.trim());
  if (q === '') return [];
  const pageIndex = new Map(doc.pageOrder.map((id, i) => [id, i]));
  const found: (FindResult & { y: number; x: number })[] = [];
  for (const el of Object.values(doc.elements)) {
    const index = pageIndex.get(el.pageId);
    if (index === undefined) continue;
    const text = typedText(el);
    if (text === null) continue;
    const line = text.split('\n').find((l) => foldForSearch(l).includes(q));
    if (line === undefined) continue;
    found.push({
      elementId: el.id,
      pageId: el.pageId,
      pageIndex: index,
      line: line.trim(),
      y: el.y,
      x: el.x,
    });
  }
  found.sort((a, b) => a.pageIndex - b.pageIndex || a.y - b.y || a.x - b.x);
  return found.slice(0, MAX_RESULTS).map(({ elementId, pageId, pageIndex: p, line }) => ({
    elementId,
    pageId,
    pageIndex: p,
    line,
  }));
}
