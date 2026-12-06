// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../contrast';
import {
  DEFAULT_INK_MIN_CONTRAST,
  hexToHsl,
  hslToHex,
  identifyInk,
  INK_SLOTS,
  INK_TEXT_CONTRAST,
  mapInkToSurface,
  normaliseHex,
  resolveInk,
  suggest,
  surfaceTone,
  VISIBILITY_MIN_CONTRAST,
} from '../ink';
import { CANVAS_SURFACES, getCanvasSurface } from '../surfaces';

const paper = getCanvasSurface('paper');
const darkSurfaces = CANVAS_SURFACES.filter((s) => s.tone === 'dark');

describe('ink palette (master-product-definition §3.3)', () => {
  it('has the approved slots and shades', () => {
    expect(INK_SLOTS.map((s) => [s.id, s.light, s.dark])).toEqual([
      ['red', '#c42b23', '#ff8f80'],
      ['blue', '#1c5bc0', '#8cb8ff'],
      ['green', '#17773f', '#86dba0'],
      ['orange', '#b04f00', '#ffb36b'],
      ['purple', '#6a3dbd', '#c9a8ff'],
      ['yellow', '#8a6400', '#f5d565'],
    ]);
    expect(Object.isFrozen(INK_SLOTS)).toBe(true);
  });

  it.each(INK_SLOTS)('$id light shade is at least 4.5:1 on Paper', (slot) => {
    expect(contrastRatio(slot.light, paper.background)).toBeGreaterThanOrEqual(INK_TEXT_CONTRAST);
  });

  it.each(INK_SLOTS)('$id dark shade is at least 4.5:1 on Graphite and Chalkboard', (slot) => {
    for (const s of darkSurfaces) {
      expect(contrastRatio(slot.dark, s.background)).toBeGreaterThanOrEqual(INK_TEXT_CONTRAST);
    }
  });

  it('slot shades on their intended surfaces span 5.3 to 11.5:1, as recorded', () => {
    const ratios = INK_SLOTS.flatMap((slot) => [
      contrastRatio(slot.light, paper.background),
      ...darkSurfaces.map((s) => contrastRatio(slot.dark, s.background)),
    ]);
    expect(Math.min(...ratios)).toBeCloseTo(5.3, 1);
    expect(Math.max(...ratios)).toBeCloseTo(11.5, 1);
  });

  it.each(CANVAS_SURFACES)('$id resolves every choice to a readable hex', (s) => {
    expect(resolveInk({ kind: 'default' }, s.id)).toBe(s.defaultInk);
    expect(contrastRatio(s.defaultInk, s.background)).toBeGreaterThanOrEqual(
      DEFAULT_INK_MIN_CONTRAST,
    );
    for (const slot of INK_SLOTS) {
      const hex = resolveInk({ kind: 'slot', slot: slot.id }, s.id);
      expect(hex).toBe(s.tone === 'dark' ? slot.dark : slot.light);
    }
    expect(resolveInk({ kind: 'custom', hex: '#ABCDEF' }, s.id)).toBe('#abcdef');
  });

  it('accepts a stored background colour as well as a preset id', () => {
    expect(resolveInk({ kind: 'slot', slot: 'red' }, '#FFFFFF')).toBe('#c42b23');
    expect(resolveInk({ kind: 'slot', slot: 'red' }, '#1f3b2d')).toBe('#ff8f80');
    // Custom backgrounds take a tone from their luminance.
    expect(surfaceTone('#0b1f4a')).toBe('dark');
    expect(surfaceTone('#fdf6e3')).toBe('light');
    expect(resolveInk({ kind: 'default' }, '#0b1f4a')).toBe('#f1f4f7');
    expect(resolveInk({ kind: 'default' }, '#fdf6e3')).toBe('#111827');
  });

  it('rejects malformed colours and unknown surfaces', () => {
    expect(() => normaliseHex('#fff')).toThrow(/#rrggbb/);
    expect(() => resolveInk({ kind: 'custom', hex: 'red' }, 'paper')).toThrow();
    expect(() => resolveInk({ kind: 'default' }, 'slate')).toThrow(/Unknown canvas surface/);
  });
});

describe('visibility mapping (ADR-018)', () => {
  const pairs = CANVAS_SURFACES.flatMap((a) =>
    CANVAS_SURFACES.filter((b) => b !== a).map((b) => [a, b] as const),
  );
  const crossTone = pairs.filter(([a, b]) => a.tone !== b.tone);

  it('a background change across tones leaves the old ink unreadable (the reason for the action)', () => {
    const defaults = crossTone.map(([a, b]) => contrastRatio(a.defaultInk, b.background));
    expect(Math.min(...defaults)).toBeCloseTo(1.07, 2);
    expect(Math.max(...defaults)).toBeCloseTo(1.45, 2);
    for (const r of defaults) expect(r).toBeLessThan(VISIBILITY_MIN_CONTRAST);
  });

  it.each(crossTone.map(([a, b]) => [a.id, b.id, a, b] as const))(
    'maps default ink and every slot from %s to %s, readable afterwards',
    (_from, _to, a, b) => {
      const def = mapInkToSurface(a.defaultInk, b.id);
      expect(def).toMatchObject({ to: b.defaultInk, reason: 'default-ink', visible: false });
      for (const slot of INK_SLOTS) {
        const from = a.tone === 'dark' ? slot.dark : slot.light;
        const m = mapInkToSurface(from, b.id);
        expect(m.reason).toBe('slot');
        expect(m.to).toBe(b.tone === 'dark' ? slot.dark : slot.light);
        expect(contrastRatio(m.to, b.background)).toBeGreaterThanOrEqual(INK_TEXT_CONTRAST);
      }
    },
  );

  it('Graphite and Chalkboard share the dark shades, so slots keep their colour between them', () => {
    for (const slot of INK_SLOTS) {
      expect(mapInkToSurface(slot.dark, 'chalkboard')).toMatchObject({
        to: slot.dark,
        reason: 'unchanged',
        visible: true,
      });
      expect(mapInkToSurface(slot.dark, 'graphite').to).toBe(slot.dark);
    }
  });

  it('identifies palette colours and nothing else', () => {
    expect(identifyInk('#111827')).toEqual({ kind: 'default' });
    expect(identifyInk('#F3F0E2')).toEqual({ kind: 'default' });
    expect(identifyInk('#8cb8ff')).toEqual({ kind: 'slot', slot: 'blue' });
    expect(identifyInk('#123456')).toBeUndefined();
  });

  it('leaves visible custom colours alone and suggests a replacement for invisible ones', () => {
    expect(mapInkToSurface('#e03131', 'paper')).toMatchObject({
      to: '#e03131',
      reason: 'unchanged',
      visible: true,
    });
    const m = mapInkToSurface('#2b2b40', 'graphite');
    expect(m.visible).toBe(false);
    expect(m.reason).toBe('suggested');
    expect(contrastRatio(m.to, getCanvasSurface('graphite').background)).toBeGreaterThanOrEqual(
      INK_TEXT_CONTRAST,
    );
  });
});

describe('suggest(hex, surface)', () => {
  // Every colour on a 0x33 grid (216 colours) against the presets and some custom backgrounds,
  // including mid-tones where neither black nor white has much headroom.
  const levels = ['00', '33', '66', '99', 'cc', 'ff'];
  const colours = levels.flatMap((r) => levels.flatMap((g) => levels.map((b) => `#${r}${g}${b}`)));
  const surfaces = [...CANVAS_SURFACES.map((s) => s.id as string), '#777777', '#0b1f4a', '#fdf6e3'];

  it.each(surfaces)('on %s: below 3:1 becomes at least 4.5:1, otherwise unchanged', (surface) => {
    const bg = surface.startsWith('#') ? surface : getCanvasSurface(surface as 'paper').background;
    for (const hex of colours) {
      const result = suggest(hex, surface);
      if (contrastRatio(hex, bg) >= VISIBILITY_MIN_CONTRAST) {
        expect(result).toBe(hex);
      } else {
        expect(contrastRatio(result, bg), `${hex} on ${surface}`).toBeGreaterThanOrEqual(
          INK_TEXT_CONTRAST,
        );
      }
    }
  });

  it('keeps the hue of a saturated colour', () => {
    // A dark blue on Graphite is lightened, not replaced with white.
    const result = suggest('#1a237e', 'graphite');
    expect(result).not.toBe('#ffffff');
    expect(Math.abs((hexToHsl(result)[0] ?? 0) - (hexToHsl('#1a237e')[0] ?? 0))).toBeLessThan(3);
    // A pale yellow on Paper is darkened.
    const yellow = suggest('#fff59d', 'paper');
    expect(hexToHsl(yellow)[2]).toBeLessThan(hexToHsl('#fff59d')[2]);
  });

  it('converts HSL both ways without drift', () => {
    for (const hex of ['#c42b23', '#8cb8ff', '#17773f', '#808080', '#000000', '#ffffff']) {
      const [h, s, l] = hexToHsl(hex);
      expect(hslToHex(h, s, l)).toBe(hex);
    }
  });
});
