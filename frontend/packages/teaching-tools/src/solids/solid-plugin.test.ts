/**
 * Contract-level tests for the `teaching-tools/solid` plugin. They use only the public entry
 * points `@cat/canvas-engine` and `@cat/canvas-engine/view`, as the shell will.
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
  SOLID_CUSTOM_TYPE,
  SOLID_KINDS,
  createSolidElement,
  defaultSolidData,
  solidElementDefinition,
  solidsPlugin,
  type SolidData,
} from '../index';

const BOARD = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01';
const PAGE = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02';
let n = 0;
const newId = () => `0193a0b2-7c1e-7a10-9a3e-${(0x2f6d1c7b9f00 + n++).toString(16)}`;
const measureText = () => ({ width: 0, height: 0 });

function setup() {
  const plugins = createPluginRegistry();
  const unregister = plugins.registerPlugin(solidsPlugin);
  const doc = createDocument({
    boardId: BOARD,
    firstPageId: PAGE,
    now: '2026-12-06T00:00:00.000Z',
  });
  const engine = new EngineCore(doc, { measureText, plugins }, newId);
  return { plugins, unregister, engine };
}

function insertSolid(engine: EngineCore, data: SolidData, centre: Vec2 = { x: 400, y: 300 }) {
  const [index] = indicesOnTop(engine.doc.elements, PAGE, 1);
  if (index === undefined) throw new Error('no index');
  const el = createSolidElement({ id: engine.newId(), pageId: PAGE, index, centre, data });
  engine.commands.insertElements([el], { label: 'Add solid' });
  return el;
}

const solids = (engine: EngineCore) =>
  Object.values(engine.doc.elements).filter(
    (e): e is CustomElement<SolidData> => e.type === 'custom' && e.customType === SOLID_CUSTOM_TYPE,
  );

/** A RenderContext that records calls: the public type, no renderer. */
function recorder(): RenderContext & { calls: { kind: string; args: unknown[] }[] } {
  const calls: { kind: string; args: unknown[] }[] = [];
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

type PathArgs = [
  readonly (readonly Vec2[])[],
  { fill?: { color: string }; stroke?: { color: string; width: number; dash?: unknown } },
];

describe('teaching-tools/solid plugin', () => {
  it('registers one element type under its own package prefix', () => {
    const { plugins } = setup();
    expect(plugins.elementType(SOLID_CUSTOM_TYPE)).toBe(solidElementDefinition);
    expect(solidsPlugin.id.startsWith('teaching-tools/')).toBe(true);
    expect(solidElementDefinition.version).toBe(1);
  });

  it('inserting a solid is one undo step, and the element is ready (validated by the engine)', () => {
    const { engine } = setup();
    insertSolid(engine, defaultSolidData('cylinder'));
    const [el] = solids(engine);
    expect(el).toBeDefined();
    if (!el) return;
    expect(engine.customStatus(el).kind).toBe('ready');
    engine.commands.undo();
    expect(solids(engine)).toHaveLength(0);
    engine.commands.redo();
    expect(solids(engine)).toHaveLength(1);
  });

  it('invalid data is rejected by the command and changes nothing', () => {
    const { engine } = setup();
    insertSolid(engine, defaultSolidData('cube'));
    const id = solids(engine)[0]?.id ?? '';
    const before = engine.doc;
    expect(() =>
      engine.commands.updateElements([
        { id, changes: { data: { ...defaultSolidData('sphere'), view: 'net' } } },
      ]),
    ).toThrow();
    expect(engine.doc).toBe(before);
  });

  it('dimensions are editable through commands and the edit is undoable', () => {
    const { engine } = setup();
    insertSolid(engine, defaultSolidData('cuboid'));
    const id = solids(engine)[0]?.id ?? '';
    const data = {
      ...defaultSolidData('cuboid'),
      shape: { kind: 'cuboid', width: 9, height: 2, depth: 2 },
    };
    engine.commands.updateElements([{ id, changes: { data } }]);
    expect(solids(engine)[0]?.data.shape).toEqual({
      kind: 'cuboid',
      width: 9,
      height: 2,
      depth: 2,
    });
    engine.commands.undo();
    expect(solids(engine)[0]?.data.shape).toEqual(defaultSolidData('cuboid').shape);
  });

  it('hit-testing follows the drawing, not the box (a sphere is round)', () => {
    const { engine } = setup();
    const el = insertSolid(engine, { ...defaultSolidData('sphere'), projection: 'isometric' });
    const centre = { x: el.x + el.width / 2, y: el.y + el.height / 2 };
    expect(engine.elementAt(PAGE, centre, 0)?.id).toBe(el.id);
    // Just inside the box corner, outside the circle.
    expect(engine.elementAt(PAGE, { x: el.x + 3, y: el.y + 3 }, 0)).toBeNull();
  });

  it('survives a save and load round trip unchanged', () => {
    const { engine, plugins } = setup();
    for (const kind of SOLID_KINDS) insertSolid(engine, defaultSolidData(kind));
    insertSolid(engine, defaultSolidData('pyramid', 'net'));
    const json = JSON.parse(JSON.stringify(serializeDocument(engine.doc))) as typeof engine.doc;
    const reloaded = new EngineCore(json, { measureText, plugins }, newId);
    expect(solids(reloaded)).toEqual(solids(engine));
    // A second save is identical to the first.
    expect(serializeDocument(reloaded.doc)).toEqual(json);
    for (const el of solids(reloaded)) expect(reloaded.customStatus(el).kind).toBe('ready');
  });

  it('is a placeholder, preserved unchanged, when the plugin is not registered', () => {
    const { engine, unregister } = setup();
    insertSolid(engine, defaultSolidData('cone'));
    const before = solids(engine)[0];
    unregister();
    const el = solids(engine)[0];
    expect(el).toEqual(before);
    if (el) expect(engine.customStatus(el).kind).toBe('unknown');
  });

  it('describes itself in plain text', () => {
    const { engine } = setup();
    const el = insertSolid(engine, defaultSolidData('cone'));
    expect(solidElementDefinition.describe?.(el)).toBe(
      'Cone, radius 2, height 5, oblique drawing, hidden edges dashed',
    );
  });
});

describe('rendering through RenderContext', () => {
  const render = (data: SolidData) => {
    const { engine } = setup();
    const el = insertSolid(engine, data);
    const ctx = recorder();
    solidElementDefinition.render(el, ctx);
    return {
      el,
      ctx,
      paths: ctx.calls.filter((c) => c.kind === 'path').map((c) => c.args as PathArgs),
    };
  };

  it.each(SOLID_KINDS)('%s draws only paths, inside its box, with valid colours', (kind) => {
    for (const view of ['solid', 'net'] as const) {
      const { el, ctx, paths } = render({ ...defaultSolidData(kind, view), fillColor: '#FFF2CC' });
      expect(ctx.calls.every((c) => c.kind === 'path')).toBe(true);
      expect(paths.length).toBeGreaterThan(0);
      let points = 0;
      for (const [contours, style] of paths) {
        for (const c of contours) {
          for (const q of c) {
            points++;
            expect(Number.isFinite(q.x) && Number.isFinite(q.y)).toBe(true);
            expect(q.x).toBeGreaterThanOrEqual(0);
            expect(q.y).toBeGreaterThanOrEqual(0);
            expect(q.x).toBeLessThanOrEqual(el.width);
            expect(q.y).toBeLessThanOrEqual(el.height);
          }
        }
        for (const colour of [style.fill?.color, style.stroke?.color])
          if (colour !== undefined) expect(colour).toMatch(/^#[0-9A-Fa-f]{6}$/);
      }
      expect(points).toBeLessThan(100_000);
    }
  });

  it('hidden edges are dashed with an explicit [on, off] pattern, and absent when turned off', () => {
    const dashed = (paths: PathArgs[]) =>
      paths.filter(([, s]) => Array.isArray(s.stroke?.dash)).flatMap(([c]) => c);
    const on = render(defaultSolidData('cube'));
    expect(dashed(on.paths)).toHaveLength(3);
    const pattern = on.paths.find(([, s]) => Array.isArray(s.stroke?.dash))?.[1].stroke?.dash;
    expect(pattern).toHaveLength(2);
    const off = render({ ...defaultSolidData('cube'), showHiddenEdges: false });
    expect(dashed(off.paths)).toHaveLength(0);
  });

  it('net fold lines are dashed; cut lines are solid', () => {
    const { paths } = render(defaultSolidData('cube', 'net'));
    const folds = paths.filter(([, s]) => Array.isArray(s.stroke?.dash)).flatMap(([c]) => c);
    const cuts = paths
      .filter(([, s]) => s.stroke && s.stroke.dash === undefined)
      .flatMap(([c]) => c);
    expect(folds).toHaveLength(5);
    expect(cuts).toHaveLength(14);
  });

  it('dash patterns stay well under the renderer limit of 10,000 dashes', () => {
    const big = render(defaultSolidData('cylinder'));
    for (const [contours, style] of big.paths) {
      const dash = style.stroke?.dash;
      if (!Array.isArray(dash)) continue;
      const period = (dash as number[]).reduce((s, d) => s + d, 0);
      const length = contours.reduce(
        (s, c) =>
          s +
          c
            .slice(1)
            .reduce((t, q, i) => t + Math.hypot(q.x - (c[i]?.x ?? 0), q.y - (c[i]?.y ?? 0)), 0),
        0,
      );
      expect(length / period).toBeLessThan(10_000);
    }
  });
});
