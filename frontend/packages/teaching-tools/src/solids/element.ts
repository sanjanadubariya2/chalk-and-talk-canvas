/**
 * The `teaching-tools/solid` custom element (ADR-022 Type 1) and its canvas plugin.
 *
 * Rendering goes through `RenderContext.path` only: no text, no bitmaps, no DOM, and nothing from
 * `data` reaches an HTML sink (plugin-api.md §1.6).
 */
import type { CustomElement, ElementId, PageId } from '@cat/canvas-engine';
import type { CanvasPlugin, CustomElementDefinition, RenderContext } from '@cat/canvas-engine/view';
import type { Vec2 } from '@cat/contracts';
import {
  SOLID_CUSTOM_TYPE,
  SOLID_DATA_VERSION,
  SolidDataSchema,
  describeSolid,
  type SolidData,
} from './data';
import { drawSolid, drawingContains, fitDrawing, type FittedDrawing } from './drawing';
import type { LineRole } from './nets';

export const SOLIDS_PLUGIN_ID = 'teaching-tools/solids';

const cache = new WeakMap<CustomElement<SolidData>, FittedDrawing>();

/** The drawing fitted to the element's box, in its local frame. Cached per element object. */
export function solidDrawingFor(el: CustomElement<SolidData>): FittedDrawing {
  let fitted = cache.get(el);
  if (!fitted) {
    fitted = fitDrawing(drawSolid(el.data), el.width, el.height, el.data.strokeWidth);
    cache.set(el, fitted);
  }
  return fitted;
}

/**
 * Dash patterns in world units. They grow with the element so a large drawing does not need
 * thousands of dashes (the renderer draws a pattern of more than 10,000 dashes solid).
 */
export function dashUnit(el: CustomElement<SolidData>): number {
  return Math.max(el.data.strokeWidth, Math.min(el.width, el.height) / 150);
}

const dashFor = (role: LineRole, unit: number): readonly number[] | undefined => {
  switch (role) {
    case 'hidden':
      return [3 * unit, 2.5 * unit];
    case 'fold':
      return [1.5 * unit, 1.5 * unit];
    case 'visible':
      return undefined;
  }
};

const ROLES: readonly LineRole[] = ['visible', 'hidden', 'fold'];

function renderSolid(el: CustomElement<SolidData>, ctx: RenderContext): void {
  const drawing = solidDrawingFor(el);
  const { strokeColor, strokeWidth, fillColor } = el.data;
  if (fillColor !== null && drawing.faces.length > 0) {
    ctx.path(drawing.faces, { fill: { color: fillColor }, closed: true });
  }
  const unit = dashUnit(el);
  for (const role of ROLES) {
    const contours: (readonly Vec2[])[] = drawing.lines
      .filter((l) => l.role === role)
      .map((l) => l.points);
    if (contours.length === 0) continue;
    const dash = dashFor(role, unit);
    ctx.path(contours, {
      closed: false,
      stroke: {
        color: strokeColor,
        width: role === 'visible' ? strokeWidth : strokeWidth * 0.75,
        cap: 'round',
        join: 'round',
        ...(dash ? { dash } : {}),
      },
    });
  }
}

export const solidElementDefinition: CustomElementDefinition<SolidData> = {
  customType: SOLID_CUSTOM_TYPE,
  version: SOLID_DATA_VERSION,
  dataSchema: SolidDataSchema,
  // The drawing keeps its proportions; it is fitted into whatever box the element has.
  resize: 'keep-aspect',
  getBounds: (el) => ({ x: el.x, y: el.y, width: el.width, height: el.height }),
  hitTest: (el, point, tolerance) =>
    drawingContains(solidDrawingFor(el), point, tolerance + el.data.strokeWidth / 2),
  describe: (el) => describeSolid(el.data),
  render: renderSolid,
};

/** Register with the app's plugin registry: `plugins.registerPlugin(solidsPlugin)`. */
export const solidsPlugin: CanvasPlugin = {
  id: SOLIDS_PLUGIN_ID,
  elementTypes: [solidElementDefinition],
};

export interface NewSolidElement {
  readonly id: ElementId;
  readonly pageId: PageId;
  /** Fractional index, for example from `indicesOnTop` (ignored by `applyOperations`). */
  readonly index: string;
  /** Centre of the new element, in world units. */
  readonly centre: Vec2;
  readonly data: SolidData;
  /** Longer side of the element box, in world units. Default 240. */
  readonly size?: number;
}

/**
 * A new solid element whose box has the drawing's proportions, ready for
 * `engine.commands.insertElements`. The data is validated here as well as by the engine.
 * Saving rounds numbers to two decimals (schema §2), including `data`, so give dimensions with at
 * most two decimals.
 */
export function createSolidElement(input: NewSolidElement): CustomElement<SolidData> {
  const data = SolidDataSchema.parse(input.data);
  const size = input.size ?? 240;
  const drawing = fitDrawing(drawSolid(data), 1, 1, 0);
  const points = [...drawing.lines.flatMap((l) => l.points), ...drawing.faces.flat()];
  const xs = points.map((q) => q.x);
  const ys = points.map((q) => q.y);
  const w = Math.max(...xs) - Math.min(...xs) || 1;
  const h = Math.max(...ys) - Math.min(...ys) || 1;
  const pad = 2 * data.strokeWidth;
  const k = (size - pad) / Math.max(w, h);
  // Two decimals, as the document is saved (schema §2), so a save does not change the element.
  const r2 = (v: number): number => Math.round(v * 100) / 100;
  const width = r2(w * k + pad);
  const height = r2(h * k + pad);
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
    customType: SOLID_CUSTOM_TYPE,
    customVersion: SOLID_DATA_VERSION,
    data,
  };
}
