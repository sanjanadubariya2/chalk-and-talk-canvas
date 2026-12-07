import type { FontFamily, TextElement, TextRun } from '../model/types';

/**
 * Text layout shared by the renderer (drawing) and the engine (`GeometryContext.measureText`,
 * hit-testing), so what is drawn is what is clickable. Pure: the width of a string in a CSS
 * font comes from an injected `measure` function (canvas 2D in the browser, fixed metrics in tests).
 */
export type MeasureString = (text: string, font: string) => number;

export const LINE_HEIGHT = 1.25;

/**
 * Built-in font stacks for the schema's font families, used when the app supplies no
 * `FontStackResolver`. `handwriting` and `cursive` get generic system stacks here; the app's
 * handwriting registry (`@cat/ui`, ADR-016) supplies the bundled fonts.
 */
export const FONT_STACKS: Record<FontFamily, string> = {
  sans: 'Arial, Helvetica, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: '"Courier New", Courier, monospace',
  handwriting: '"Comic Sans MS", "Segoe Print", cursive',
  cursive: '"Segoe Script", "Comic Sans MS", cursive',
};

/**
 * The CSS `font-family` stack for a text style (A2-T6, ADR-016, CR-A1-4). The shell injects one
 * built on its handwriting registry, for example
 * `(family, id) => family === 'handwriting' || family === 'cursive'
 *   ? handwritingFontStack(handwritingRegistry.resolve(family, id)) : FONT_STACKS[family]`.
 * It must never throw: an unknown `handwritingStyle` falls back to the default for the style, and
 * an unknown family to `handwriting` (schema §4.4). The engine stores nothing it returns.
 */
export type FontStackResolver = (family: string, handwritingStyle?: string) => string;

/** The built-in resolver: `FONT_STACKS`, unknown families as `handwriting`. */
export const defaultFontStack: FontStackResolver = (family) =>
  FONT_STACKS[family as FontFamily] ?? FONT_STACKS.handwriting;

/**
 * The stack for `family` through `resolver`, falling back to the built-in one when the resolver
 * throws or returns nothing usable, so a bad registry cannot break text.
 */
export function resolveFontStack(
  resolver: FontStackResolver | undefined,
  family: string,
  handwritingStyle?: string,
): string {
  if (resolver) {
    try {
      const stack = resolver(family, handwritingStyle);
      if (typeof stack === 'string' && stack.trim() && !/[;{}<>]/u.test(stack)) return stack;
    } catch {
      // Fall through to the built-in stack.
    }
  }
  return defaultFontStack(family);
}

export function cssFont(
  family: FontFamily,
  size: number,
  run: Pick<TextRun, 'bold' | 'italic'>,
  stack: string = defaultFontStack(family),
): string {
  return `${run.italic ? 'italic ' : ''}${run.bold ? 'bold ' : ''}${size}px ${stack}`;
}

export interface LaidOutSegment {
  text: string;
  font: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  /** Offset from the element's x, in world units. */
  x: number;
  width: number;
}

export interface LaidOutLine {
  /** Offset of the line's top from the element's y. */
  y: number;
  width: number;
  segments: LaidOutSegment[];
}

export interface TextLayout {
  /**
   * The CSS `font-family` stack the text was laid out with, drawn with the same one (A2-T6).
   * `layoutText` always sets it; absent means the built-in stack for the element's family.
   */
  fontStack?: string;
  width: number;
  height: number;
  lineHeight: number;
  lines: LaidOutLine[];
}

interface Piece {
  text: string;
  run: TextRun;
}

/** Split runs into words and the spaces after them, keeping run styles. */
function piecesOf(runs: readonly TextRun[]): Piece[] {
  const out: Piece[] = [];
  for (const run of runs) {
    for (const part of run.text.split(/(?<=\s)/u)) if (part) out.push({ text: part, run });
  }
  return out;
}

export function layoutText(
  el: TextElement,
  measure: MeasureString,
  fontStack?: FontStackResolver,
): TextLayout {
  const stack = resolveFontStack(fontStack, el.fontFamily, el.handwritingStyle);
  const size = el.fontSize;
  const lineHeight = size * LINE_HEIGHT;
  const maxWidth = el.width ?? Infinity;
  const lines: LaidOutLine[] = [];

  const pushLine = (segments: LaidOutSegment[]) => {
    // Trailing spaces do not count towards line width (alignment and auto-width).
    const last = segments[segments.length - 1];
    if (last) {
      const trimmed = last.text.replace(/\s+$/u, '');
      if (trimmed !== last.text) {
        last.text = trimmed;
        last.width = trimmed ? measure(trimmed, last.font) : 0;
      }
    }
    const width = segments.reduce((w, s) => Math.max(w, s.x + s.width), 0);
    lines.push({ y: lines.length * lineHeight, width, segments });
  };

  for (const paragraph of el.text.paragraphs) {
    let segments: LaidOutSegment[] = [];
    let x = 0;
    for (const piece of piecesOf(paragraph.runs)) {
      const font = cssFont(el.fontFamily, size, piece.run, stack);
      const w = measure(piece.text, font);
      const wordWidth = measure(piece.text.replace(/\s+$/u, ''), font);
      if (x > 0 && x + wordWidth > maxWidth) {
        pushLine(segments);
        segments = [];
        x = 0;
      }
      const prev = segments[segments.length - 1];
      const run = piece.run;
      if (
        prev &&
        prev.font === font &&
        prev.underline === (run.underline ?? false) &&
        Math.abs(prev.x + prev.width - x) < 1e-9
      ) {
        prev.text += piece.text;
        prev.width = measure(prev.text, font);
        x = prev.x + prev.width;
      } else {
        segments.push({
          text: piece.text,
          font,
          bold: run.bold ?? false,
          italic: run.italic ?? false,
          underline: run.underline ?? false,
          x,
          width: w,
        });
        x += w;
      }
    }
    pushLine(segments);
  }

  const contentWidth = lines.reduce((w, l) => Math.max(w, l.width), 0);
  const boxWidth = el.width ?? contentWidth;
  for (const line of lines) {
    const shift =
      el.align === 'center'
        ? (boxWidth - line.width) / 2
        : el.align === 'right'
          ? boxWidth - line.width
          : 0;
    if (shift !== 0) for (const s of line.segments) s.x += shift;
  }
  return {
    fontStack: stack,
    width: boxWidth,
    height: Math.max(1, lines.length) * lineHeight,
    lineHeight,
    lines,
  };
}
