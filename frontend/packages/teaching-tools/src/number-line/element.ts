/**
 * The `teaching-tools/number-line` custom element and its canvas plugin (CR-004, approved
 * 2026-12-07; schema §4.7). Drawn through `RenderContext` only; labels are generated from the
 * numbers in `data` and drawn with `RenderContext.text`, never as HTML (plugin-api.md §1.6).
 */
import {
  distToPolyline,
  type CustomElement,
  type ElementId,
  type PageId,
} from '@cat/canvas-engine';
import type { CanvasPlugin, CustomElementDefinition, RenderContext } from '@cat/canvas-engine/view';
import type { Vec2 } from '@cat/contracts';
import { openNumberLineEditor } from './editor';
import {
  NUMBER_LINE_CUSTOM_TYPE,
  NUMBER_LINE_CUSTOM_VERSION,
  NumberLineDataSchema,
  defaultNumberLineData,
  validateNumberLineData,
  type NumberLineElementData,
} from './element-data';
import { heightFor, numberLineLayout, type NumberLineLayout } from './layout';
import { numberLineJump } from './number-line';

export const NUMBER_LINE_PLUGIN_ID = 'teaching-tools/number-line';

const cache = new WeakMap<CustomElement<NumberLineElementData>, NumberLineLayout>();

/** The layout for the element as it is now; cached per element object. */
export function numberLineLayoutFor(el: CustomElement<NumberLineElementData>): NumberLineLayout {
  let layout = cache.get(el);
  if (!layout) {
    layout = numberLineLayout(el.data, el.width, el.height);
    cache.set(el, layout);
  }
  return layout;
}

function render(el: CustomElement<NumberLineElementData>, ctx: RenderContext): void {
  const layout = numberLineLayoutFor(el);
  const { color } = el.data;
  const stroke = { color, width: layout.strokeWidth, cap: 'round', join: 'round' } as const;
  ctx.path([layout.line], { stroke, closed: false });
  if (layout.ticks.length > 0) {
    ctx.path(
      layout.ticks.map((t) => [
        { x: t.x, y: t.y0 },
        { x: t.x, y: t.y1 },
      ]),
      { stroke, closed: false },
    );
  }
  for (const label of layout.labels) {
    ctx.text(label.text, label.at, {
      fontFamily: 'sans',
      fontSize: label.size,
      color,
      align: 'center',
      baseline: 'middle',
    });
  }
  for (const jump of layout.jumps) {
    ctx.path([jump.points], {
      closed: false,
      stroke: { color: jump.color, width: layout.strokeWidth * 1.4, cap: 'round', join: 'round' },
    });
    ctx.path([jump.arrow], { closed: true, fill: { color: jump.color } });
    ctx.text(jump.label.text, jump.label.at, {
      fontFamily: 'sans',
      fontSize: jump.label.size,
      color: jump.color,
      align: 'center',
      baseline: 'middle',
      bold: true,
    });
  }
}

function hitTest(el: CustomElement<NumberLineElementData>, p: Vec2, tolerance: number): boolean {
  const layout = numberLineLayoutFor(el);
  const u = layout.unit;
  const inBand =
    p.x >= -tolerance &&
    p.x <= el.width + tolerance &&
    p.y >= layout.baseline - 0.6 * u - tolerance &&
    p.y <= layout.baseline + 2 * u + tolerance;
  if (inBand) return true;
  return layout.jumps.some(
    (j) =>
      distToPolyline(p, j.points) <= tolerance + layout.strokeWidth ||
      Math.hypot(p.x - j.label.at.x, p.y - j.label.at.y) <= j.label.size + tolerance,
  );
}

const fmt = (v: number) => (v < 0 ? `minus ${-v}` : String(v));

/** "Number line from 0 to 10, marked every 1, with 1 jump: plus 3 from 2 to 5". */
export function describeNumberLine(data: NumberLineElementData): string {
  const cfg = { min: data.min, max: data.max, length: 1, step: data.majorStep };
  const parts = [
    `Number line from ${fmt(data.min)} to ${fmt(data.max)}, marked every ${data.majorStep}`,
  ];
  if (data.subdivisions > 0) parts.push(`with ${data.subdivisions + 1} parts between marks`);
  if (data.labels === 'fraction') parts.push('labelled as fractions');
  let text = parts.join(', ');
  if (data.jumps.length > 0) {
    const hops = data.jumps.map((j) => {
      const label = numberLineJump(cfg, j.from, j.to).label;
      const said = label.startsWith('−') ? `minus ${label.slice(1)}` : `plus ${label.slice(1)}`;
      return `${said} from ${fmt(j.from)} to ${fmt(j.to)}`;
    });
    text += `, with ${data.jumps.length} ${data.jumps.length === 1 ? 'jump' : 'jumps'}: ${hops.join('; ')}`;
  }
  return text;
}

export const numberLineElementDefinition: CustomElementDefinition<NumberLineElementData> = {
  customType: NUMBER_LINE_CUSTOM_TYPE,
  version: NUMBER_LINE_CUSTOM_VERSION,
  dataSchema: NumberLineDataSchema,
  resize: 'free',
  hitTest,
  describe: (el) => describeNumberLine(el.data),
  render,
  openEditor: (el, host) => openNumberLineEditor(el, host),
};

/** Register with the app's plugin registry: `plugins.registerPlugin(numberLinePlugin)`. */
export const numberLinePlugin: CanvasPlugin = {
  id: NUMBER_LINE_PLUGIN_ID,
  elementTypes: [numberLineElementDefinition],
};

export interface NewNumberLineElement {
  readonly id: ElementId;
  readonly pageId: PageId;
  /** Fractional index, for example from `indicesOnTop`. */
  readonly index: string;
  /** Centre of the new element, in world units. */
  readonly centre: Vec2;
  /** Default: 0 to 10, step 1, no jumps. */
  readonly data?: NumberLineElementData;
  /** Line length, world units. Default 600. */
  readonly width?: number;
  /** Label size, world units. Default 18. */
  readonly labelSize?: number;
}

/**
 * A new number-line element, ready for `engine.commands.insertElements`. Throws a `RangeError`
 * listing the problems when `data` is invalid.
 */
export function createNumberLineElement(
  input: NewNumberLineElement,
): CustomElement<NumberLineElementData> {
  const checked = validateNumberLineData(input.data ?? defaultNumberLineData());
  if (!checked.ok) {
    throw new RangeError(checked.error.map((i) => `${i.path}: ${i.message}`).join('; '));
  }
  const data = checked.value;
  const r2 = (v: number): number => Math.round(v * 100) / 100;
  const width = r2(input.width ?? 600);
  const height = r2(heightFor(input.labelSize ?? 18, data.jumps.length > 0));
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
    customType: NUMBER_LINE_CUSTOM_TYPE,
    customVersion: NUMBER_LINE_CUSTOM_VERSION,
    data,
  };
}
