import {
  CATALOGUE,
  GROUP_INFO,
  type CatalogueEntry,
  type CatalogueGroupId,
  type DockTrayId,
  type ProductionStatus,
} from './catalogue';

export const STATUS_LABEL: Readonly<Record<ProductionStatus, string>> = {
  available: 'Available',
  'not-available': 'Not available yet',
  deferred: 'Deferred',
};

/** ADR-021: category 2 features are always labelled as opening in a new tab. */
export const NEW_TAB_LABEL = 'Opens in a new tab';

export function opensInNewTab(entry: CatalogueEntry): boolean {
  return entry.integration === 2;
}

export function findEntry(id: string): CatalogueEntry | undefined {
  return CATALOGUE.find((e) => e.id === id);
}

export function entriesInGroup(group: CatalogueGroupId): CatalogueEntry[] {
  return CATALOGUE.filter((e) => e.group === group);
}

/** The entries a dock tray shows: its group, or all four subjects for Tools. */
export function entriesInTray(tray: DockTrayId): CatalogueEntry[] {
  return CATALOGUE.filter((e) => GROUP_INFO[e.group].tray === tray);
}

export function isAvailable(entry: CatalogueEntry): boolean {
  return entry.status === 'available';
}

export function countByStatus(
  entries: readonly CatalogueEntry[] = CATALOGUE,
): Record<ProductionStatus, number> {
  const counts: Record<ProductionStatus, number> = {
    available: 0,
    'not-available': 0,
    deferred: 0,
  };
  for (const e of entries) counts[e.status] += 1;
  return counts;
}

function normalise(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Searchable text of an entry: name, description, group and id. */
function haystack(entry: CatalogueEntry): string {
  return normalise(
    `${entry.label} ${entry.description} ${GROUP_INFO[entry.group].label} ${entry.id.replaceAll('-', ' ')}`,
  );
}

export interface SearchOptions {
  /** Only these groups; all groups when omitted. */
  groups?: readonly CatalogueGroupId[];
}

/**
 * Case- and accent-insensitive search. Every word of the query must match. Names that start with
 * the query rank first, then names that contain it, then matches in the description; ties keep
 * catalogue order. An empty query returns every entry in scope.
 */
export function searchCatalogue(query: string, options: SearchOptions = {}): CatalogueEntry[] {
  const scope = options.groups
    ? CATALOGUE.filter((e) => options.groups?.includes(e.group))
    : [...CATALOGUE];
  const q = normalise(query.trim());
  if (!q) return scope;
  const words = q.split(/\s+/);
  const rank = (e: CatalogueEntry) => {
    const label = normalise(e.label);
    if (label.startsWith(q)) return 0;
    if (label.includes(q)) return 1;
    return 2;
  };
  return scope
    .map((entry, index) => ({ entry, index, text: haystack(entry) }))
    .filter(({ text }) => words.every((w) => text.includes(w)))
    .sort((a, b) => rank(a.entry) - rank(b.entry) || a.index - b.index)
    .map(({ entry }) => entry);
}
