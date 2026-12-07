/**
 * Contract-level tests for the `teaching-tools/math` plugin, through the public entry points
 * `@cat/canvas-engine` and `@cat/canvas-engine/view` only.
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
  MATH_CUSTOM_TYPE,
  createMathElement,
  defaultMathData,
  mathElementDefinition,
  mathPlugin,
  type MathData,
} from '../index';

const BOARD = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01';
const PAGE = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02';
let n = 0;
const newId = () => `0193a0b2-7c1e-7a10-9a3e-${(0x4f6d1c7b9f00 + n++).toString(16)}`;
const measureText = () => ({ width: 0, height: 0 });

function setup() {
  const plugins = createPluginRegistry();
  const unregister = plugins.registerPlugin(mathPlugin);
  const doc = createDocument({
    boardId: BOARD,
    firstPageId: PAGE,
    now: '2026-12-07T00:00:00.000Z',
  });
  const engine = new EngineCore(doc, { measureText, plugins }, newId);
  return { plugins, engine, unregister };
}

function insertMath(engine: EngineCore, data: MathData = defaultMathData()) {
  const [index] = indicesOnTop(engine.doc.elements, PAGE, 1);
  if (index === undefined) throw new Error('no index');
  const el = createMathElement({
    id: engine.newId(),
    pageId: PAGE,
    index,
    centre: { x: 400, y: 300 },
    data,
  });
  engine.commands.insertElements([el], { label: 'Add formula' });
  return el;
}

const formulas = (engine: EngineCore) =>
  Object.values(engine.doc.elements).filter(
    (e): e is CustomElement<MathData> => e.type === 'custom' && e.customType === MATH_CUSTOM_TYPE,
  );

interface Call {
  kind: string;
  args: unknown[];
}

function render(el: CustomElement<MathData>): Call[] {
  const calls: Call[] = [];
  const rec =
    (kind: string) =>
    (...args: unknown[]): void => {
      calls.push({ kind, args });
    };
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
    invalidate: rec('invalidate'),
  };
  mathElementDefinition.render(el, ctx);
  return calls;
}

describe('teaching-tools/math plugin', () => {
  it('registers one element type under its own package prefix', () => {
    const { plugins } = setup();
    expect(plugins.elementType(MATH_CUSTOM_TYPE)).toBe(mathElementDefinition);
    expect(mathPlugin.id.startsWith('teaching-tools/')).toBe(true);
  });

  it('inserting is one undo step and the engine validates the element as ready', () => {
    const { engine } = setup();
    insertMath(engine);
    const [el] = formulas(engine);
    expect(el && engine.customStatus(el).kind).toBe('ready');
    expect(el?.width).toBeGreaterThan(0);
    engine.commands.undo();
    expect(formulas(engine)).toHaveLength(0);
  });

  it('an unsupported command is rejected by the engine and changes nothing', () => {
    const { engine } = setup();
    insertMath(engine);
    const id = formulas(engine)[0]?.id ?? '';
    const before = engine.doc;
    expect(() =>
      engine.commands.updateElements([
        { id, changes: { data: { ...defaultMathData(), latex: '\\href{https://x.test}{x}' } } },
      ]),
    ).toThrow();
    expect(engine.doc).toBe(before);
  });

  it('round-trips through save and load unchanged', () => {
    const { engine, plugins } = setup();
    insertMath(engine, { ...defaultMathData('a^2 + b^2 = c^2'), color: '#1D4ED8' });
    const json = JSON.parse(JSON.stringify(serializeDocument(engine.doc))) as typeof engine.doc;
    const again = new EngineCore(json, { measureText, plugins }, newId);
    expect(formulas(again)).toEqual(formulas(engine));
    expect(serializeDocument(again.doc)).toEqual(json);
  });

  it('draws only text and paths, inside the box, in the element colour', () => {
    const { engine } = setup();
    insertMath(engine);
    const [el] = formulas(engine);
    if (!el) throw new Error('no formula');
    const calls = render(el);
    expect(new Set(calls.map((c) => c.kind))).toEqual(new Set(['text', 'path']));
    for (const c of calls) {
      const style = c.args[c.kind === 'text' ? 2 : 1] as {
        color?: string;
        stroke?: { color: string };
      };
      expect(style.color ?? style.stroke?.color).toBe(el.data.color);
      const pts = c.kind === 'text' ? [c.args[1] as Vec2] : (c.args[0] as Vec2[][]).flat();
      for (const p of pts) {
        expect(p.x).toBeGreaterThanOrEqual(-1e-6);
        expect(p.x).toBeLessThanOrEqual(el.width + 1e-6);
        expect(p.y).toBeGreaterThanOrEqual(-1e-6);
        expect(p.y).toBeLessThanOrEqual(el.height + 1e-6);
      }
    }
  });

  it('fits the formula to a resized box, keeping proportions', () => {
    const { engine } = setup();
    insertMath(engine, defaultMathData('x^2'));
    const [el] = formulas(engine);
    if (!el) throw new Error('no formula');
    const big = render({ ...el, width: el.width * 2, height: el.height * 2 });
    const small = render(el);
    const size = (calls: Call[]) => (calls[0]?.args[2] as { fontSize: number }).fontSize;
    expect(size(big)).toBeCloseTo(size(small) * 2, 6);
  });

  it('describes itself in words', () => {
    const { engine } = setup();
    insertMath(engine, defaultMathData('E = mc^2'));
    const [el] = formulas(engine);
    if (!el) throw new Error('no formula');
    expect(mathElementDefinition.describe?.(el)).toBe('Maths: E equals m c squared');
  });

  it('is a placeholder, preserved unchanged, when the plugin is not registered', () => {
    const { engine, unregister } = setup();
    insertMath(engine);
    const before = formulas(engine)[0];
    unregister();
    const el = formulas(engine)[0];
    expect(el).toEqual(before);
    expect(el && engine.customStatus(el).kind).not.toBe('ready');
  });
});
