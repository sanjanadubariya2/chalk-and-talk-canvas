/**
 * Plugin API contract test (A2-T3 acceptance; plugin-api.md §12). Uses only the public entry
 * points `@cat/canvas-engine` (`../../index`) and `@cat/canvas-engine/view` (`../index`), like a
 * consumer package: a sample plugin registers a custom element and a tool, the tool inserts an
 * element, the element validates, renders through the plugin, hit-tests through the plugin, and
 * every plugin mutation is undoable.
 */
import { describe, expect, it } from 'vitest';
import {
  createDocument,
  DEFAULT_TOOL_STYLE,
  EngineCore,
  type CanvasPointerEvent,
  type CustomElement,
  type ToolContext,
} from '../../index';
import { createPluginRegistry, PixiRenderer } from '../index';
import { DIAL_TOOL, DIAL_TYPE, dialPlugin, type DialData } from '../test-support/sample-plugin';

const PAGE = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02';
let n = 0;
const newId = () => `0193a0b2-7c1e-7a10-9a3e-${(0x2f6d1c7b9f00 + n++).toString(16)}`;

function setup() {
  const plugins = createPluginRegistry();
  const unregister = plugins.registerPlugin(dialPlugin);
  const doc = createDocument({
    boardId: '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01',
    firstPageId: PAGE,
    now: '2026-12-06T00:00:00.000Z',
  });
  const engine = new EngineCore(
    doc,
    { measureText: () => ({ width: 0, height: 0 }), plugins },
    newId,
  );
  const ctx: ToolContext = {
    engine,
    pageId: PAGE,
    viewport: () => ({ x: 0, y: 0, zoom: 1 }),
    style: DEFAULT_TOOL_STYLE,
    setPreview: () => undefined,
  };
  return { plugins, unregister, engine, ctx };
}

function pointer(x: number, y: number): CanvasPointerEvent {
  const sample = { screen: { x, y }, world: { x, y }, pressure: 0.5, time: 0 };
  return {
    ...sample,
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    buttons: 1,
    shiftKey: false,
    altKey: false,
    modKey: false,
    samples: [sample],
  };
}

const dials = (engine: EngineCore) =>
  Object.values(engine.doc.elements).filter(
    (e): e is CustomElement<DialData> => e.type === 'custom' && e.customType === DIAL_TYPE,
  );

describe('plugin API contract', () => {
  it('a registered tool inserts a custom element; the insert is one undo step', () => {
    const { plugins, engine, ctx } = setup();
    const tool = plugins.tool(DIAL_TOOL)?.create();
    expect(tool).toBeDefined();
    tool?.onPointerDown(pointer(200, 200), ctx);
    tool?.onPointerUp(pointer(200, 200), ctx);
    expect(dials(engine)).toHaveLength(1);
    expect(dials(engine)[0]).toMatchObject({ x: 150, y: 150, customVersion: 2 });

    engine.commands.undo();
    expect(dials(engine)).toHaveLength(0);
    engine.commands.redo();
    expect(dials(engine)).toHaveLength(1);
  });

  it('plugin data edits are validated and undoable', () => {
    const { plugins, engine, ctx } = setup();
    plugins.tool(DIAL_TOOL)?.create().onPointerDown(pointer(0, 0), ctx);
    const id = dials(engine)[0]?.id ?? '';
    expect(() =>
      engine.commands.updateElements([{ id, changes: { data: { value: 11, max: 10 } } }]),
    ).toThrow();
    engine.commands.updateElements([{ id, changes: { data: { value: 7, max: 10 } } }]);
    expect(dials(engine)[0]?.data.value).toBe(7);
    engine.commands.undo();
    expect(dials(engine)[0]?.data.value).toBe(3);
  });

  it('hit-testing uses the plugin (a circle, not its box)', () => {
    const { plugins, engine, ctx } = setup();
    plugins.tool(DIAL_TOOL)?.create().onPointerDown(pointer(100, 100), ctx);
    expect(engine.elementAt(PAGE, { x: 100, y: 100 }, 0)?.type).toBe('custom');
    expect(engine.elementAt(PAGE, { x: 52, y: 52 }, 0)).toBeNull(); // box corner, outside the circle
  });

  it('the renderer draws the element through the plugin, and as a placeholder once unregistered', () => {
    const { plugins, unregister, engine, ctx } = setup();
    plugins.tool(DIAL_TOOL)?.create().onPointerDown(pointer(100, 100), ctx);
    const id = dials(engine)[0]?.id ?? '';
    engine.commands.updateElements([
      {
        id,
        changes: { data: { value: 3, max: 10, label: '<b>x</b><img src=x onerror=alert(1)>' } },
      },
    ]);
    const renderer = new PixiRenderer({
      geometry: engine.geometry,
      layoutText: () => ({ width: 0, height: 0, lineHeight: 0, lines: [] }),
      queryVisible: () => [],
      customStatus: (el) => engine.customStatus(el),
      plugins,
    });
    renderer.setDocument(engine.doc, PAGE);
    const texts = () => textsOf(renderer, id);
    // Plain text (plugin-api.md §1.6): the markup is drawn as characters, never parsed.
    expect(texts()).toEqual(['<b>x</b><img src=x onerror=alert(1)>']);

    unregister();
    renderer.refreshCustom();
    expect(texts()).toEqual([`${DIAL_TYPE} is not available`]);
    renderer.destroy();
  });

  it('accepts overlays, and rejects snap providers until they are available', () => {
    const plugins = createPluginRegistry();
    const overlay = { id: 'sample/x', mount: () => () => undefined };
    plugins.registerPlugin({ id: 'sample/o', overlays: [overlay] });
    expect(plugins.overlays()).toEqual([overlay]);
    expect(() =>
      plugins.registerPlugin({
        id: 'other/o',
        overlays: [{ id: 'sample/z', mount: overlay.mount }],
      }),
    ).toThrow(/package prefix/u);
    expect(() =>
      plugins.registerPlugin({
        id: 'sample/s',
        snapProviders: [{ id: 'sample/y', snap: () => null }],
      }),
    ).toThrow(/not available yet/u);
  });
});

/** The text strings drawn for one element (renderer bookkeeping; the test reads, never mutates). */
function textsOf(renderer: PixiRenderer, id: string): string[] {
  const entries = (renderer as unknown as { entries: Map<string, { texts: { text: string }[] }> })
    .entries;
  return entries.get(id)?.texts.map((t) => t.text) ?? [];
}
