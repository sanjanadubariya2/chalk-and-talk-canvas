/**
 * Page-range selection, e.g. "1-3, 5" or "all".
 *
 * Grammar (whitespace is ignored around tokens):
 *   selection := "all" | part ("," part)*
 *   part      := N | N "-" M | N "-"       (an open end means "to the last page")
 * Pages are 1-based. Ranges must not be reversed. The result is ascending and has no duplicates.
 */

export type PageRangeResult =
  | { ok: true; pages: number[] }
  | { ok: false; error: string; /** 0-based index of the offending part. */ partIndex: number };

export function parsePageRange(input: string, pageCount: number): PageRangeResult {
  if (!Number.isInteger(pageCount) || pageCount < 1) {
    return { ok: false, error: 'The document has no pages', partIndex: 0 };
  }
  const trimmed = input.trim();
  if (trimmed === '') return { ok: false, error: 'Enter pages, for example 1-3, 5', partIndex: 0 };
  if (/^all$/i.test(trimmed))
    return { ok: true, pages: Array.from({ length: pageCount }, (_, i) => i + 1) };

  const selected = new Set<number>();
  const parts = trimmed.split(',');
  for (let i = 0; i < parts.length; i++) {
    const part = (parts[i] ?? '').trim();
    if (part === '') return { ok: false, error: 'Empty item in the list', partIndex: i };
    const m = /^(\d+)\s*(?:(-)\s*(\d+)?)?$/.exec(part);
    if (!m) return { ok: false, error: `"${part}" is not a page or a range`, partIndex: i };
    const start = Number(m[1]);
    const end = m[2] ? (m[3] !== undefined ? Number(m[3]) : pageCount) : start;
    if (start < 1 || end < 1) return { ok: false, error: 'Pages start at 1', partIndex: i };
    if (start > end) return { ok: false, error: `"${part}" goes backwards`, partIndex: i };
    if (end > pageCount) {
      return { ok: false, error: `Page ${end} is past the last page (${pageCount})`, partIndex: i };
    }
    for (let p = start; p <= end; p++) selected.add(p);
  }
  return { ok: true, pages: [...selected].sort((a, b) => a - b) };
}

/** Formats pages compactly: [1,2,3,5,7,8] → "1-3, 5, 7-8". */
export function formatPageRange(pages: readonly number[]): string {
  const sorted = [...new Set(pages)]
    .filter((p) => Number.isInteger(p) && p >= 1)
    .sort((a, b) => a - b);
  const parts: string[] = [];
  let i = 0;
  while (i < sorted.length) {
    const start = sorted[i] ?? 0;
    let end = start;
    while (i + 1 < sorted.length && sorted[i + 1] === end + 1) {
      end += 1;
      i += 1;
    }
    parts.push(start === end ? String(start) : `${start}-${end}`);
    i++;
  }
  return parts.join(', ');
}
