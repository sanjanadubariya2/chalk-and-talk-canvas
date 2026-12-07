// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { idsAfterDrop, idsAfterMove, moveItem, withLessonOrder, withUnitOrder } from '../../index';
import type { CourseOutline } from '../../index';

const outline: CourseOutline = {
  id: 'c',
  title: 'Course',
  description: '',
  subject: null,
  gradeLevel: null,
  unitCount: 2,
  createdAt: 't',
  updatedAt: 't',
  units: [
    {
      id: 'u1',
      courseId: 'c',
      title: 'One',
      position: 0,
      lessons: [
        { id: 'l1', title: 'A', position: 0, boardId: null, durationMinutes: null },
        { id: 'l2', title: 'B', position: 1, boardId: null, durationMinutes: 40 },
      ],
    },
    { id: 'u2', courseId: 'c', title: 'Two', position: 1, lessons: [] },
  ],
};

describe('reorder helpers', () => {
  it('moves an item without changing the input', () => {
    const items = ['a', 'b', 'c'];
    expect(moveItem(items, 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveItem(items, 2, -5)).toEqual(['c', 'a', 'b']);
    expect(moveItem(items, 7, 0)).toEqual(['a', 'b', 'c']);
    expect(items).toEqual(['a', 'b', 'c']);
  });

  it('refuses moves past either end', () => {
    expect(idsAfterMove(['a', 'b'], 'a', -1)).toBeNull();
    expect(idsAfterMove(['a', 'b'], 'b', 1)).toBeNull();
    expect(idsAfterMove(['a', 'b'], 'x', 1)).toBeNull();
    expect(idsAfterMove(['a', 'b'], 'a', 1)).toEqual(['b', 'a']);
  });

  it('drops onto another item, and ignores a drop on itself', () => {
    expect(idsAfterDrop(['a', 'b', 'c'], 'c', 'a')).toEqual(['c', 'a', 'b']);
    expect(idsAfterDrop(['a', 'b', 'c'], 'a', 'c')).toEqual(['b', 'c', 'a']);
    expect(idsAfterDrop(['a', 'b'], 'a', 'a')).toBeNull();
  });

  it('reorders units and renumbers positions', () => {
    const next = withUnitOrder(outline, ['u2', 'u1']);
    expect(next.units.map((u) => [u.id, u.position])).toEqual([
      ['u2', 0],
      ['u1', 1],
    ]);
    expect(outline.units[0]?.id).toBe('u1');
  });

  it('reorders the lessons of one unit only', () => {
    const next = withLessonOrder(outline, 'u1', ['l2', 'l1']);
    expect(next.units[0]?.lessons.map((l) => [l.id, l.position])).toEqual([
      ['l2', 0],
      ['l1', 1],
    ]);
    expect(next.units[1]).toBe(outline.units[1]);
  });
});
