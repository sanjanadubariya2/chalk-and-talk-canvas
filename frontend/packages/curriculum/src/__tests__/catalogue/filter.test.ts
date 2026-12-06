// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  FACETS,
  facetValues,
  normaliseSearchText,
  queryCatalogue,
  toggleFacetValue,
  type CatalogueEntry,
  type Facet,
  type FacetSelection,
} from '../../index';
import {
  algebra6En,
  algebra6Hi,
  ALL_FIXTURE_ENTRIES,
  fixtureRegistry,
  geometryXa,
  history9Workbook,
  science7En,
  science7Ur,
} from '../__fixtures__/catalogue.fixture';

const opts = { levelOrder: fixtureRegistry.levelOrder };
const ids = (es: readonly CatalogueEntry[]) => es.map((e) => e.id).sort();

describe('faceted filtering', () => {
  it('returns everything for an empty query, sorted by level', () => {
    const r = queryCatalogue(ALL_FIXTURE_ENTRIES, {}, opts);
    expect(r.total).toBe(ALL_FIXTURE_ENTRIES.length);
    // Class 6 books first, Class 9-10 workbook later. Exampleland Grade 3 (order 3) sorts by its own order.
    expect(r.items.map((e) => e.id).slice(0, 1)).toEqual([geometryXa.id]);
  });

  it('filters by country and education board', () => {
    expect(ids(queryCatalogue(ALL_FIXTURE_ENTRIES, { facets: { country: ['XA'] } }).items)).toEqual(
      [geometryXa.id],
    );
    expect(
      ids(queryCatalogue(ALL_FIXTURE_ENTRIES, { facets: { board: ['in/fixture-board-b'] } }).items),
    ).toEqual(ids([algebra6En, algebra6Hi, science7Ur]));
  });

  it('ORs values within a facet and ANDs across facets', () => {
    const r = queryCatalogue(ALL_FIXTURE_ENTRIES, {
      facets: { level: ['in:class-6', 'in:class-7'], language: ['en'] },
    });
    expect(ids(r.items)).toEqual(ids([algebra6En, science7En]));
  });

  it('combines class, subject, language and edition filters', () => {
    const r = queryCatalogue(ALL_FIXTURE_ENTRIES, {
      facets: {
        country: ['IN'],
        level: ['in:class-7'],
        subject: ['science'],
        language: ['ur'],
        edition: ['2024-25 reprint'],
      },
    });
    expect(ids(r.items)).toEqual([science7Ur.id]);

    const none = queryCatalogue(ALL_FIXTURE_ENTRIES, {
      facets: { subject: ['science'], edition: ['1st edition'] },
    });
    expect(none.items).toEqual([]);
  });

  it('matches multi-valued fields (multi-level books, bilingual books)', () => {
    expect(
      ids(queryCatalogue(ALL_FIXTURE_ENTRIES, { facets: { level: ['in:class-10'] } }).items),
    ).toEqual([history9Workbook.id]);
    expect(
      ids(queryCatalogue(ALL_FIXTURE_ENTRIES, { facets: { language: ['hi'] } }).items),
    ).toEqual(ids([algebra6Hi, history9Workbook]));
  });

  it('filters by framework, kind and provenance', () => {
    expect(
      ids(
        queryCatalogue(ALL_FIXTURE_ENTRIES, { facets: { framework: ['fx/fixture-framework'] } })
          .items,
      ),
    ).toEqual([history9Workbook.id]);
    expect(
      ids(queryCatalogue(ALL_FIXTURE_ENTRIES, { facets: { kind: ['workbook'] } }).items),
    ).toEqual([history9Workbook.id]);
    expect(
      queryCatalogue(ALL_FIXTURE_ENTRIES, { facets: { provenance: ['verified'] } }).total,
    ).toBe(0);
  });

  it('treats an empty selection array as no filter', () => {
    expect(queryCatalogue(ALL_FIXTURE_ENTRIES, { facets: { board: [] } }).total).toBe(
      ALL_FIXTURE_ENTRIES.length,
    );
  });
});

describe('facet counts', () => {
  const countOf = (r: ReturnType<typeof queryCatalogue>, f: Facet, v: string) =>
    r.facetCounts[f].find((c) => c.value === v)?.count;

  it('match the filtered set exactly for every facet without a selection', () => {
    const selections: FacetSelection[] = [
      {},
      { country: ['IN'] },
      { board: ['in/fixture-board-a'], language: ['en'] },
      { level: ['in:class-6', 'in:class-9'] },
      { subject: ['mathematics'], edition: ['2024-25 reprint', '2nd edition'] },
    ];
    for (const facets of selections) {
      const r = queryCatalogue(ALL_FIXTURE_ENTRIES, { facets });
      for (const f of FACETS) {
        if (facets[f]?.length) continue;
        const expected = new Map<string, number>();
        for (const e of r.items)
          for (const v of new Set(facetValues(e, f))) expected.set(v, (expected.get(v) ?? 0) + 1);
        const actual = new Map(r.facetCounts[f].map((c) => [c.value, c.count]));
        expect(actual, `facet ${f} with ${JSON.stringify(facets)}`).toEqual(expected);
      }
    }
  });

  it('are disjunctive for a selected facet: they show what each value would add', () => {
    const r = queryCatalogue(ALL_FIXTURE_ENTRIES, {
      facets: { language: ['ur'], country: ['IN'] },
    });
    expect(r.total).toBe(1);
    // Within "language", counts ignore the language selection but respect country=IN.
    expect(countOf(r, 'language', 'en')).toBe(3);
    expect(countOf(r, 'language', 'hi')).toBe(2);
    expect(countOf(r, 'language', 'ur')).toBe(1);
    expect(countOf(r, 'language', 'fr')).toBeUndefined();
    expect(r.facetCounts.language.find((c) => c.value === 'ur')?.selected).toBe(true);
  });

  it('respects the text query and keeps zero-count selected values visible', () => {
    const r = queryCatalogue(ALL_FIXTURE_ENTRIES, {
      text: 'algebra',
      facets: { subject: ['history'] },
    });
    expect(r.total).toBe(0);
    expect(countOf(r, 'subject', 'mathematics')).toBe(1); // only the English title says "Algebra"
    expect(countOf(r, 'subject', 'history')).toBe(0);
  });

  it('count each entry once per value, even if a value repeats', () => {
    const dup = { ...history9Workbook, id: 'fx/dup', languages: ['en', 'en'] };
    const r = queryCatalogue([dup], {});
    expect(countOf(r, 'language', 'en')).toBe(1);
  });
});

describe('text search', () => {
  it('matches word prefixes in title, publisher, chapters and book code, case-insensitively', () => {
    expect(ids(queryCatalogue(ALL_FIXTURE_ENTRIES, { text: 'ALGEB' }).items)).toEqual([
      algebra6En.id,
    ]);
    expect(ids(queryCatalogue(ALL_FIXTURE_ENTRIES, { text: 'fractions' }).items)).toEqual(
      ids([algebra6En, algebra6Hi]),
    );
    expect(queryCatalogue(ALL_FIXTURE_ENTRIES, { text: 'fixture press' }).total).toBe(
      ALL_FIXTURE_ENTRIES.length,
    );
    expect(ids(queryCatalogue(ALL_FIXTURE_ENTRIES, { text: 'fx-0602' }).items)).toEqual([
      algebra6Hi.id,
    ]);
  });

  it('requires every token to match', () => {
    expect(
      ids(queryCatalogue(ALL_FIXTURE_ENTRIES, { text: 'example science urdu' }).items),
    ).toEqual([science7Ur.id]);
    expect(queryCatalogue(ALL_FIXTURE_ENTRIES, { text: 'example zebra' }).total).toBe(0);
  });

  it('ignores Latin diacritics but matches Devanagari as written', () => {
    expect(normaliseSearchText('Géométrie')).toBe('geometrie');
    expect(ids(queryCatalogue(ALL_FIXTURE_ENTRIES, { text: 'geometrie' }).items)).toEqual([
      geometryXa.id,
    ]);
    expect(ids(queryCatalogue(ALL_FIXTURE_ENTRIES, { text: 'बीजगणित' }).items)).toEqual([
      algebra6Hi.id,
    ]);
    expect(normaliseSearchText('बीजगणित')).toBe('बीजगणित'.normalize('NFKD'));
  });

  it('finds a book by ISBN in either form', () => {
    expect(ids(queryCatalogue(ALL_FIXTURE_ENTRIES, { text: '9780000000002' }).items)).toEqual([
      algebra6En.id,
    ]);
    expect(ids(queryCatalogue(ALL_FIXTURE_ENTRIES, { text: '978-1-00-000000-9' }).items)).toEqual([
      geometryXa.id,
    ]);
  });

  it('ranks title matches above chapter-only matches', () => {
    const r = queryCatalogue(ALL_FIXTURE_ENTRIES, { text: 'example' });
    // Every English title contains "Example"; the Hindi title does not, so it matches through chapters only.
    expect(r.items[r.items.length - 1]?.id).toBe(algebra6Hi.id);
  });
});

describe('sorting', () => {
  it('sorts by title, by level and by newest edition', () => {
    const byTitle = queryCatalogue(ALL_FIXTURE_ENTRIES, {
      sort: 'title',
      facets: { country: ['IN'] },
    }).items;
    expect(byTitle[0]?.title).toBe('Example Algebra');

    const byLevel = queryCatalogue(
      ALL_FIXTURE_ENTRIES,
      { sort: 'level', facets: { country: ['IN'] } },
      opts,
    ).items;
    expect(byLevel.map((e) => e.levelIds[0])).toEqual([
      'in:class-6',
      'in:class-6',
      'in:class-7',
      'in:class-7',
      'in:class-9',
    ]);

    const newest = queryCatalogue(ALL_FIXTURE_ENTRIES, { sort: 'edition-newest' }).items;
    expect(newest[0]?.id).toBe(geometryXa.id);
    expect(newest[newest.length - 1]?.id).toBe(history9Workbook.id);
  });
});

describe('toggleFacetValue', () => {
  it('adds and removes values and drops empty facets', () => {
    let s: FacetSelection = {};
    s = toggleFacetValue(s, 'board', 'a');
    s = toggleFacetValue(s, 'board', 'b');
    expect(s).toEqual({ board: ['a', 'b'] });
    s = toggleFacetValue(s, 'board', 'a');
    s = toggleFacetValue(s, 'board', 'b');
    expect(s).toEqual({});
  });
});
