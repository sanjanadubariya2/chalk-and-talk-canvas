// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { defined } from '../helpers';
import {
  libraryBreadcrumbs,
  libraryPathToFacets,
  libraryView,
  normaliseLibraryPath,
  queryCatalogue,
  UNASSIGNED_BOARD,
} from '../../index';
import {
  algebra6En,
  algebra6Hi,
  ALL_FIXTURE_ENTRIES,
  fixtureRegistry,
  history9Workbook,
} from '../__fixtures__/catalogue.fixture';

const nodes = (v: ReturnType<typeof libraryView>) =>
  v.children.map((c) => [c.value, c.label, c.count]);

describe('library navigation', () => {
  it('starts at countries, labelled from the registry', () => {
    const v = libraryView(ALL_FIXTURE_ENTRIES, {}, fixtureRegistry);
    expect(v.childLevel).toBe('country');
    expect(nodes(v)).toEqual([
      ['XA', 'Exampleland (fictional)', 1],
      ['IN', 'India', 5],
    ]);
    expect(v.breadcrumbs).toEqual([{ label: 'Library', path: {} }]);
  });

  it('lists boards in a country, counting multi-board books under each, and unassigned books last', () => {
    const v = libraryView(ALL_FIXTURE_ENTRIES, { countryCode: 'IN' }, fixtureRegistry);
    expect(v.childLevel).toBe('board');
    expect(nodes(v)).toEqual([
      ['in/fixture-board-a', 'FBA', 3],
      ['in/fixture-board-b', 'Fixture Board B (fictional)', 3],
      [UNASSIGNED_BOARD, 'Not assigned to a board', 1],
    ]);
  });

  it('lists classes in level order, then subjects, then books', () => {
    const levels = libraryView(
      ALL_FIXTURE_ENTRIES,
      { countryCode: 'IN', boardId: 'in/fixture-board-a' },
      fixtureRegistry,
    );
    expect(levels.childLevel).toBe('level');
    expect(levels.children.map((c) => c.label)).toEqual(['Class 6', 'Class 7']);

    const subjects = libraryView(
      ALL_FIXTURE_ENTRIES,
      defined(levels.children[0]).path,
      fixtureRegistry,
    );
    expect(subjects.childLevel).toBe('subject');
    expect(nodes(subjects)).toEqual([['mathematics', 'Mathematics', 2]]);

    const books = libraryView(
      ALL_FIXTURE_ENTRIES,
      defined(subjects.children[0]).path,
      fixtureRegistry,
    );
    expect(books.childLevel).toBe('book');
    expect(books.books.map((b) => b.id)).toEqual([algebra6En.id, algebra6Hi.id]);
    expect(books.breadcrumbs.map((b) => b.label)).toEqual([
      'Library',
      'India',
      'FBA',
      'Class 6',
      'Mathematics',
    ]);
  });

  it('navigates unassigned books and multi-level books', () => {
    const v = libraryView(
      ALL_FIXTURE_ENTRIES,
      { countryCode: 'IN', boardId: UNASSIGNED_BOARD },
      fixtureRegistry,
    );
    expect(v.children.map((c) => c.label)).toEqual(['Class 9', 'Class 10']);
    const leaf = libraryView(
      ALL_FIXTURE_ENTRIES,
      {
        countryCode: 'IN',
        boardId: UNASSIGNED_BOARD,
        levelId: 'in:class-10',
        subjectId: 'history',
      },
      fixtureRegistry,
    );
    expect(leaf.books.map((b) => b.id)).toEqual([history9Workbook.id]);
  });

  it('ignores path segments after a gap', () => {
    expect(normaliseLibraryPath({ countryCode: 'IN', levelId: 'in:class-6' })).toEqual({
      countryCode: 'IN',
    });
    expect(normaliseLibraryPath({ boardId: 'x' })).toEqual({});
  });

  it('works without a registry by falling back to ids as labels', () => {
    const v = libraryView(ALL_FIXTURE_ENTRIES, { countryCode: 'XA' });
    expect(nodes(v)).toEqual([['xa/fixture-board', 'xa/fixture-board', 1]]);
    expect(libraryBreadcrumbs({ countryCode: 'XA' }).map((b) => b.label)).toEqual([
      'Library',
      'XA',
    ]);
  });

  it('shows an empty view for an empty catalogue', () => {
    const v = libraryView([], {}, fixtureRegistry);
    expect(v.children).toEqual([]);
    expect(v.books).toEqual([]);
  });

  it('agrees with faceted filtering: browsing a path equals querying its facets', () => {
    const path = {
      countryCode: 'IN',
      boardId: 'in/fixture-board-b',
      levelId: 'in:class-7',
      subjectId: 'science',
    };
    const browsed = libraryView(ALL_FIXTURE_ENTRIES, path, fixtureRegistry)
      .books.map((b) => b.id)
      .sort();
    const filtered = queryCatalogue(ALL_FIXTURE_ENTRIES, { facets: libraryPathToFacets(path) })
      .items.map((b) => b.id)
      .sort();
    expect(browsed).toEqual(filtered);
  });
});
