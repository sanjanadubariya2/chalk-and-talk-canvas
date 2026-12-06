// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { boxesIntersect } from '../math/geometry';
import { worldBounds } from '../geometry/element-geometry';
import type { Element } from '../model/types';
import { PAGE_ID, rect, stroke, testGeometry, uid } from '../test-support/fixtures';
import { SpatialIndex } from './spatial-index';
import { must } from '../util/must';

/** Deterministic PRNG (mulberry32) so the brute-force comparison is reproducible. */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('SpatialIndex', () => {
  it('matches a brute-force bounds search on 2,000 random elements', () => {
    const r = rng(42);
    const elements: Record<string, Element> = {};
    for (let i = 0; i < 2000; i++) {
      const id = `e${i}`;
      elements[id] =
        i % 2 === 0
          ? stroke(id, {
              x: r() * 5000,
              y: r() * 5000,
              points: [0, 0, 0.5, r() * 200, r() * 200, 0.5],
            })
          : rect(id, {
              x: r() * 5000,
              y: r() * 5000,
              width: 1 + r() * 300,
              height: 1 + r() * 300,
              rotation: r() * 3,
            });
    }
    const index = new SpatialIndex(testGeometry);
    index.rebuild(elements);
    for (let q = 0; q < 50; q++) {
      const box = { x: r() * 5000, y: r() * 5000, width: r() * 800, height: r() * 800 };
      const expected = Object.values(elements)
        .filter((el) => boxesIntersect(must(worldBounds(el, testGeometry)), box))
        .map((e) => e.id)
        .sort();
      expect(index.searchBox(PAGE_ID, box).sort()).toEqual(expected);
    }
  });

  it('applies incremental changes and keeps pages separate', () => {
    const index = new SpatialIndex(testGeometry);
    const a = rect(uid('a'), { x: 0, y: 0 });
    const b = rect(uid('b'), { x: 0, y: 0, pageId: uid('other') });
    let elements: Record<string, Element> = { [a.id]: a, [b.id]: b };
    index.rebuild(elements);
    expect(index.searchPoint(PAGE_ID, { x: 10, y: 10 }, 1)).toEqual([uid('a')]);
    expect(index.searchPoint(uid('other'), { x: 10, y: 10 }, 1)).toEqual([uid('b')]);

    elements = { ...elements, [a.id]: { ...a, x: 1000 } };
    index.apply([uid('a')], elements);
    expect(index.searchPoint(PAGE_ID, { x: 10, y: 10 }, 1)).toEqual([]);
    expect(index.searchPoint(PAGE_ID, { x: 1010, y: 10 }, 1)).toEqual([uid('a')]);

    const rest = Object.fromEntries(Object.entries(elements).filter(([id]) => id !== uid('a')));
    index.apply([uid('a')], rest);
    expect(index.size(PAGE_ID)).toBe(0);
    expect(index.boundsOf(uid('a'))).toBeNull();
  });
});
