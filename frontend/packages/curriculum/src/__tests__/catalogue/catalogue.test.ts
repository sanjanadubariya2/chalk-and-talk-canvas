// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  catalogueEntrySchema,
  catalogueStatus,
  CONFIGURED_SOURCES,
  createCatalogue,
  EMPTY_CATALOGUE,
  isSampleEntry,
  isUrlOnOfficialDomain,
} from '../../index';
import {
  algebra6En,
  ALL_FIXTURE_ENTRIES,
  fixtureRegistry,
  fixtureSource,
  verifiedFixture,
} from '../__fixtures__/catalogue.fixture';

describe('shipped catalogue', () => {
  it('ships no sources and no records', () => {
    expect(CONFIGURED_SOURCES).toEqual([]);
    expect(EMPTY_CATALOGUE.entries).toEqual([]);
    expect(catalogueStatus(EMPTY_CATALOGUE)).toEqual({
      state: 'no-source-configured',
      message: 'No catalogue source configured',
    });
  });

  it('every fixture is marked as sample data', () => {
    for (const e of ALL_FIXTURE_ENTRIES) {
      expect(isSampleEntry(e)).toBe(true);
      expect(e.publisher).toBe('Fixture Press');
    }
  });
});

describe('catalogue entry schema', () => {
  it('accepts every fixture', () => {
    for (const e of ALL_FIXTURE_ENTRIES)
      expect(catalogueEntrySchema.safeParse(e).success).toBe(true);
  });

  it('rejects an invalid ISBN, an empty level list, a bad language tag and reversed chapter pages', () => {
    const bad = [
      { ...algebra6En, isbn: '978-0-00-000000-3' },
      { ...algebra6En, levelIds: [] },
      { ...algebra6En, languages: ['English'] },
      { ...algebra6En, chapters: [{ id: 'c', title: 'C', startPage: 9, endPage: 3 }] },
      { ...algebra6En, access: { kind: 'official-link', url: 'http://example.org/x' } },
    ];
    for (const e of bad) expect(catalogueEntrySchema.safeParse(e).success).toBe(false);
  });
});

describe('createCatalogue integrity rules', () => {
  it('rejects sample entries unless explicitly allowed', () => {
    const strict = createCatalogue({ entries: [algebra6En], sources: [] });
    expect(strict.entries).toHaveLength(0);
    expect(strict.rejected[0]?.problems).toContain(
      'sample entries are not allowed in this catalogue',
    );

    const relaxed = createCatalogue({
      entries: [algebra6En],
      sources: [],
      allowSampleEntries: true,
    });
    expect(relaxed.entries).toHaveLength(1);
    expect(catalogueStatus(relaxed)).toEqual({ state: 'ready', entryCount: 1, sampleOnly: true });
  });

  it('does not let a sample entry link to real content', () => {
    const c = createCatalogue({
      entries: [
        { ...algebra6En, access: { kind: 'official-link', url: 'https://example.org/book' } },
      ],
      sources: [fixtureSource],
      allowSampleEntries: true,
    });
    expect(c.rejected[0]?.problems).toContain(
      'sample entries must not link to or attach real content',
    );
  });

  it('accepts a verified entry from a registered source with an official-domain link', () => {
    const c = createCatalogue({
      entries: [verifiedFixture()],
      sources: [fixtureSource],
      registry: fixtureRegistry,
    });
    expect(c.rejected).toEqual([]);
    expect(c.getEntry('fx/verified-example')?.title).toBe('Example Verified Fixture');
    expect(catalogueStatus(c)).toEqual({ state: 'ready', entryCount: 1, sampleOnly: false });
  });

  it('rejects verified entries from unknown sources, off-domain links and redistribution without a licence', () => {
    const c = createCatalogue({
      entries: [
        verifiedFixture({
          id: 'fx/a',
          provenance: {
            kind: 'verified',
            sourceId: 'fx/unknown',
            retrievedAt: '2026-11-21T00:00:00Z',
          },
        }),
        verifiedFixture({
          id: 'fx/b',
          access: { kind: 'official-link', url: 'https://example.org.attacker.test/x' },
        }),
        verifiedFixture({
          id: 'fx/c',
          access: { kind: 'licensed-asset', assetId: '0193a0b0-0000-7000-8000-000000000000' },
        }),
        verifiedFixture({ id: 'fx/d', countryCode: 'XA', boardIds: [], levelIds: ['xa:grade-1'] }),
      ],
      sources: [fixtureSource],
      registry: fixtureRegistry,
    });
    expect(c.entries).toHaveLength(0);
    const byId = Object.fromEntries(c.rejected.map((r) => [r.id, r.problems.join(' | ')]));
    expect(byId['fx/a']).toMatch(/unknown source/);
    expect(byId['fx/b']).toMatch(/not on an official domain/);
    expect(byId['fx/c']).toMatch(/does not permit redistribution/);
    expect(byId['fx/d']).toMatch(/does not cover country XA/);
  });

  it('checks board, level and subject ids against the registry', () => {
    const c = createCatalogue({
      entries: [
        { ...algebra6En, id: 'fx/x1', boardIds: ['in/no-such-board'] },
        { ...algebra6En, id: 'fx/x2', boardIds: ['xa/fixture-board'] },
        { ...algebra6En, id: 'fx/x3', levelIds: ['in:class-13'] },
        { ...algebra6En, id: 'fx/x4', subjectId: 'astrology' },
      ],
      sources: [],
      registry: fixtureRegistry,
      allowSampleEntries: true,
    });
    const problems = c.rejected.flatMap((r) => r.problems).join('\n');
    expect(problems).toMatch(/unknown board "in\/no-such-board"/);
    expect(problems).toMatch(/board "xa\/fixture-board" belongs to XA, not IN/);
    expect(problems).toMatch(/unknown level "in:class-13"/);
    expect(problems).toMatch(/unknown subject "astrology"/);
  });

  it('rejects duplicate ids, duplicate chapter ids and chapters past the last page', () => {
    const c = createCatalogue({
      entries: [
        algebra6En,
        algebra6En,
        {
          ...algebra6En,
          id: 'fx/dup-ch',
          chapters: [
            { id: 'a', title: 'A' },
            { id: 'a', title: 'A again' },
          ],
        },
        {
          ...algebra6En,
          id: 'fx/long',
          chapters: [{ id: 'a', title: 'A', startPage: 30, endPage: 99 }],
        },
      ],
      sources: [],
      allowSampleEntries: true,
    });
    expect(c.entries.map((e) => e.id)).toEqual([algebra6En.id]);
    const problems = c.rejected.flatMap((r) => r.problems).join('\n');
    expect(problems).toMatch(/duplicate entry id/);
    expect(problems).toMatch(/duplicate chapter id "a"/);
    expect(problems).toMatch(/ends after the last page \(40\)/);
  });

  it('reports schema failures with the record id instead of throwing', () => {
    const c = createCatalogue({ entries: [{ id: 'fx/broken', title: '' }, 42], sources: [] });
    expect(c.rejected).toHaveLength(2);
    expect(c.rejected[0]?.id).toBe('fx/broken');
    expect(c.rejected[1]?.id).toBeUndefined();
  });
});

describe('isUrlOnOfficialDomain', () => {
  it('allows https on the domain or a subdomain only', () => {
    expect(isUrlOnOfficialDomain('https://example.org/a', ['example.org'])).toBe(true);
    expect(isUrlOnOfficialDomain('https://books.example.org/a', ['example.org'])).toBe(true);
    expect(isUrlOnOfficialDomain('http://example.org/a', ['example.org'])).toBe(false);
    expect(isUrlOnOfficialDomain('https://notexample.org/a', ['example.org'])).toBe(false);
    expect(isUrlOnOfficialDomain('https://example.org.evil.test/a', ['example.org'])).toBe(false);
    expect(isUrlOnOfficialDomain('https://user:pw@example.org/a', ['example.org'])).toBe(false);
    expect(isUrlOnOfficialDomain('not a url', ['example.org'])).toBe(false);
  });
});
