/**
 * Curriculum library navigation: country → board → level → subject → book.
 *
 * Navigation is a view over filtering. A library path translates directly into
 * a facet selection, so "browse" and "filter" always agree. Entries with
 * several boards or levels appear under each of them.
 *
 * Entries with no board (`boardIds: []`) are listed under the reserved board
 * node `UNASSIGNED_BOARD` in their country.
 */
import { facetValues, queryCatalogue, type FacetSelection } from './filter';
import type { JurisdictionRegistry } from './jurisdiction';
import type { CatalogueEntry } from './schema';

export const UNASSIGNED_BOARD = '~unassigned';

export interface LibraryPath {
  countryCode?: string;
  boardId?: string;
  levelId?: string;
  subjectId?: string;
}

export type LibraryLevel = 'country' | 'board' | 'level' | 'subject' | 'book';

export interface LibraryNode {
  value: string;
  label: string;
  count: number;
  /** The path to open when this node is selected. */
  path: LibraryPath;
}

export interface LibraryView {
  /** What the children of this path are. */
  childLevel: LibraryLevel;
  children: LibraryNode[];
  /** The entries under the path. Only filled at the `book` level. */
  books: CatalogueEntry[];
  breadcrumbs: Breadcrumb[];
}

export interface Breadcrumb {
  label: string;
  path: LibraryPath;
}

const ORDER: (keyof LibraryPath)[] = ['countryCode', 'boardId', 'levelId', 'subjectId'];

/** Drops any path segment that follows a missing one, e.g. `{ boardId }` without `countryCode` becomes `{}`. */
export function normaliseLibraryPath(path: LibraryPath): LibraryPath {
  const out: LibraryPath = {};
  for (const key of ORDER) {
    const v = path[key];
    if (v === undefined || v === '') break;
    out[key] = v;
  }
  return out;
}

function entryBoards(e: CatalogueEntry): string[] {
  return e.boardIds.length > 0 ? e.boardIds : [UNASSIGNED_BOARD];
}

function matchesPath(e: CatalogueEntry, path: LibraryPath): boolean {
  if (path.countryCode && e.countryCode !== path.countryCode) return false;
  if (path.boardId && !entryBoards(e).includes(path.boardId)) return false;
  if (path.levelId && !e.levelIds.includes(path.levelId)) return false;
  if (path.subjectId && e.subjectId !== path.subjectId) return false;
  return true;
}

/** Converts a library path to an equivalent facet selection for `queryCatalogue`. */
export function libraryPathToFacets(path: LibraryPath): FacetSelection {
  const p = normaliseLibraryPath(path);
  const facets: FacetSelection = {};
  if (p.countryCode) facets.country = [p.countryCode];
  if (p.boardId && p.boardId !== UNASSIGNED_BOARD) facets.board = [p.boardId];
  if (p.levelId) facets.level = [p.levelId];
  if (p.subjectId) facets.subject = [p.subjectId];
  return facets;
}

function labelFor(
  level: LibraryLevel,
  value: string,
  registry: JurisdictionRegistry | undefined,
): string {
  switch (level) {
    case 'country':
      return registry?.countries.get(value)?.name ?? value;
    case 'board':
      return value === UNASSIGNED_BOARD
        ? 'Not assigned to a board'
        : (registry?.boards.get(value)?.shortName ?? registry?.boards.get(value)?.name ?? value);
    case 'level':
      return registry?.levels.get(value)?.label ?? value;
    case 'subject':
      return registry?.subjects.get(value)?.label ?? value;
    case 'book':
      return value;
  }
}

export function libraryBreadcrumbs(
  path: LibraryPath,
  registry?: JurisdictionRegistry,
): Breadcrumb[] {
  const p = normaliseLibraryPath(path);
  const crumbs: Breadcrumb[] = [{ label: 'Library', path: {} }];
  const levels: LibraryLevel[] = ['country', 'board', 'level', 'subject'];
  const acc: LibraryPath = {};
  ORDER.forEach((key, i) => {
    const v = p[key];
    const level = levels[i];
    if (v === undefined || level === undefined) return;
    acc[key] = v;
    crumbs.push({ label: labelFor(level, v, registry), path: { ...acc } });
  });
  return crumbs;
}

/** Computes what to show at `path`: child nodes with counts, or the books when the path is complete. */
export function libraryView(
  entries: readonly CatalogueEntry[],
  path: LibraryPath,
  registry?: JurisdictionRegistry,
): LibraryView {
  const p = normaliseLibraryPath(path);
  const depth = Object.keys(p).length;
  const inPath = entries.filter((e) => matchesPath(e, p));
  const breadcrumbs = libraryBreadcrumbs(p, registry);

  if (depth === ORDER.length) {
    const books = queryCatalogue(
      inPath,
      { sort: 'title' },
      registry ? { levelOrder: registry.levelOrder } : {},
    ).items;
    return { childLevel: 'book', children: [], books, breadcrumbs };
  }

  const childKey = ORDER[depth];
  const childLevel = (['country', 'board', 'level', 'subject'] as const)[depth];
  if (childKey === undefined || childLevel === undefined) {
    throw new RangeError(`Library path depth ${depth} is out of range`);
  }
  const counts = new Map<string, number>();
  for (const e of inPath) {
    const values =
      childKey === 'boardId'
        ? entryBoards(e)
        : facetValues(e, childLevel === 'country' ? 'country' : childLevel);
    for (const v of new Set(values)) counts.set(v, (counts.get(v) ?? 0) + 1);
  }

  const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
  const children = [...counts.entries()].map(([value, count]) => ({
    value,
    label: labelFor(childLevel, value, registry),
    count,
    path: { ...p, [childKey]: value },
  }));
  children.sort((a, b) => {
    if (childLevel === 'level' && registry) {
      const d =
        (registry.levelOrder(a.value) ?? Infinity) - (registry.levelOrder(b.value) ?? Infinity);
      if (d !== 0 && Number.isFinite(d)) return d;
    }
    if (a.value === UNASSIGNED_BOARD) return 1;
    if (b.value === UNASSIGNED_BOARD) return -1;
    return collator.compare(a.label, b.label);
  });

  return { childLevel, children, books: [], breadcrumbs };
}
