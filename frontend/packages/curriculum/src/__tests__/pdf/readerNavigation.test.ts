// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  canGoNext,
  canGoPrevious,
  createReaderState,
  fitScale,
  MAX_ZOOM,
  MIN_ZOOM,
  readerReducer,
  type ReaderAction,
  type ReaderState,
} from '../../index';

const run = (state: ReaderState, ...actions: ReaderAction[]) =>
  actions.reduce(readerReducer, state);
const A4 = { width: 595, height: 842 };

describe('reader page navigation', () => {
  it('moves between pages and clamps at both ends', () => {
    const s = createReaderState(3);
    expect(s.page).toBe(1);
    expect(canGoPrevious(s)).toBe(false);
    expect(run(s, { type: 'previous' }).page).toBe(1);
    expect(run(s, { type: 'next' }, { type: 'next' }, { type: 'next' }).page).toBe(3);
    expect(canGoNext(run(s, { type: 'last' }))).toBe(false);
    expect(run(s, { type: 'last' }, { type: 'first' }).page).toBe(1);
  });

  it('clamps goto to valid pages, including bad numbers', () => {
    const s = createReaderState(10);
    expect(run(s, { type: 'goto', page: 7 }).page).toBe(7);
    expect(run(s, { type: 'goto', page: 99 }).page).toBe(10);
    expect(run(s, { type: 'goto', page: -4 }).page).toBe(1);
    expect(run(s, { type: 'goto', page: 4.8 }).page).toBe(4);
    expect(run(s, { type: 'goto', page: Number.NaN }).page).toBe(1);
  });

  it('validates the initial state', () => {
    expect(createReaderState(5, 9).page).toBe(5);
    expect(() => createReaderState(0)).toThrow(RangeError);
  });
});

describe('reader zoom', () => {
  it('steps through zoom levels and stops at the limits', () => {
    const s = createReaderState(1);
    expect(run(s, { type: 'zoom-in' }).scale).toBe(1.25);
    expect(run(s, { type: 'zoom-out' }).scale).toBe(0.75);
    expect(run(s, { type: 'set-scale', scale: 1.1 }, { type: 'zoom-in' }).scale).toBe(1.25);
    expect(run(s, { type: 'set-scale', scale: 1.1 }, { type: 'zoom-out' }).scale).toBe(1);
    const maxed = run(s, ...Array<ReaderAction>(20).fill({ type: 'zoom-in' }));
    expect(maxed.scale).toBe(MAX_ZOOM);
    const minned = run(s, ...Array<ReaderAction>(20).fill({ type: 'zoom-out' }));
    expect(minned.scale).toBe(MIN_ZOOM);
  });

  it('clamps arbitrary scales', () => {
    const s = createReaderState(1);
    expect(run(s, { type: 'set-scale', scale: 100 }).scale).toBe(MAX_ZOOM);
    expect(run(s, { type: 'set-scale', scale: 0 }).scale).toBe(1);
  });

  it('fits width or the whole page, and refits on resize only in fit modes', () => {
    const viewport = { width: 1222, height: 900 };
    expect(fitScale('fit-width', A4, viewport, 16)).toBeCloseTo((1222 - 32) / 595);
    expect(fitScale('fit-page', A4, viewport, 16)).toBeCloseTo((900 - 32) / 842);

    const s = run(createReaderState(1), { type: 'fit-width', page: A4, viewport });
    expect(s.zoomMode).toBe('fit-width');
    const resized = run(s, { type: 'resize', page: A4, viewport: { width: 627, height: 900 } });
    expect(resized.scale).toBeCloseTo(1);

    const custom = run(createReaderState(1), { type: 'set-scale', scale: 1.5 });
    expect(run(custom, { type: 'resize', page: A4, viewport })).toBe(custom);

    // Zooming manually leaves fit mode.
    expect(run(s, { type: 'zoom-in' }).zoomMode).toBe('custom');
  });

  it('handles degenerate page sizes', () => {
    expect(fitScale('fit-page', { width: 0, height: 0 }, { width: 100, height: 100 })).toBe(1);
  });
});
