// Performance harness page (docs/modules/canvas-engine/performance.md). It drives the production
// engine and view through the package entry points; `run.mjs` opens it once per run in a fresh
// browser and reads `window.__PERF__`. Benchmark code only: nothing in the product imports it.
//
// URL: ?scenario=elements10k|handwriting2k|fidelity|pdf&seconds=10&w=1920&h=1080&dpr=1
import {
  EngineCore,
  LIMITS,
  SelectTool,
  createUuidV7Generator,
  indicesOnTop,
  pageElementsInOrder,
  toJson,
  type StrokeElement,
} from '../src/index';
import {
  perfScene,
  cameraAt,
  seededRandom,
  summarise,
  type PerfSceneName,
} from '../src/perf/scenes';
import {
  CanvasController,
  PixiRenderer,
  createPluginRegistry,
  exportPageSvg,
  createTextLayout,
  type ControllerEnv,
} from '../src/view/index';
import { FIDELITY_PLUGIN, FIDELITY_SIZE, fidelityScene } from './fidelity';
import { BenchRasteriser, pdfPlugin, pdfScene, type SharpLog } from './pdf';

interface PerfWindow {
  __PERF__?: { done: boolean; result?: unknown; error?: string };
  /** Fidelity scenario: the runner shows each view, hovers, renders and takes a screenshot. */
  __FID__?: {
    show(view: number): Promise<void>;
    render(): Promise<void>;
    /** Page export of the scene (A2-T7): the PNG as base64 and the SVG text. */
    exports?(): Promise<{ png: string; svg: string }>;
  };
}
const perfWindow = window as unknown as PerfWindow;
perfWindow.__PERF__ = { done: false };

const params = new URLSearchParams(location.search);
const scenario = params.get('scenario') as PerfSceneName | null;
const seconds = Number(params.get('seconds') ?? 10);
const width = Number(params.get('w') ?? 1920);
const height = Number(params.get('h') ?? 1080);
const dpr = Number(params.get('dpr') ?? 1);
const round2 = (n: number) => Math.round(n * 100) / 100;
const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));

function gpuRenderer(): string | null {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return null;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : null;
}

/** Frames driven by this page: one controller frame per call to `flush` (renderer-spike §6). */
function manualFrames(): { env: ControllerEnv; flush: () => void; waiting: () => boolean } {
  let pending: ((t: number) => void) | null = null;
  const env: ControllerEnv = {
    requestFrame: (cb) => {
      pending = cb;
      return 1;
    },
    cancelFrame: () => (pending = null),
    devicePixelRatio: () => dpr,
    watchDpr: () => () => undefined,
    observeResize: () => () => undefined,
  };
  const flush = () => {
    const cb = pending;
    pending = null;
    cb?.(performance.now());
  };
  return { env, flush, waiting: () => pending !== null };
}

/** A pen stroke of 240 pressure samples: well over PixiJS's 400-attribute batching threshold. */
function penStroke(
  engine: EngineCore,
  pageId: string,
  at: { x: number; y: number },
  seed: number,
): StrokeElement {
  const r = seededRandom(seed);
  const points: number[] = [];
  let x = 0;
  let y = 0;
  let angle = r() * Math.PI * 2;
  for (let i = 0; i < 240; i++) {
    angle += (r() - 0.5) * 0.5;
    x += Math.cos(angle) * 2;
    y += Math.sin(angle) * 2;
    points.push(round2(x), round2(y), round2(0.3 + r() * 0.6));
  }
  return {
    id: engine.newId(),
    pageId,
    index: indicesOnTop(engine.doc.elements, pageId, 1)[0] as string,
    type: 'stroke',
    x: round2(at.x),
    y: round2(at.y),
    rotation: 0,
    opacity: 1,
    locked: false,
    tool: 'pen',
    points,
    color: '#1E1E1E',
    size: 4,
    smoothing: 0.5,
    isComplete: true,
  };
}

async function run(name: PerfSceneName): Promise<Record<string, unknown>> {
  const stage = document.getElementById('stage');
  if (!stage) throw new Error('bench: #stage is missing');
  const raw: number[] = [];
  for (let i = 0; i < 31; i++) raw.push(await frame());
  const nativeHz = round2(1000 / summarise(raw.slice(1).map((t, i) => t - (raw[i] ?? t))).p50);

  const scene = perfScene(name);
  // Diagnostic only (`&types=shape,line`): keep only these element types, to attribute cost.
  const types = params.get('types')?.split(',') ?? null;
  if (types) {
    scene.doc.elements = Object.fromEntries(
      Object.entries(scene.doc.elements).filter(([, e]) => types.includes(e.type)),
    );
  }
  const json = toJson(scene.doc);
  const documentBytes = new TextEncoder().encode(json).length;
  const elementCount = Object.keys(scene.doc.elements).length;

  // Open: parse the saved JSON and build the engine (validation, store, spatial index).
  const text = createTextLayout();
  const t0 = performance.now();
  const parsed = JSON.parse(json) as typeof scene.doc;
  const engine = new EngineCore(parsed, { measureText: text.measureText }, createUuidV7Generator());
  const openMs = performance.now() - t0;

  const host = document.createElement('div');
  host.style.width = `${String(width)}px`;
  host.style.height = `${String(height)}px`;
  stage.appendChild(host);
  const renderer = new PixiRenderer({
    geometry: engine.geometry,
    layoutText: text.layout,
    queryVisible: (p, b) => engine.visibleIds(p, b),
  });
  const { env, flush, waiting } = manualFrames();
  /** Frames until the controller stops asking for them (deferred work such as text). */
  const settle = async () => {
    for (let i = 0; i < 1 || (waiting() && i < 600); i++) {
      flush();
      await frame();
    }
  };
  const m0 = performance.now();
  const controller = new CanvasController({
    host,
    engine,
    pageId: scene.pageId,
    tool: new SelectTool(),
    renderer,
    env,
  });
  await controller.start();
  flush();
  await frame();
  const firstFrameMs = performance.now() - m0;

  // Pan and zoom: 1 s of warm-up, then `seconds` measured.
  const deltas: number[] = [];
  const cpu: number[] = [];
  const start = await frame();
  let last = start;
  for (;;) {
    const now = await frame();
    controller.setViewport(cameraAt((now - start) / 1000, { width, height }, scene.world));
    const c0 = performance.now();
    flush();
    const c1 = performance.now();
    if (now - start > 1000) {
      deltas.push(now - last);
      cpu.push(c1 - c0);
    }
    last = now;
    if (now - start > 1000 + seconds * 1000) break;
  }
  const measuredMs = deltas.reduce((a, b) => a + b, 0);

  // Settle after a zoom bucket change (performance.md §2): from a settled view centred on the
  // content, zoom in by 2 across a text bucket, then count frames and ms until the controller
  // stops asking for frames (deferred re-rasterisation has finished). Steps: 0.6 → 1.2, 1.2 → 2.4.
  const middle = { x: scene.world.width / 2, y: scene.world.height / 2 };
  const view = (zoom: number) => ({
    x: middle.x - width / 2 / zoom,
    y: middle.y - height / 2 / zoom,
    zoom,
  });
  const settleSteps: { from: number; to: number; frames: number; ms: number }[] = [];
  for (const [from, to] of [
    [0.6, 1.2],
    [1.2, 2.4],
  ] as const) {
    controller.setViewport(view(from));
    await settle();
    controller.setViewport(view(to));
    const s0 = performance.now();
    let frames = 0;
    for (; frames < 1 || (waiting() && frames < 600); frames++) {
      flush();
      await frame();
    }
    settleSteps.push({ from, to, frames, ms: round2(performance.now() - s0) });
  }

  // Hit-testing at zoom 1: 2,000 point picks (4 px tolerance, as the select tool uses at zoom 1)
  // and 200 marquee queries of 600 × 400, at seeded positions over the content. Microseconds.
  const r = seededRandom(97);
  const point: number[] = [];
  let hits = 0;
  for (let i = 0; i < 2_000; i++) {
    const p = { x: r() * scene.world.width, y: r() * scene.world.height };
    const q0 = performance.now();
    if (engine.elementAt(scene.pageId, p, 4)) hits++;
    point.push((performance.now() - q0) * 1000);
  }
  const marquee: number[] = [];
  let selected = 0;
  for (let i = 0; i < 200; i++) {
    const box = {
      x: r() * (scene.world.width - 600),
      y: r() * (scene.world.height - 400),
      width: 600,
      height: 400,
    };
    const q0 = performance.now();
    selected += engine.elementsInBox(scene.pageId, box).length;
    marquee.push((performance.now() - q0) * 1000);
  }

  // Save serialisation: what PersistenceSession sends (`toJson` = serializeDocument +
  // JSON.stringify), 3 warm-up then 15 measured.
  const save: number[] = [];
  for (let i = 0; i < 18; i++) {
    const s0 = performance.now();
    toJson(engine.doc);
    if (i >= 3) save.push(performance.now() - s0);
  }

  // Commit cost at zoom 1 over the middle of the content, 3 warm-up then 20 measured:
  //  - append: a 240-sample pen stroke on top (it joins the last render-group chunk);
  //  - move: shift one element in the middle of the first, full 256-element chunk by 1 unit,
  //    so that whole chunk is rebuilt.
  // Command = the engine command; frame = the next controller frame (renderer update, chunk
  // rebuild and the scene render call). Their sum is the hitch a stroke end or a drag step adds.
  const centre = { x: scene.world.width / 2, y: scene.world.height / 2 };
  // Settle first, so the measured frames hold only the commit's own work.
  controller.setViewport({ x: centre.x - width / 2, y: centre.y - height / 2, zoom: 1 });
  await settle();
  const ordered = pageElementsInOrder(engine.doc.elements, scene.pageId);
  // A full page (elements10k) has no room: remove the 23 top-most elements first (untimed), so
  // the 23 appended strokes bring it back to 10,000.
  const room = LIMITS.maxElementsPerPage - ordered.length;
  if (room < 23) {
    engine.commands.deleteElements(ordered.slice(ordered.length - (23 - room)).map((e) => e.id));
    await settle();
  }
  const target = ordered[128];
  if (!target) throw new Error('bench: no element at paint position 128');
  const commit = { append: [] as number[][], move: [] as number[][] };
  for (let i = 0; i < 23; i++) {
    const s = penStroke(
      engine,
      scene.pageId,
      { x: centre.x - 200 + (i % 10) * 40, y: centre.y },
      i,
    );
    const a0 = performance.now();
    engine.commands.insertElements([s]);
    const a1 = performance.now();
    flush();
    const a2 = performance.now();
    await frame();
    const x = (engine.doc.elements[target.id]?.x ?? target.x) + (i % 2 === 0 ? 1 : -1);
    const d0 = performance.now();
    engine.commands.updateElements([{ id: target.id, changes: { x } }]);
    const d1 = performance.now();
    flush();
    const d2 = performance.now();
    await frame();
    if (i >= 3) {
      commit.append.push([a1 - a0, a2 - a1]);
      commit.move.push([d1 - d0, d2 - d1]);
    }
  }
  const commitSummary = (xs: number[][]) => ({
    commandMs: summarise(xs.map((x) => x[0] ?? 0)),
    frameMs: summarise(xs.map((x) => x[1] ?? 0)),
    totalMs: summarise(xs.map((x) => (x[0] ?? 0) + (x[1] ?? 0))),
  });

  const size = controller.getSize();
  controller.destroy();
  return {
    scenario: name,
    diagnostic: types ? `only ${types.join(', ')} (&types=)` : null,
    elements: elementCount,
    documentBytes,
    css: { width, height },
    dpr,
    resolution: size.resolution,
    nativeHz,
    crossOriginIsolated: self.crossOriginIsolated,
    gpu: gpuRenderer(),
    userAgent: navigator.userAgent,
    openMs: round2(openMs),
    firstFrameMs: round2(firstFrameMs),
    panZoom: {
      seconds,
      frames: deltas.length,
      avgFps: round2((deltas.length / measuredMs) * 1000),
      frameMs: summarise(deltas),
      framesOver33ms: deltas.filter((d) => d > 33.4).length,
      renderCpuMs: summarise(cpu),
    },
    settle: {
      zoomIn12: settleSteps[0],
      zoomIn24: settleSteps[1],
    },
    hitTest: {
      pointUs: summarise(point),
      pointHits: hits,
      marqueeUs: summarise(marquee),
      marqueeSelectedAvg: round2(selected / 200),
    },
    saveSerialiseMs: summarise(save),
    commit: { append: commitSummary(commit.append), move: commitSummary(commit.move) },
  };
}

/** Fidelity scenario (bench/fidelity.ts): sets up the scene; the runner drives the views. */
async function runFidelity(): Promise<Record<string, unknown>> {
  const stage = document.getElementById('stage');
  if (!stage) throw new Error('bench: #stage is missing');
  await document.fonts.ready;
  const scene = fidelityScene();
  const plugins = createPluginRegistry();
  plugins.registerPlugin({ id: 'bench/fidelity', elementTypes: [FIDELITY_PLUGIN] });
  const text = createTextLayout();
  const engine = new EngineCore(
    scene.doc,
    { measureText: text.measureText, plugins },
    createUuidV7Generator(),
  );
  const host = document.createElement('div');
  host.style.width = `${String(FIDELITY_SIZE.width)}px`;
  host.style.height = `${String(FIDELITY_SIZE.height)}px`;
  stage.appendChild(host);
  const renderer = new PixiRenderer({
    geometry: engine.geometry,
    layoutText: text.layout,
    queryVisible: (p, b) => engine.visibleIds(p, b),
    customStatus: (el) => engine.customStatus(el),
    plugins,
  });
  const { env, flush, waiting } = manualFrames();
  const controller = new CanvasController({
    host,
    engine,
    pageId: scene.pageId,
    tool: new SelectTool(),
    renderer,
    env,
    plugins,
  });
  await controller.start();
  engine.selection.set(new Set([scene.selected]));
  // Display filter (CR-A1-10), as replay uses it: the first elements of the page by id (UUID v7
  // ids sort in creation order). `filter=all` lists every element and must draw exactly the
  // normal view; `filter=half` lists the first half (a check that the filter is applied).
  const filter = params.get('filter');
  if (filter === 'all' || filter === 'half') {
    const ids = Object.values(engine.doc.elements)
      .filter((e) => e.pageId === scene.pageId)
      .map((e) => e.id)
      .sort();
    controller.setDisplayFilter(filter === 'all' ? ids : ids.slice(0, Math.ceil(ids.length / 2)));
  }
  // At least 3 frames, then until the controller stops asking for frames (work the renderer
  // spreads over frames, such as text re-rasterisation, has settled).
  const render = async () => {
    for (let i = 0; i < 3 || (waiting() && i < 200); i++) {
      flush();
      await frame();
    }
  };
  perfWindow.__FID__ = {
    // PNG through the canvas (`CanvasController.exportPng`) and SVG (`exportPageSvg`), both of
    // the page's content bounds at 1 pixel per world unit, with the background.
    async exports() {
      const png = await controller.exportPng({ pixelRatio: 1 });
      const bytes = new Uint8Array(await png.blob.arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      const { svg } = await exportPageSvg(engine, scene.pageId, {
        layoutText: text.layout,
        plugins,
        pixelRatio: 1,
      });
      return { png: btoa(binary), svg };
    },
    async show(view) {
      const v = scene.views[view];
      if (!v) throw new Error(`bench: no view ${String(view)}`);
      controller.setViewport(v.viewport);
      await render();
    },
    render,
  };
  await render();
  return { scenario: 'fidelity', size: FIDELITY_SIZE, views: scene.views, gpu: gpuRenderer() };
}

/**
 * PDF scenario (bench/pdf.ts, performance.md §2): 40 `zoomDependent` PDF pages. From a settled
 * view centred on the pages, zoom in by 2 across a zoom bucket (0.6 → 1.2, then 1.2 → 2.4) and
 * record, until every page is sharp at the new zoom and the controller is idle:
 *  - the CPU time of the controller frame in which the bucket changes, and the longest one;
 *  - frames over 33 ms (rAF intervals, so page rasterisation tasks count too);
 *  - when the pages on screen, and all pages, first drew a bitmap rendered for the new zoom.
 */
async function runPdf(): Promise<Record<string, unknown>> {
  const stage = document.getElementById('stage');
  if (!stage) throw new Error('bench: #stage is missing');
  const raw: number[] = [];
  for (let i = 0; i < 31; i++) raw.push(await frame());
  const nativeHz = round2(1000 / summarise(raw.slice(1).map((t, i) => t - (raw[i] ?? t))).p50);
  const scene = pdfScene();
  const rasteriser = new BenchRasteriser();
  const sharp: SharpLog = new Map();
  const plugins = createPluginRegistry();
  plugins.registerPlugin({ id: 'bench/pdf', elementTypes: [pdfPlugin(rasteriser, sharp)] });
  const text = createTextLayout();
  const engine = new EngineCore(
    scene.doc,
    { measureText: text.measureText, plugins },
    createUuidV7Generator(),
  );
  const host = document.createElement('div');
  host.style.width = `${String(width)}px`;
  host.style.height = `${String(height)}px`;
  stage.appendChild(host);
  const renderer = new PixiRenderer({
    geometry: engine.geometry,
    layoutText: text.layout,
    queryVisible: (p, b) => engine.visibleIds(p, b),
    customStatus: (el) => engine.customStatus(el),
    plugins,
  });
  const { env, flush, waiting } = manualFrames();
  const controller = new CanvasController({
    host,
    engine,
    pageId: scene.pageId,
    tool: new SelectTool(),
    renderer,
    env,
    plugins,
  });
  await controller.start();
  const ids = Object.keys(scene.doc.elements);
  const middle = { x: scene.world.width / 2, y: scene.world.height / 2 };
  const view = (zoom: number) => ({
    x: middle.x - width / 2 / zoom,
    y: middle.y - height / 2 / zoom,
    zoom,
  });
  const sharpAt = (id: string, zoom: number | null) => {
    const s = sharp.get(id);
    return s && (zoom === null || s.zoom === zoom) ? s.at : null;
  };
  /** Frames until every page is sharp (at `zoom`, if given) and the controller is idle. */
  const until = async (zoom: number | null, onFrame?: (cpuMs: number, dt: number) => void) => {
    let last = await frame();
    for (let i = 0; i < 3_000; i++) {
      const c0 = performance.now();
      flush();
      const cpu = performance.now() - c0;
      const now = await frame();
      onFrame?.(cpu, now - last);
      last = now;
      if (!waiting() && ids.every((id) => sharpAt(id, zoom) !== null)) return;
    }
    throw new Error('bench: pdf pages did not settle');
  };
  await until(null);
  const steps: Record<string, unknown>[] = [];
  for (const [from, to] of [
    [0.6, 1.2],
    [1.2, 2.4],
  ] as const) {
    controller.setViewport(view(from));
    await until(null);
    const v = view(to);
    const onScreen = engine.visibleIds(scene.pageId, {
      x: v.x,
      y: v.y,
      width: width / to,
      height: height / to,
    });
    const rendered0 = rasteriser.order.length;
    const cpu: number[] = [];
    const dts: number[] = [];
    const t0 = performance.now();
    controller.setViewport(v);
    await until(to, (c, dt) => {
      cpu.push(c);
      dts.push(dt);
    });
    const after = (xs: (number | null)[]) =>
      round2(Math.max(...xs.map((t) => (t ?? Infinity) - t0)));
    steps.push({
      from,
      to,
      onScreenPages: onScreen.length,
      bucketFrameCpuMs: round2(cpu[0] ?? 0),
      maxFrameCpuMs: round2(Math.max(...cpu)),
      frames: cpu.length,
      framesOver33ms: dts.filter((d) => d > 33.4).length,
      // The controller frame CPU of each of those: small values mean the time went elsewhere
      // (page rasterisation tasks between frames, GPU), not to the renderer.
      over33FrameCpuMs: cpu.filter((_, i) => (dts[i] ?? 0) > 33.4).map(round2),
      maxFrameMs: round2(Math.max(...dts)),
      onScreenSharpMs: after(onScreen.map((id) => sharpAt(id, to))),
      allSharpMs: after(ids.map((id) => sharpAt(id, to))),
      pageRenders: rasteriser.rendered - rendered0,
      // Page renders, counted from the zoom change, up to and including the last on-screen
      // page's: with a slower rasteriser (pdf.js), on-screen pages wait for all of them.
      onScreenRenderRank: Math.max(
        ...onScreen.map((id) => {
          const el = scene.doc.elements[id] as { data?: { doc: number; page: number } };
          const key = `${String(el.data?.doc)}#${String(el.data?.page)}`;
          return rasteriser.order.indexOf(key, rendered0) - rendered0 + 1;
        }),
      ),
    });
  }
  controller.destroy();
  return {
    scenario: 'pdf',
    pages: ids.length,
    css: { width, height },
    dpr,
    nativeHz,
    crossOriginIsolated: self.crossOriginIsolated,
    gpu: gpuRenderer(),
    userAgent: navigator.userAgent,
    pdf: { zoomIn12: steps[0], zoomIn24: steps[1] },
  };
}

/**
 * Fidelity of the PDF scene (`?scenario=fidelity&scene=pdf`): views centred on the pages at
 * zoom 0.6, 1.2 and 2.4, in that order, so each step crosses a zoom bucket. A view is captured
 * once every page has a bitmap, the rasteriser is idle and the controller stops asking for frames.
 */
async function runPdfFidelity(): Promise<Record<string, unknown>> {
  const stage = document.getElementById('stage');
  if (!stage) throw new Error('bench: #stage is missing');
  const scene = pdfScene();
  const rasteriser = new BenchRasteriser();
  const sharp: SharpLog = new Map();
  const plugins = createPluginRegistry();
  plugins.registerPlugin({ id: 'bench/pdf', elementTypes: [pdfPlugin(rasteriser, sharp)] });
  const text = createTextLayout();
  const engine = new EngineCore(
    scene.doc,
    { measureText: text.measureText, plugins },
    createUuidV7Generator(),
  );
  const host = document.createElement('div');
  host.style.width = `${String(FIDELITY_SIZE.width)}px`;
  host.style.height = `${String(FIDELITY_SIZE.height)}px`;
  stage.appendChild(host);
  const renderer = new PixiRenderer({
    geometry: engine.geometry,
    layoutText: text.layout,
    queryVisible: (p, b) => engine.visibleIds(p, b),
    customStatus: (el) => engine.customStatus(el),
    plugins,
  });
  const { env, flush, waiting } = manualFrames();
  const controller = new CanvasController({
    host,
    engine,
    pageId: scene.pageId,
    tool: new SelectTool(),
    renderer,
    env,
    plugins,
  });
  await controller.start();
  const ids = Object.keys(scene.doc.elements);
  const middle = { x: scene.world.width / 2, y: scene.world.height / 2 };
  const views = [0.6, 1.2, 2.4].map((zoom) => ({
    label: `pdf${String(zoom)}`,
    viewport: {
      x: middle.x - FIDELITY_SIZE.width / 2 / zoom,
      y: middle.y - FIDELITY_SIZE.height / 2 / zoom,
      zoom,
    },
    hover: { x: 0, y: 0 },
  }));
  const render = async () => {
    for (let i = 0; i < 3_000; i++) {
      flush();
      await frame();
      if (i >= 3 && !waiting() && rasteriser.idle() && ids.every((id) => sharp.has(id))) return;
    }
    throw new Error('bench: pdf fidelity did not settle');
  };
  perfWindow.__FID__ = {
    async show(view) {
      const v = views[view];
      if (!v) throw new Error(`bench: no view ${String(view)}`);
      controller.setViewport(v.viewport);
      await render();
    },
    render,
  };
  await render();
  return { scenario: 'fidelity', size: FIDELITY_SIZE, views, gpu: gpuRenderer() };
}

const scenarioName: string | null = scenario;
if (
  scenarioName !== 'elements10k' &&
  scenarioName !== 'handwriting2k' &&
  scenarioName !== 'fidelity' &&
  scenarioName !== 'pdf'
) {
  perfWindow.__PERF__ = { done: true, error: `unknown scenario: ${String(scenarioName)}` };
} else {
  (scenarioName === 'fidelity'
    ? params.get('scene') === 'pdf'
      ? runPdfFidelity()
      : runFidelity()
    : scenarioName === 'pdf'
      ? runPdf()
      : run(scenarioName)
  ).then(
    (result) => (perfWindow.__PERF__ = { done: true, result }),
    (error: unknown) =>
      (perfWindow.__PERF__ = {
        done: true,
        error: error instanceof Error ? (error.stack ?? error.message) : String(error),
      }),
  );
}
