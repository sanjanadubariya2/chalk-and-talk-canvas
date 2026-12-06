// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { bitmapBytes, quantiseRenderScale, RenderCache, renderCacheKey } from '../../index';

describe('RenderCache', () => {
  it('evicts least recently used entries to stay within budget', () => {
    const evicted: string[] = [];
    const cache = new RenderCache<string>({ budgetBytes: 100, onEvict: (k) => evicted.push(k) });
    cache.set('a', 'A', 40);
    cache.set('b', 'B', 40);
    expect(cache.get('a')).toBe('A'); // a becomes most recent
    cache.set('c', 'C', 40); // must evict b
    expect(evicted).toEqual(['b']);
    expect(cache.keys()).toEqual(['a', 'c']);
    expect(cache.bytesUsed).toBe(80);
  });

  it('never exceeds its budget under a random workload', () => {
    let seed = 42;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    const live = new Set<string>();
    const cache = new RenderCache<number>({ budgetBytes: 1000, onEvict: (k) => live.delete(k) });
    for (let i = 0; i < 5000; i++) {
      const key = `k${Math.floor(rand() * 50)}`;
      const op = rand();
      if (op < 0.6) {
        const stored = cache.set(key, i, Math.floor(rand() * 400));
        if (stored) live.add(key);
      } else if (op < 0.9) {
        cache.get(key);
      } else {
        cache.delete(key);
      }
      expect(cache.bytesUsed).toBeLessThanOrEqual(1000);
      expect(cache.size).toBe(live.size);
    }
  });

  it('refuses items larger than the budget and releases them', () => {
    const evicted: string[] = [];
    const cache = new RenderCache<string>({ budgetBytes: 10, onEvict: (k) => evicted.push(k) });
    cache.set('small', 's', 5);
    expect(cache.set('huge', 'h', 11)).toBe(false);
    expect(cache.has('huge')).toBe(false);
    expect(cache.has('small')).toBe(true);
    expect(evicted).toEqual(['huge']);
  });

  it('releases the old value when a key is replaced', () => {
    const evicted: string[] = [];
    const cache = new RenderCache<string>({
      budgetBytes: 100,
      onEvict: (_k, v) => evicted.push(v),
    });
    cache.set('a', 'old', 30);
    cache.set('a', 'new', 50);
    expect(evicted).toEqual(['old']);
    expect(cache.bytesUsed).toBe(50);
    expect(cache.get('a')).toBe('new');
  });

  it('deletes by prefix and clears, releasing everything', () => {
    const evicted: string[] = [];
    const cache = new RenderCache<string>({ budgetBytes: 100, onEvict: (k) => evicted.push(k) });
    cache.set(renderCacheKey('doc1', 1, 1), 'x', 10);
    cache.set(renderCacheKey('doc1', 2, 1), 'x', 10);
    cache.set(renderCacheKey('doc2', 1, 1), 'x', 10);
    expect(cache.deleteByPrefix('doc1#')).toBe(2);
    expect(cache.size).toBe(1);
    cache.clear();
    expect(cache.size).toBe(0);
    expect(cache.bytesUsed).toBe(0);
    expect(evicted).toHaveLength(3);
  });

  it('validates its options', () => {
    expect(() => new RenderCache({ budgetBytes: 0 })).toThrow(RangeError);
    const cache = new RenderCache({ budgetBytes: 10 });
    expect(() => cache.set('a', 1, -1)).toThrow(RangeError);
    expect(() => cache.set('a', 1, Number.NaN)).toThrow(RangeError);
  });
});

describe('render keys and sizes', () => {
  it('quantises scale upwards to quarter steps, so nearby zoom levels share a render', () => {
    expect(quantiseRenderScale(1)).toBe(1);
    expect(quantiseRenderScale(1.01)).toBe(1.25);
    expect(quantiseRenderScale(1.2)).toBe(1.25);
    expect(renderCacheKey('d', 3, 1.1)).toBe(renderCacheKey('d', 3, 1.2));
    expect(renderCacheKey('d', 3, 1.1)).not.toBe(renderCacheKey('d', 3, 1.3));
    expect(() => quantiseRenderScale(0)).toThrow(RangeError);
  });

  it('computes RGBA bitmap bytes', () => {
    expect(bitmapBytes(100, 50)).toBe(20000);
    expect(bitmapBytes(10.2, 10)).toBe(11 * 10 * 4);
  });
});
