/**
 * CR-004 `teaching-tools/number-line` plugin through the public entry point: layout, drawing,
 * hit-testing, description, insertion into a real engine, and the editor over jsdom.
 */
import { createDocument, EngineCore, type CustomElement } from '@cat/canvas-engine';
import {
  createPluginRegistry,
  type OverlayHost,
  type RenderContext,
  type WorldLayerOptions,
} from '@cat/canvas-engine/view';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createNumberLineElement,
  defaultNumberLineData,
  describeNumberLine,
  numberLineElementDefinition,
  numberLinePlugin,
  type NumberLineElementData,
} from '../index';
import { friendly } from './editor';
import { heightFor, numberLineLayout, unitFor } from './layout';

const BOARD = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01';
const PAGE = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02';
const LINE = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e10';

const data = (over: Partial<NumberLineElementData> = {}): NumberLineElementData => ({
  ...defaultNumberLineData(),
  ...over,
});

function setup(d = data()) {
  const plugins = createPluginRegistry();
  plugins.registerPlugin(numberLinePlugin);
  const doc = createDocument({
    boardId: BOARD,
    firstPageId: PAGE,
    now: '2026-12-07T00:00:00.000Z',
  });
  const engine = new EngineCore(
    doc,
    { measureText: () => ({ width: 0, height: 0 }), plugins },
    () => LINE,
  );
  engine.commands.insertElements([
    createNumberLineElement({
      id: LINE,
      pageId: PAGE,
      index: 'a0',
      centre: { x: 300, y: 100 },
      data: d,
    }),
  ]);
  const get = () => engine.doc.elements[LINE] as CustomElement<NumberLineElementData>;
  return { engine, get };
}

function recordingContext() {
  const calls: { op: string; args: unknown[] }[] = [];
  const rec =
    (op: string) =>
    (...args: unknown[]) =>
      calls.push({ op, args });
  const ctx: RenderContext = {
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
    invalidate: () => undefined,
  };
  return { ctx, calls };
}

describe('number-line layout', () => {
  it('keeps the label size when jumps come and go', () => {
    expect(heightFor(18, false)).toBeCloseTo(46.8);
    expect(heightFor(18, true)).toBeCloseTo(100.8);
    expect(unitFor(heightFor(18, true), true)).toBeCloseTo(18);
  });

  it('runs left to right from min at 0 to max at the width (ADR-013)', () => {
    const layout = numberLineLayout(data({ min: -5, max: 5 }), 500, heightFor(20, false));
    expect(layout.line).toEqual([
      { x: 0, y: layout.baseline },
      { x: 500, y: layout.baseline },
    ]);
    const labels = layout.labels.map((l) => l.text);
    expect(labels[0]).toBe('−5');
    expect(labels.at(-1)).toBe('5');
    const xs = layout.labels.map((l) => l.at.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  });

  it('thins labels that would overlap, but keeps every tick', () => {
    const layout = numberLineLayout(data({ min: 0, max: 1000, majorStep: 10 }), 400, 47);
    expect(layout.ticks).toHaveLength(101);
    expect(layout.labels.length).toBeLessThan(101);
    expect(layout.labels[0]?.text).toBe('0');
  });

  it('labels fractions at the small ticks when they fit', () => {
    const layout = numberLineLayout(
      data({ min: 0, max: 2, subdivisions: 3, labels: 'fraction' }),
      800,
      heightFor(16, false),
    );
    expect(layout.labels.map((l) => l.text)).toContain('1 1/2');
    expect(layout.labels.map((l) => l.text)).toContain('1/4');
  });

  it('draws a hop arc above the line with its change as a label', () => {
    const d = data({ jumps: [{ from: 2, to: 5, color: '#B91C1C' }] });
    const height = heightFor(18, true);
    const layout = numberLineLayout(d, 600, height);
    const jump = layout.jumps[0];
    if (!jump) throw new Error('no jump');
    expect(jump.label.text).toBe('+3');
    expect(jump.points[0]?.x).toBeCloseTo(120);
    expect(jump.points.at(-1)?.x).toBeCloseTo(300);
    const top = Math.min(...jump.points.map((p) => p.y));
    expect(top).toBeLessThan(layout.baseline);
    expect(jump.label.at.y - jump.label.size / 2).toBeGreaterThanOrEqual(0);
    const back = numberLineLayout(
      data({ jumps: [{ from: 5, to: 2, color: '#000000' }] }),
      600,
      height,
    );
    expect(back.jumps[0]?.label.text).toBe('−3');
  });
});

describe('number-line element', () => {
  it('inserts as a valid, ready element with its own height', () => {
    const { engine, get } = setup();
    expect(engine.customStatus(get()).kind).toBe('ready');
    expect(get()).toMatchObject({ x: 0, width: 600, height: 46.8 });
    expect(() =>
      createNumberLineElement({
        id: LINE,
        pageId: PAGE,
        index: 'a0',
        centre: { x: 0, y: 0 },
        data: data({ min: 3, max: 1 }),
      }),
    ).toThrow(/max: must be greater than min/);
  });

  it('rejects stored ticks and directions as invalid data (placeholder)', () => {
    const { engine, get } = setup();
    const bad = { ...get(), data: { ...get().data, direction: 'rtl' } };
    expect(engine.customStatus(bad as CustomElement).kind).not.toBe('ready');
    const parsed = numberLineElementDefinition.dataSchema.safeParse({
      ...defaultNumberLineData(),
      jumps: [{ from: 0, to: 20, color: '#000000' }],
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(parsed.error.issues[0]?.path).toEqual(['jumps', 0, 'to']);
  });

  it('draws the line, ticks, labels and jumps through RenderContext only', () => {
    const { get } = setup(data({ jumps: [{ from: 1, to: 4, color: '#B91C1C' }] }));
    const { ctx, calls } = recordingContext();
    numberLineElementDefinition.render(get(), ctx);
    const ops = calls.map((c) => c.op);
    expect(ops.filter((o) => o === 'text')).toHaveLength(11 + 1);
    expect(ops.filter((o) => o === 'path')).toHaveLength(4);
    expect(calls.some((c) => c.op === 'text' && c.args[0] === '+3')).toBe(true);
  });

  it('hits the line and the arcs, not the empty space above the line', () => {
    const { get } = setup(data({ jumps: [{ from: 0, to: 10, color: '#B91C1C' }] }));
    const el = get();
    const layout = numberLineLayout(el.data, el.width, el.height);
    const hit = (x: number, y: number) =>
      numberLineElementDefinition.hitTest?.(el, { x, y }, 2) ?? false;
    expect(hit(300, layout.baseline)).toBe(true);
    const apex = layout.jumps[0]?.points[12];
    if (!apex) throw new Error('no apex');
    expect(hit(apex.x, apex.y)).toBe(true);
    expect(hit(20, 4)).toBe(false);
  });

  it('describes itself in words', () => {
    expect(describeNumberLine(defaultNumberLineData())).toBe(
      'Number line from 0 to 10, marked every 1',
    );
    expect(
      describeNumberLine(
        data({
          min: -2,
          max: 2,
          subdivisions: 3,
          labels: 'fraction',
          jumps: [{ from: -1.5, to: 0.25, color: '#B91C1C' }],
        }),
      ),
    ).toBe(
      'Number line from minus 2 to 2, marked every 1, with 4 parts between marks, labelled as fractions, with 1 jump: plus 1.75 from minus 1.5 to 0.25',
    );
  });
});

// ---------------------------------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------------------------------

function fakeHost(engine: EngineCore) {
  const root = document.createElement('div');
  document.body.append(root);
  const layers: { options: WorldLayerOptions; updates: unknown[]; destroyed: boolean }[] = [];
  const focusCanvas = vi.fn();
  let zoom = 1;
  const viewportListeners = new Set<() => void>();
  const host: OverlayHost = {
    engine,
    pageId: () => PAGE,
    viewport: () => ({ x: 0, y: 0, zoom }),
    onViewportChange: (l) => {
      const f = () => l({ x: 0, y: 0, zoom });
      viewportListeners.add(f);
      return () => viewportListeners.delete(f);
    },
    worldToScreen: (p) => p,
    screenToWorld: (p) => p,
    activeToolId: () => 'select',
    onToolChange: () => () => undefined,
    createWorldLayer(options) {
      const element = document.createElement('div');
      root.append(element);
      const record = { options, updates: [] as unknown[], destroyed: false };
      layers.push(record);
      return {
        element,
        update: (o) => record.updates.push(o),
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
  const setZoom = (z: number) => {
    zoom = z;
    viewportListeners.forEach((f) => f());
  };
  return { host, root, layers, focusCanvas, setZoom };
}

const byLabel = (root: HTMLElement, text: string) => {
  const label = [...root.querySelectorAll('label')].find(
    (l) => l.querySelector('span')?.textContent === text,
  );
  const control = label?.querySelector('input, select');
  if (!control) throw new Error(`no field ${text}`);
  return control as HTMLInputElement | HTMLSelectElement;
};
const change = (control: HTMLInputElement | HTMLSelectElement, value: string) => {
  control.value = value;
  control.dispatchEvent(new Event('change', { bubbles: true }));
};
const button = (root: HTMLElement, name: string) => {
  const b =
    root.querySelector(`button[aria-label="${name}"]`) ??
    [...root.querySelectorAll('button')].find((x) => x.textContent === name);
  if (!b) throw new Error(`no button ${name}`);
  return b as HTMLButtonElement;
};

describe('number-line editor', () => {
  afterEach(() => document.body.replaceChildren());

  it('opens a labelled panel under the element, constant on screen', () => {
    const { engine, get } = setup();
    const { host, layers, setZoom } = fakeHost(engine);
    numberLineElementDefinition.openEditor?.(get(), host);
    const options = layers[0]?.options;
    expect(options).toMatchObject({
      interactive: true,
      label: 'Edit number line',
      sizing: 'resize',
    });
    expect(options?.box.x).toBe(0);
    expect(options?.box.y).toBeCloseTo(76.6 + 46.8 + 12);
    expect(options?.box.width).toBe(360);
    setZoom(2);
    const last = layers[0]?.updates.at(-1) as { box: { y: number; width: number } };
    expect(last.box.width).toBe(180);
    expect(last.box.y).toBeCloseTo(76.6 + 46.8 + 6);
  });

  it('writes each valid change at once, and the whole session is one undo step', () => {
    const { engine, get } = setup();
    const { host, root } = fakeHost(engine);
    numberLineElementDefinition.openEditor?.(get(), host);
    change(byLabel(root, 'From'), '−5');
    change(byLabel(root, 'Mark every'), '0.5');
    change(byLabel(root, 'Labels'), 'fraction');
    expect(get().data).toMatchObject({ min: -5, majorStep: 0.5, labels: 'fraction' });
    engine.commands.undo();
    expect(get().data).toEqual(defaultNumberLineData());
  });

  it('reports invalid input beside the field and writes nothing', () => {
    const { engine, get } = setup();
    const { host, root } = fakeHost(engine);
    numberLineElementDefinition.openEditor?.(get(), host);
    const to = byLabel(root, 'To');
    change(to, '-3');
    expect(to.getAttribute('aria-invalid')).toBe('true');
    const error = root.querySelector(`#${to.getAttribute('aria-describedby') ?? 'none'}`);
    expect(error?.textContent).toBe('Must be more than From');
    change(byLabel(root, 'Mark every'), 'abc');
    expect(get().data).toEqual(defaultNumberLineData());
    change(to, '20');
    change(byLabel(root, 'Mark every'), '2');
    expect(to.hasAttribute('aria-invalid')).toBe(false);
    expect(get().data).toMatchObject({ max: 20, majorStep: 2 });
  });

  it('adds and removes jumps, making room for the arcs and keeping the label size', () => {
    const { engine, get } = setup();
    const { host, root } = fakeHost(engine);
    numberLineElementDefinition.openEditor?.(get(), host);
    button(root, 'Add jump').click();
    expect(get().data.jumps).toEqual([{ from: 0, to: 1, color: '#B91C1C' }]);
    expect(get().height).toBeCloseTo(heightFor(18, true));
    change(byLabel(root, 'Jump 1 to'), '7');
    expect(get().data.jumps[0]?.to).toBe(7);
    change(byLabel(root, 'Jump 1 to'), '70');
    expect(get().data.jumps[0]?.to).toBe(7);
    expect(byLabel(root, 'Jump 1 to').getAttribute('aria-invalid')).toBe('true');
    button(root, 'Remove jump 1').click();
    expect(get().data.jumps).toEqual([]);
    expect(get().height).toBeCloseTo(46.8);
  });

  it('Done closes the panel and gives focus back to the canvas', () => {
    const { engine, get } = setup();
    const { host, root, layers, focusCanvas } = fakeHost(engine);
    const close = numberLineElementDefinition.openEditor?.(get(), host);
    button(root, 'Done').click();
    expect(layers[0]?.destroyed).toBe(true);
    expect(focusCanvas).toHaveBeenCalled();
    close?.();
  });

  it('puts every validator message into plain words', () => {
    expect(friendly('must be a number with |min| ≤ 1000000000')).toBe(
      'Enter a number between −1,000,000,000 and 1,000,000,000',
    );
    expect(friendly('must be a number > 0')).toBe('Enter a number more than 0');
    expect(friendly('must lie within [min, max]')).toBe('Must be between From and To');
    expect(friendly('too small for this range: more than 2000 ticks')).toBe(
      'Too small for this range: more than 2000 ticks',
    );
  });
});
