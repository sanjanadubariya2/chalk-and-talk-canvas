// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { line, stroke, text, uid } from '../test-support/fixtures';
import { luminance, MAX_PATTERN_PRIMITIVES, patternColor, patternGeometry } from './background';
import { dashPattern, dashPolyline, MAX_DASHES } from './dash';
import { measureLabel } from './line-label';
import { backingResolution, DEFAULT_MAX_BACKING_PIXELS, MIN_RESOLUTION } from './resolution';
import { strokeOutline } from './stroke-outline';
import { layoutText, type MeasureString } from './text-layout';
import { clampTextResolution, MAX_TEXT_TEXTURE_SIDE, nextTextResolution } from './text-resolution';

describe('backingResolution (ADR-025 cap)', () => {
  it('follows DPR while under the cap', () => {
    expect(backingResolution({ cssWidth: 1280, cssHeight: 720, dpr: 1.25 })).toBe(1.25);
    expect(backingResolution({ cssWidth: 1920, cssHeight: 1080, dpr: 1 })).toBe(1);
  });

  it('caps backing pixels on 4K panels, in 1/8 steps, never above DPR', () => {
    // 4K panel at 100 % OS scaling: 8.3 MP requested, cap 3.7 MP.
    const r = backingResolution({ cssWidth: 3840, cssHeight: 2160, dpr: 1 });
    expect(r).toBe(0.625);
    expect(3840 * r * 2160 * r).toBeLessThanOrEqual(DEFAULT_MAX_BACKING_PIXELS);
    // 4K panel at 200 % scaling: CSS 1920×1080, DPR 2.
    const r2 = backingResolution({ cssWidth: 1920, cssHeight: 1080, dpr: 2 });
    expect(r2).toBe(1.25);
    expect(r2 * 8).toBe(Math.round(r2 * 8));
  });

  it('respects a custom cap and the minimum resolution, and survives bad DPR values', () => {
    expect(
      backingResolution({ cssWidth: 3840, cssHeight: 2160, dpr: 1, maxBackingPixels: Infinity }),
    ).toBe(1);
    expect(backingResolution({ cssWidth: 10000, cssHeight: 10000, dpr: 1 })).toBe(MIN_RESOLUTION);
    expect(backingResolution({ cssWidth: 100, cssHeight: 100, dpr: Number.NaN })).toBe(1);
    expect(backingResolution({ cssWidth: 0, cssHeight: 0, dpr: 2 })).toBe(2);
  });
});

describe('zoom-aware text resolution (ADR-004 condition 2)', () => {
  it('starts at the power-of-two bucket covering zoom × resolution', () => {
    expect(nextTextResolution(1, 1, null)).toBe(1);
    expect(nextTextResolution(1, 1.25, null)).toBe(2);
    expect(nextTextResolution(4, 1.25, null)).toBe(8);
    expect(nextTextResolution(0.1, 1, null)).toBe(0.5);
    expect(nextTextResolution(100, 2, null)).toBe(16);
  });

  it('re-rasterises immediately when zooming in, lazily when zooming out (hysteresis)', () => {
    expect(nextTextResolution(4, 1, 1)).toBe(4);
    expect(nextTextResolution(1.5, 1, 4)).toBe(4); // still sharp enough, keep it
    expect(nextTextResolution(1, 1, 4)).toBe(2); // 4× too detailed: step down one bucket
    expect(nextTextResolution(1.01, 1, 1)).toBe(2);
  });

  it('keeps texture sides within the GPU limit', () => {
    expect(clampTextResolution(16, { width: 2000, height: 40 })).toBe(MAX_TEXT_TEXTURE_SIDE / 2000);
    expect(clampTextResolution(8, { width: 100, height: 40 })).toBe(8);
  });
});

describe('dashes', () => {
  it('maps dash styles to patterns scaled by width', () => {
    expect(dashPattern('solid', 2)).toBeNull();
    expect(dashPattern('dashed', 2)).toEqual([8, 6]);
    expect(dashPattern('dotted', 2)).toEqual([2, 4]);
  });

  it('splits a polyline into on-segments and carries the phase across corners', () => {
    const runs = dashPolyline(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ],
      [4, 2],
    );
    // 20 units, period 6: on 0–4, 6–10, 12–16 (crosses the corner at 10), 18–20.
    expect(runs).toHaveLength(4);
    expect(runs[0]).toEqual([
      { x: 0, y: 0 },
      { x: 4, y: 0 },
    ]);
    expect(runs[2]).toEqual([
      { x: 10, y: 2 },
      { x: 10, y: 6 },
    ]);
    const onLength = runs
      .flatMap((r) =>
        r.slice(1).map((p, i) => Math.hypot(p.x - (r[i]?.x ?? 0), p.y - (r[i]?.y ?? 0))),
      )
      .reduce((a, b) => a + b, 0);
    expect(onLength).toBeCloseTo(14);
  });

  it('handles degenerate input', () => {
    expect(dashPolyline([{ x: 0, y: 0 }], [4, 2])).toEqual([]);
    expect(dashPolyline([], [4, 2])).toEqual([]);
  });

  it('takes explicit [on, off, …] patterns (plugin RenderContext); odd lengths repeat as in SVG', () => {
    const line = [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
    ];
    const starts = (runs: { x: number }[][]) => runs.map((r) => [r[0]?.x, r.at(-1)?.x]);
    expect(starts(dashPolyline(line, [5, 1, 2, 2]))).toEqual([
      [0, 5],
      [6, 8],
      [10, 15],
      [16, 18],
      [20, 25],
      [26, 28],
    ]);
    // [3] repeats to [3, 3].
    expect(starts(dashPolyline(line, [3]))).toEqual([
      [0, 3],
      [6, 9],
      [12, 15],
      [18, 21],
      [24, 27],
    ]);
    // A pattern that starts with a zero-length dash starts with the gap.
    expect(starts(dashPolyline(line, [0, 10, 10, 0]))[0]).toEqual([10, 20]);
  });

  it('draws invalid or excessive patterns solid instead of failing (untrusted input)', () => {
    const line = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];
    for (const bad of [[], [-1, 2], [Number.NaN, 2], [0, 0], [0, 5], [Infinity, 1]]) {
      expect(dashPolyline(line, bad), String(bad)).toEqual([line]);
    }
    const long = [
      { x: 0, y: 0 },
      { x: 1e6, y: 0 },
    ];
    expect(dashPolyline(long, [0.01, 0.01])).toEqual([long]);
    expect(dashPolyline(long, [100, 100]).length).toBeLessThanOrEqual(MAX_DASHES);
  });
});

describe('page background patterns', () => {
  const visible = { x: 0, y: 0, width: 320, height: 160 };

  it('draws nothing for "none" and when spacing is too small on screen', () => {
    expect(patternGeometry({ color: '#FFFFFF', pattern: 'none' }, visible, 1).lines).toEqual([]);
    expect(
      patternGeometry({ color: '#FFFFFF', pattern: 'grid', patternSpacing: 32 }, visible, 0.1)
        .lines,
    ).toEqual([]);
  });

  it('covers the visible box for grid, lines, dots and music staff', () => {
    const grid = patternGeometry(
      { color: '#FFFFFF', pattern: 'grid', patternSpacing: 32 },
      visible,
      1,
    );
    expect(grid.lines.length).toBe(11 + 6);
    const lines = patternGeometry(
      { color: '#FFFFFF', pattern: 'lines', patternSpacing: 32 },
      visible,
      1,
    );
    expect(lines.lines.every(([, y1, , y2]) => y1 === y2)).toBe(true);
    const dots = patternGeometry(
      { color: '#FFFFFF', pattern: 'dots', patternSpacing: 32 },
      visible,
      1,
    );
    expect(dots.dots.length).toBe(11 * 6);
    const staff = patternGeometry(
      { color: '#FFFFFF', pattern: 'music-staff', patternSpacing: 32 },
      visible,
      1,
    );
    expect(staff.lines.length % 5).toBe(0);
    expect(grid.weight).toBe(1);
  });

  it('caps primitives at extreme zoom-out and picks a readable default colour', () => {
    const huge = { x: 0, y: 0, width: 1e7, height: 1e7 };
    const dots = patternGeometry(
      { color: '#FFFFFF', pattern: 'dots', patternSpacing: 200 },
      huge,
      0.5,
    );
    expect(dots.dots.length).toBeLessThanOrEqual(MAX_PATTERN_PRIMITIVES);
    expect(patternColor({ color: '#FFFFFF', pattern: 'grid' }).color).toBe('#000000');
    expect(patternColor({ color: '#1F3B2D', pattern: 'grid' }).color).toBe('#FFFFFF');
    expect(patternColor({ color: '#1F3B2D', pattern: 'grid', patternColor: '#ABCDEF' })).toEqual({
      color: '#ABCDEF',
      alpha: 1,
    });
    expect(luminance('#FFFFFF')).toBeCloseTo(1);
  });
});

describe('stroke outline', () => {
  it('produces a world-space polygon around the points', () => {
    const s = stroke(uid('s'), {
      x: 100,
      y: 50,
      points: [0, 0, 0.5, 50, 0, 0.5, 100, 0, 0.5],
      size: 8,
    });
    const flat = strokeOutline(s);
    expect(flat.length).toBeGreaterThanOrEqual(6);
    const xs = flat.filter((_, i) => i % 2 === 0);
    const ys = flat.filter((_, i) => i % 2 === 1);
    expect(Math.min(...xs)).toBeGreaterThan(90);
    expect(Math.max(...xs)).toBeLessThan(210);
    expect(Math.min(...ys)).toBeGreaterThan(40);
    expect(Math.max(...ys)).toBeLessThan(60);
  });

  it('keeps highlighters at constant width', () => {
    const pen = stroke(uid('p'), { points: [0, 0, 0.1, 100, 0, 1, 200, 0, 0.1], size: 20 });
    const hl = { ...pen, tool: 'highlighter' as const };
    const height = (flat: number[]) => {
      const ys = flat.filter((_, i) => i % 2 === 1);
      return Math.max(...ys) - Math.min(...ys);
    };
    // Highlighter: width equals `size` regardless of pressure. Pen: varies with pressure.
    expect(height(strokeOutline(hl))).toBeCloseTo(20, 0);
    expect(Math.abs(height(strokeOutline(pen)) - 20)).toBeGreaterThan(2);
  });
});

describe('text layout', () => {
  // 10 units per character at size 20, scaled with font size.
  const measure: MeasureString = (s, font) => s.length * (Number(/(\d+)px/u.exec(font)?.[1]) / 2);

  it('lays out paragraphs as lines with line height 1.25 and auto width', () => {
    const t = text(uid('t'), {
      text: { paragraphs: [{ runs: [{ text: 'hello' }] }, { runs: [{ text: 'hi', bold: true }] }] },
    });
    const l = layoutText(t, measure);
    expect(l.lines).toHaveLength(2);
    expect(l.width).toBe(50);
    expect(l.height).toBe(50);
    expect(l.lines[1]?.y).toBe(25);
    expect(l.lines[1]?.segments[0]?.font).toContain('bold');
  });

  it('wraps words at a fixed width and aligns lines', () => {
    const t = text(uid('t'), {
      width: 60,
      align: 'right',
      text: { paragraphs: [{ runs: [{ text: 'ab cd ef' }] }] },
    });
    const l = layoutText(t, measure);
    expect(l.lines.map((x) => x.segments.map((s) => s.text).join(''))).toEqual(['ab cd', 'ef']);
    expect(l.width).toBe(60);
    expect(l.lines[1]?.segments[0]?.x).toBe(40);
  });

  it('keeps run styles separate and merges equal neighbours', () => {
    const t = text(uid('t'), {
      text: {
        paragraphs: [{ runs: [{ text: 'a ' }, { text: 'b ' }, { text: 'c', underline: true }] }],
      },
    });
    const segs = layoutText(t, measure).lines[0]?.segments ?? [];
    expect(segs.map((s) => [s.text, s.underline])).toEqual([
      ['a b ', false],
      ['c', true],
    ]);
  });

  it('gives empty text one line of height', () => {
    const t = text(uid('t'), { text: { paragraphs: [{ runs: [] }] } });
    expect(layoutText(t, measure).height).toBe(25);
  });
});

describe('measured line label', () => {
  it('derives the label from the geometry in the chosen unit', () => {
    const cm = 96 / 2.54;
    const l = line(uid('l'), { points: [0, 0, 10 * cm, 0], measure: { unit: 'cm' } });
    expect(measureLabel(l)).toBe('10.0 cm');
    expect(measureLabel({ ...l, measure: { unit: 'mm', decimals: 0 } })).toBe('100 mm');
    expect(measureLabel({ ...l, measure: { unit: 'in', decimals: 2 } })).toBe('3.94 in');
    expect(measureLabel(line(uid('m')))).toBeNull();
  });
});
