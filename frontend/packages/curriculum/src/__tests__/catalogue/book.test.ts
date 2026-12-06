// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { defined } from '../helpers';
import {
  adjacentChapters,
  chapterAtPage,
  chapterLabel,
  chapterPageRange,
  chapterTrail,
  findChapter,
  flattenChapters,
} from '../../index';
import { algebra6En, history9Workbook } from '../__fixtures__/catalogue.fixture';

describe('chapter navigation', () => {
  it('flattens chapters in document order with depth and ancestors', () => {
    const flat = flattenChapters(algebra6En.chapters);
    expect(flat.map((f) => `${'  '.repeat(f.depth)}${f.chapter.id}`)).toEqual([
      'front',
      'ch-1',
      '  ch-1-1',
      '  ch-1-2',
      'ch-2',
      '  ch-2-1',
      'ch-3',
    ]);
    expect(findChapter(algebra6En, 'ch-1-2')?.ancestorIds).toEqual(['ch-1']);
    expect(findChapter(algebra6En, 'nope')).toBeUndefined();
  });

  it('builds a breadcrumb trail for nested sections', () => {
    expect(chapterTrail(algebra6En, 'ch-2-1').map((c) => c.id)).toEqual(['ch-2', 'ch-2-1']);
    expect(chapterTrail(algebra6En, 'nope')).toEqual([]);
  });

  it('finds previous and next chapters at the same depth, crossing chapter boundaries for sections', () => {
    expect(adjacentChapters(algebra6En, 'ch-2')).toMatchObject({
      previous: { id: 'ch-1' },
      next: { id: 'ch-3' },
    });
    expect(adjacentChapters(algebra6En, 'front').previous).toBeUndefined();
    expect(adjacentChapters(algebra6En, 'ch-3').next).toBeUndefined();
    expect(adjacentChapters(algebra6En, 'ch-1-2')).toMatchObject({
      previous: { id: 'ch-1-1' },
      next: { id: 'ch-2-1' },
    });
    expect(adjacentChapters(algebra6En, 'missing')).toEqual({
      previous: undefined,
      next: undefined,
    });
  });

  it('infers missing end pages from the next chapter or the page count', () => {
    expect(chapterPageRange(algebra6En, 'ch-1')).toEqual({ start: 5, end: 14 });
    expect(chapterPageRange(algebra6En, 'ch-1-1')).toEqual({ start: 5, end: 8 });
    expect(chapterPageRange(algebra6En, 'ch-1-2')).toEqual({ start: 9, end: 14 });
    expect(chapterPageRange(algebra6En, 'ch-2')).toEqual({ start: 15, end: 28 });
    expect(chapterPageRange(algebra6En, 'ch-3')).toEqual({ start: 29, end: 40 });
  });

  it('returns undefined for chapters without page numbers', () => {
    const noPages = { ...algebra6En, chapters: [{ id: 'x', title: 'X' }] };
    expect(chapterPageRange(noPages, 'x')).toBeUndefined();
    expect(chapterAtPage(noPages, 1)).toBeUndefined();
  });

  it('finds the deepest chapter at a page', () => {
    expect(chapterAtPage(algebra6En, 2)?.id).toBe('front');
    expect(chapterAtPage(algebra6En, 10)?.id).toBe('ch-1-2');
    expect(chapterAtPage(algebra6En, 18)?.id).toBe('ch-2-1');
    expect(chapterAtPage(algebra6En, 25)?.id).toBe('ch-2'); // after the section ends, still in the chapter
    expect(chapterAtPage(algebra6En, 40)?.id).toBe('ch-3');
    expect(chapterAtPage(algebra6En, 41)).toBeUndefined();
    expect(chapterAtPage(history9Workbook, 1)).toBeUndefined();
  });

  it('labels chapters with a number when present', () => {
    expect(chapterLabel(defined(algebra6En.chapters[1]))).toBe('Chapter 1: Fixture Patterns');
    expect(chapterLabel(defined(algebra6En.chapters[0]))).toBe('Front matter');
    expect(chapterLabel(defined(algebra6En.chapters[2]), 'Unit')).toBe('Unit 2: Fixture Fractions');
  });
});
