// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readPageSelection, togglePage } from '../../index';

describe('Library reader page selection', () => {
  it('reads a valid selection', () => {
    expect(readPageSelection('1-3, 5', 10)).toEqual({ ok: true, pages: [1, 2, 3, 5] });
    expect(readPageSelection('all', 3)).toEqual({ ok: true, pages: [1, 2, 3] });
  });

  it('explains an unreadable selection', () => {
    const result = readPageSelection('1-12', 5);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('Page 12 is past the last page (5)');
    expect(readPageSelection('', 5).ok).toBe(false);
  });

  it('refuses more than 100 pages at a time', () => {
    const result = readPageSelection('all', 101);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('Choose at most 100 pages at a time.');
    expect(readPageSelection('1-100', 101).ok).toBe(true);
  });

  it('adds and removes a page through the checkbox', () => {
    expect(togglePage('1', 5, 2, true)).toBe('1-2');
    expect(togglePage('1-3, 5', 5, 2, false)).toBe('1, 3, 5');
    expect(togglePage('all', 3, 3, false)).toBe('1-2');
    expect(togglePage('1', 5, 1, false)).toBe('');
  });

  it('treats an unreadable selection as empty when a page is ticked', () => {
    expect(togglePage('1-x', 5, 4, true)).toBe('4');
  });
});
