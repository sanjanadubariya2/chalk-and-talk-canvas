// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Element } from '../model/types';
import { PAGE_ID, rect } from '../test-support/fixtures';
import {
  indicesOnTop,
  pageElementsInOrder,
  reorderIndices,
  type ReorderOp,
} from './fractional-order';
import { must } from '../util/must';

function page(...ids: string[]): Record<string, Element> {
  const keys = ['a0', 'a1', 'a2', 'a3', 'a4', 'a5'];
  return Object.fromEntries(ids.map((id, i) => [id, rect(id, { index: must(keys[i]) })]));
}

function orderAfter(els: Record<string, Element>, ids: string[], op: ReorderOp): string[] {
  const changes = reorderIndices(els, PAGE_ID, ids, op);
  const next = { ...els };
  for (const [id, index] of changes) next[id] = { ...must(next[id]), index };
  return pageElementsInOrder(next, PAGE_ID).map((e) => e.id);
}

describe('fractional ordering', () => {
  const els = page('A', 'B', 'C', 'D', 'E');

  it('brings to front and sends to back, preserving relative order', () => {
    expect(orderAfter(els, ['B', 'D'], 'bringToFront')).toEqual(['A', 'C', 'E', 'B', 'D']);
    expect(orderAfter(els, ['D', 'B'], 'sendToBack')).toEqual(['B', 'D', 'A', 'C', 'E']);
  });

  it('steps forward and backward past one neighbour', () => {
    expect(orderAfter(els, ['B'], 'bringForward')).toEqual(['A', 'C', 'B', 'D', 'E']);
    expect(orderAfter(els, ['D'], 'sendBackward')).toEqual(['A', 'B', 'D', 'C', 'E']);
  });

  it('is a no-op at the extremes and only changes moving elements', () => {
    expect(reorderIndices(els, PAGE_ID, ['E'], 'bringForward').size).toBe(0);
    expect(reorderIndices(els, PAGE_ID, ['A'], 'sendBackward').size).toBe(0);
    const changed = reorderIndices(els, PAGE_ID, ['A'], 'bringToFront');
    expect([...changed.keys()]).toEqual(['A']);
  });

  it('generates fresh indices above the current top', () => {
    const keys = indicesOnTop(els, PAGE_ID, 3);
    expect(keys).toHaveLength(3);
    expect(keys.every((k) => k > 'a4')).toBe(true);
    expect([...keys].sort()).toEqual(keys);
    expect(indicesOnTop({}, PAGE_ID, 1)).toEqual(['a0']);
  });
});
