import { LIMITS } from '@cat/contracts';
import type { Box, Vec2 } from '../math/geometry';
import type { PageBackground } from '../model/types';

/** Patterns closer together than this on screen are not drawn (they would turn into grey noise). */
export const MIN_PATTERN_SCREEN_SPACING = 6;
/** Hard cap on drawn pattern primitives per frame, whatever the zoom. */
export const MAX_PATTERN_PRIMITIVES = 20_000;

export interface PatternGeometry {
  /** World-space segments [x1, y1, x2, y2]. */
  lines: [number, number, number, number][];
  dots: Vec2[];
  /** Line width or dot radius in world units (1 screen px at this zoom). */
  weight: number;
}

/** Relative luminance of `#RRGGBB` (WCAG). */
export function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * (lin[0] ?? 0) + 0.7152 * (lin[1] ?? 0) + 0.0722 * (lin[2] ?? 0);
}

/** Pattern colour: the stored one, or a low-contrast default that works on light and dark surfaces. */
export function patternColor(bg: PageBackground): { color: string; alpha: number } {
  if (bg.patternColor) return { color: bg.patternColor, alpha: 1 };
  return luminance(bg.color) > 0.4
    ? { color: '#000000', alpha: 0.14 }
    : { color: '#FFFFFF', alpha: 0.2 };
}

/** Pattern primitives covering the visible world box. Infinite canvas: the pattern repeats everywhere. */
export function patternGeometry(bg: PageBackground, visible: Box, zoom: number): PatternGeometry {
  const spacing = bg.patternSpacing ?? LIMITS.defaultPatternSpacing;
  const out: PatternGeometry = { lines: [], dots: [], weight: 1 / zoom };
  if (bg.pattern === 'none' || spacing * zoom < MIN_PATTERN_SCREEN_SPACING) return out;
  const x0 = Math.floor(visible.x / spacing) * spacing;
  const y0 = Math.floor(visible.y / spacing) * spacing;
  const x1 = visible.x + visible.width;
  const y1 = visible.y + visible.height;
  const cols = Math.ceil((x1 - x0) / spacing) + 1;
  const rows = Math.ceil((y1 - y0) / spacing) + 1;

  switch (bg.pattern) {
    case 'grid':
      if (cols + rows > MAX_PATTERN_PRIMITIVES) return out;
      for (let i = 0; i < cols; i++)
        out.lines.push([x0 + i * spacing, visible.y, x0 + i * spacing, y1]);
      for (let j = 0; j < rows; j++)
        out.lines.push([visible.x, y0 + j * spacing, x1, y0 + j * spacing]);
      break;
    case 'lines':
      if (rows > MAX_PATTERN_PRIMITIVES) return out;
      for (let j = 0; j < rows; j++)
        out.lines.push([visible.x, y0 + j * spacing, x1, y0 + j * spacing]);
      break;
    case 'dots':
      if (cols * rows > MAX_PATTERN_PRIMITIVES) return out;
      out.weight = 1.5 / zoom;
      for (let i = 0; i < cols; i++)
        for (let j = 0; j < rows; j++) out.dots.push({ x: x0 + i * spacing, y: y0 + j * spacing });
      break;
    case 'music-staff': {
      // Staves of 5 lines `spacing / 4` apart, one stave per `spacing * 2` of height.
      const gap = spacing / 4;
      const period = spacing * 2;
      const s0 = Math.floor(visible.y / period) * period;
      const staves = Math.ceil((y1 - s0) / period) + 1;
      if (staves * 5 > MAX_PATTERN_PRIMITIVES || gap * zoom < 2) return out;
      for (let s = 0; s < staves; s++)
        for (let k = 0; k < 5; k++) {
          const y = s0 + s * period + k * gap;
          out.lines.push([visible.x, y, x1, y]);
        }
      break;
    }
  }
  return out;
}
