/**
 * The maths editor through `openEditor`, with a real `EngineCore` and a minimal `OverlayHost`
 * over jsdom (glyph widths come from the approximate measurer there).
 */
import { createDocument, EngineCore, type CustomElement } from '@cat/canvas-engine';
import {
  createPluginRegistry,
  type OverlayHost,
  type WorldLayerOptions,
} from '@cat/canvas-engine/view';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createMathElement,
  defaultMathData,
  mathElementDefinition,
  mathLayout,
  mathPlugin,
  type MathData,
} from '../index';
import { mathFieldMessage } from './editor';

const BOARD = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01';
const PAGE = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02';
const MATH = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e10';

function setup() {
  const plugins = createPluginRegistry();
  plugins.registerPlugin(mathPlugin);
  const doc = createDocument({
    boardId: BOARD,
    firstPageId: PAGE,
    now: '2026-12-07T00:00:00.000Z',
  });
  const engine = new EngineCore(
    doc,
    { measureText: () => ({ width: 0, height: 0 }), plugins },
    () => MATH,
  );
  engine.commands.insertElements([
    createMathElement({
      id: MATH,
      pageId: PAGE,
      index: 'a0',
      centre: { x: 200, y: 200 },
      data: defaultMathData('x^2'),
    }),
  ]);
  const get = () => engine.doc.elements[MATH] as CustomElement<MathData>;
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
  const open = () => mathElementDefinition.openEditor?.(get(), host);
  return { engine, get, root, layers, focusCanvas, open };
}

const control = (root: HTMLElement, caption: string) => {
  const label = [...root.querySelectorAll('label')].find(
    (l) => l.querySelector('span')?.textContent === caption,
  );
  const c = label?.querySelector('input, select, textarea');
  if (!c) throw new Error(`no field ${caption}`);
  return c as HTMLInputElement;
};
const type = (c: HTMLInputElement, value: string) => {
  c.value = value;
  c.dispatchEvent(new Event('input', { bubbles: true }));
};
const change = (c: HTMLInputElement, value: string) => {
  c.value = value;
  c.dispatchEvent(new Event('change', { bubbles: true }));
};
const errorOf = (root: HTMLElement, c: HTMLElement) =>
  root.querySelector(`#${c.getAttribute('aria-describedby') ?? 'none'}`)?.textContent ?? null;

describe('maths editor', () => {
  afterEach(() => document.body.replaceChildren());

  it('opens a labelled panel with the source, size and colour', () => {
    const { root, layers, open } = setup();
    open();
    expect(layers[0]?.options).toMatchObject({ interactive: true, label: 'Edit formula' });
    const latex = control(root, 'LaTeX');
    expect(latex.tagName).toBe('TEXTAREA');
    expect(latex.value).toBe('x^2');
    expect(control(root, 'Size').value).toBe('32');
    expect(root.textContent).toContain('Maths: x squared');
  });

  it('redraws as the formula is typed, resizes the box, and the session is one undo step', () => {
    const { engine, get, root, open } = setup();
    const before = get();
    open();
    type(control(root, 'LaTeX'), '\\frac{1}{2}');
    type(control(root, 'LaTeX'), '\\frac{1}{2} + x^2');
    const after = get();
    expect(after.data.latex).toBe('\\frac{1}{2} + x^2');
    const natural = mathLayout(after.data);
    expect(after.width).toBeCloseTo(natural?.width ?? 0, 1);
    expect(after.height).toBeCloseTo(natural?.height ?? 0, 1);
    expect(after).toMatchObject({ x: before.x, y: before.y });
    expect(root.textContent).toContain('the fraction 1 over 2');
    engine.commands.undo();
    expect(get().data.latex).toBe('x^2');
  });

  it('keeps the scale of an enlarged formula', () => {
    const { engine, get, root, open } = setup();
    const el = get();
    engine.commands.updateElements([
      { id: MATH, changes: { width: el.width * 2, height: el.height * 2 } },
    ]);
    open();
    type(control(root, 'LaTeX'), 'x^3');
    const natural = mathLayout(get().data);
    expect(get().width).toBeCloseTo((natural?.width ?? 0) * 2, 1);
  });

  it('shows parser and size errors beside their fields and writes nothing', () => {
    const { get, root, open } = setup();
    open();
    const latex = control(root, 'LaTeX');
    type(latex, '\\frac{1}');
    expect(latex.getAttribute('aria-invalid')).toBe('true');
    expect(errorOf(root, latex)).toBeTruthy();
    type(latex, '');
    expect(errorOf(root, latex)).toBe('Enter a formula');
    const size = control(root, 'Size');
    change(size, '500');
    expect(errorOf(root, size)).toBe('Enter a size from 8 to 200');
    expect(get().data).toEqual(defaultMathData('x^2'));
    type(latex, 'y');
    change(size, '48');
    expect(get().data).toMatchObject({ latex: 'y', fontSize: 48 });
  });

  it('Done closes the panel and gives focus back to the canvas', () => {
    const { root, layers, focusCanvas, open } = setup();
    open();
    [...root.querySelectorAll('button')].find((b) => b.textContent === 'Done')?.click();
    expect(layers[0]?.destroyed).toBe(true);
    expect(focusCanvas).toHaveBeenCalled();
  });

  it('keeps other schema messages as they are', () => {
    expect(mathFieldMessage('color', 'Invalid colour')).toBe('Invalid colour');
  });
});
