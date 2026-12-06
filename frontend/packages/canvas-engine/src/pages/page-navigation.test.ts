// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { PAGE_ID, docWith, rect } from '../test-support/fixtures';
import {
  adjacentPage,
  movePage,
  pageAfterDelete,
  pageElementCount,
  resolveActivePage,
} from './page-navigation';

describe('page navigation', () => {
  it('chooses the next page after delete, or the previous when deleting the last', () => {
    expect(pageAfterDelete(['a', 'b', 'c'], 'b')).toBe('c');
    expect(pageAfterDelete(['a', 'b', 'c'], 'c')).toBe('b');
    expect(pageAfterDelete(['a'], 'a')).toBeNull();
  });

  it('resolves URL page ids and steps between pages', () => {
    const doc = docWith(rect('x'));
    expect(resolveActivePage(doc, 'missing')).toBe(PAGE_ID);
    expect(resolveActivePage(doc, PAGE_ID)).toBe(PAGE_ID);
    expect(adjacentPage(doc, PAGE_ID, 1)).toBeNull();
    expect(pageElementCount(doc, PAGE_ID)).toBe(1);
  });

  it('moves a page within the order', () => {
    expect(movePage(['a', 'b', 'c'], 'a', 2)).toEqual(['b', 'c', 'a']);
    expect(movePage(['a', 'b', 'c'], 'c', 0)).toEqual(['c', 'a', 'b']);
    expect(movePage(['a', 'b'], 'zz', 0)).toEqual(['a', 'b']);
  });
});
