import type { TextMeasurer } from '../geometry/element-geometry';
import type { TextElement } from '../model/types';
import {
  layoutText,
  type FontStackResolver,
  type MeasureString,
  type TextLayout,
} from './text-layout';

/**
 * String widths from a canvas 2D context, cached per font and string. `clear()` empties the cache
 * (a web font finished loading and the same font string now measures differently).
 */
export function createCanvasMeasureString(
  context: Pick<CanvasRenderingContext2D, 'font' | 'measureText'> | null = typeof document ===
  'undefined'
    ? null
    : document.createElement('canvas').getContext('2d'),
): MeasureString {
  const cache = new Map<string, number>();
  const measure: MeasureString & { clear(): void } = Object.assign(
    (text: string, font: string) => measureOne(text, font),
    { clear: () => cache.clear() },
  );
  const measureOne = (text: string, font: string): number => {
    const key = `${font}\u0000${text}`;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    let width: number;
    if (context) {
      context.font = font;
      width = context.measureText(text).width;
    } else {
      // No canvas (SSR or a test without canvas support): approximate 0.55 em per character.
      const size = Number(/(\d+(?:\.\d+)?)px/u.exec(font)?.[1] ?? 16);
      width = text.length * size * 0.55;
    }
    if (cache.size > 20_000) cache.clear();
    cache.set(key, width);
    return width;
  };
  return measure;
}

export interface TextLayoutOptions {
  /** Font stacks per style and `handwritingStyle` (A2-T6); pass the same one to `<CanvasView>`. */
  fontStack?: FontStackResolver;
}

/**
 * Text layout cached per element object. Elements are immutable, so a new object means new
 * content. Feeds both the renderer and `GeometryContext.measureText`. `invalidate()` drops the
 * cache, for example after a web font finished loading (`CanvasController.refreshText`).
 */
export function createTextLayout(
  measure: MeasureString = createCanvasMeasureString(),
  options: TextLayoutOptions = {},
): {
  layout(el: TextElement): TextLayout;
  measureText: TextMeasurer;
  invalidate(): void;
} {
  let cache = new WeakMap<TextElement, TextLayout>();
  const layout = (el: TextElement): TextLayout => {
    let l = cache.get(el);
    if (!l) {
      l = layoutText(el, measure, options.fontStack);
      cache.set(el, l);
    }
    return l;
  };
  return {
    layout,
    measureText: (el) => layout(el),
    invalidate: () => {
      cache = new WeakMap();
      (measure as { clear?: () => void }).clear?.();
    },
  };
}
