/** Canvas schema §5 invariants that a structural schema cannot express. */
import { CanvasDocumentSchema } from './schema';
import { LIMITS } from './limits';
import type { CanvasDocument } from './types';

export interface CanvasIssue {
  /** Dotted path, for example `elements.<id>.groupId`. */
  path: string;
  message: string;
}

/**
 * Invariants 1–4 and the per-page element limit (invariant 6) for a structurally valid document.
 * Invariant 5 (colours) and the other limits are part of the structural schema. Returns every
 * violation; an empty array means the document is valid.
 */
export function canvasInvariantIssues(doc: CanvasDocument): CanvasIssue[] {
  const issues: CanvasIssue[] = [];
  const pageIds = new Set(Object.keys(doc.pages));

  // 1. pageOrder is non-empty, has no duplicates and lists exactly the keys of pages.
  const seen = new Set<string>();
  doc.pageOrder.forEach((id, i) => {
    if (seen.has(id)) issues.push({ path: `pageOrder.${i}`, message: `duplicates page ${id}` });
    else if (!pageIds.has(id))
      issues.push({ path: `pageOrder.${i}`, message: `page ${id} is not in pages` });
    seen.add(id);
  });
  for (const id of pageIds) {
    if (!seen.has(id)) issues.push({ path: 'pageOrder', message: `must list page ${id}` });
    if (doc.pages[id]?.id !== id)
      issues.push({ path: `pages.${id}.id`, message: 'must equal its key in pages' });
  }

  const perPage = new Map<string, number>();
  const indexes = new Map<string, Set<string>>();
  for (const [key, el] of Object.entries(doc.elements)) {
    const at = `elements.${key}`;
    // 3. Every key equals the element's id.
    if (el.id !== key) issues.push({ path: `${at}.id`, message: 'must equal its key in elements' });
    // 2. pageId exists; groupId references a group element on the same page.
    if (!pageIds.has(el.pageId))
      issues.push({ path: `${at}.pageId`, message: `page ${el.pageId} does not exist` });
    if (el.groupId !== undefined) {
      const group = doc.elements[el.groupId];
      if (group?.type !== 'group') {
        issues.push({ path: `${at}.groupId`, message: `${el.groupId} is not a group element` });
      } else if (group.pageId !== el.pageId) {
        issues.push({ path: `${at}.groupId`, message: 'the group is on another page' });
      } else if (el.type === 'group') {
        issues.push({ path: `${at}.groupId`, message: 'groups do not nest in v1' });
      }
    }
    // 4. index is unique within a page.
    const pageIndexes = indexes.get(el.pageId) ?? new Set<string>();
    if (pageIndexes.has(el.index))
      issues.push({
        path: `${at}.index`,
        message: `index ${el.index} is already used on this page`,
      });
    pageIndexes.add(el.index);
    indexes.set(el.pageId, pageIndexes);
    perPage.set(el.pageId, (perPage.get(el.pageId) ?? 0) + 1);
  }
  // 6. At most 10,000 elements per page.
  for (const [pageId, n] of perPage) {
    if (n > LIMITS.maxElementsPerPage) {
      issues.push({
        path: `pages.${pageId}`,
        message: `has ${n} elements; at most ${LIMITS.maxElementsPerPage} are allowed`,
      });
    }
  }
  return issues;
}

export type CanvasParseResult =
  { success: true; document: CanvasDocument } | { success: false; issues: CanvasIssue[] };

/** Validates unknown input as a v1 document: the structural schema, then the invariants. */
export function parseCanvasDocument(input: unknown): CanvasParseResult {
  const parsed = CanvasDocumentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      issues: parsed.error.issues.map((i) => ({
        path: i.path.map(String).join('.'),
        message: i.message,
      })),
    };
  }
  const issues = canvasInvariantIssues(parsed.data);
  return issues.length ? { success: false, issues } : { success: true, document: parsed.data };
}
