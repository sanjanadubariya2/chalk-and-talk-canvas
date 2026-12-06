/**
 * Builds a validated, immutable catalogue from raw records.
 *
 * Integrity rules enforced here (beyond the Zod schema):
 * 1. Sample entries are rejected unless `allowSampleEntries` is true. Only tests
 *    and clearly labelled fixtures set it.
 * 2. A verified entry must name a registered source whose licence permits
 *    metadata use, and whose country list includes the entry's country.
 * 3. An `official-link` must be https on the source's official domains.
 *    Sample entries may not link anywhere.
 * 4. A `licensed-asset` is allowed only when the source licence permits
 *    redistribution. We never host restricted textbooks.
 * 5. Board, level and subject ids must exist in the registry, when one is given.
 * 6. Chapter ids must be unique within a book, and page ranges must sit within
 *    `pageCount` when it is known.
 *
 * Invalid records are reported in `rejected`, not silently dropped.
 */
import { catalogueEntrySchema, type CatalogueEntry, type Chapter } from './schema';
import { catalogueSourceSchema, isUrlOnOfficialDomain, type CatalogueSource } from './sources';
import type { JurisdictionRegistry } from './jurisdiction';

export interface RejectedRecord {
  /** The record id, if one could be read. */
  id: string | undefined;
  problems: string[];
}

export interface Catalogue {
  readonly entries: readonly CatalogueEntry[];
  readonly sources: ReadonlyMap<string, CatalogueSource>;
  readonly registry: JurisdictionRegistry | undefined;
  readonly rejected: readonly RejectedRecord[];
  getEntry(id: string): CatalogueEntry | undefined;
}

export interface CreateCatalogueInput {
  entries: readonly unknown[];
  sources: readonly unknown[];
  registry?: JurisdictionRegistry;
  /** Accept `provenance.kind === 'sample'` entries. Tests and labelled fixtures only. */
  allowSampleEntries?: boolean;
}

function walkChapters(chapters: readonly Chapter[], visit: (c: Chapter) => void): void {
  for (const c of chapters) {
    visit(c);
    if (c.sections) walkChapters(c.sections, visit);
  }
}

function checkEntry(
  entry: CatalogueEntry,
  sources: ReadonlyMap<string, CatalogueSource>,
  registry: JurisdictionRegistry | undefined,
  allowSampleEntries: boolean,
): string[] {
  const problems: string[] = [];
  const { provenance, access } = entry;

  if (provenance.kind === 'sample') {
    if (!allowSampleEntries) problems.push('sample entries are not allowed in this catalogue');
    if (access.kind !== 'none')
      problems.push('sample entries must not link to or attach real content');
  } else {
    const source = sources.get(provenance.sourceId);
    if (!source) {
      problems.push(`unknown source "${provenance.sourceId}"`);
    } else {
      if (!source.licence.permitsMetadataUse) {
        problems.push(`source "${source.id}" does not permit metadata use`);
      }
      if (!source.countryCodes.includes(entry.countryCode)) {
        problems.push(`source "${source.id}" does not cover country ${entry.countryCode}`);
      }
      if (
        access.kind === 'official-link' &&
        !isUrlOnOfficialDomain(access.url, source.officialDomains)
      ) {
        problems.push(`link ${access.url} is not on an official domain of source "${source.id}"`);
      }
      if (access.kind === 'licensed-asset' && !source.licence.permitsRedistribution) {
        problems.push(
          `source "${source.id}" does not permit redistribution, so only official links are allowed`,
        );
      }
    }
  }

  if (registry) {
    for (const b of entry.boardIds) {
      const board = registry.boards.get(b);
      if (!board) problems.push(`unknown board "${b}"`);
      else if (board.countryCode !== entry.countryCode) {
        problems.push(`board "${b}" belongs to ${board.countryCode}, not ${entry.countryCode}`);
      }
    }
    for (const l of entry.levelIds)
      if (!registry.levels.has(l)) problems.push(`unknown level "${l}"`);
    if (registry.subjects.size > 0 && !registry.subjects.has(entry.subjectId)) {
      problems.push(`unknown subject "${entry.subjectId}"`);
    }
  }

  if (entry.regional?.IN && entry.countryCode !== 'IN') {
    problems.push('regional.IN details are only valid on entries for country IN');
  }

  const seen = new Set<string>();
  walkChapters(entry.chapters, (c) => {
    if (seen.has(c.id)) problems.push(`duplicate chapter id "${c.id}"`);
    seen.add(c.id);
    if (entry.pageCount !== undefined && c.endPage !== undefined && c.endPage > entry.pageCount) {
      problems.push(`chapter "${c.id}" ends after the last page (${entry.pageCount})`);
    }
  });

  return problems;
}

export function createCatalogue(input: CreateCatalogueInput): Catalogue {
  const rejected: RejectedRecord[] = [];
  const sources = new Map<string, CatalogueSource>();
  for (const raw of input.sources) {
    const r = catalogueSourceSchema.safeParse(raw);
    if (!r.success) {
      rejected.push({
        id: undefined,
        problems: r.error.issues.map((i) => `source: ${i.path.join('.')} ${i.message}`),
      });
    } else if (sources.has(r.data.id)) {
      rejected.push({ id: r.data.id, problems: [`duplicate source "${r.data.id}"`] });
    } else {
      sources.set(r.data.id, r.data);
    }
  }

  const entries: CatalogueEntry[] = [];
  const byId = new Map<string, CatalogueEntry>();
  for (const raw of input.entries) {
    const parsed = catalogueEntrySchema.safeParse(raw);
    if (!parsed.success) {
      const id =
        typeof raw === 'object' && raw !== null && 'id' in raw ? String(raw.id) : undefined;
      rejected.push({
        id,
        problems: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      });
      continue;
    }
    const entry = parsed.data;
    const problems = checkEntry(entry, sources, input.registry, input.allowSampleEntries === true);
    if (byId.has(entry.id)) problems.push(`duplicate entry id "${entry.id}"`);
    if (problems.length > 0) {
      rejected.push({ id: entry.id, problems });
      continue;
    }
    entries.push(entry);
    byId.set(entry.id, entry);
  }

  return Object.freeze({
    entries: Object.freeze(entries),
    sources,
    registry: input.registry,
    rejected: Object.freeze(rejected),
    getEntry: (id: string) => byId.get(id),
  });
}

/** The catalogue this build ships with: no sources, no records. */
export const EMPTY_CATALOGUE: Catalogue = createCatalogue({ entries: [], sources: [] });

export type CatalogueStatus =
  | { state: 'no-source-configured'; message: 'No catalogue source configured' }
  | { state: 'empty'; message: string }
  | { state: 'ready'; entryCount: number; sampleOnly: boolean };

/** What a catalogue view should show. The UI must render `message` as-is for honest empty states. */
export function catalogueStatus(catalogue: Catalogue): CatalogueStatus {
  if (
    catalogue.sources.size === 0 &&
    catalogue.entries.every((e) => e.provenance.kind === 'sample')
  ) {
    if (catalogue.entries.length === 0) {
      return { state: 'no-source-configured', message: 'No catalogue source configured' };
    }
    return { state: 'ready', entryCount: catalogue.entries.length, sampleOnly: true };
  }
  if (catalogue.entries.length === 0) {
    return { state: 'empty', message: 'The configured catalogue source has no entries' };
  }
  return {
    state: 'ready',
    entryCount: catalogue.entries.length,
    sampleOnly: catalogue.entries.every((e) => e.provenance.kind === 'sample'),
  };
}
