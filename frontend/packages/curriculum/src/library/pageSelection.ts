/**
 * Page selection in the Library's PDF reader. The text field ("1-3, 5", "all") is the source of
 * truth; the "Include this page" checkbox edits it through `togglePage`.
 */
import { MAX_PDF_IMPORT_PAGES } from '../canvas/pdfImport';
import { formatPageRange, parsePageRange } from '../pdf/pageRange';

export type PageSelectionState =
  | { readonly ok: true; readonly pages: readonly number[] }
  | { readonly ok: false; readonly error: string; readonly pages: readonly number[] };

/** The pages `text` selects, or why it cannot be imported as it is. */
export function readPageSelection(text: string, pageCount: number): PageSelectionState {
  const parsed = parsePageRange(text, pageCount);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error, pages: [] };
  }
  if (parsed.pages.length > MAX_PDF_IMPORT_PAGES) {
    return {
      ok: false,
      error: `Choose at most ${MAX_PDF_IMPORT_PAGES} pages at a time.`,
      pages: parsed.pages,
    };
  }
  return { ok: true, pages: parsed.pages };
}

/**
 * The selection text with `page` added or removed. An unreadable selection counts as empty, so
 * ticking a page always gives a valid list.
 */
export function togglePage(
  text: string,
  pageCount: number,
  page: number,
  include: boolean,
): string {
  const parsed = parsePageRange(text, pageCount);
  const pages = new Set(parsed.ok ? parsed.pages : []);
  if (include) pages.add(page);
  else pages.delete(page);
  return formatPageRange([...pages]);
}
