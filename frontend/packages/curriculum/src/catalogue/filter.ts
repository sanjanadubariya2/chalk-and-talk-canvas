/**
 * Faceted filtering, text search, sorting and facet counts for catalogue entries.
 *
 * Semantics:
 * - Values selected within one facet are ORed. Different facets are ANDed.
 * - Multi-valued fields (boards, levels, languages) match when any value is selected.
 * - Text search: every query token must match a word prefix in the entry's
 *   searchable text (title, subtitle, publisher, chapter titles, edition, book
 *   code) or equal its ISBN. Matching ignores case and Latin diacritics.
 *   Other scripts, such as Devanagari, are matched as written.
 * - Facet counts are *disjunctive*: the count for a value in facet F is the
 *   number of entries matching the text query and every facet except F, that
 *   have that value. For facets with no selection, the counts therefore
 *   describe the filtered result set exactly. For facets with a selection,
 *   they show what each value would contribute.
 */
import { canonicalIsbn } from './isbn';
import type { CatalogueEntry, Chapter } from './schema';

export const FACETS = [
  'country',
  'board',
  'level',
  'subject',
  'language',
  'edition',
  'framework',
  'kind',
  'provenance',
] as const;
export type Facet = (typeof FACETS)[number];

export type FacetSelection = Partial<Record<Facet, readonly string[]>>;

export type SortKey = 'relevance' | 'title' | 'level' | 'edition-newest';

export interface CatalogueQuery {
  text?: string;
  facets?: FacetSelection;
  sort?: SortKey;
}

export interface FacetCount {
  value: string;
  count: number;
  selected: boolean;
}

export interface CatalogueQueryResult {
  items: CatalogueEntry[];
  total: number;
  facetCounts: Record<Facet, FacetCount[]>;
}

export interface QueryOptions {
  /** Level sort order, usually `registry.levelOrder`. Falls back to natural id order. */
  levelOrder?: (levelId: string) => number | undefined;
  /** Collation locale for title sorting. */
  locale?: string;
}

/** The values an entry has for each facet. */
export function facetValues(entry: CatalogueEntry, facet: Facet): readonly string[] {
  switch (facet) {
    case 'country':
      return [entry.countryCode];
    case 'board':
      return entry.boardIds;
    case 'level':
      return entry.levelIds;
    case 'subject':
      return [entry.subjectId];
    case 'language':
      return entry.languages;
    case 'edition':
      return [entry.edition.label];
    case 'framework':
      return entry.frameworkId ? [entry.frameworkId] : [];
    case 'kind':
      return [entry.kind];
    case 'provenance':
      return [entry.provenance.kind];
  }
}

/** Lower-cases, applies NFKD and strips Latin combining diacritics only (U+0300–U+036F). */
export function normaliseSearchText(s: string): string {
  return s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function tokenise(s: string): string[] {
  return normaliseSearchText(s)
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((t) => t.length > 0);
}

function chapterTitles(chapters: readonly Chapter[], out: string[] = []): string[] {
  for (const c of chapters) {
    out.push(c.title);
    if (c.sections) chapterTitles(c.sections, out);
  }
  return out;
}

interface SearchIndexEntry {
  titleWords: string[];
  otherWords: string[];
  isbn: string | null;
}

const indexCache = new WeakMap<CatalogueEntry, SearchIndexEntry>();

function searchIndex(entry: CatalogueEntry): SearchIndexEntry {
  let idx = indexCache.get(entry);
  if (!idx) {
    const titleWords = tokenise(`${entry.title} ${entry.subtitle ?? ''}`);
    const otherWords = tokenise(
      [
        entry.publisher,
        entry.edition.label,
        entry.regional?.IN?.bookCode ?? '',
        ...chapterTitles(entry.chapters),
      ].join(' '),
    );
    idx = { titleWords, otherWords, isbn: entry.isbn ? canonicalIsbn(entry.isbn) : null };
    indexCache.set(entry, idx);
  }
  return idx;
}

/** Relevance score > 0 if the entry matches every token in the text query, otherwise 0. An empty query scores 1. */
export function scoreText(entry: CatalogueEntry, text: string | undefined): number {
  const raw = text?.trim() ?? '';
  if (raw === '') return 1;
  const idx = searchIndex(entry);

  const queryIsbn = canonicalIsbn(raw);
  if (queryIsbn !== null) return idx.isbn === queryIsbn ? 100 : 0;

  const tokens = tokenise(raw);
  if (tokens.length === 0) return 1;
  let score = 0;
  for (const token of tokens) {
    const inTitle = idx.titleWords.some((w) => w.startsWith(token));
    const exactTitle = idx.titleWords.includes(token);
    const inOther = idx.otherWords.some((w) => w.startsWith(token));
    if (!inTitle && !inOther) return 0;
    score += (exactTitle ? 4 : 0) + (inTitle ? 3 : 0) + (inOther ? 1 : 0);
  }
  return score;
}

function matchesFacet(
  entry: CatalogueEntry,
  facet: Facet,
  selected: readonly string[] | undefined,
): boolean {
  if (!selected || selected.length === 0) return true;
  const values = facetValues(entry, facet);
  return values.some((v) => selected.includes(v));
}

function matchesFacetsExcept(
  entry: CatalogueEntry,
  selection: FacetSelection,
  except: Facet | null,
): boolean {
  for (const f of FACETS) {
    if (f === except) continue;
    if (!matchesFacet(entry, f, selection[f])) return false;
  }
  return true;
}

const naturalCollator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

function minLevelOrder(entry: CatalogueEntry, levelOrder: QueryOptions['levelOrder']): number {
  if (!levelOrder) return Number.POSITIVE_INFINITY;
  let min = Number.POSITIVE_INFINITY;
  for (const l of entry.levelIds) {
    const o = levelOrder(l);
    if (o !== undefined && o < min) min = o;
  }
  return min;
}

export function sortEntries(
  entries: readonly CatalogueEntry[],
  sort: SortKey,
  scores: ReadonlyMap<CatalogueEntry, number>,
  options: QueryOptions = {},
): CatalogueEntry[] {
  const titleCollator = new Intl.Collator(options.locale ?? 'en', {
    numeric: true,
    sensitivity: 'base',
  });
  const byTitle = (a: CatalogueEntry, b: CatalogueEntry) =>
    titleCollator.compare(a.title, b.title) || naturalCollator.compare(a.id, b.id);
  const byLevel = (a: CatalogueEntry, b: CatalogueEntry) => {
    const d = minLevelOrder(a, options.levelOrder) - minLevelOrder(b, options.levelOrder);
    if (d !== 0 && Number.isFinite(d)) return d;
    return naturalCollator.compare(a.levelIds[0] ?? '', b.levelIds[0] ?? '');
  };

  const sorted = [...entries];
  switch (sort) {
    case 'title':
      return sorted.sort(byTitle);
    case 'level':
      return sorted.sort((a, b) => byLevel(a, b) || byTitle(a, b));
    case 'edition-newest':
      return sorted.sort(
        (a, b) => (b.edition.year ?? -Infinity) - (a.edition.year ?? -Infinity) || byTitle(a, b),
      );
    case 'relevance':
      return sorted.sort(
        (a, b) => (scores.get(b) ?? 0) - (scores.get(a) ?? 0) || byLevel(a, b) || byTitle(a, b),
      );
  }
}

/** Runs a full catalogue query: filter, search, facet counts and sort. Pure. */
export function queryCatalogue(
  entries: readonly CatalogueEntry[],
  query: CatalogueQuery = {},
  options: QueryOptions = {},
): CatalogueQueryResult {
  const selection = query.facets ?? {};
  const scores = new Map<CatalogueEntry, number>();
  const textMatches: CatalogueEntry[] = [];
  for (const e of entries) {
    const s = scoreText(e, query.text);
    if (s > 0) {
      scores.set(e, s);
      textMatches.push(e);
    }
  }

  const items = textMatches.filter((e) => matchesFacetsExcept(e, selection, null));

  const facetCounts = {} as Record<Facet, FacetCount[]>;
  for (const facet of FACETS) {
    const counts = new Map<string, number>();
    for (const e of textMatches) {
      if (!matchesFacetsExcept(e, selection, facet)) continue;
      for (const v of new Set(facetValues(e, facet))) counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    const selected = selection[facet] ?? [];
    // Keep selected values visible even when their count drops to zero.
    for (const v of selected) if (!counts.has(v)) counts.set(v, 0);
    facetCounts[facet] = [...counts.entries()]
      .map(([value, count]) => ({ value, count, selected: selected.includes(value) }))
      .sort((a, b) => b.count - a.count || naturalCollator.compare(a.value, b.value));
  }

  const sort = query.sort ?? (query.text?.trim() ? 'relevance' : 'level');
  return { items: sortEntries(items, sort, scores, options), total: items.length, facetCounts };
}

/** Returns a new selection with `value` toggled in `facet`. */
export function toggleFacetValue(
  selection: FacetSelection,
  facet: Facet,
  value: string,
): FacetSelection {
  const current = selection[facet] ?? [];
  const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
  const out: FacetSelection = {};
  for (const f of FACETS) {
    const values = f === facet ? next : selection[f];
    if (values !== undefined && (f !== facet || values.length > 0)) out[f] = values;
  }
  return out;
}
