/**
 * A4-T2 instruments through the public entry points only, as the shell will use them: a real
 * `EngineCore`, the plugin registry, and a minimal `OverlayHost` over jsdom.
 */
import {
  createDocument,
  DEFAULT_TOOL_STYLE,
  EngineCore,
  SnapSession,
  type CanvasPointerEvent,
  type Element as CanvasElement,
  type LineElement,
  type StrokeElement,
  type ToolContext,
  type ToolPreview,
} from '@cat/canvas-engine';
import { createPluginRegistry, type OverlayHost, type WorldLayer } from '@cat/canvas-engine/view';
import type { Vec2 } from '@cat/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CSS_PX_PER_CM } from '../geometry/ruler';
import {
  nearestEdge,
  projectOntoEdge,
  setSquareCorners,
  setSquareEdges,
  setSquareSecondLeg,
} from '../geometry/set-square';
import { createInstrumentsPlugin, SNAP_CAPTURE_PX, type InstrumentsPlugin } from './index';

const BOARD = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01';
const PAGE = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02';
let n = 0;
const newId = () => `0193a0b2-7c1e-7a10-9a3e-${(0x2f6d1c7c0000 + n++).toString(16)}`;
const CM = CSS_PX_PER_CM;

function setup() {
  const instruments = createInstrumentsPlugin();
  const plugins = createPluginRegistry();
  plugins.registerPlugin(instruments.plugin);
  const doc = createDocument({
    boardId: BOARD,
    firstPageId: PAGE,
    now: '2026-12-07T00:00:00.000Z',
  });
  const engine = new EngineCore(
    doc,
    { measureText: () => ({ width: 0, height: 0 }), plugins },
    newId,
  );
  return { instruments, plugins, engine };
}

const elements = (engine: EngineCore) => Object.values(engine.doc.elements) as CanvasElement[];

/** Distance from `p` to the infinite line through `a` and `b`. */
function offLine(p: Vec2, a: Vec2, b: Vec2): number {
  const d = { x: b.x - a.x, y: b.y - a.y };
  return Math.abs((p.x - a.x) * d.y - (p.y - a.y) * d.x) / Math.hypot(d.x, d.y);
}

const linePoints = (el: LineElement): Vec2[] => [
  { x: el.x + (el.points[0] ?? 0), y: el.y + (el.points[1] ?? 0) },
  { x: el.x + (el.points[2] ?? 0), y: el.y + (el.points[3] ?? 0) },
];
const strokePoints = (el: StrokeElement): Vec2[] => {
  const out: Vec2[] = [];
  for (let i = 0; i < el.points.length; i += 3) {
    out.push({ x: el.x + (el.points[i] ?? 0), y: el.y + (el.points[i + 1] ?? 0) });
  }
  return out;
};

function pointer(world: Vec2, id = 1): CanvasPointerEvent {
  const sample = { screen: world, world, pressure: 0.5, time: 0 };
  return {
    ...sample,
    pointerId: id,
    pointerType: 'mouse',
    button: 0,
    buttons: 1,
    shiftKey: false,
    altKey: false,
    modKey: false,
    samples: [sample],
  };
}

function toolContext(engine: EngineCore, zoom = 1) {
  const previews: (ToolPreview | null)[] = [];
  const ctx: ToolContext = {
    engine,
    pageId: PAGE,
    viewport: () => ({ x: 0, y: 0, zoom }),
    style: DEFAULT_TOOL_STYLE,
    setPreview: (p) => previews.push(p),
  };
  return { ctx, previews };
}

function drag(
  tool: ReturnType<NonNullable<InstrumentsPlugin['plugin']['tools']>[number]['create']>,
  ctx: ToolContext,
  path: Vec2[],
) {
  const [first, ...rest] = path;
  if (!first) return;
  tool.onPointerDown(pointer(first), ctx);
  for (const p of rest) tool.onPointerMove(pointer(p), ctx);
  tool.onPointerUp(pointer(path[path.length - 1] ?? first), ctx);
}

const tool = (instruments: InstrumentsPlugin, id: string) => {
  const def = instruments.plugin.tools?.find((t) => t.id === id);
  if (!def) throw new Error(`no tool ${id}`);
  return def.create();
};

describe('set square geometry', () => {
  it('has a right angle at the origin and the 45° or 30°-60° second leg', () => {
    const pose = { origin: { x: 10, y: 20 }, angle: 0, size: 100, kind: '45' as const };
    expect(setSquareCorners(pose)).toEqual([
      { x: 10, y: 20 },
      { x: 110, y: 20 },
      { x: 10, y: 120 },
    ]);
    expect(setSquareSecondLeg({ size: 100, kind: '30-60' })).toBeCloseTo(100 / Math.sqrt(3), 12);
    const [, hyp] = setSquareEdges({ ...pose, kind: '30-60' });
    const angle = Math.atan2(hyp.b.y - hyp.a.y, hyp.b.x - hyp.a.x);
    expect(Math.abs(angle)).toBeCloseTo((150 * Math.PI) / 180, 12);
  });

  it('finds the nearest edge alongside, and projects within the ends', () => {
    const edges = setSquareEdges({ origin: { x: 0, y: 0 }, angle: 0, size: 100, kind: '45' });
    expect(nearestEdge(edges, { x: 50, y: 3 }, 5)).toEqual({ index: 0, point: { x: 50, y: 0 } });
    expect(nearestEdge(edges, { x: 50, y: 10 }, 5)).toBeNull();
    expect(nearestEdge(edges, { x: 150, y: 0 }, 5)).toBeNull(); // past the end
    expect(projectOntoEdge(edges[0], { x: 150, y: 9 }).point).toEqual({ x: 100, y: 0 });
  });
});

describe('edge snap provider (plugin-api.md §5.1)', () => {
  it('locks a gesture that starts on the ruler edge and keeps it on the edge line', () => {
    const { instruments } = setup();
    instruments.store.update('ruler', {
      pageId: PAGE,
      pose: { origin: { x: 100, y: 100 }, angle: Math.PI / 6, length: 20 * CM },
    });
    const { snapProvider } = instruments;
    const info = { pageId: PAGE, zoom: 1, pointerType: 'pen' as const };
    const start = snapProvider.snap({ x: 200, y: 165 }, { ...info, phase: 'start' });
    expect(start).not.toBeNull();
    const a = { x: 100, y: 100 };
    const b = { x: 100 + Math.cos(Math.PI / 6), y: 100 + Math.sin(Math.PI / 6) };
    // A wobbly hand: every point lands on the edge (acceptance: straight to within 0.5).
    for (let i = 0; i < 50; i++) {
      const raw = { x: 200 + i * 9, y: 165 + i * 5 + (i % 2 ? 9 : -7) };
      const p = snapProvider.snap(raw, { ...info, phase: 'move' });
      expect(p && offLine(p, a, b)).toBeLessThan(1e-9);
    }
  });

  it('is registered with the plugin, so the engine snap session keeps a pen stroke on the edge', () => {
    const { instruments, plugins } = setup();
    expect(plugins.snapProviders()).toContain(instruments.snapProvider);
    instruments.store.update('ruler', {
      pageId: PAGE,
      pose: { origin: { x: 0, y: 0 }, angle: 0, length: 20 * CM },
    });
    const session = new SnapSession(plugins.snapProviders(), {
      pageId: PAGE,
      zoom: 1,
      pointerType: 'pen',
    });
    expect(session.start({ x: 50, y: 5 })).toEqual({ x: 50, y: 0 });
    for (const p of [
      { x: 80, y: -12 },
      { x: 120, y: 30 },
      { x: 400, y: 2 },
    ]) {
      expect(session.move(p)).toEqual({ x: p.x, y: 0 });
    }
  });

  it('does not take a gesture that starts away from an edge, off the page, or while hidden', () => {
    const { instruments } = setup();
    const { snapProvider, store } = instruments;
    const info = { pageId: PAGE, zoom: 1, pointerType: 'mouse' as const, phase: 'start' as const };
    expect(snapProvider.snap({ x: 50, y: 0 }, info)).toBeNull(); // hidden
    store.update('ruler', { pageId: PAGE });
    expect(snapProvider.snap({ x: 50, y: SNAP_CAPTURE_PX + 1 }, info)).toBeNull();
    expect(snapProvider.snap({ x: 50, y: 4 }, { ...info, pageId: 'other' })).toBeNull();
    expect(snapProvider.snap({ x: 50, y: 4 }, { ...info, phase: 'move' })).toBeNull(); // not locked
    // The capture distance is in screen pixels: at zoom 4 it is a quarter in world units.
    expect(snapProvider.snap({ x: 50, y: 8 }, { ...info, zoom: 4 })).toBeNull();
    expect(snapProvider.snap({ x: 50, y: 3 }, { ...info, zoom: 4 })).toEqual({ x: 50, y: 0 });
  });

  it('snaps to the protractor baseline and every set square edge', () => {
    const { instruments } = setup();
    const { snapProvider, store } = instruments;
    const info = { pageId: PAGE, zoom: 1, pointerType: 'touch' as const, phase: 'start' as const };
    store.update('protractor', {
      pageId: PAGE,
      pose: { ...store.get().protractor.pose, center: { x: 0, y: 0 } },
    });
    const base = snapProvider.snap({ x: 30, y: 5 }, info);
    expect(base?.x).toBeCloseTo(30, 9);
    expect(base?.y).toBeCloseTo(0, 9);
    store.update('protractor', { pageId: null });
    store.update('setSquare', {
      pageId: PAGE,
      pose: { origin: { x: 0, y: 0 }, angle: 0, size: 100, kind: '45' },
    });
    expect(snapProvider.snap({ x: -4, y: 50 }, info)).toEqual({ x: 0, y: 50 });
    const hyp = snapProvider.snap({ x: 53, y: 53 }, info);
    expect(hyp && hyp.x + hyp.y).toBeCloseTo(100, 9);
  });
});

describe('draw-along tool (ruler, protractor, set square)', () => {
  it('draws a straight line on the ruler edge as one undo step', () => {
    const { instruments, engine } = setup();
    instruments.store.update('ruler', {
      pageId: PAGE,
      pose: { origin: { x: 0, y: 0 }, angle: 0.3, length: 25 * CM },
    });
    const { ctx, previews } = toolContext(engine);
    const t = tool(instruments, 'teaching-tools/ruler');
    const along = (d: number, off: number) => ({
      x: Math.cos(0.3) * d - Math.sin(0.3) * off,
      y: Math.sin(0.3) * d + Math.cos(0.3) * off,
    });
    drag(t, ctx, [along(40, 6), along(120, -9), along(300, 11), along(500, 4)]);
    expect(previews.at(-1)).toBeNull();
    const [line] = elements(engine);
    expect(line?.type).toBe('line');
    const [p, q] = linePoints(line as LineElement);
    const a = { x: 0, y: 0 };
    const b = along(1, 0);
    // Acceptance: straight along the ruler to within 0.5 world units (coordinates round to 0.01).
    expect(offLine(p as Vec2, a, b)).toBeLessThan(0.5);
    expect(offLine(q as Vec2, a, b)).toBeLessThan(0.5);
    expect(Math.hypot((q?.x ?? 0) - (p?.x ?? 0), (q?.y ?? 0) - (p?.y ?? 0))).toBeCloseTo(460, 1);
    expect(engine.commands.undo()).toBe(true);
    expect(elements(engine)).toHaveLength(0);
  });

  it('a drag away from every edge draws a plain straight line; a tap draws nothing', () => {
    const { instruments, engine } = setup();
    const { ctx } = toolContext(engine);
    const t = tool(instruments, 'teaching-tools/set-square');
    drag(t, ctx, [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ]);
    expect(elements(engine)).toHaveLength(0);
    drag(t, ctx, [
      { x: 0, y: 0 },
      { x: 50, y: 20 },
      { x: 100, y: 0 },
    ]);
    const [line] = elements(engine) as LineElement[];
    expect(line && linePoints(line)).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ]);
  });
});

describe('compass tool', () => {
  it('a tap places the needle; a drag sweeps an arc at exactly the compass radius', () => {
    const { instruments, engine } = setup();
    const { ctx } = toolContext(engine);
    const t = tool(instruments, 'teaching-tools/compass');
    drag(t, ctx, [{ x: 400, y: 300 }]);
    expect(instruments.store.get().compass.pageId).toBe(PAGE);
    expect(instruments.store.get().compass.pose.pivot).toEqual({ x: 400, y: 300 });
    expect(elements(engine)).toHaveLength(0);
    const radius = instruments.store.get().compass.pose.radius;
    // Start east, sweep a quarter turn clockwise on screen, wherever the pointer is.
    drag(t, ctx, [
      { x: 900, y: 300 },
      { x: 700, y: 500 },
      { x: 400, y: 310 + radius },
    ]);
    const [arc] = elements(engine) as StrokeElement[];
    expect(arc?.type).toBe('stroke');
    const pts = strokePoints(arc as StrokeElement);
    expect(pts.length).toBeGreaterThan(10);
    for (const p of pts) expect(Math.hypot(p.x - 400, p.y - 300)).toBeCloseTo(radius, 1);
    expect(pts[0]?.x).toBeCloseTo(400 + radius, 1);
    expect(pts[0]?.y).toBeCloseTo(300, 9);
    const last = pts.at(-1) as Vec2;
    expect(last.x).toBeCloseTo(400, 1);
    expect(last.y).toBeCloseTo(300 + radius, 1);
    // The pencil stays where the arc ended.
    expect(instruments.store.get().compass.pose.startAngle).toBeCloseTo(Math.PI / 2, 9);
  });
});

// ---------------------------------------------------------------------------------------------
// Overlays
// ---------------------------------------------------------------------------------------------

function fakeHost(engine: EngineCore, toolId: string) {
  const root = document.createElement('div');
  document.body.append(root);
  let tool = toolId;
  const toolListeners = new Set<(id: string) => void>();
  const layers: (WorldLayer & { options: unknown[] })[] = [];
  const focusCanvas = vi.fn();
  const host: OverlayHost = {
    engine,
    pageId: () => PAGE,
    viewport: () => ({ x: 0, y: 0, zoom: 1 }),
    onViewportChange: () => () => undefined,
    worldToScreen: (p) => p,
    screenToWorld: (p) => p,
    activeToolId: () => tool,
    onToolChange: (l) => {
      toolListeners.add(l);
      return () => toolListeners.delete(l);
    },
    createWorldLayer(options) {
      const element = document.createElement('div');
      root.append(element);
      const layer = {
        element,
        options: [options] as unknown[],
        update: (o: unknown) => layer.options.push(o),
        onScreenRect: () => () => undefined,
        destroy: () => element.remove(),
      };
      layers.push(layer);
      return layer;
    },
    previewOperations: () => () => undefined,
    asset: () => Promise.resolve(null),
    focusCanvas,
  };
  const setTool = (id: string) => {
    tool = id;
    toolListeners.forEach((l) => l(id));
  };
  return { host, root, layers, focusCanvas, setTool };
}

function mount(
  instruments: InstrumentsPlugin,
  engine: EngineCore,
  overlayId: string,
  toolId = overlayId,
) {
  const overlay = instruments.plugin.overlays?.find((o) => o.id === overlayId);
  if (!overlay) throw new Error(`no overlay ${overlayId}`);
  const h = fakeHost(engine, toolId);
  const unmount = overlay.mount(h.host);
  const group = h.root.querySelector('[role="group"]') as HTMLElement;
  return { ...h, unmount, group };
}

const key = (el: HTMLElement, k: string, shiftKey = false) =>
  el.dispatchEvent(
    new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true, cancelable: true }),
  );

function firePointer(el: Element, type: string, x: number, y: number, id = 1) {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(e, 'pointerId', { value: id });
  el.dispatchEvent(e);
}

describe('instrument overlays (plugin-api.md §8)', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('choosing the ruler tool shows the ruler; it is a labelled, focusable group', () => {
    const { instruments, engine } = setup();
    const { group, layers, setTool } = mount(instruments, engine, 'teaching-tools/ruler', 'select');
    expect(instruments.store.get().ruler.pageId).toBeNull();
    expect(layers[0]?.element.style.display).toBe('none');
    setTool('teaching-tools/ruler');
    expect(instruments.store.get().ruler.pageId).toBe(PAGE);
    expect(layers[0]?.element.style.display).toBe('');
    expect(group.getAttribute('aria-roledescription')).toBe('ruler');
    expect(group.getAttribute('aria-label')).toBe('Ruler, 30 cm long, rotated 0 degrees');
    expect(group.tabIndex).toBe(0);
    // Only the body and handles take the pointer; the rest of the layer lets drawing through.
    expect(group.style.pointerEvents).toBe('none');
    expect(group.querySelector('[data-part="body"]')).not.toBeNull();
    expect(group.querySelector('[data-part="rotate"]')).not.toBeNull();
    // It stays when the teacher switches to the pen.
    setTool('pen');
    expect(instruments.store.get().ruler.pageId).toBe(PAGE);
  });

  it('keys move and rotate it (A11Y-INST-01); Esc returns focus to the canvas', () => {
    vi.useFakeTimers();
    const { instruments, engine } = setup();
    const { group, focusCanvas } = mount(instruments, engine, 'teaching-tools/ruler');
    const origin = instruments.store.get().ruler.pose.origin;
    key(group, 'ArrowRight');
    key(group, 'ArrowDown', true);
    expect(instruments.store.get().ruler.pose.origin).toEqual({
      x: origin.x + 1,
      y: origin.y + 10,
    });
    key(group, ']', true);
    expect(group.getAttribute('aria-label')).toBe('Ruler, 30 cm long, rotated 15 degrees');
    vi.advanceTimersByTime(600);
    expect(group.querySelector('[aria-live="polite"]')?.textContent).toBe(
      'Ruler, 30 cm long, rotated 15 degrees',
    );
    key(group, 'Escape');
    expect(focusCanvas).toHaveBeenCalled();
  });

  it('dragging the body moves it and the rotate handle turns it, snapping to 15°', () => {
    const { instruments, engine } = setup();
    const { group } = mount(instruments, engine, 'teaching-tools/ruler');
    const start = instruments.store.get().ruler.pose;
    const body = group.querySelector('[data-part="body"]') as Element;
    firePointer(body, 'pointerdown', 10, 10);
    firePointer(body, 'pointermove', 40, 30);
    firePointer(body, 'pointerup', 40, 30);
    expect(instruments.store.get().ruler.pose.origin).toEqual({
      x: start.origin.x + 30,
      y: start.origin.y + 20,
    });
    const pivot = { x: start.origin.x + 30 + start.length / 2, y: start.origin.y + 20 };
    const handle = group.querySelector('[data-part="rotate"]') as Element;
    firePointer(handle, 'pointerdown', pivot.x + 100, pivot.y);
    firePointer(
      handle,
      'pointermove',
      pivot.x + 100,
      pivot.y + 100 * Math.tan((44 * Math.PI) / 180),
    );
    firePointer(handle, 'pointerup', 0, 0);
    expect(instruments.store.get().ruler.pose.angle).toBeCloseTo(Math.PI / 4, 9);
  });

  it('the hide button hides it and gives focus back to the canvas', () => {
    const { instruments, engine } = setup();
    const { root, focusCanvas } = mount(instruments, engine, 'teaching-tools/ruler');
    (root.querySelector('button[aria-label="Hide ruler"]') as HTMLButtonElement).click();
    expect(instruments.store.get().ruler.pageId).toBeNull();
    expect(focusCanvas).toHaveBeenCalled();
  });

  it('protractor: the arm reads angles by key and pointer; Enter draws the ray', () => {
    const { instruments, engine } = setup();
    const { group } = mount(instruments, engine, 'teaching-tools/protractor');
    instruments.store.update('protractor', {
      pose: { ...instruments.store.get().protractor.pose, center: { x: 0, y: 0 }, arm: 60 },
    });
    key(group, '.', true);
    key(group, ',');
    expect(instruments.store.get().protractor.pose.arm).toBe(69);
    expect(group.getAttribute('aria-label')).toMatch(
      /^Protractor reading 69 degrees, inner scale 111/,
    );
    const arm = group.querySelector('[data-part="arm"]') as Element;
    firePointer(arm, 'pointerdown', 50, -50);
    firePointer(arm, 'pointermove', -100, -100 * Math.tan((30 * Math.PI) / 180));
    firePointer(arm, 'pointerup', 0, 0);
    expect(instruments.store.get().protractor.pose.arm).toBe(150);
    key(group, 'Enter');
    const [ray] = elements(engine) as LineElement[];
    const [c, tip] = linePoints(ray as LineElement);
    expect(c).toEqual({ x: 0, y: 0 });
    const r = instruments.store.get().protractor.pose.radius;
    expect(tip?.x).toBeCloseTo(r * Math.cos((150 * Math.PI) / 180), 1);
    expect(tip?.y).toBeCloseTo(-r * Math.sin((150 * Math.PI) / 180), 1);
  });

  it('set square: K and the shape switch toggle 45° and 30°-60°', () => {
    const { instruments, engine } = setup();
    const { group } = mount(instruments, engine, 'teaching-tools/set-square');
    key(group, 'k');
    expect(instruments.store.get().setSquare.pose.kind).toBe('30-60');
    firePointer(group.querySelector('[data-part="kind"]') as Element, 'pointerdown', 0, 0);
    expect(instruments.store.get().setSquare.pose.kind).toBe('45');
    expect(group.getAttribute('aria-label')).toMatch(/^Set square, 45 degree/);
  });

  it('compass: keys set the radius, Enter draws a circle, Space…Space draws an arc', () => {
    const { instruments, engine } = setup();
    const { group } = mount(instruments, engine, 'teaching-tools/compass');
    instruments.store.update('compass', {
      pose: { pivot: { x: 0, y: 0 }, radius: 3 * CM, startAngle: 0 },
    });
    key(group, '+', true);
    key(group, '-');
    const radius = instruments.store.get().compass.pose.radius;
    expect(radius).toBeCloseTo(3.9 * CM, 9);
    key(group, 'Enter');
    const [circle] = elements(engine) as StrokeElement[];
    for (const p of strokePoints(circle as StrokeElement)) {
      expect(Math.hypot(p.x, p.y)).toBeCloseTo(radius, 1);
    }
    key(group, ' ');
    for (let i = 0; i < 6; i++) key(group, ']', true); // 90° clockwise
    key(group, ' ');
    const arc = elements(engine).find((e) => e.id !== circle?.id) as StrokeElement;
    const pts = strokePoints(arc);
    expect(pts[0]?.x).toBeCloseTo(radius, 1);
    expect(pts.at(-1)?.y).toBeCloseTo(radius, 1);
  });

  it('builds DOM without markup and cleans up on unmount', () => {
    const { instruments, engine } = setup();
    const { root, unmount } = mount(instruments, engine, 'teaching-tools/compass');
    expect(root.querySelector('script, iframe, object, embed, foreignObject')).toBeNull();
    unmount();
    expect(root.children).toHaveLength(0);
  });
});
