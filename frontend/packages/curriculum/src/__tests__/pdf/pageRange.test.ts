// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { formatPageRange, parsePageRange } from '../../index';

const pages = (input: string, count = 10) => {
  const r = parsePageRange(input, count);
  if (!r.ok) throw new Error(r.error);
  return r.pages;
};

describe('parsePageRange', () => {
  it('parses single pages, ranges and lists', () => {
    expect(pages('1-3, 5')).toEqual([1, 2, 3, 5]);
    expect(pages(' 7 ')).toEqual([7]);
    expect(pages('2 - 4,9')).toEqual([2, 3, 4, 9]);
  });

  it('supports "all" and open-ended ranges', () => {
    expect(pages('all', 3)).toEqual([1, 2, 3]);
    expect(pages('ALL', 2)).toEqual([1, 2]);
    expect(pages('8-')).toEqual([8, 9, 10]);
  });

  it('deduplicates and sorts overlapping parts', () => {
    expect(pages('5, 1-3, 2-6, 5')).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('rejects malformed input and reports which part failed', () => {
    const cases: [string, number, RegExp][] = [
      ['', 0, /Enter pages/],
      ['1,,2', 1, /Empty item/],
      ['1, a', 1, /not a page or a range/],
      ['0', 0, /start at 1/],
      ['5-3', 0, /backwards/],
      ['2, 11', 1, /past the last page \(10\)/],
      ['-3', 0, /not a page or a range/],
      ['1.5', 0, /not a page or a range/],
    ];
    for (const [input, partIndex, message] of cases) {
      const r = parsePageRange(input, 10);
      expect(r.ok, input).toBe(false);
      if (!r.ok) {
        expect(r.partIndex, input).toBe(partIndex);
        expect(r.error, input).toMatch(message);
      }
    }
  });

  it('rejects documents without pages', () => {
    expect(parsePageRange('1', 0).ok).toBe(false);
  });
});

describe('formatPageRange', () => {
  it('compacts consecutive runs', () => {
    expect(formatPageRange([1, 2, 3, 5, 7, 8])).toBe('1-3, 5, 7-8');
    expect(formatPageRange([3, 1, 2, 2])).toBe('1-3');
    expect(formatPageRange([])).toBe('');
  });

  it('round-trips with parsePageRange', () => {
    for (const input of ['1-3, 5', '2, 4, 6-10', '1-10']) {
      expect(formatPageRange(pages(input))).toBe(input);
    }
  });
});
