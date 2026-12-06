import type { TextMeasurer } from '../geometry/element-geometry';
import type { TextElement } from '../model/types';
import { layoutText, type MeasureString, type TextLayout } from './text-layout';

/** String widths from a canvas 2D context, cached per font and string. */
export function createCanvasMeasureString(
  context: Pick<CanvasRenderingContext2D, 'font' | 'measureText'> | null = typeof document ===
  'undefined'
    ? null
    : document.createElement('canvas').getContext('2d'),
): MeasureString {
  const cache = new Map<string, number>();
  return (text, font) => {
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
}

/**
 * Text layout cached per element object. Elements are immutable, so a new object means new
 * content. Feeds both the renderer and `GeometryContext.measureText`.
 */
export function createTextLayout(measure: MeasureString = createCanvasMeasureString()): {
  layout(el: TextElement): TextLayout;
  measureText: TextMeasurer;
} {
  const cache = new WeakMap<TextElement, TextLayout>();
  const layout = (el: TextElement): TextLayout => {
    let l = cache.get(el);
    if (!l) {
      l = layoutText(el, measure);
      cache.set(el, l);
    }
    return l;
  };
  return { layout, measureText: (el) => layout(el) };
}
