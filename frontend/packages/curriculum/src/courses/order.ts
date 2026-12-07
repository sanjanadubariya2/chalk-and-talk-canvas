/**
 * Pure reordering helpers for the outline editor. The server is the source of truth for order;
 * these only build the id list to send and the optimistic outline to show meanwhile.
 */
import type { CourseOutline } from './types';

/** Moves the item at `from` to index `to` (clamped). Returns a new array; the input is unchanged. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  if (from < 0 || from >= next.length) return next;
  const target = Math.max(0, Math.min(next.length - 1, to));
  const [item] = next.splice(from, 1);
  if (item === undefined) return [...items];
  next.splice(target, 0, item);
  return next;
}

/** The ids in order after moving `id` by `delta` places, or `null` if it cannot move that way. */
export function idsAfterMove(ids: readonly string[], id: string, delta: number): string[] | null {
  const from = ids.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= ids.length || delta === 0) return null;
  return moveItem(ids, from, to);
}

/** The ids in order after dropping `id` at the position of `targetId`, or `null` if unchanged. */
export function idsAfterDrop(
  ids: readonly string[],
  id: string,
  targetId: string,
): string[] | null {
  const from = ids.indexOf(id);
  const to = ids.indexOf(targetId);
  if (from < 0 || to < 0 || from === to) return null;
  return moveItem(ids, from, to);
}

function sortByIds<T extends { id: string; position: number }>(
  items: readonly T[],
  ids: readonly string[],
): T[] {
  const rank = new Map(ids.map((id, index) => [id, index]));
  // Items the list does not name keep their relative order after the named ones.
  return [...items]
    .sort((a, b) => (rank.get(a.id) ?? ids.length) - (rank.get(b.id) ?? ids.length))
    .map((item, index) => ({ ...item, position: index }));
}

/** The outline with its units in `unitIds` order. */
export function withUnitOrder(outline: CourseOutline, unitIds: readonly string[]): CourseOutline {
  return { ...outline, units: sortByIds(outline.units, unitIds) };
}

/** The outline with one unit's lessons in `lessonIds` order. */
export function withLessonOrder(
  outline: CourseOutline,
  unitId: string,
  lessonIds: readonly string[],
): CourseOutline {
  return {
    ...outline,
    units: outline.units.map((unit) =>
      unit.id === unitId ? { ...unit, lessons: sortByIds(unit.lessons, lessonIds) } : unit,
    ),
  };
}
