import { describe, expect, it } from 'vitest';
import { defined } from '../test-support/defined';
import {
  defaultNumberLineData,
  numberLineConfigFromData,
  validateNumberLineData,
  NUMBER_LINE_LIMITS,
  type NumberLineElementData,
} from './element-data.draft';
import { numberLineJump, numberLineTicks, offsetToValue, valueToOffset } from './number-line';

const valid = (
  over: Partial<Record<keyof NumberLineElementData, unknown>> & Record<string, unknown> = {},
): unknown => ({
  ...defaultNumberLineData(),
  ...over,
});

const issuesFor = (input: unknown): string[] => {
  const r = validateNumberLineData(input);
  return r.ok ? [] : r.error.map((i) => i.path);
};

describe('CR-004 draft: number-line element data', () => {
  it('accepts the default and a full example', () => {
    expect(validateNumberLineData(defaultNumberLineData()).ok).toBe(true);
    const full = valid({
      min: -2,
      max: 2,
      majorStep: 1,
      subdivisions: 3,
      labels: 'fraction',
      jumps: [{ from: -1.5, to: 0.25, color: '#B91C1C' }],
    });
    expect(validateNumberLineData(full).ok).toBe(true);
  });

  it('round-trips through JSON (document persistence)', () => {
    const data = valid({ jumps: [{ from: 1, to: 4, color: '#0F766E' }] });
    const r = validateNumberLineData(JSON.parse(JSON.stringify(data)));
    expect(r).toEqual({ ok: true, value: data });
  });

  it('rejects persisted generated ticks: configuration only', () => {
    const r = validateNumberLineData(valid({ ticks: [{ value: 0, offset: 0 }] }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error[0]?.message).toMatch(/generated ticks are not persisted/);
  });

  it('ADR-013: rejects any direction or reversal field', () => {
    for (const key of ['direction', 'reversed']) {
      const r = validateNumberLineData(valid({ [key]: key === 'direction' ? 'rtl' : true }));
      expect(r.ok, key).toBe(false);
      if (!r.ok) expect(r.error[0]?.message).toMatch(/left to right/);
    }
  });

  it.each([
    [{ min: Number.NaN }, 'min'],
    [{ max: Number.POSITIVE_INFINITY }, 'max'],
    [{ min: 5, max: 5 }, 'max'],
    [{ min: 6, max: 5 }, 'max'],
    [{ max: 2e9 }, 'max'],
    [{ majorStep: 0 }, 'majorStep'],
    [{ majorStep: -1 }, 'majorStep'],
    [{ subdivisions: 1.5 }, 'subdivisions'],
    [{ subdivisions: 21 }, 'subdivisions'],
    [{ labels: 'roman' }, 'labels'],
    [{ color: 'red' }, 'color'],
    [{ color: '#FFF' }, 'color'],
    [{ jumps: 'none' }, 'jumps'],
    [{ jumps: [{ from: 0, to: 11, color: '#000000' }] }, 'jumps[0].to'],
    [{ jumps: [{ from: 'a', to: 1, color: '#000000' }] }, 'jumps[0].from'],
    [{ jumps: [{ from: 0, to: 1, color: '#000000', label: 'x' }] }, 'jumps[0].label'],
    [{ extra: 1 }, 'extra'],
  ])('rejects %j at %s', (over, path) => {
    expect(issuesFor(valid(over))).toContain(path);
  });

  it('rejects non-objects without throwing', () => {
    for (const bad of [null, 42, 'x', [], undefined])
      expect(validateNumberLineData(bad).ok).toBe(false);
  });

  it('enforces the tick and jump limits', () => {
    expect(issuesFor(valid({ min: 0, max: 1000, majorStep: 0.1, subdivisions: 0 }))).toContain(
      'majorStep',
    );
    const jumps = Array.from({ length: NUMBER_LINE_LIMITS.maxJumps + 1 }, () => ({
      from: 0,
      to: 1,
      color: '#000000',
    }));
    expect(issuesFor(valid({ jumps }))).toContain('jumps');
  });

  it('derives the render config from data plus the element width', () => {
    const data = defaultNumberLineData();
    expect(numberLineConfigFromData(data, 640)).toEqual({
      min: 0,
      max: 10,
      length: 640,
      step: 1,
      subdivisions: 0,
      labels: 'decimal',
    });
  });
});

describe('ADR-013: values increase left to right', () => {
  const cfg = numberLineConfigFromData(
    { ...defaultNumberLineData(), min: -5, max: 5, subdivisions: 1 },
    1000,
  );

  it('offsets strictly increase with value, from 0 at min to width at max', () => {
    expect(valueToOffset(cfg, cfg.min)).toBe(0);
    expect(valueToOffset(cfg, cfg.max)).toBe(cfg.length);
    let prev = -Infinity;
    for (let v = -5; v <= 5; v += 0.5) {
      const o = valueToOffset(cfg, v);
      expect(o).toBeGreaterThan(prev);
      prev = o;
    }
    expect(offsetToValue(cfg, 1000)).toBe(5);
  });

  it('ticks are generated in ascending value and offset order', () => {
    const ticks = numberLineTicks(cfg);
    for (let i = 1; i < ticks.length; i++) {
      expect(defined(ticks[i]).value).toBeGreaterThan(defined(ticks[i - 1]).value);
      expect(defined(ticks[i]).offset).toBeGreaterThan(defined(ticks[i - 1]).offset);
    }
  });

  it('a positive jump goes right and a negative jump goes left', () => {
    const up = numberLineJump(cfg, -1, 2);
    expect(up.endOffset).toBeGreaterThan(up.startOffset);
    const down = numberLineJump(cfg, 2, -1);
    expect(down.endOffset).toBeLessThan(down.startOffset);
  });
});
