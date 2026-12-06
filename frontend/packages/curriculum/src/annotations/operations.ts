/**
 * Pure, immutable operations on one document's annotations.
 *
 * Ids and timestamps come from an injected `AnnotationEnv`, so tests are
 * deterministic and the server can assign ids later.
 */
import {
  annotationSchema,
  documentKey,
  MAX_BOOKMARK_LABEL,
  type Annotation,
  type Bookmark,
  type DocumentRef,
  type Highlight,
  type HighlightColour,
  type NormalisedRect,
  type Note,
} from './model';

export interface AnnotationEnv {
  newId(): string;
  now(): Date;
}

export const defaultAnnotationEnv: AnnotationEnv = {
  newId: () => crypto.randomUUID(),
  now: () => new Date(),
};

/** All annotations for one document. Treat it as immutable. */
export interface AnnotationSet {
  readonly document: DocumentRef;
  readonly items: readonly Annotation[];
}

export class AnnotationValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid annotation: ${issues.join('; ')}`);
    this.name = 'AnnotationValidationError';
  }
}

export function emptyAnnotationSet(document: DocumentRef): AnnotationSet {
  return { document, items: [] };
}

function validate<A extends Annotation>(a: A): A {
  const r = annotationSchema.safeParse(a);
  if (!r.success)
    throw new AnnotationValidationError(
      r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
    );
  return r.data as A;
}

function stamp(env: AnnotationEnv) {
  const t = env.now().toISOString();
  return { createdAt: t, updatedAt: t };
}

function add<A extends Annotation>(
  set: AnnotationSet,
  a: A,
): { set: AnnotationSet; annotation: A } {
  const annotation = validate(a);
  return { set: { ...set, items: [...set.items, annotation] }, annotation };
}

/** Clamps a rect into the page and drops it if it has no area. */
export function clampRect(r: NormalisedRect): NormalisedRect | null {
  const x0 = Math.min(1, Math.max(0, Math.min(r.x, r.x + r.width)));
  const y0 = Math.min(1, Math.max(0, Math.min(r.y, r.y + r.height)));
  const x1 = Math.min(1, Math.max(0, Math.max(r.x, r.x + r.width)));
  const y1 = Math.min(1, Math.max(0, Math.max(r.y, r.y + r.height)));
  if (x1 - x0 <= 0 || y1 - y0 <= 0) return null;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/**
 * Merges rects that sit on the same text line (vertical overlap of at least
 * half the shorter height) and touch or overlap horizontally within
 * `gapTolerance`. This turns per-glyph selection boxes into one box per line run.
 */
export function mergeLineRects(
  rects: readonly NormalisedRect[],
  gapTolerance = 0.005,
): NormalisedRect[] {
  const sorted = rects
    .map(clampRect)
    .filter((r): r is NormalisedRect => r !== null)
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const out: NormalisedRect[] = [];
  for (const r of sorted) {
    const last = out.find((o) => {
      const overlapY = Math.min(o.y + o.height, r.y + r.height) - Math.max(o.y, r.y);
      const sameLine = overlapY >= Math.min(o.height, r.height) / 2;
      const touching = r.x <= o.x + o.width + gapTolerance && o.x <= r.x + r.width + gapTolerance;
      return sameLine && touching;
    });
    if (!last) {
      out.push({ ...r });
      continue;
    }
    const x0 = Math.min(last.x, r.x);
    const y0 = Math.min(last.y, r.y);
    const x1 = Math.max(last.x + last.width, r.x + r.width);
    const y1 = Math.max(last.y + last.height, r.y + r.height);
    Object.assign(last, { x: x0, y: y0, width: x1 - x0, height: y1 - y0 });
  }
  return out;
}

export function addHighlight(
  set: AnnotationSet,
  input: {
    page: number;
    rects: readonly NormalisedRect[];
    colour: HighlightColour;
    quote?: string;
  },
  env: AnnotationEnv = defaultAnnotationEnv,
) {
  const rects = mergeLineRects(input.rects);
  const highlight: Highlight = {
    id: env.newId(),
    kind: 'highlight',
    document: set.document,
    page: input.page,
    rects,
    colour: input.colour,
    ...(input.quote?.trim() ? { quote: input.quote.trim() } : {}),
    ...stamp(env),
  };
  return add(set, highlight);
}

export function addNote(
  set: AnnotationSet,
  input: { page: number; anchor: { x: number; y: number }; body: string },
  env: AnnotationEnv = defaultAnnotationEnv,
) {
  const note: Note = {
    id: env.newId(),
    kind: 'note',
    document: set.document,
    page: input.page,
    anchor: input.anchor,
    body: input.body.trim(),
    ...stamp(env),
  };
  return add(set, note);
}

export function addBookmark(
  set: AnnotationSet,
  input: { page: number; label?: string },
  env: AnnotationEnv = defaultAnnotationEnv,
) {
  const label = (input.label?.trim() || `Page ${input.page}`).slice(0, MAX_BOOKMARK_LABEL);
  const bookmark: Bookmark = {
    id: env.newId(),
    kind: 'bookmark',
    document: set.document,
    page: input.page,
    label,
    ...stamp(env),
  };
  return add(set, bookmark);
}

export type AnnotationPatch =
  | { kind: 'highlight'; colour?: HighlightColour; comment?: string | null }
  | { kind: 'note'; body?: string; anchor?: { x: number; y: number } }
  | { kind: 'bookmark'; label?: string };

/** Applies a patch. Throws if the id is unknown, the kind differs or the result is invalid. */
export function updateAnnotation(
  set: AnnotationSet,
  id: string,
  patch: AnnotationPatch,
  env: AnnotationEnv = defaultAnnotationEnv,
): AnnotationSet {
  const index = set.items.findIndex((a) => a.id === id);
  const current = set.items[index];
  if (!current) throw new AnnotationValidationError([`unknown annotation ${id}`]);
  if (current.kind !== patch.kind)
    throw new AnnotationValidationError([`cannot change ${current.kind} into ${patch.kind}`]);

  let next: Annotation;
  const updatedAt = env.now().toISOString();
  if (current.kind === 'highlight' && patch.kind === 'highlight') {
    const comment =
      patch.comment === undefined ? current.comment : patch.comment?.trim() || undefined;
    const highlight = { ...current, colour: patch.colour ?? current.colour, updatedAt };
    if (comment) highlight.comment = comment;
    else delete highlight.comment;
    next = highlight;
  } else if (current.kind === 'note' && patch.kind === 'note') {
    next = {
      ...current,
      body: patch.body?.trim() ?? current.body,
      anchor: patch.anchor ?? current.anchor,
      updatedAt,
    };
  } else if (current.kind === 'bookmark' && patch.kind === 'bookmark') {
    next = { ...current, label: patch.label?.trim() || current.label, updatedAt };
  } else {
    throw new AnnotationValidationError(['unreachable patch']);
  }
  const items = [...set.items];
  items[index] = validate(next);
  return { ...set, items };
}

export function removeAnnotation(set: AnnotationSet, id: string): AnnotationSet {
  const items = set.items.filter((a) => a.id !== id);
  return items.length === set.items.length ? set : { ...set, items };
}

export function annotationsOnPage(set: AnnotationSet, page: number): Annotation[] {
  return set.items.filter((a) => a.page === page);
}

/** Bookmarks in page order (then creation order). */
export function sortedBookmarks(set: AnnotationSet): Bookmark[] {
  return set.items
    .filter((a): a is Bookmark => a.kind === 'bookmark')
    .sort((a, b) => a.page - b.page || a.createdAt.localeCompare(b.createdAt));
}

export function isPageBookmarked(set: AnnotationSet, page: number): boolean {
  return set.items.some((a) => a.kind === 'bookmark' && a.page === page);
}

/** Adds a bookmark on `page` if there is none, otherwise removes every bookmark on that page. */
export function toggleBookmark(
  set: AnnotationSet,
  page: number,
  env: AnnotationEnv = defaultAnnotationEnv,
): AnnotationSet {
  if (isPageBookmarked(set, page)) {
    return { ...set, items: set.items.filter((a) => !(a.kind === 'bookmark' && a.page === page)) };
  }
  return addBookmark(set, { page }, env).set;
}

/** The first bookmarked page after `page`, wrapping around to the start. Undefined if there are none. */
export function nextBookmarkPage(set: AnnotationSet, page: number): number | undefined {
  const pages = [...new Set(sortedBookmarks(set).map((b) => b.page))];
  return pages.find((p) => p > page) ?? pages[0];
}

/** The last bookmarked page before `page`, wrapping around to the end. Undefined if there are none. */
export function previousBookmarkPage(set: AnnotationSet, page: number): number | undefined {
  const pages = [...new Set(sortedBookmarks(set).map((b) => b.page))];
  return [...pages].reverse().find((p) => p < page) ?? pages[pages.length - 1];
}

/** Per-page counts, e.g. for markers in a page thumbnail strip. */
export function annotationCountsByPage(
  set: AnnotationSet,
): Map<number, Record<Annotation['kind'], number>> {
  const out = new Map<number, Record<Annotation['kind'], number>>();
  for (const a of set.items) {
    const c = out.get(a.page) ?? { highlight: 0, note: 0, bookmark: 0 };
    c[a.kind]++;
    out.set(a.page, c);
  }
  return out;
}

export { documentKey };
