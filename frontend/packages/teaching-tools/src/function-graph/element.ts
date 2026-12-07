/**
 * The `teaching-tools/function-graph` custom element and its canvas plugin (A4-T3).
 *
 * Drawing goes through `RenderContext` only: `rect` for the frame, `path` for grid, axes and
 * curves, and `text` for numbers and the equations. Nothing from `data` reaches an HTML sink
 * (plugin-api.md §1.6), and expressions are never evaluated as code.
 */
import type { CustomElement, ElementId, PageId } from '@cat/canvas-engine';
import type { CanvasPlugin, CustomElementDefinition, RenderContext } from '@cat/canvas-engine/view';
import type { Vec2 } from '@cat/contracts';
import { formatNumber } from '../shared/number-format';
import { compileGraphExpression } from './compile';
import {
  FUNCTION_GRAPH_CUSTOM_TYPE,
  FUNCTION_GRAPH_DATA_VERSION,
  FunctionGraphDataSchema,
  describeFunctionGraph,
  equationText,
  type FunctionGraphData,
} from './data';
import { openFunctionGraphEditor } from './editor';
import { gridValues, niceStep, sampleGraph, type GraphWindow } from './sample';

export const FUNCTION_GRAPH_PLUGIN_ID = 'teaching-tools/function-graph';

const FRAME = '#6B7280';
const GRID = '#E5E7EB';
const AXIS = '#374151';
const LABEL = '#374151';
const PAPER = '#FFFFFF';

export interface GraphCurve {
  readonly color: string;
  /** Polylines in the element's local frame. */
  readonly runs: readonly (readonly Vec2[])[];
}

/** Everything `render` draws, in the element's local frame. Cached per element object. */
export interface GraphLayout {
  readonly width: number;
  readonly height: number;
  readonly fontSize: number;
  readonly gridX: readonly number[];
  readonly gridY: readonly number[];
  /** Local x of the y axis and local y of the x axis, when inside the window. */
  readonly axisX: number | null;
  readonly axisY: number | null;
  readonly toLocal: (p: Vec2) => Vec2;
  readonly curves: readonly GraphCurve[];
}

const cache = new WeakMap<CustomElement<FunctionGraphData>, GraphLayout>();

export function graphLayout(el: CustomElement<FunctionGraphData>): GraphLayout {
  const cached = cache.get(el);
  if (cached) return cached;
  const { width, height, data } = el;
  const window: GraphWindow = { x: data.xRange, y: data.yRange };
  const sx = width / (data.xRange.max - data.xRange.min);
  const sy = height / (data.yRange.max - data.yRange.min);
  const toLocal = (p: Vec2): Vec2 => ({
    x: (p.x - data.xRange.min) * sx,
    y: height - (p.y - data.yRange.min) * sy,
  });
  // About one sample per world unit of width, within the sampling limits.
  const samples = Math.round(width);
  const curves = data.expressions.map((e) => {
    const f = compileGraphExpression(e.expr);
    const runs = f.ok ? sampleGraph(f.value, window, samples).map((r) => r.map(toLocal)) : [];
    return { color: e.color, runs };
  });
  const inside = (v: number, r: { min: number; max: number }) => v >= r.min && v <= r.max;
  const layout: GraphLayout = {
    width,
    height,
    fontSize: Math.min(16, Math.max(8, Math.min(width, height) / 28)),
    gridX: gridValues(data.xRange, niceStep(data.xRange.max - data.xRange.min)),
    gridY: gridValues(data.yRange, niceStep(data.yRange.max - data.yRange.min)),
    axisX: inside(0, data.xRange) ? toLocal({ x: 0, y: 0 }).x : null,
    axisY: inside(0, data.yRange) ? toLocal({ x: 0, y: 0 }).y : null,
    toLocal,
    curves,
  };
  cache.set(el, layout);
  return layout;
}

function renderGraph(el: CustomElement<FunctionGraphData>, ctx: RenderContext): void {
  const g = graphLayout(el);
  const { width, height, fontSize, toLocal } = g;
  ctx.rect({ x: 0, y: 0, width, height }, { fill: { color: PAPER } });

  const lineWidth = Math.max(0.5, fontSize / 12);
  const xs = g.gridX.map((v) => toLocal({ x: v, y: 0 }).x);
  const ys = g.gridY.map((v) => toLocal({ x: 0, y: v }).y);
  if (el.data.showGrid) {
    const lines = [
      ...xs.map((x): Vec2[] => [
        { x, y: 0 },
        { x, y: height },
      ]),
      ...ys.map((y): Vec2[] => [
        { x: 0, y },
        { x: width, y },
      ]),
    ];
    ctx.path(lines, { stroke: { color: GRID, width: lineWidth } });
  }

  const axes: Vec2[][] = [];
  if (g.axisX !== null)
    axes.push([
      { x: g.axisX, y: 0 },
      { x: g.axisX, y: height },
    ]);
  if (g.axisY !== null)
    axes.push([
      { x: 0, y: g.axisY },
      { x: width, y: g.axisY },
    ]);
  if (axes.length > 0) ctx.path(axes, { stroke: { color: AXIS, width: lineWidth * 2 } });

  // Numbers along the x axis (or the bottom edge) and the y axis (or the left edge). Every other
  // grid value when they would crowd.
  const labelY = Math.min(height - fontSize * 1.2, Math.max(fontSize * 0.2, g.axisY ?? height));
  const labelX = Math.max(fontSize * 0.3, Math.min(width - fontSize * 3, g.axisX ?? 0));
  const textStyle = { fontFamily: 'sans', fontSize, color: LABEL } as const;
  const everyX = xs.length > 12 ? 2 : 1;
  g.gridX.forEach((v, i) => {
    const x = xs[i];
    if (v === 0 || i % everyX !== 0 || x === undefined) return;
    ctx.text(
      formatNumber(v, 6),
      { x, y: labelY + fontSize * 0.2 },
      {
        ...textStyle,
        align: 'center',
        baseline: 'top',
      },
    );
  });
  const everyY = ys.length > 12 ? 2 : 1;
  g.gridY.forEach((v, i) => {
    const y = ys[i];
    if (v === 0 || i % everyY !== 0 || y === undefined) return;
    ctx.text(
      formatNumber(v, 6),
      { x: labelX + fontSize * 0.3, y },
      {
        ...textStyle,
        align: 'left',
        baseline: 'middle',
      },
    );
  });

  for (const curve of g.curves) {
    if (curve.runs.length === 0) continue;
    ctx.path(curve.runs, {
      closed: false,
      stroke: { color: curve.color, width: lineWidth * 3, cap: 'round', join: 'round' },
    });
  }

  // The equations, top left, in their curve colours: plain text, drawn literally.
  el.data.expressions.forEach((e, i) => {
    ctx.text(
      equationText(e.expr),
      { x: fontSize * 0.6, y: fontSize * (0.5 + i * 1.4) },
      {
        ...textStyle,
        color: e.color,
        bold: true,
        baseline: 'top',
      },
    );
  });

  ctx.rect({ x: 0, y: 0, width, height }, { stroke: { color: FRAME, width: lineWidth * 2 } });
}

export const functionGraphElementDefinition: CustomElementDefinition<FunctionGraphData> = {
  customType: FUNCTION_GRAPH_CUSTOM_TYPE,
  version: FUNCTION_GRAPH_DATA_VERSION,
  dataSchema: FunctionGraphDataSchema,
  // The window is fitted to the box, so any box works; data never changes on resize.
  resize: 'free',
  getBounds: (el) => ({ x: el.x, y: el.y, width: el.width, height: el.height }),
  describe: (el) => describeFunctionGraph(el.data),
  render: renderGraph,
  openEditor: (el, host) => openFunctionGraphEditor(el, host),
};

/** Register with the app's plugin registry: `plugins.registerPlugin(functionGraphPlugin)`. */
export const functionGraphPlugin: CanvasPlugin = {
  id: FUNCTION_GRAPH_PLUGIN_ID,
  elementTypes: [functionGraphElementDefinition],
};

export interface NewFunctionGraphElement {
  readonly id: ElementId;
  readonly pageId: PageId;
  /** Fractional index, for example from `indicesOnTop`. */
  readonly index: string;
  /** Centre of the new element, in world units. */
  readonly centre: Vec2;
  readonly data: FunctionGraphData;
  /** Box size in world units. Default 480 × 360. */
  readonly width?: number;
  readonly height?: number;
}

/**
 * A new function-graph element, ready for `engine.commands.insertElements`. The data is validated
 * here (including every expression) as well as by the engine. Saving keeps two decimals (schema
 * §2), so the box is rounded to two decimals here.
 */
export function createFunctionGraphElement(
  input: NewFunctionGraphElement,
): CustomElement<FunctionGraphData> {
  const data = FunctionGraphDataSchema.parse(input.data);
  const r2 = (v: number): number => Math.round(v * 100) / 100;
  const width = r2(input.width ?? 480);
  const height = r2(input.height ?? 360);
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
    customType: FUNCTION_GRAPH_CUSTOM_TYPE,
    customVersion: FUNCTION_GRAPH_DATA_VERSION,
    data,
  };
}
