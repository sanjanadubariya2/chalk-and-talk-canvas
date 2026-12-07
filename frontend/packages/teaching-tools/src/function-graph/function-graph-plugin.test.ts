/**
 * Contract-level tests for the `teaching-tools/function-graph` plugin, through the public entry
 * points `@cat/canvas-engine` and `@cat/canvas-engine/view` only, as the shell will use them.
 */
import {
  createDocument,
  EngineCore,
  indicesOnTop,
  serializeDocument,
  type CustomElement,
} from '@cat/canvas-engine';
import { createPluginRegistry, type RenderContext } from '@cat/canvas-engine/view';
import type { Vec2 } from '@cat/contracts';
import { describe, expect, it } from 'vitest';
import {
  FUNCTION_GRAPH_CUSTOM_TYPE,
  createFunctionGraphElement,
  defaultFunctionGraphData,
  functionGraphElementDefinition,
  functionGraphPlugin,
  type FunctionGraphData,
} from '../index';

const BOARD = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01';
const PAGE = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02';
let n = 0;
const newId = () => `0193a0b2-7c1e-7a10-9a3e-${(0x3f6d1c7b9f00 + n++).toString(16)}`;
const measureText = () => ({ width: 0, height: 0 });

function setup() {
  const plugins = createPluginRegistry();
  plugins.registerPlugin(functionGraphPlugin);
  const doc = createDocument({
    boardId: BOARD,
    firstPageId: PAGE,
    now: '2026-12-07T00:00:00.000Z',
  });
  const engine = new EngineCore(doc, { measureText, plugins }, newId);
  return { plugins, engine };
}

function insertGraph(engine: EngineCore, data: FunctionGraphData = defaultFunctionGraphData()) {
  const [index] = indicesOnTop(engine.doc.elements, PAGE, 1);
  if (index === undefined) throw new Error('no index');
  const el = createFunctionGraphElement({
    id: engine.newId(),
    pageId: PAGE,
    index,
    centre: { x: 400, y: 300 },
    data,
  });
  engine.commands.insertElements([el], { label: 'Add graph' });
  return el;
}

const graphs = (engine: EngineCore) =>
  Object.values(engine.doc.elements).filter(
    (e): e is CustomElement<FunctionGraphData> =>
      e.type === 'custom' && e.customType === FUNCTION_GRAPH_CUSTOM_TYPE,
  );

interface Call {
  kind: string;
  args: unknown[];
}

function recorder(): RenderContext & { calls: Call[] } {
  const calls: Call[] = [];
  const rec =
    (kind: string) =>
    (...args: unknown[]): void => {
      calls.push({ kind, args });
    };
  return {
    calls,
    zoom: 1,
    resolution: 1,
    signal: new AbortController().signal,
    path: rec('path'),
    rect: rec('rect'),
    ellipse: rec('ellipse'),
    text: rec('text'),
    bitmap: rec('bitmap'),
    placeholder: rec('placeholder'),
    asset: () => ({ status: 'missing' }),
    assetUrl: () => Promise.resolve(null),
    invalidate: rec('invalidate'),
  };
}

const render = (el: CustomElement<FunctionGraphData>) => {
  const ctx = recorder();
  functionGraphElementDefinition.render(el, ctx);
  return ctx.calls;
};

describe('teaching-tools/function-graph plugin', () => {
  it('registers one element type under its own package prefix', () => {
    const { plugins } = setup();
    expect(plugins.elementType(FUNCTION_GRAPH_CUSTOM_TYPE)).toBe(functionGraphElementDefinition);
    expect(functionGraphPlugin.id.startsWith('teaching-tools/')).toBe(true);
    expect(functionGraphElementDefinition.version).toBe(1);
  });

  it('inserting is one undo step, and the engine validates the element as ready', () => {
    const { engine } = setup();
    insertGraph(engine);
    const [el] = graphs(engine);
    expect(el && engine.customStatus(el).kind).toBe('ready');
    engine.commands.undo();
    expect(graphs(engine)).toHaveLength(0);
    engine.commands.redo();
    expect(graphs(engine)).toHaveLength(1);
  });

  it('an invalid expression is rejected by the command and changes nothing', () => {
    const { engine } = setup();
    insertGraph(engine);
    const id = graphs(engine)[0]?.id ?? '';
    const before = engine.doc;
    const data = {
      ...defaultFunctionGraphData(),
      expressions: [{ expr: 'alert(1)', color: '#000000' }],
    };
    expect(() => engine.commands.updateElements([{ id, changes: { data } }])).toThrow();
    expect(engine.doc).toBe(before);
  });

  it('expressions and the window are editable through commands, as one undo step', () => {
    const { engine } = setup();
    insertGraph(engine);
    const id = graphs(engine)[0]?.id ?? '';
    const data: FunctionGraphData = {
      ...defaultFunctionGraphData(),
      expressions: [
        { expr: 'sin(x)', color: '#1D4ED8' },
        { expr: 'cos(x)', color: '#B91C1C' },
      ],
      yRange: { min: -2, max: 2 },
    };
    engine.commands.updateElements([{ id, changes: { data } }]);
    expect(graphs(engine)[0]?.data.expressions).toHaveLength(2);
    engine.commands.undo();
    expect(graphs(engine)[0]?.data).toEqual(defaultFunctionGraphData());
  });

  it('round-trips through save and load unchanged', () => {
    const { engine, plugins } = setup();
    insertGraph(engine, {
      ...defaultFunctionGraphData(),
      expressions: [{ expr: 'y = 0.5x^3 - 2x', color: '#047857' }],
      xRange: { min: -3.25, max: 4.5 },
    });
    const json = JSON.parse(JSON.stringify(serializeDocument(engine.doc))) as typeof engine.doc;
    const again = new EngineCore(json, { measureText, plugins }, newId);
    expect(graphs(again)).toEqual(graphs(engine));
    expect(serializeDocument(again.doc)).toEqual(json);
    const [el] = graphs(again);
    expect(el && again.customStatus(el).kind).toBe('ready');
  });

  it('renders frame, grid, axes, numbers, curves and equations through RenderContext only', () => {
    const { engine } = setup();
    insertGraph(engine);
    const [el] = graphs(engine);
    if (!el) throw new Error('no graph');
    const calls = render(el);
    const kinds = new Set(calls.map((c) => c.kind));
    expect([...kinds].sort()).toEqual(['path', 'rect', 'text']);
    const texts = calls.filter((c) => c.kind === 'text').map((c) => c.args[0]);
    expect(texts).toContain('y = x^2');
    expect(texts).toContain('2');
    expect(texts).toContain('-10');
    // Everything drawn stays inside the element's box.
    for (const c of calls.filter((k) => k.kind === 'path')) {
      for (const contour of c.args[0] as Vec2[][])
        for (const p of contour) {
          expect(p.x).toBeGreaterThanOrEqual(-1e-6);
          expect(p.x).toBeLessThanOrEqual(el.width + 1e-6);
          expect(p.y).toBeGreaterThanOrEqual(-1e-6);
          expect(p.y).toBeLessThanOrEqual(el.height + 1e-6);
        }
    }
  });

  it('keeps every path call within the RenderContext point limit', () => {
    const { engine } = setup();
    insertGraph(engine, {
      ...defaultFunctionGraphData(),
      expressions: Array.from({ length: 6 }, (_, i) => ({
        expr: `sin(${i + 1}x) * 9`,
        color: '#1D4ED8',
      })),
      xRange: { min: -1_000_000, max: 1_000_000 },
    });
    const [el] = graphs(engine);
    if (!el) throw new Error('no graph');
    for (const c of render(el).filter((k) => k.kind === 'path')) {
      const points = (c.args[0] as Vec2[][]).reduce((s, contour) => s + contour.length, 0);
      expect(points).toBeLessThanOrEqual(100_000);
    }
  });

  it('the grid can be turned off', () => {
    const { engine } = setup();
    insertGraph(engine, { ...defaultFunctionGraphData(), showGrid: false });
    const [el] = graphs(engine);
    if (!el) throw new Error('no graph');
    const grey = render(el).filter(
      (c) =>
        c.kind === 'path' &&
        (c.args[1] as { stroke?: { color: string } }).stroke?.color === '#E5E7EB',
    );
    expect(grey).toHaveLength(0);
  });

  it('describes itself for screen readers', () => {
    const { engine } = setup();
    insertGraph(engine);
    const [el] = graphs(engine);
    if (!el) throw new Error('no graph');
    expect(functionGraphElementDefinition.describe?.(el)).toBe(
      'Graph of y = x^2, x from -10 to 10, y from -10 to 10',
    );
  });
});
