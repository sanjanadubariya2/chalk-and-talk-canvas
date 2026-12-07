// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { EngineCore } from '../engine-core';
import { createUuidV7Generator } from '../model/ids';
import { toJson } from '../model/serialize';
import { LIMITS } from '../model/types';
import { documentByteLength, validateDocument } from '../model/validate';
import {
  cameraAt,
  checkBudgets,
  elementsScene,
  handwritingScene,
  perfScene,
  seededRandom,
  summarise,
} from './scenes';

describe('performance scenes', () => {
  it('builds a valid 10,000-element page within the v1 limits', () => {
    const scene = elementsScene();
    const els = Object.values(scene.doc.elements);
    expect(els).toHaveLength(LIMITS.maxElementsPerPage);
    expect(new Set(els.map((e) => e.type))).toEqual(new Set(['shape', 'line', 'stroke', 'text']));
    expect(validateDocument(scene.doc).ok).toBe(true);
    expect(documentByteLength(scene.doc)).toBeLessThanOrEqual(LIMITS.maxDocumentBytes);
    for (const el of els) {
      expect(el.x).toBeGreaterThanOrEqual(0);
      expect(el.x).toBeLessThan(scene.world.width);
      expect(el.y).toBeLessThan(scene.world.height);
    }
  });

  it('builds a valid 2,000-stroke handwriting page inside its page area', () => {
    const scene = handwritingScene();
    const els = Object.values(scene.doc.elements);
    expect(els).toHaveLength(2_000);
    expect(els.every((e) => e.type === 'stroke' && e.tool === 'pen')).toBe(true);
    expect(validateDocument(scene.doc).ok).toBe(true);
    expect(documentByteLength(scene.doc)).toBeLessThanOrEqual(LIMITS.maxDocumentBytes);
    for (const el of els) {
      expect(el.x).toBeLessThan(scene.world.width);
      expect(el.y).toBeLessThan(scene.world.height);
    }
  });

  it('is deterministic: the same scene serialises to the same bytes', () => {
    expect(toJson(perfScene('handwriting2k').doc)).toBe(toJson(handwritingScene().doc));
    expect(toJson(elementsScene(500).doc)).toBe(toJson(elementsScene(500).doc));
  });

  it('loads into EngineCore and answers hit-tests', () => {
    const scene = elementsScene(1_000);
    const engine = new EngineCore(
      scene.doc,
      { measureText: (el) => ({ width: el.fontSize * 4, height: el.fontSize * 1.2 }) },
      createUuidV7Generator(),
    );
    // Cell 0 holds a filled rectangle at (6, 6) of 44 × 28.
    expect(engine.elementAt(scene.pageId, { x: 20, y: 20 }, 2)?.type).toBe('shape');
    expect(engine.elementsInBox(scene.pageId, { x: 0, y: 0, width: 600, height: 40 })).toHaveLength(
      10,
    );
  });
});

describe('performance statistics', () => {
  it('summarises with nearest-rank percentiles', () => {
    const xs = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(summarise(xs)).toEqual({ n: 100, avg: 50.5, p50: 50, p95: 95, p99: 99, max: 100 });
    expect(summarise([3])).toEqual({ n: 1, avg: 3, p50: 3, p95: 3, p99: 3, max: 3 });
    expect(summarise([])).toEqual({ n: 0, avg: 0, p50: 0, p95: 0, p99: 0, max: 0 });
  });

  it('checks budgets and fails a missing value', () => {
    const results = { elements10k: { hitTest: { point: { p95: 0.2 } } } };
    const checks = checkBudgets(results, [
      { scenario: 'elements10k', path: 'hitTest.point.p95', max: 0.5 },
      { scenario: 'elements10k', path: 'hitTest.point.p99', max: 0.5 },
      { scenario: 'handwriting2k', path: 'hitTest.point.p95', max: 0.5 },
    ]);
    expect(checks.map((c) => [c.value, c.ok])).toEqual([
      [0.2, true],
      [null, false],
      [null, false],
    ]);
    expect(
      checkBudgets(results, [{ scenario: 'elements10k', path: 'hitTest.point.p95', max: 0.1 }])[0]
        ?.ok,
    ).toBe(false);
  });

  it('keeps the camera over the content with zoom between 0.25 and 2', () => {
    const world = { width: 6000, height: 4000 };
    for (let t = 0; t < 30; t += 0.37) {
      const c = cameraAt(t, { width: 1280, height: 720 }, world);
      expect(c.zoom).toBeGreaterThanOrEqual(0.25 - 1e-9);
      expect(c.zoom).toBeLessThanOrEqual(2 + 1e-9);
      const centre = { x: c.x + 640 / c.zoom, y: c.y + 360 / c.zoom };
      expect(centre.x).toBeGreaterThan(0);
      expect(centre.x).toBeLessThan(world.width);
      expect(centre.y).toBeGreaterThan(0);
      expect(centre.y).toBeLessThan(world.height);
    }
  });

  it('seeds a reproducible random sequence', () => {
    const a = seededRandom(5);
    const b = seededRandom(5);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});
