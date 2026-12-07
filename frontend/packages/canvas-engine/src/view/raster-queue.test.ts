// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { RasterQueue } from './raster-queue';

describe('RasterQueue', () => {
  it('processes items in order, first before later, within the per-call budget', () => {
    const q = new RasterQueue<string>(100);
    q.reset(['a', 'b'], ['c', 'd', 'e']);
    const seen: string[] = [];
    const cost = (x: string) => (seen.push(x), 40);
    expect(q.drain(cost)).toBe(3); // 0, 40, 80 are under 100; 120 is not
    expect(seen).toEqual(['a', 'b', 'c']);
    expect(q.pending).toBe(2);
    expect(q.drain(cost)).toBe(2);
    expect(seen).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(q.pending).toBe(0);
    expect(q.drain(cost)).toBe(0);
  });

  it('always takes at least one item, so a costly item cannot stall it', () => {
    const q = new RasterQueue<number>(10);
    q.reset([1, 2]);
    expect(q.drain(() => 1_000)).toBe(1);
    expect(q.drain(() => 1_000)).toBe(1);
    expect(q.pending).toBe(0);
  });

  it('does not charge items that had nothing to do', () => {
    const q = new RasterQueue<number>(10);
    q.reset(Array.from({ length: 50 }, (_, i) => i));
    expect(q.drain(() => 0)).toBe(50);
  });

  it('starts over on reset', () => {
    const q = new RasterQueue<string>(1);
    q.reset(['a', 'b', 'c']);
    q.drain(() => 1);
    q.reset(['x']);
    const seen: string[] = [];
    q.drain((x) => (seen.push(x), 1));
    expect(seen).toEqual(['x']);
    expect(q.pending).toBe(0);
  });
});
