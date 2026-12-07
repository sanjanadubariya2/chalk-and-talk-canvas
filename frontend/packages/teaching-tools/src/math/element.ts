/**
 * The `teaching-tools/math` custom element and its canvas plugin (A4-T5).
 *
 * The formula is typeset by this package (parse.ts, layout.ts) and drawn through `RenderContext`
 * only: glyph runs with `text` (plain text, drawn literally) and fraction bars, radicals and tall
 * brackets with `path`. No HTML, no MathML, no TeX engine, no DOM (plugin-api.md §1.6).
 */
import type { CustomElement, ElementId, PageId } from '@cat/canvas-engine';
import {
  cssFont,
  type CanvasPlugin,
  type CustomElementDefinition,
  type RenderContext,
} from '@cat/canvas-engine/view';
import type { Vec2 } from '@cat/contracts';
import {
  MATH_CUSTOM_TYPE,
  MATH_DATA_VERSION,
  MathDataSchema,
  describeMath,
  type MathData,
} from './data';
import { openMathEditor } from './editor';
import { approximateMeasure, layoutMath, type MathBox, type MeasureGlyphs } from './layout';
import { parseMath } from './parse';

export const MATH_PLUGIN_ID = 'teaching-tools/math';

interface Measurer {
  font: string;
  measureText(text: string): { width: number };
}

let measurer: Measurer | null | undefined;

/**
 * Measures with an `OffscreenCanvas` in the font stack the renderer uses for `serif` text
 * (`cssFont`), so glyphs are placed where the renderer draws them. Falls back to approximate
 * metrics where there is no canvas (tests, older browsers).
 */
export const measureGlyphs: MeasureGlyphs = (text, size, bold) => {
  if (measurer === undefined) {
    measurer =
      typeof OffscreenCanvas === 'function'
        ? (new OffscreenCanvas(1, 1).getContext('2d') as Measurer | null)
        : null;
  }
  if (!measurer) return approximateMeasure(text, size, bold);
  measurer.font = cssFont('serif', size, { bold, italic: false });
  return measurer.measureText(text).width;
};

/** Space around the formula inside the element, as a fraction of the font size. */
const PAD = 0.25;

export interface MathLayout {
  readonly box: MathBox;
  /** Natural size of the element at `data.fontSize`. */
  readonly width: number;
  readonly height: number;
}

/** Lays out `data` at its font size. Null when the formula does not parse. */
export function mathLayout(
  data: MathData,
  measure: MeasureGlyphs = measureGlyphs,
): MathLayout | null {
  const parsed = parseMath(data.latex);
  if (!parsed.ok) return null;
  const box = layoutMath(parsed.value, data.fontSize, measure);
  const pad = PAD * data.fontSize;
  return {
    box,
    width: box.width + 2 * pad,
    height: box.ascent + box.descent + 2 * pad,
  };
}

const cache = new WeakMap<CustomElement<MathData>, MathLayout | null>();

function layoutFor(el: CustomElement<MathData>): MathLayout | null {
  if (!cache.has(el)) cache.set(el, mathLayout(el.data));
  return cache.get(el) ?? null;
}

function renderMath(el: CustomElement<MathData>, ctx: RenderContext): void {
  const layout = layoutFor(el);
  if (!layout) {
    ctx.placeholder({ x: 0, y: 0, width: el.width, height: el.height }, 'Formula');
    return;
  }
  // The formula keeps its proportions and is fitted, centred, into the element's box.
  const k = Math.min(el.width / layout.width, el.height / layout.height);
  const pad = PAD * el.data.fontSize;
  const ox = (el.width - layout.width * k) / 2 + pad * k;
  const oy = (el.height - layout.height * k) / 2 + (pad + layout.box.ascent) * k;
  const at = (p: Vec2): Vec2 => ({ x: ox + p.x * k, y: oy + p.y * k });
  const { color } = el.data;
  for (const op of layout.box.ops) {
    if (op.kind === 'text') {
      ctx.text(op.text, at(op), {
        fontFamily: 'serif',
        fontSize: op.size * k,
        color,
        bold: op.bold,
        align: 'left',
        baseline: 'alphabetic',
      });
    } else {
      ctx.path([op.points.map(at)], {
        closed: false,
        stroke: { color, width: op.width * k, cap: 'round', join: 'round' },
      });
    }
  }
}

export const mathElementDefinition: CustomElementDefinition<MathData> = {
  customType: MATH_CUSTOM_TYPE,
  version: MATH_DATA_VERSION,
  dataSchema: MathDataSchema,
  resize: 'keep-aspect',
  getBounds: (el) => ({ x: el.x, y: el.y, width: el.width, height: el.height }),
  describe: (el) => describeMath(el.data),
  render: renderMath,
  openEditor: (el, host) => openMathEditor(el, host),
};

/** Register with the app's plugin registry: `plugins.registerPlugin(mathPlugin)`. */
export const mathPlugin: CanvasPlugin = {
  id: MATH_PLUGIN_ID,
  elementTypes: [mathElementDefinition],
};

export interface NewMathElement {
  readonly id: ElementId;
  readonly pageId: PageId;
  /** Fractional index, for example from `indicesOnTop`. */
  readonly index: string;
  /** Centre of the new element, in world units. */
  readonly centre: Vec2;
  readonly data: MathData;
  /** Width measurement; default the canvas measurer (tests pass their own). */
  readonly measure?: MeasureGlyphs;
}

/**
 * A new maths element sized to its formula at `data.fontSize`, ready for
 * `engine.commands.insertElements`. Validates the data (including the formula). Saving keeps two
 * decimals (schema §2), so the box is rounded here.
 */
export function createMathElement(input: NewMathElement): CustomElement<MathData> {
  const data = MathDataSchema.parse(input.data);
  const layout = mathLayout(data, input.measure);
  if (!layout) throw new Error('The formula does not parse');
  const r2 = (v: number): number => Math.round(v * 100) / 100;
  const width = r2(layout.width);
  const height = r2(layout.height);
  return {
    id: input.id,
    type: 'custom',
    pageId: input.pageId,
    index: input.index,
    x: r2(input.centre.x - width / 2),
    y: r2(input.centre.y - height / 2),
    width,
    height,
    rotation: 0,
    opacity: 1,
    locked: false,
    customType: MATH_CUSTOM_TYPE,
    customVersion: MATH_DATA_VERSION,
    data,
  };
}
