/**
 * TEST FIXTURES: FICTIONAL DATA. NOT A REAL CATALOGUE.
 *
 * Every book, board, publisher and source here is invented for tests:
 * - Titles start with "Example" (or a translation of it) and the publisher is "Fixture Press".
 * - Boards are named "Fixture ... (fictional)".
 * - "Exampleland" uses XA, an ISO 3166 user-assigned code that no country has.
 * - Source domains use example.org, which RFC 2606 reserves.
 * - ISBNs are checksum-valid numbers generated for these tests. They do not
 *   identify these fixture books or any real book.
 * - Every entry has provenance `sample`.
 *
 * India (IN) appears only so the India structure profile (Class 1-12, medium,
 * academic session) can be tested. No real Indian board or textbook is listed.
 */
import {
  createJurisdictionRegistry,
  indiaClassLevelId,
  INDIA_LEVEL_SYSTEM,
  type CatalogueEntry,
  type CatalogueSource,
} from '../../index';

export const FIXTURE_NOTE = 'Test fixture: fictional book';

export const fixtureRegistry = createJurisdictionRegistry({
  countries: [
    { code: 'IN', name: 'India' },
    { code: 'XA', name: 'Exampleland (fictional)' },
  ],
  boards: [
    {
      id: 'in/fixture-board-a',
      countryCode: 'IN',
      name: 'Fixture Board A (fictional)',
      shortName: 'FBA',
      kind: 'national',
    },
    {
      id: 'in/fixture-board-b',
      countryCode: 'IN',
      name: 'Fixture Board B (fictional)',
      kind: 'state',
      region: 'Fixture State',
    },
    {
      id: 'xa/fixture-board',
      countryCode: 'XA',
      name: 'Fixture Exampleland Board (fictional)',
      kind: 'national',
    },
  ],
  levelSystems: [
    INDIA_LEVEL_SYSTEM,
    {
      id: 'xa:grades',
      countryCode: 'XA',
      levelNoun: 'Grade',
      levels: [1, 2, 3].map((n) => ({ id: `xa:grade-${n}`, label: `Grade ${n}`, order: n })),
    },
  ],
  subjects: [
    { id: 'mathematics', label: 'Mathematics' },
    { id: 'science', label: 'Science' },
    { id: 'history', label: 'History' },
  ],
});

const sample = { kind: 'sample', note: FIXTURE_NOTE } as const;
const none = { kind: 'none' } as const;

export const algebra6En: CatalogueEntry = {
  id: 'fx/example-algebra-6-en',
  kind: 'textbook',
  title: 'Example Algebra',
  subtitle: 'A fixture textbook',
  subjectId: 'mathematics',
  countryCode: 'IN',
  boardIds: ['in/fixture-board-a', 'in/fixture-board-b'],
  levelIds: [indiaClassLevelId(6)],
  languages: ['en'],
  publisher: 'Fixture Press',
  edition: { label: '2024-25 reprint', year: 2024 },
  isbn: '978-0-00-000000-2',
  pageCount: 40,
  chapters: [
    { id: 'front', title: 'Front matter', startPage: 1, endPage: 4 },
    {
      id: 'ch-1',
      number: '1',
      title: 'Fixture Patterns',
      startPage: 5,
      sections: [
        { id: 'ch-1-1', number: '1.1', title: 'Counting Fixtures', startPage: 5 },
        { id: 'ch-1-2', number: '1.2', title: 'Repeating Fixtures', startPage: 9 },
      ],
    },
    {
      id: 'ch-2',
      number: '2',
      title: 'Fixture Fractions',
      startPage: 15,
      endPage: 28,
      sections: [
        { id: 'ch-2-1', number: '2.1', title: 'Halves of Examples', startPage: 15, endPage: 20 },
      ],
    },
    { id: 'ch-3', number: '3', title: 'Fixture Equations', startPage: 29 },
  ],
  regional: {
    IN: {
      authorityKind: 'national-council',
      academicSession: '2024-25',
      reprintYear: 2024,
      bookCode: 'FX-0601',
    },
  },
  provenance: sample,
  access: none,
};

export const algebra6Hi: CatalogueEntry = {
  ...algebra6En,
  id: 'fx/example-algebra-6-hi',
  title: 'उदाहरण बीजगणित',
  subtitle: 'परीक्षण पुस्तक',
  languages: ['hi'],
  isbn: '978-0-00-000001-9',
  regional: {
    IN: { authorityKind: 'national-council', academicSession: '2024-25', bookCode: 'FX-0602' },
  },
};

export const science7En: CatalogueEntry = {
  id: 'fx/example-science-7-en',
  kind: 'textbook',
  title: 'Example Science',
  subjectId: 'science',
  countryCode: 'IN',
  boardIds: ['in/fixture-board-a'],
  levelIds: [indiaClassLevelId(7)],
  languages: ['en'],
  publisher: 'Fixture Press',
  edition: { label: '2023 edition', year: 2023 },
  chapters: [{ id: 'ch-1', number: '1', title: 'Fixture Plants', startPage: 1 }],
  regional: { IN: { authorityKind: 'state-council', part: { number: 1, of: 2 } } },
  provenance: sample,
  access: none,
};

export const science7Ur: CatalogueEntry = {
  ...science7En,
  id: 'fx/example-science-7-ur',
  title: 'Example Science (Urdu medium fixture)',
  boardIds: ['in/fixture-board-b'],
  languages: ['ur'],
  edition: { label: '2024-25 reprint', year: 2024 },
};

export const history9Workbook: CatalogueEntry = {
  id: 'fx/example-history-workbook',
  kind: 'workbook',
  title: 'Example History Workbook',
  subjectId: 'history',
  countryCode: 'IN',
  boardIds: [],
  frameworkId: 'fx/fixture-framework',
  levelIds: [indiaClassLevelId(9), indiaClassLevelId(10)],
  languages: ['en', 'hi'],
  publisher: 'Fixture Press',
  edition: { label: '1st edition', year: 2022 },
  chapters: [],
  provenance: sample,
  access: none,
};

export const geometryXa: CatalogueEntry = {
  id: 'fx/example-geometry-xa',
  kind: 'textbook',
  title: "Géométrie d'exemple",
  subjectId: 'mathematics',
  countryCode: 'XA',
  boardIds: ['xa/fixture-board'],
  levelIds: ['xa:grade-3'],
  languages: ['fr'],
  publisher: 'Fixture Press',
  edition: { label: '2nd edition', year: 2025 },
  isbn: '1-00-000000-1',
  chapters: [{ id: 'ch-1', number: '1', title: 'Formes fictives', startPage: 1 }],
  provenance: sample,
  access: none,
};

export const ALL_FIXTURE_ENTRIES: readonly CatalogueEntry[] = [
  algebra6En,
  algebra6Hi,
  science7En,
  science7Ur,
  history9Workbook,
  geometryXa,
];

/** A FICTIONAL source used to test the verified-entry rules. */
export const fixtureSource: CatalogueSource = {
  id: 'fx/fixture-source',
  name: 'Fixture Source (fictional)',
  authority: 'Fixture Authority (fictional)',
  countryCodes: ['IN'],
  officialDomains: ['example.org'],
  licence: {
    name: 'Fixture metadata licence (fictional)',
    termsUrl: 'https://example.org/terms',
    permitsMetadataUse: true,
    permitsRedistribution: false,
  },
  approval: { decisionRef: 'TEST-ONLY', approvedAt: '2026-11-21' },
};

export function verifiedFixture(overrides: Partial<CatalogueEntry> = {}): CatalogueEntry {
  return {
    ...science7En,
    id: 'fx/verified-example',
    title: 'Example Verified Fixture',
    provenance: {
      kind: 'verified',
      sourceId: fixtureSource.id,
      retrievedAt: '2026-11-21T00:00:00Z',
    },
    access: { kind: 'official-link', url: 'https://books.example.org/fixture' },
    ...overrides,
  };
}
