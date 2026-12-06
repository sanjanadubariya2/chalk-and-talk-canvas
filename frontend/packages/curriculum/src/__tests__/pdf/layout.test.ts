// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { defined } from '../helpers';
import { layoutPages, type PageSize } from '../../index';

const A4 = { width: 595, height: 842 };
const landscape = { width: 842, height: 595 };

const pagesOf = (...sizes: { width: number; height: number }[]): PageSize[] =>
  sizes.map((s, i) => ({ pageNumber: i + 1, ...s }));

describe('layoutPages', () => {
  it('stacks pages vertically with a gap, from the origin', () => {
    const { placements, bounds } = layoutPages(pagesOf(A4, A4, A4), {
      origin: { x: 100, y: 50 },
      gap: 10,
    });
    expect(placements.map((p) => [p.x, p.y])).toEqual([
      [100, 50],
      [100, 50 + 842 + 10],
      [100, 50 + 2 * (842 + 10)],
    ]);
    expect(bounds).toEqual({ x: 100, y: 50, width: 595, height: 3 * 842 + 2 * 10 });
  });

  it('lays out horizontally', () => {
    const { placements, bounds } = layoutPages(pagesOf(A4, A4), {
      arrangement: 'horizontal',
      gap: 20,
    });
    expect(placements.map((p) => [p.x, p.y])).toEqual([
      [0, 0],
      [615, 0],
    ]);
    expect(bounds.width).toBe(595 * 2 + 20);
  });

  it('lays out a grid and centres narrower pages in their column', () => {
    const { placements, bounds } = layoutPages(pagesOf(A4, landscape, A4), {
      arrangement: 'grid',
      columns: 2,
      gap: 0,
    });
    // Column 0 is A4 wide (595); column 1 is landscape wide (842). Row 0 is 842 tall.
    expect(placements[0]).toMatchObject({ x: 0, y: 0 });
    expect(placements[1]).toMatchObject({ x: 595, y: 0, width: 842, height: 595 });
    expect(placements[2]).toMatchObject({ x: 0, y: 842 });
    expect(bounds).toEqual({ x: 0, y: 0, width: 595 + 842, height: 842 * 2 });

    const mixed = layoutPages(pagesOf(landscape, A4), { arrangement: 'vertical', gap: 0 });
    expect(defined(mixed.placements[1]).x).toBeCloseTo((842 - 595) / 2);
  });

  it("scales to a target width, keeping each page's aspect ratio", () => {
    const { placements } = layoutPages(pagesOf(A4, landscape), { targetWidth: 1000, gap: 0 });
    expect(defined(placements[0]).width).toBe(1000);
    expect(defined(placements[0]).height).toBeCloseTo((842 / 595) * 1000);
    expect(defined(placements[1]).width).toBe(1000);
    expect(defined(placements[1]).height).toBeCloseTo((595 / 842) * 1000);
  });

  it('applies a uniform scale factor', () => {
    const { placements } = layoutPages(pagesOf(A4), { scale: 2 });
    expect(placements[0]).toMatchObject({ width: 1190, height: 1684 });
  });

  it('keeps page numbers, so non-contiguous selections are preserved', () => {
    const { placements } = layoutPages([
      { pageNumber: 3, ...A4 },
      { pageNumber: 7, ...A4 },
    ]);
    expect(placements.map((p) => p.pageNumber)).toEqual([3, 7]);
  });

  it('handles an empty selection and rejects invalid sizes or options', () => {
    expect(layoutPages([]).placements).toEqual([]);
    expect(layoutPages([]).bounds).toMatchObject({ width: 0, height: 0 });
    expect(() => layoutPages(pagesOf({ width: 0, height: 10 }))).toThrow(RangeError);
    expect(() => layoutPages(pagesOf(A4), { targetWidth: -1 })).toThrow(RangeError);
    expect(() => layoutPages(pagesOf(A4), { scale: 0 })).toThrow(RangeError);
  });
});
