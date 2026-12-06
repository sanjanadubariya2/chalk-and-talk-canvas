// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { defined } from '../helpers';
import {
  addBookmark,
  addHighlight,
  addNote,
  annotationCountsByPage,
  annotationsOnPage,
  AnnotationValidationError,
  clampRect,
  emptyAnnotationSet,
  InMemoryAnnotationRepository,
  isPageBookmarked,
  mergeLineRects,
  nextBookmarkPage,
  previousBookmarkPage,
  removeAnnotation,
  sortedBookmarks,
  toggleBookmark,
  updateAnnotation,
  type AnnotationEnv,
  type DocumentRef,
} from '../../index';

function testEnv(): AnnotationEnv {
  let n = 0;
  let t = Date.UTC(2026, 10, 21, 9, 0, 0);
  return { newId: () => `a${++n}`, now: () => new Date((t += 1000)) };
}

const doc: DocumentRef = { kind: 'asset', assetId: '0193a0b0-0000-7000-8000-000000000001' };

describe('highlights', () => {
  it('adds a highlight with merged line rects and a trimmed quote', () => {
    const env = testEnv();
    const { set, annotation } = addHighlight(
      emptyAnnotationSet(doc),
      {
        page: 2,
        colour: 'yellow',
        quote: '  fixture words  ',
        rects: [
          { x: 0.1, y: 0.2, width: 0.1, height: 0.02 },
          { x: 0.2, y: 0.2, width: 0.1, height: 0.02 }, // touches the first one: merged
          { x: 0.1, y: 0.25, width: 0.3, height: 0.02 }, // next line: kept separate
        ],
      },
      env,
    );
    expect(annotation).toMatchObject({
      id: 'a1',
      kind: 'highlight',
      page: 2,
      quote: 'fixture words',
    });
    expect(annotation.rects).toHaveLength(2);
    expect(defined(annotation.rects[0]).x).toBeCloseTo(0.1);
    expect(defined(annotation.rects[0]).width).toBeCloseTo(0.2);
    expect(set.items).toHaveLength(1);
  });

  it('rejects highlights with no usable area', () => {
    expect(() =>
      addHighlight(
        emptyAnnotationSet(doc),
        { page: 1, colour: 'blue', rects: [{ x: 0.5, y: 0.5, width: 0, height: 0.1 }] },
        testEnv(),
      ),
    ).toThrow(AnnotationValidationError);
  });

  it('clamps rects into the page and normalises negative sizes', () => {
    expect(clampRect({ x: 0.9, y: -0.1, width: 0.3, height: 0.2 })).toEqual({
      x: 0.9,
      y: 0,
      width: expect.closeTo(0.1),
      height: expect.closeTo(0.1),
    });
    expect(clampRect({ x: 0.5, y: 0.5, width: -0.2, height: -0.1 })).toEqual({
      x: expect.closeTo(0.3),
      y: expect.closeTo(0.4),
      width: expect.closeTo(0.2),
      height: expect.closeTo(0.1),
    });
    expect(clampRect({ x: 2, y: 2, width: 1, height: 1 })).toBeNull();
  });

  it('merges only rects on the same line that touch', () => {
    const merged = mergeLineRects([
      { x: 0.5, y: 0.1, width: 0.1, height: 0.02 },
      { x: 0.1, y: 0.1, width: 0.1, height: 0.02 }, // same line, far apart
    ]);
    expect(merged).toHaveLength(2);
    expect(defined(merged[0]).x).toBe(0.1); // sorted by position
  });

  it('updates colour and comment, and can clear the comment', () => {
    const env = testEnv();
    const { set, annotation } = addHighlight(
      emptyAnnotationSet(doc),
      { page: 1, colour: 'yellow', rects: [{ x: 0, y: 0, width: 0.1, height: 0.1 }] },
      env,
    );
    const withComment = updateAnnotation(
      set,
      annotation.id,
      { kind: 'highlight', colour: 'pink', comment: ' remember ' },
      env,
    );
    expect(withComment.items[0]).toMatchObject({ colour: 'pink', comment: 'remember' });
    expect(defined(withComment.items[0]).updatedAt > annotation.updatedAt).toBe(true);
    const cleared = updateAnnotation(
      withComment,
      annotation.id,
      { kind: 'highlight', comment: null },
      env,
    );
    expect(cleared.items[0]).not.toHaveProperty('comment');
  });
});

describe('notes', () => {
  it('adds, edits and removes a note', () => {
    const env = testEnv();
    const { set, annotation } = addNote(
      emptyAnnotationSet(doc),
      { page: 3, anchor: { x: 0.5, y: 0.5 }, body: ' Ask about this ' },
      env,
    );
    expect(annotation.body).toBe('Ask about this');
    const edited = updateAnnotation(set, annotation.id, { kind: 'note', body: 'Changed' }, env);
    expect(edited.items[0]).toMatchObject({ body: 'Changed' });
    expect(removeAnnotation(edited, annotation.id).items).toEqual([]);
    expect(removeAnnotation(edited, 'missing')).toBe(edited);
  });

  it('rejects empty notes, anchors off the page, and kind changes', () => {
    const env = testEnv();
    expect(() =>
      addNote(emptyAnnotationSet(doc), { page: 1, anchor: { x: 0, y: 0 }, body: '   ' }, env),
    ).toThrow(AnnotationValidationError);
    expect(() =>
      addNote(emptyAnnotationSet(doc), { page: 1, anchor: { x: 1.5, y: 0 }, body: 'x' }, env),
    ).toThrow(AnnotationValidationError);
    expect(() =>
      addNote(emptyAnnotationSet(doc), { page: 0, anchor: { x: 0, y: 0 }, body: 'x' }, env),
    ).toThrow(AnnotationValidationError);
    const { set, annotation } = addNote(
      emptyAnnotationSet(doc),
      { page: 1, anchor: { x: 0, y: 0 }, body: 'x' },
      env,
    );
    expect(() =>
      updateAnnotation(set, annotation.id, { kind: 'bookmark', label: 'y' }, env),
    ).toThrow(/cannot change note/);
    expect(() => updateAnnotation(set, 'missing', { kind: 'note', body: 'y' }, env)).toThrow(
      /unknown annotation/,
    );
  });

  it('keeps markup-like text as plain text, unchanged', () => {
    const { annotation } = addNote(
      emptyAnnotationSet(doc),
      { page: 1, anchor: { x: 0, y: 0 }, body: '<img src=x onerror=alert(1)>' },
      testEnv(),
    );
    expect(annotation.body).toBe('<img src=x onerror=alert(1)>');
  });
});

describe('bookmarks', () => {
  it('defaults the label, sorts by page, and toggles', () => {
    const env = testEnv();
    let set = emptyAnnotationSet(doc);
    set = addBookmark(set, { page: 9, label: 'Exercise' }, env).set;
    set = addBookmark(set, { page: 2 }, env).set;
    expect(sortedBookmarks(set).map((b) => [b.page, b.label])).toEqual([
      [2, 'Page 2'],
      [9, 'Exercise'],
    ]);
    expect(isPageBookmarked(set, 2)).toBe(true);
    set = toggleBookmark(set, 2, env);
    expect(isPageBookmarked(set, 2)).toBe(false);
    set = toggleBookmark(set, 5, env);
    expect(sortedBookmarks(set).map((b) => b.page)).toEqual([5, 9]);
  });

  it('jumps to the next and previous bookmarks, wrapping around', () => {
    const env = testEnv();
    let set = emptyAnnotationSet(doc);
    expect(nextBookmarkPage(set, 1)).toBeUndefined();
    for (const p of [4, 10, 7]) set = addBookmark(set, { page: p }, env).set;
    expect(nextBookmarkPage(set, 1)).toBe(4);
    expect(nextBookmarkPage(set, 4)).toBe(7);
    expect(nextBookmarkPage(set, 10)).toBe(4);
    expect(previousBookmarkPage(set, 7)).toBe(4);
    expect(previousBookmarkPage(set, 4)).toBe(10);
  });
});

describe('page queries', () => {
  it('lists annotations on a page and counts by kind', () => {
    const env = testEnv();
    let set = emptyAnnotationSet(doc);
    set = addBookmark(set, { page: 1 }, env).set;
    set = addNote(set, { page: 1, anchor: { x: 0, y: 0 }, body: 'n' }, env).set;
    set = addHighlight(
      set,
      { page: 2, colour: 'green', rects: [{ x: 0, y: 0, width: 0.1, height: 0.1 }] },
      env,
    ).set;
    expect(annotationsOnPage(set, 1).map((a) => a.kind)).toEqual(['bookmark', 'note']);
    expect(annotationCountsByPage(set).get(1)).toEqual({ highlight: 0, note: 1, bookmark: 1 });
    expect(annotationCountsByPage(set).get(2)).toEqual({ highlight: 1, note: 0, bookmark: 0 });
  });
});

describe('InMemoryAnnotationRepository', () => {
  it('is honest about durability and round-trips per document', async () => {
    const repo = new InMemoryAnnotationRepository();
    expect(repo.durability).toBe('session');
    const other: DocumentRef = { kind: 'catalogue-entry', entryId: 'fx/example-algebra-6-en' };
    const { set } = addBookmark(emptyAnnotationSet(doc), { page: 3 }, testEnv());
    await repo.save(set);
    expect((await repo.load(doc)).items).toHaveLength(1);
    expect((await repo.load(other)).items).toEqual([]);
  });

  it('refuses annotations that belong to another document', async () => {
    const repo = new InMemoryAnnotationRepository();
    const other: DocumentRef = { kind: 'catalogue-entry', entryId: 'fx/x' };
    const { annotation } = addBookmark(emptyAnnotationSet(other), { page: 1 }, testEnv());
    await expect(repo.save({ document: doc, items: [annotation] })).rejects.toThrow(
      /another document/,
    );
  });
});
