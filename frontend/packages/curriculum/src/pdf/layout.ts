/**
 * Lays out selected PDF pages as board positions, in world units, ready for
 * A5-T3 to turn into `curriculum/pdf-page` elements. Nothing is inserted into
 * the canvas here.
 */
import type { Vec2 } from '@cat/contracts';

export interface PageSize {
  pageNumber: number;
  /** Page size in PDF points (1/72 inch), after rotation. */
  width: number;
  height: number;
}

export interface PagePlacement {
  pageNumber: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutOptions {
  /** The top-left corner of the layout, in world units. */
  origin?: Vec2;
  /** `vertical`: a single column. `horizontal`: a single row. `grid`: rows of `columns` pages. */
  arrangement?: 'vertical' | 'horizontal' | 'grid';
  columns?: number;
  /** The gap between pages, in world units. */
  gap?: number;
  /**
   * Scaling: either a uniform factor from PDF points to world units, or a
   * target width every page is scaled to (keeping its aspect ratio).
   */
  scale?: number;
  targetWidth?: number;
}

export interface LayoutResult {
  placements: PagePlacement[];
  bounds: { x: number; y: number; width: number; height: number };
}

export function layoutPages(pages: readonly PageSize[], options: LayoutOptions = {}): LayoutResult {
  const origin: Vec2 = options.origin ?? { x: 0, y: 0 };
  const arrangement = options.arrangement ?? 'vertical';
  const gap = Math.max(0, options.gap ?? 24);
  const columns =
    arrangement === 'vertical'
      ? 1
      : arrangement === 'horizontal'
        ? Math.max(1, pages.length)
        : Math.max(1, Math.floor(options.columns ?? 2));

  for (const p of pages) {
    if (!(p.width > 0 && p.height > 0))
      throw new RangeError(`Page ${p.pageNumber} has an invalid size`);
  }
  if (options.targetWidth !== undefined && !(options.targetWidth > 0))
    throw new RangeError('targetWidth must be > 0');
  if (options.scale !== undefined && !(options.scale > 0))
    throw new RangeError('scale must be > 0');

  const sized = pages.map((p) => {
    const s =
      options.targetWidth !== undefined ? options.targetWidth / p.width : (options.scale ?? 1);
    return { pageNumber: p.pageNumber, width: p.width * s, height: p.height * s };
  });

  // Each column is as wide as its widest page, and each row as tall as its tallest page.
  // Pages are centred horizontally in their column cell and top-aligned in their row.
  const colWidths: number[] = [];
  const rowHeights: number[] = [];
  sized.forEach((p, i) => {
    const c = i % columns;
    const r = Math.floor(i / columns);
    colWidths[c] = Math.max(colWidths[c] ?? 0, p.width);
    rowHeights[r] = Math.max(rowHeights[r] ?? 0, p.height);
  });
  const colX: number[] = [];
  colWidths.reduce((x, w, c) => ((colX[c] = x), x + w + gap), origin.x);
  const rowY: number[] = [];
  rowHeights.reduce((y, h, r) => ((rowY[r] = y), y + h + gap), origin.y);

  const placements = sized.map((p, i) => {
    const c = i % columns;
    const r = Math.floor(i / columns);
    return {
      pageNumber: p.pageNumber,
      x: (colX[c] ?? origin.x) + ((colWidths[c] ?? p.width) - p.width) / 2,
      y: rowY[r] ?? origin.y,
      width: p.width,
      height: p.height,
    };
  });

  const width = colWidths.reduce((a, w) => a + w, 0) + gap * Math.max(0, colWidths.length - 1);
  const height = rowHeights.reduce((a, h) => a + h, 0) + gap * Math.max(0, rowHeights.length - 1);
  return { placements, bounds: { x: origin.x, y: origin.y, width, height } };
}
