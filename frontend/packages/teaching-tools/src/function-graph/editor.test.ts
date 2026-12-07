/**
 * The function-graph editor through `openEditor`, with a real `EngineCore` and a minimal
 * `OverlayHost` over jsdom.
 */
import { createDocument, EngineCore, type CustomElement } from '@cat/canvas-engine';
import {
  createPluginRegistry,
  type OverlayHost,
  type WorldLayerOptions,
} from '@cat/canvas-engine/view';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createFunctionGraphElement,
  defaultFunctionGraphData,
  functionGraphElementDefinition,
  functionGraphPlugin,
  type FunctionGraphData,
} from '../index';
import { graphFieldMessage } from './editor';

const BOARD = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01';
const PAGE = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02';
const GRAPH = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e10';

function setup() {
  const plugins = createPluginRegistry();
  plugins.registerPlugin(functionGraphPlugin);
  const doc = createDocument({
    boardId: BOARD,
    firstPageId: PAGE,
    now: '2026-12-07T00:00:00.000Z',
  });
  const engine = new EngineCore(
    doc,
    { measureText: () => ({ width: 0, height: 0 }), plugins },
    () => GRAPH,
  );
  engine.commands.insertElements([
    createFunctionGraphElement({
      id: GRAPH,
      pageId: PAGE,
      index: 'a0',
      centre: { x: 200, y: 200 },
      data: defaultFunctionGraphData(),
    }),
  ]);
  const get = () => engine.doc.elements[GRAPH] as CustomElement<FunctionGraphData>;
  const root = document.createElement('div');
  document.body.append(root);
  const layers: { options: WorldLayerOptions; destroyed: boolean }[] = [];
  const focusCanvas = vi.fn();
  const host: OverlayHost = {
    engine,
    pageId: () => PAGE,
    viewport: () => ({ x: 0, y: 0, zoom: 1 }),
    onViewportChange: () => () => undefined,
    worldToScreen: (p) => p,
    screenToWorld: (p) => p,
    activeToolId: () => 'select',
    onToolChange: () => () => undefined,
    createWorldLayer(options) {
      const element = document.createElement('div');
      root.append(element);
      const record = { options, destroyed: false };
      layers.push(record);
      return {
        element,
        update: () => undefined,
        onScreenRect: () => () => undefined,
        destroy: () => {
          record.destroyed = true;
          element.remove();
        },
      };
    },
    previewOperations: () => () => undefined,
    asset: () => Promise.resolve(null),
    focusCanvas,
  };
  const open = () => functionGraphElementDefinition.openEditor?.(get(), host);
  return { engine, get, root, layers, focusCanvas, open };
}

const control = (root: HTMLElement, caption: string) => {
  const label = [...root.querySelectorAll('label')].find(
    (l) => l.querySelector('span')?.textContent === caption,
  );
  const c = label?.querySelector('input, select');
  if (!c) throw new Error(`no field ${caption}`);
  return c as HTMLInputElement;
};
const change = (c: HTMLInputElement | HTMLSelectElement, value: string) => {
  c.value = value;
  c.dispatchEvent(new Event('change', { bubbles: true }));
};
const button = (root: HTMLElement, name: string) => {
  const b = root.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
  if (!b) throw new Error(`no button ${name}`);
  return b;
};
const errorOf = (root: HTMLElement, c: HTMLElement) =>
  root.querySelector(`#${c.getAttribute('aria-describedby') ?? 'none'}`)?.textContent ?? null;

describe('function-graph editor', () => {
  afterEach(() => document.body.replaceChildren());

  it('opens a labelled, interactive panel with the current values', () => {
    const { root, layers, open } = setup();
    open();
    expect(layers[0]?.options).toMatchObject({
      interactive: true,
      label: 'Edit graph',
      sizing: 'resize',
    });
    expect(control(root, 'Curve 1: y =').value).toBe('x^2');
    expect(control(root, 'x from').value).toBe('-10');
    expect(control(root, 'Show grid').checked).toBe(true);
    expect(button(root, 'Remove curve 1').disabled).toBe(true);
  });

  it('writes each valid change, and the session is one undo step', () => {
    const { engine, get, root, open } = setup();
    open();
    change(control(root, 'Curve 1: y ='), 'sin(x)');
    change(control(root, 'x from'), '−5');
    const grid = control(root, 'Show grid');
    grid.checked = false;
    grid.dispatchEvent(new Event('change', { bubbles: true }));
    expect(get().data).toMatchObject({
      expressions: [{ expr: 'sin(x)', color: '#1D4ED8' }],
      xRange: { min: -5, max: 10 },
      showGrid: false,
    });
    engine.commands.undo();
    expect(get().data).toEqual(defaultFunctionGraphData());
  });

  it('shows the parser error beside the expression and writes nothing', () => {
    const { get, root, open } = setup();
    open();
    const expr = control(root, 'Curve 1: y =');
    change(expr, 'sin(');
    expect(expr.getAttribute('aria-invalid')).toBe('true');
    expect(errorOf(root, expr)).toBeTruthy();
    change(expr, '');
    expect(errorOf(root, expr)).toBe('Enter an expression in x');
    expect(get().data).toEqual(defaultFunctionGraphData());
    change(expr, 'x^3');
    expect(expr.hasAttribute('aria-invalid')).toBe(false);
    expect(get().data.expressions[0]?.expr).toBe('x^3');
  });

  it('checks the window: numbers in range, and "to" above "from"', () => {
    const { get, root, open } = setup();
    open();
    const xTo = control(root, 'x to');
    change(xTo, '-20');
    expect(errorOf(root, xTo)).toBe('Must be at least 0.1 more than From');
    const yFrom = control(root, 'y from');
    change(xTo, '10');
    change(yFrom, 'lots');
    expect(errorOf(root, yFrom)).toBe('Enter a number between −1,000,000 and 1,000,000');
    expect(get().data.yRange.min).toBe(-10);
  });

  it('adds curves in unused colours up to six, and removes them', () => {
    const { get, root, open } = setup();
    open();
    const add = button(root, 'Add curve');
    add.click();
    expect(get().data.expressions).toEqual([
      { expr: 'x^2', color: '#1D4ED8' },
      { expr: 'x', color: '#B91C1C' },
    ]);
    for (let i = 0; i < 4; i++) add.click();
    expect(get().data.expressions).toHaveLength(6);
    expect(add.disabled).toBe(true);
    button(root, 'Remove curve 1').click();
    expect(get().data.expressions).toHaveLength(5);
    expect(get().data.expressions[0]?.expr).toBe('x');
    expect(control(root, 'Curve 1: y =').value).toBe('x');
    expect(add.disabled).toBe(false);
  });

  it('Done closes the panel and gives focus back to the canvas', () => {
    const { root, layers, focusCanvas, open } = setup();
    open();
    [...root.querySelectorAll('button')].find((b) => b.textContent === 'Done')?.click();
    expect(layers[0]?.destroyed).toBe(true);
    expect(focusCanvas).toHaveBeenCalled();
  });

  it('keeps unknown schema messages as they are', () => {
    expect(graphFieldMessage('showGrid', 'Invalid input')).toBe('Invalid input');
  });
});
