/**
 * Box layout for the TeX subset (parse.ts), in the style of TeX's own rules but much simpler.
 * The result is a list of drawing operations for `RenderContext`: glyph runs as `text`, and
 * fraction bars, radicals and tall fences as `path`. Nothing here touches the DOM.
 */
import type { Vec2 } from '@cat/contracts';
import type { GlyphClass, MathNode } from './parse';

/** Width of `text` at `size` world units, upright or bold. Injected: canvas 2D in the browser. */
export type MeasureGlyphs = (text: string, size: number, bold: boolean) => number;

export type MathOp =
  | {
      readonly kind: 'text';
      readonly text: string;
      /** Left end of the baseline. */
      readonly x: number;
      readonly y: number;
      readonly size: number;
      readonly bold: boolean;
    }
  | {
      readonly kind: 'line';
      readonly points: readonly Vec2[];
      readonly width: number;
    };

export interface MathBox {
  readonly width: number;
  /** Height above the baseline. */
  readonly ascent: number;
  /** Depth below the baseline. */
  readonly descent: number;
  /** Operations relative to the left end of the baseline (y grows downwards). */
  readonly ops: readonly MathOp[];
}

/** Font-wide metrics as fractions of the font size, so lines do not jump with each glyph. */
const ASCENT = 0.75;
const DESCENT = 0.25;
/** Height of the maths axis (the middle of a fraction bar or a minus sign). */
const AXIS = 0.27;
const RULE = 0.06;
const SCRIPT_SCALE = 0.7;
const MIN_SCALE = 0.45;

const SPACING: Partial<Record<GlyphClass, number>> = { binary: 0.22, relation: 0.28 };

const shift = (ops: readonly MathOp[], dx: number, dy: number): MathOp[] =>
  ops.map((op) =>
    op.kind === 'text'
      ? { ...op, x: op.x + dx, y: op.y + dy }
      : { ...op, points: op.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) },
  );

const empty = (size: number): MathBox => ({
  width: 0,
  ascent: ASCENT * size,
  descent: DESCENT * size,
  ops: [],
});

/** Concatenates boxes along the baseline. */
function hbox(boxes: readonly { box: MathBox; gapBefore: number }[], size: number): MathBox {
  if (boxes.length === 0) return empty(size);
  let x = 0;
  let ascent = 0;
  let descent = 0;
  const ops: MathOp[] = [];
  for (const { box, gapBefore } of boxes) {
    x += gapBefore;
    ops.push(...shift(box.ops, x, 0));
    x += box.width;
    ascent = Math.max(ascent, box.ascent);
    descent = Math.max(descent, box.descent);
  }
  return { width: x, ascent, descent, ops };
}

function glyphBox(text: string, size: number, bold: boolean, measure: MeasureGlyphs): MathBox {
  return {
    width: measure(text, size, bold),
    ascent: ASCENT * size,
    descent: DESCENT * size,
    ops: [{ kind: 'text', text, x: 0, y: 0, size, bold }],
  };
}

/** A vertical fence of height `h` (top at -ascent), drawn as a path so it can grow. */
function fenceBox(fence: string, ascent: number, descent: number, size: number): MathBox {
  const w = 0.35 * size;
  const top = -ascent;
  const bottom = descent;
  const lw = RULE * size;
  const pad = 0.05 * size;
  if (fence === '') return { width: 0, ascent, descent, ops: [] };
  let points: Vec2[];
  switch (fence) {
    case '(':
    case ')': {
      const left = fence === '(';
      points = [];
      for (let k = 0; k <= 16; k++) {
        const t = (k / 16) * Math.PI - Math.PI / 2; // -π/2..π/2
        const bulge = Math.cos(t) * (w - 2 * pad);
        const x = left ? w - pad - bulge : pad + bulge;
        points.push({ x, y: (top + bottom) / 2 + Math.sin(t) * ((bottom - top) / 2) });
      }
      break;
    }
    case '[':
      points = [
        { x: w - pad, y: top },
        { x: 2 * pad, y: top },
        { x: 2 * pad, y: bottom },
        { x: w - pad, y: bottom },
      ];
      break;
    case ']':
      points = [
        { x: pad, y: top },
        { x: w - 2 * pad, y: top },
        { x: w - 2 * pad, y: bottom },
        { x: pad, y: bottom },
      ];
      break;
    case '{':
    case '}': {
      const left = fence === '{';
      const mid = (top + bottom) / 2;
      const xs = left ? [w - pad, w / 2, w / 2, pad] : [pad, w / 2, w / 2, w - pad];
      const [outer = 0, inner = 0, , tip = 0] = xs;
      points = [
        { x: outer, y: top },
        { x: inner, y: top + 0.1 * (bottom - top) },
        { x: inner, y: mid - 0.08 * (bottom - top) },
        { x: tip, y: mid },
        { x: inner, y: mid + 0.08 * (bottom - top) },
        { x: inner, y: bottom - 0.1 * (bottom - top) },
        { x: outer, y: bottom },
      ];
      break;
    }
    default:
      // '|'
      points = [
        { x: w / 2, y: top },
        { x: w / 2, y: bottom },
      ];
  }
  return { width: w, ascent, descent, ops: [{ kind: 'line', points, width: lw }] };
}

interface Layout {
  box(node: MathNode, size: number): MathBox;
}

function layoutRow(items: readonly MathNode[], size: number, l: Layout): MathBox {
  const parts: { box: MathBox; gapBefore: number }[] = [];
  let prevCls: GlyphClass | 'start' = 'start';
  let pendingGap = 0;
  for (const item of items) {
    const cls: GlyphClass =
      item.kind === 'glyph'
        ? item.cls
        : item.kind === 'scripts' && item.base.kind === 'glyph'
          ? item.base.cls
          : 'ordinary';
    let gap = pendingGap;
    pendingGap = 0;
    // A binary operator at the start, or after another operator or an opening bracket, is unary.
    const unary =
      cls === 'binary' &&
      (prevCls === 'start' ||
        prevCls === 'binary' ||
        prevCls === 'relation' ||
        prevCls === 'open' ||
        prevCls === 'punct');
    const around = unary ? 0 : (SPACING[cls] ?? 0) * size;
    gap += around;
    if (cls === 'punct') pendingGap += 0.17 * size;
    if (item.kind === 'glyph' && item.text.length > 1 && /^[a-z]+$/.test(item.text)) {
      // A function name such as sin is followed by a thin space.
      pendingGap += 0.17 * size;
    }
    pendingGap += around;
    parts.push({ box: l.box(item, size), gapBefore: gap });
    prevCls = item.kind === 'space' ? prevCls : cls;
  }
  return hbox(parts, size);
}

/** Lays out a parsed formula at font size `size` (world units). */
export function layoutMath(tree: MathNode, size: number, measure: MeasureGlyphs): MathBox {
  const l: Layout = {
    box(node, s) {
      switch (node.kind) {
        case 'row':
          return layoutRow(node.items, s, l);
        case 'glyph':
          return glyphBox(node.text, s, node.bold ?? false, measure);
        case 'text':
          return glyphBox(node.text, s, node.bold ?? false, measure);
        case 'space':
          return { width: node.em * s, ascent: 0, descent: 0, ops: [] };
        case 'bigop': {
          const big = glyphBox(node.text, s * 1.4, false, measure);
          // Centre the big operator on the maths axis.
          const dy = (ASCENT * 1.4 * s - DESCENT * 1.4 * s) / 2 - AXIS * s;
          return {
            ...big,
            ascent: big.ascent - dy,
            descent: big.descent + dy,
            ops: shift(big.ops, 0, dy),
          };
        }
        case 'scripts': {
          const base = l.box(node.base, s);
          const ss = Math.max(MIN_SCALE * s, s * SCRIPT_SCALE);
          const sup = node.sup ? l.box(node.sup, ss) : null;
          const sub = node.sub ? l.box(node.sub, ss) : null;
          const supShift = Math.max(0.42 * s, base.ascent - 0.35 * s);
          const subShift = Math.max(0.2 * s, base.descent);
          const x = base.width + 0.05 * s;
          const ops = [...base.ops];
          let width = base.width;
          let ascent = base.ascent;
          let descent = base.descent;
          if (sup) {
            ops.push(...shift(sup.ops, x, -supShift));
            width = Math.max(width, x + sup.width);
            ascent = Math.max(ascent, supShift + sup.ascent);
          }
          if (sub) {
            ops.push(...shift(sub.ops, x, subShift));
            width = Math.max(width, x + sub.width);
            descent = Math.max(descent, subShift + sub.descent);
          }
          return { width, ascent, descent, ops };
        }
        case 'frac': {
          const fs = Math.max(MIN_SCALE * s, s * 0.85);
          const num = l.box(node.num, fs);
          const den = l.box(node.den, fs);
          const pad = 0.12 * s;
          const width = Math.max(num.width, den.width) + 2 * pad;
          const axis = -AXIS * s;
          const gap = 0.15 * s;
          const numBase = axis - gap - num.descent;
          const denBase = axis + gap + den.ascent;
          return {
            width,
            ascent: -(numBase - num.ascent),
            descent: denBase + den.descent,
            ops: [
              ...shift(num.ops, (width - num.width) / 2, numBase),
              ...shift(den.ops, (width - den.width) / 2, denBase),
              {
                kind: 'line',
                points: [
                  { x: pad / 2, y: axis },
                  { x: width - pad / 2, y: axis },
                ],
                width: RULE * s,
              },
            ],
          };
        }
        case 'sqrt': {
          const body = l.box(node.body, s);
          const gap = 0.12 * s;
          const top = -(body.ascent + gap);
          const bottom = body.descent;
          const tick = 0.55 * s;
          const index = node.index ? l.box(node.index, Math.max(MIN_SCALE * s, s * 0.5)) : null;
          // The index sits over the left of the tick, never left of the box.
          const lead = Math.max(tick, index ? index.width + 0.3 * tick : 0);
          const ops: MathOp[] = [];
          if (index)
            ops.push(
              ...shift(index.ops, lead - 0.3 * tick - index.width, -0.35 * s - index.descent),
            );
          ops.push({
            kind: 'line',
            points: [
              { x: lead - tick, y: -0.25 * s },
              { x: lead - tick * 0.65, y: -0.35 * s },
              { x: lead - tick * 0.35, y: bottom },
              { x: lead, y: top },
              { x: lead + body.width + 0.1 * s, y: top },
            ],
            width: RULE * s,
          });
          ops.push(...shift(body.ops, lead + 0.05 * s, 0));
          const indexTop = index ? 0.35 * s + index.descent + index.ascent : 0;
          return {
            width: lead + body.width + 0.15 * s,
            ascent: Math.max(-top + RULE * s, indexTop),
            descent: bottom,
            ops,
          };
        }
        case 'fenced': {
          const body = l.box(node.body, s);
          const ascent = Math.max(body.ascent, ASCENT * s);
          const descent = Math.max(body.descent, DESCENT * s);
          const open = fenceBox(node.open, ascent, descent, s);
          const close = fenceBox(node.close, ascent, descent, s);
          return hbox(
            [
              { box: open, gapBefore: 0 },
              { box: body, gapBefore: 0.05 * s },
              { box: close, gapBefore: 0.05 * s },
            ],
            s,
          );
        }
      }
    },
  };
  return l.box(tree, size);
}

/**
 * Approximate advance widths, as fractions of the font size, for a serif font. Used where there is
 * no canvas to measure with (tests, workers); the browser measures the real font.
 */
export const approximateMeasure: MeasureGlyphs = (text, size, bold) => {
  let em = 0;
  for (const ch of text) {
    if (/[il.,:;!'|′]/.test(ch)) em += 0.3;
    else if (/[fjrt()[\]{}]/.test(ch)) em += 0.38;
    else if (/[mwMW∑∏]/.test(ch)) em += 0.85;
    else if (/[A-Z]/.test(ch)) em += 0.68;
    else if (/[+−=<>×÷±∓≤≥≠≈≡→⇒↔∈]/.test(ch)) em += 0.62;
    else if (ch === ' ') em += 0.25;
    else em += 0.52;
  }
  return em * size * (bold ? 1.06 : 1);
};
