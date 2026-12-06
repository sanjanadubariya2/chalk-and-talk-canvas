/**
 * Book details and chapter navigation. Pure functions over a catalogue entry's chapter tree.
 *
 * Chapter page numbers are 1-based PDF page indices, not printed page labels.
 */
import type { CatalogueEntry, Chapter } from './schema';

export interface FlatChapter {
  chapter: Chapter;
  /** 0 for top-level chapters, 1 for their sections, and so on. */
  depth: number;
  /** The ids of the ancestor chapters, outermost first. */
  ancestorIds: string[];
}

/** Depth-first, document-order list of every chapter and section. */
export function flattenChapters(chapters: readonly Chapter[]): FlatChapter[] {
  const out: FlatChapter[] = [];
  const walk = (list: readonly Chapter[], depth: number, ancestors: string[]) => {
    for (const c of list) {
      out.push({ chapter: c, depth, ancestorIds: ancestors });
      if (c.sections) walk(c.sections, depth + 1, [...ancestors, c.id]);
    }
  };
  walk(chapters, 0, []);
  return out;
}

export function findChapter(entry: CatalogueEntry, chapterId: string): FlatChapter | undefined {
  return flattenChapters(entry.chapters).find((f) => f.chapter.id === chapterId);
}

/** The chapter and its ancestors, outermost first. Useful for breadcrumbs. */
export function chapterTrail(entry: CatalogueEntry, chapterId: string): Chapter[] {
  const flat = flattenChapters(entry.chapters);
  const target = flat.find((f) => f.chapter.id === chapterId);
  if (!target) return [];
  const byId = new Map(flat.map((f) => [f.chapter.id, f.chapter]));
  const ancestors = target.ancestorIds.flatMap((id) => {
    const ancestor = byId.get(id);
    return ancestor ? [ancestor] : [];
  });
  return [...ancestors, target.chapter];
}

export interface AdjacentChapters {
  previous: Chapter | undefined;
  next: Chapter | undefined;
}

/**
 * The previous and next chapters at the same nesting depth, in document order.
 * Moving from the last section of one chapter goes to the first section of the
 * next chapter.
 */
export function adjacentChapters(entry: CatalogueEntry, chapterId: string): AdjacentChapters {
  const flat = flattenChapters(entry.chapters);
  const index = flat.findIndex((f) => f.chapter.id === chapterId);
  const current = flat[index];
  if (index < 0 || !current) return { previous: undefined, next: undefined };
  const depth = current.depth;
  const sameDepth = (f: FlatChapter) => f.depth === depth;
  const previous = flat.slice(0, index).reverse().find(sameDepth)?.chapter;
  const next = flat.slice(index + 1).find(sameDepth)?.chapter;
  return { previous, next };
}

/**
 * Resolves a chapter's page range. A missing `endPage` is inferred from the
 * next chapter at the same or a shallower depth, or from `pageCount`.
 * Returns undefined when `startPage` is unknown.
 */
export function chapterPageRange(
  entry: CatalogueEntry,
  chapterId: string,
): { start: number; end: number } | undefined {
  const flat = flattenChapters(entry.chapters);
  const index = flat.findIndex((f) => f.chapter.id === chapterId);
  const current = flat[index];
  if (index < 0 || !current) return undefined;
  const { chapter, depth } = current;
  if (chapter.startPage === undefined) return undefined;
  if (chapter.endPage !== undefined) return { start: chapter.startPage, end: chapter.endPage };
  const followingStart = flat
    .slice(index + 1)
    .find((f) => f.depth <= depth && f.chapter.startPage !== undefined)?.chapter.startPage;
  const end =
    followingStart !== undefined ? followingStart - 1 : (entry.pageCount ?? chapter.startPage);
  return { start: chapter.startPage, end: Math.max(chapter.startPage, end) };
}

/** The deepest chapter or section containing `page`, or undefined. */
export function chapterAtPage(entry: CatalogueEntry, page: number): Chapter | undefined {
  let best: FlatChapter | undefined;
  for (const f of flattenChapters(entry.chapters)) {
    const range = chapterPageRange(entry, f.chapter.id);
    if (range && page >= range.start && page <= range.end && (!best || f.depth >= best.depth)) {
      best = f;
    }
  }
  return best?.chapter;
}

/** A display label such as "Chapter 3: Fixture Fractions", using the level noun the caller chooses. */
export function chapterLabel(chapter: Chapter, noun = 'Chapter'): string {
  return chapter.number ? `${noun} ${chapter.number}: ${chapter.title}` : chapter.title;
}
