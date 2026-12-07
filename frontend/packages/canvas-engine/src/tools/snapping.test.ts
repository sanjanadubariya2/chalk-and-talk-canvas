// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { EngineCore } from '../engine-core';
import type { Vec2 } from '../math/geometry';
import type { LineElement, StrokeElement } from '../model/types';
import type { PluginCatalog, SnapInfo, SnapProvider } from '../plugins/plugin-api';
import { DEFAULT_TOOL_STYLE, type Tool, type ToolContext } from './tool';
import { emptyDocument, PAGE_ID, pe, sequentialIds, testGeometry } from '../test-support/fixtures';
import { IDENTITY_VIEWPORT } from '../viewport/viewport';
import { PenTool } from './pen-tool';
import { LineTool } from './shape-tool';
import { SnapSession } from './snapping';
import { SelectTool } from './select-tool';
import { ToolController } from './tool-controller';

/** A ruler edge along y = 100 that captures points within 10 units. */
const ruler = (calls: SnapInfo[] = []): SnapProvider => ({
  id: 'sample/ruler',
  snap: (p, info) => {
    calls.push(info);
    if (info.phase === 'start' && Math.abs(p.y - 100) > 10) return null;
    return { x: p.x, y: 100 };
  },
});

function setup(providers: SnapProvider[], tool: Tool) {
  const catalog: PluginCatalog = {
    elementModel: () => undefined,
    snapProviders: () => providers,
    subscribe: () => () => undefined,
  };
  const engine = new EngineCore(
    emptyDocument(),
    { ...testGeometry, plugins: catalog },
    sequentialIds(),
  );
  const ctx: ToolContext = {
    engine,
    pageId: PAGE_ID,
    viewport: () => IDENTITY_VIEWPORT,
    style: DEFAULT_TOOL_STYLE,
    setPreview: () => undefined,
  };
  const controller = new ToolController(tool, ctx, () => undefined);
  const gesture = (points: [number, number][]) => {
    const [first, ...rest] = points as [[number, number], ...[number, number][]];
    controller.dispatch([{ type: 'tool-down', event: pe(first[0], first[1]) }]);
    for (const [x, y] of rest) controller.dispatch([{ type: 'tool-move', event: pe(x, y) }]);
    const last = points[points.length - 1] as [number, number];
    controller.dispatch([{ type: 'tool-up', event: pe(last[0], last[1], { buttons: 0 }) }]);
  };
  return { engine, ctx, controller, gesture };
}

const only = <T>(engine: EngineCore): T => Object.values(engine.doc.elements)[0] as T;

describe('snapping (plugin-api.md §5.1)', () => {
  it('locks the provider a pen stroke starts on and keeps the stroke on it', () => {
    const calls: SnapInfo[] = [];
    const { engine, gesture } = setup([ruler(calls)], new PenTool());
    gesture([
      [10, 104],
      [60, 130], // far from the edge: still follows it, because the gesture is locked
      [120, 90],
    ]);
    const s = only<StrokeElement>(engine);
    const ys: number[] = [];
    for (let i = 1; i < s.points.length; i += 3) ys.push((s.points[i] as number) + s.y);
    expect(ys.every((y) => y === 100)).toBe(true);
    expect(calls[0]).toMatchObject({
      pageId: PAGE_ID,
      zoom: 1,
      phase: 'start',
      pointerType: 'mouse',
    });
    expect(calls.slice(1).every((c) => c.phase === 'move')).toBe(true);
  });

  it('never pulls a stroke that starts elsewhere onto the edge', () => {
    const { engine, gesture } = setup([ruler()], new PenTool());
    gesture([
      [10, 200],
      [60, 102],
      [120, 100],
    ]);
    const s = only<StrokeElement>(engine);
    expect(s.y + (s.points[1] as number)).toBe(200);
  });

  it('asks providers in order and the first answer wins', () => {
    const second: SnapProvider = { id: 'sample/b', snap: () => ({ x: 0, y: 0 }) };
    const { engine, gesture } = setup([ruler(), second], new LineTool());
    gesture([
      [10, 98],
      [200, 140],
    ]);
    const l = only<LineElement>(engine);
    expect([l.x + (l.points[0] as number), l.y + (l.points[1] as number)]).toEqual([10, 100]);
    expect([l.x + (l.points[2] as number), l.y + (l.points[3] as number)]).toEqual([200, 100]);
  });

  it('ignores a provider that throws or answers nonsense', () => {
    const broken: SnapProvider = {
      id: 'sample/broken',
      snap: () => {
        throw new Error('bug');
      },
    };
    const nan: SnapProvider = { id: 'sample/nan', snap: () => ({ x: Number.NaN, y: 0 }) };
    const { engine, gesture } = setup([broken, nan], new PenTool());
    gesture([
      [10, 10],
      [50, 50],
    ]);
    expect(only<StrokeElement>(engine).x).toBe(10);
  });

  it('does not snap the select tool, and offers ctx.snap to plugin tools', () => {
    const snap = vi.fn(ruler().snap);
    const { ctx, gesture } = setup([{ id: 'sample/r', snap }], new SelectTool());
    gesture([
      [10, 100],
      [50, 100],
    ]);
    expect(snap).not.toHaveBeenCalled();
    expect(ctx.snap?.({ x: 5, y: 120 })).toEqual({ x: 5, y: 100 });
    expect(ctx.snap?.({ x: 5, y: 150 }, { phase: 'start' })).toEqual({ x: 5, y: 150 });
  });

  it('SnapSession maps every coalesced sample once locked', () => {
    const session = new SnapSession([ruler()], { pageId: PAGE_ID, zoom: 1, pointerType: 'pen' });
    expect(session.start({ x: 0, y: 200 })).toEqual({ x: 0, y: 200 });
    expect(session.active).toBe(false);
    const locked = new SnapSession([ruler()], { pageId: PAGE_ID, zoom: 1, pointerType: 'pen' });
    locked.start({ x: 0, y: 95 });
    const e = pe(10, 50, { samples: [{ x: 5, y: 40 }] });
    const mapped = locked.mapEvent(e);
    expect(mapped.world).toEqual({ x: 10, y: 100 });
    expect(mapped.samples.map((s) => s.world)).toEqual<Vec2[]>([
      { x: 5, y: 100 },
      { x: 10, y: 100 },
    ]);
    expect(mapped.screen).toEqual(e.screen);
  });
});
