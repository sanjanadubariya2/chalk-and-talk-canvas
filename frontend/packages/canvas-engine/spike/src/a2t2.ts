// A2-T2 measurement page (throwaway benchmark code). It drives the PRODUCTION view
// (`src/view`: PixiRenderer + CanvasController) with the spike's method, so the A2-T1 rows can be
// re-measured with ADR-004 conditions 1 and 2 applied. Production code never imports this file.
//
// URL: ?bench=a2t2&scenario=strokes5k|strokes10k|ink5k|text&w=1920&h=1080&dpr=1&cap=0|1&zoom=4&seconds=10
// &direct=1 (pan/zoom only): RENDERER-ONLY. Drives PixiRenderer directly with a SpatialIndex,
// bypassing EngineCore and its 5 MiB document validation, so 10k strokes can be stress-tested.
import { generateNKeysBetween } from 'fractional-indexing';
import { EngineCore } from '../../src/engine-core';
import { createUuidV7Generator } from '../../src/model/ids';
import type { CanvasDocument, Element, StrokeElement, TextElement } from '../../src/model/types';
import { PenTool } from '../../src/tools/pen-tool';
import { SelectTool } from '../../src/tools/select-tool';
import { CanvasController, type ControllerEnv } from '../../src/view/canvas-controller';
import { createTextLayout } from '../../src/view/dom-text';
import { PixiRenderer } from '../../src/view/pixi-renderer';
import { backingResolution } from '../../src/view/resolution';
import { SpatialIndex } from '../../src/spatial/spatial-index';
import { cameraAt, createPacer, req, SAMPLE_TEXT, WORLD } from './scene';

const PALETTE = ['#1E1E1E', '#C0392B', '#2563EB', '#16A34A', '#9333EA', '#EA580C'];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const round = (n: number) => Math.round(n * 100) / 100;
const pct = (xs: number[], p: number) => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  return round(req(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]));
};
const heapMB = () => {
  const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  return m ? round(m.usedJSHeapSize / 1048576) : null;
};

/** Every element type on one grid page, for visual verification of the renderer. */
function makeDemoDocument(): CanvasDocument {
  const newId = createUuidV7Generator();
  const pageId = newId();
  const keys = generateNKeysBetween(null, null, 20);
  let k = 0;
  const base = () => ({ id: newId(), pageId, index: req(keys[k++]), rotation: 0, opacity: 1, locked: false });
  const ink = { color: '#1E1E1E', width: 3, dash: 'solid' as const };
  const els: Element[] = [
    { ...base(), type: 'shape', shape: 'rectangle', x: 40, y: 40, width: 160, height: 100, stroke: ink, fill: { color: '#FDE68A' }, label: { paragraphs: [{ runs: [{ text: 'Label' }] }] } },
    { ...base(), type: 'shape', shape: 'ellipse', x: 240, y: 40, width: 160, height: 100, stroke: { ...ink, dash: 'dashed' }, fill: null },
    { ...base(), type: 'shape', shape: 'star', x: 440, y: 30, width: 120, height: 120, stroke: ink, fill: { color: '#93C5FD' }, rotation: Math.PI / 12 },
    { ...base(), type: 'shape', shape: 'polygon', sides: 6, x: 600, y: 40, width: 120, height: 110, stroke: { ...ink, dash: 'dotted' }, fill: null },
    { ...base(), type: 'shape', shape: 'triangle', x: 760, y: 40, width: 120, height: 100, stroke: ink, fill: { color: '#FCA5A5' } },
    { ...base(), type: 'line', x: 40, y: 200, points: [0, 0, 300, 60], curve: 'straight', stroke: { color: '#2563EB', width: 4, dash: 'solid' }, startArrow: 'dot', endArrow: 'arrow' },
    { ...base(), type: 'line', x: 380, y: 200, points: [0, 60, 120, 0, 240, 60], curve: 'smooth', stroke: { color: '#16A34A', width: 3, dash: 'dashed' }, startArrow: 'none', endArrow: 'triangle' },
    { ...base(), type: 'line', x: 660, y: 230, points: [0, 0, 189, 0], curve: 'straight', stroke: { color: '#9333EA', width: 2, dash: 'solid' }, startArrow: 'none', endArrow: 'none', measure: { unit: 'cm' } },
    { ...base(), type: 'text', x: 40, y: 300, width: null, fontFamily: 'sans', fontSize: 28, color: '#111827', align: 'left', text: { paragraphs: [{ runs: [{ text: 'Rich ' }, { text: 'bold ', bold: true }, { text: 'italic ', italic: true }, { text: 'underline', underline: true }] }, { runs: [{ text: 'Fractions: ½ + ¼ = ¾' }] }] } },
    { ...base(), type: 'text', x: 520, y: 300, width: 240, fontFamily: 'serif', fontSize: 20, color: '#7C2D12', align: 'center', text: { paragraphs: [{ runs: [{ text: 'Wrapped centred serif text across several lines of width 240' }] }] } },
    { ...base(), type: 'image', x: 40, y: 420, width: 200, height: 120, assetId: newId(), crop: null },
    { ...base(), type: 'custom', x: 280, y: 420, width: 220, height: 120, customType: 'curriculum/pdf-page', customVersion: 1, data: {} },
    { ...base(), type: 'stroke', x: 560, y: 440, tool: 'pen', points: [0, 0, 0.2, 40, 30, 0.5, 80, 10, 0.9, 120, 60, 0.6, 180, 20, 0.3], color: '#C0392B', size: 8, smoothing: 0.5, isComplete: true },
    { ...base(), type: 'stroke', x: 560, y: 520, tool: 'highlighter', points: [0, 0, 0.5, 200, 0, 0.5], color: '#FFD400', size: 24, smoothing: 0.5, isComplete: true, opacity: 0.4 },
  ];
  // Group opacity (CR-A2-5): two overlapping filled shapes in a group at 0.5. Composited once, the
  // overlap shows only the top (blue) shape at 50 %, not a red-blue mix.
  const group = { ...base(), type: 'group' as const, x: 0, y: 0, opacity: 0.5 };
  els.push(
    { ...base(), type: 'shape', shape: 'rectangle', x: 820, y: 420, width: 120, height: 80, stroke: ink, fill: { color: '#DC2626' }, groupId: group.id },
    { ...base(), type: 'shape', shape: 'rectangle', x: 880, y: 460, width: 120, height: 80, stroke: ink, fill: { color: '#2563EB' }, groupId: group.id },
    group,
  );
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    boardId: newId(),
    pages: { [pageId]: { id: pageId, title: '', background: { color: '#FFFFFF', pattern: 'grid', patternSpacing: 40 } } },
    pageOrder: [pageId],
    elements: Object.fromEntries(els.map((e) => [e.id, e])),
    meta: { createdAt: now, updatedAt: now },
  };
}

function makeDocument(strokes: number, withText: boolean): CanvasDocument {
  const newId = createUuidV7Generator();
  const pageId = newId();
  const boardId = newId();
  const r = rng(7);
  const els: Element[] = [];
  const keys = generateNKeysBetween(null, null, strokes + 2);
  for (let i = 0; i < strokes; i++) {
    let x = 0;
    let y = 0;
    let angle = r() * Math.PI * 2;
    const n = 20 + Math.floor(r() * 40);
    const points: number[] = [];
    for (let j = 0; j < n; j++) {
      angle += (r() - 0.5) * 0.9;
      x += Math.cos(angle) * 4;
      y += Math.sin(angle) * 4;
      points.push(round(x), round(y), round(0.3 + r() * 0.6));
    }
    const s: StrokeElement = {
      id: newId(),
      type: 'stroke',
      pageId,
      index: req(keys[i]),
      x: round(r() * WORLD.width),
      y: round(r() * WORLD.height),
      rotation: 0,
      opacity: 1,
      locked: false,
      tool: 'pen',
      points,
      color: req(PALETTE[i % PALETTE.length]),
      size: round(2 + r() * 6),
      smoothing: 0.5,
      isComplete: true,
    };
    els.push(s);
  }
  if (withText) {
    const base = {
      type: 'text' as const,
      pageId,
      rotation: 0,
      opacity: 1,
      locked: false,
      width: null,
      fontFamily: 'sans' as const,
      color: '#1E1E1E',
      align: 'left' as const,
      text: { paragraphs: [{ runs: [{ text: SAMPLE_TEXT }] }] },
    };
    const t16: TextElement = { ...base, id: newId(), index: req(keys[strokes]), x: 40, y: 40, fontSize: 16 };
    const t32: TextElement = { ...base, id: newId(), index: req(keys[strokes + 1]), x: 40, y: 80, fontSize: 32 };
    els.push(t16, t32);
  }
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    boardId,
    pages: { [pageId]: { id: pageId, title: '', background: { color: '#FFFFFF', pattern: 'none' } } },
    pageOrder: [pageId],
    elements: Object.fromEntries(els.map((e) => [e.id, e])),
    meta: { createdAt: now, updatedAt: now },
  };
}

export async function runA2T2(params: URLSearchParams, out: HTMLElement, stage: HTMLElement): Promise<void> {
  const scenario = params.get('scenario') ?? 'strokes5k';
  const seconds = Number(params.get('seconds') ?? 10);
  const width = Number(params.get('w') ?? 1280);
  const height = Number(params.get('h') ?? 720);
  const forcedDpr = params.get('dpr') ? Number(params.get('dpr')) : window.devicePixelRatio;
  const capped = params.get('cap') !== '0';
  const hz = Number(params.get('hz') ?? 0);
  const pace = createPacer(hz);
  const nextFrame = () => new Promise<number>((r) => pace(r));
  const strokeCount =
    scenario === 'strokes10k' ? 10_000 : scenario === 'text' || scenario === 'demo' ? 0 : 5_000;
  out.textContent = `running a2t2 / ${scenario} …`;
  const heapBefore = heapMB();
  const raw: number[] = [];
  for (let k = 0; k < 31; k++) raw.push(await new Promise<number>((r) => requestAnimationFrame(r)));
  const nativeHz = round(1000 / (pct(raw.slice(1).map((t, k) => t - req(raw[k])), 50) ?? 16.7));

  const host = document.createElement('div');
  host.style.width = `${width}px`;
  host.style.height = `${height}px`;
  stage.appendChild(host);

  if (params.get('direct') === '1') {
    await runDirect({ strokeCount, width, height, forcedDpr, capped, seconds, nextFrame, host, out, heapBefore, nativeHz, hz });
    return;
  }

  const t0 = performance.now();
  const doc = scenario === 'demo' ? makeDemoDocument() : makeDocument(strokeCount, scenario === 'text');
  const genMs = performance.now() - t0;
  const text = createTextLayout();
  const engine = new EngineCore(doc, { measureText: text.measureText }, createUuidV7Generator());
  const pageId = req(doc.pageOrder[0]);
  const renderer = new PixiRenderer({
    geometry: engine.geometry,
    layoutText: text.layout,
    queryVisible: (p, b) => engine.visibleIds(p, b),
  });

  // Pan/zoom drives frames synchronously inside one rAF loop (as the spike did). Ink uses the
  // real browser rAF path, so latency includes the production scheduling.
  let pending: ((t: number) => void) | null = null;
  const manual = scenario === 'strokes5k' || scenario === 'strokes10k';
  const env: ControllerEnv = {
    requestFrame: manual
      ? (cb) => {
          pending = cb;
          return 1;
        }
      : (cb) => {
          pace(cb);
          return 1;
        },
    cancelFrame: manual ? () => (pending = null) : () => undefined,
    devicePixelRatio: () => forcedDpr,
    watchDpr: () => () => undefined,
    observeResize: () => () => undefined,
  };
  const frames: { scene: boolean; overlay: boolean; ink: boolean; t: number; ms: number }[] = [];
  let lastRenderMs = 0;
  const renderFrame = renderer.renderFrame.bind(renderer);
  renderer.renderFrame = () => {
    const c0 = performance.now();
    const r = renderFrame();
    lastRenderMs = performance.now() - c0;
    return r;
  };
  const controller = new CanvasController({
    host,
    engine,
    pageId,
    tool: scenario === 'demo' ? new SelectTool() : new PenTool(),
    renderer,
    env,
    ...(capped ? {} : { maxBackingPixels: Number.POSITIVE_INFINITY }),
    onFrame: (r) => frames.push({ ...r, t: performance.now(), ms: lastRenderMs }),
  });
  await controller.start();
  // Spike-only profiling hook.
  (window as unknown as { __A2T2__: unknown }).__A2T2__ = { renderer, controller, engine, cameraAt };
  const flush = () => {
    const cb = pending;
    pending = null;
    cb?.(performance.now());
  };
  flush();
  await nextFrame();
  const setupMs = round(performance.now() - t0 - genMs);
  const size = controller.getSize();

  const result: Record<string, unknown> = {
    bench: 'a2t2',
    scenario,
    css: { width, height },
    dpr: forcedDpr,
    resolution: size.resolution,
    backing: { width: Math.round(width * size.resolution), height: Math.round(height * size.resolution) },
    capped,
    nativeHz,
    pacedHz: hz || null,
    strokes: strokeCount,
    setupMs,
    dataGenerationMs: round(genMs),
    warmUp: { ...renderer.warmUpInfo(), pipelinesMs: round(renderer.warmUpInfo().pipelinesMs) },
  };

  if (manual) {
    const deltas: number[] = [];
    const cpu: number[] = [];
    const start = await nextFrame();
    let last = start;
    for (;;) {
      const now = await nextFrame();
      const t = (now - start) / 1000;
      controller.setViewport(cameraAt(t, { width, height }));
      const c0 = performance.now();
      flush();
      cpu.push(performance.now() - c0);
      if (now - start > 1000) deltas.push(now - last);
      last = now;
      if (now - start > 1000 + seconds * 1000) break;
    }
    const measured = deltas.reduce((a, b) => a + b, 0);
    result.panZoom = {
      frames: deltas.length,
      avgFps: round((deltas.length / measured) * 1000),
      frameMs: { p50: pct(deltas, 50), p95: pct(deltas, 95), p99: pct(deltas, 99), max: pct(deltas, 100) },
      framesOver33ms: deltas.filter((d) => d > 33.4).length,
      renderCpuMs: { avg: round(cpu.reduce((a, b) => a + b, 0) / cpu.length), p95: pct(cpu, 95) },
    };
  } else if (scenario === 'ink5k') {
    controller.setViewport({ x: WORLD.width / 2 - width / 2, y: WORLD.height / 2 - height / 2, zoom: 1 });
    await nextFrame();
    await nextFrame();
    // Optional idle time between the board's first frames and the first pen-down (`&inkdelay=ms`).
    // Default 0: inking starts about two frames after the first paint, sooner than a person can.
    const inkDelayMs = Number(params.get('inkdelay') ?? 0);
    for (const t0 = performance.now(); performance.now() - t0 < inkDelayMs; ) await nextFrame();
    result.inkDelayMs = inkDelayMs;
    const rect = host.getBoundingClientRect();
    const stamps: number[] = [];
    const latencies: number[] = [];
    const latenciesNoCommitFrame: number[] = [];
    let sceneFramesDuringInk = 0;
    const overlayMs: number[] = [];
    const sceneMs: number[] = [];
    let overlayFrames = 0;
    host.addEventListener('pointermove', (e) => stamps.push(e.timeStamp));
    const startFrames = frames.length;
    const fire = (type: string, i: number, buttons: number) => {
      const x = rect.left + 100 + ((i * 3) % (width - 200));
      const y = rect.top + height / 2 + Math.sin(i / 10) * 120;
      host.dispatchEvent(
        new PointerEvent(type, {
          clientX: x,
          clientY: y,
          pressure: 0.5,
          pointerType: 'pen',
          pointerId: 7,
          isPrimary: true,
          button: type === 'pointermove' ? -1 : 0,
          buttons,
          bubbles: true,
        }),
      );
    };
    let i = 0;
    fire('pointerdown', 0, 1);
    const timer = setInterval(() => {
      i++;
      // A new stroke every 400 samples, like the spike's bounded live stroke.
      if (i % 400 === 0) {
        fire('pointerup', i, 0);
        fire('pointerdown', i, 1);
      }
      fire('pointermove', i, 1);
    }, 4);
    const start = performance.now();
    let seen = startFrames;
    const deltas: number[] = [];
    let lastT = await nextFrame();
    while (performance.now() - start < seconds * 1000) {
      const now = await nextFrame();
      deltas.push(now - lastT);
      lastT = now;
      for (; seen < frames.length; seen++) {
        const f = req(frames[seen]);
        if (f.scene) sceneFramesDuringInk++;
        if (f.overlay || f.ink) {
          overlayFrames++;
          overlayMs.push(f.ms);
          // Events are consumed by the first overlay frame rendered after them.
          let k = 0;
          while (k < stamps.length && req(stamps[k]) <= f.t) k++;
          for (const ts of stamps.splice(0, k)) {
            latencies.push(f.t - ts);
            if (!f.scene) latenciesNoCommitFrame.push(f.t - ts);
          }
        }
        if (f.scene) sceneMs.push(f.ms);
      }
    }
    clearInterval(timer);
    fire('pointerup', i, 0);
    result.ink = {
      events: latencies.length,
      eventToFrameMs: { p50: pct(latencies, 50), p95: pct(latencies, 95), max: pct(latencies, 100) },
      avgFps: round((deltas.length / deltas.reduce((a, b) => a + b, 0)) * 1000),
      overlayFrames,
      sceneFrames: sceneFramesDuringInk,
      renderFrameMs: {
        overlayOnly: { p50: pct(overlayMs, 50), p95: pct(overlayMs, 95) },
        withScene: { p50: pct(sceneMs, 50), max: pct(sceneMs, 100) },
      },
      diagnosticExcludingCommitFrames: {
        note: 'DIAGNOSTIC ONLY, not the criterion: events consumed by frames that did not also redraw the scene (stroke commits). The Konva spike never commits.',
        events: latenciesNoCommitFrame.length,
        p50: pct(latenciesNoCommitFrame, 50),
        p95: pct(latenciesNoCommitFrame, 95),
      },
      strokesCommitted: Object.keys(engine.doc.elements).length - strokeCount,
      inkLayer: renderer.inkLayerInfo(),
      note: 'Software proxy (synthetic pen events → after renderFrame in the consuming frame). Excludes compositor, display and digitiser latency.',
    };
  } else if (scenario === 'demo') {
    const star = Object.values(engine.doc.elements).find((e) => e.type === 'shape' && e.shape === 'star');
    if (star) engine.selection.set([star.id]);
    controller.setViewport({ x: 0, y: 0, zoom: Number(params.get('zoom') ?? 1) });
    await nextFrame();
    await nextFrame();
    (window as unknown as { __CTRL__: unknown }).__CTRL__ = controller;
  } else if (scenario === 'text') {
    const zoom = Number(params.get('zoom') ?? 1);
    controller.setViewport({ x: 30, y: 30, zoom });
    await nextFrame();
    await nextFrame();
    result.zoom = zoom;
  }
  result.heapMB = { before: heapBefore, after: heapMB() };
  (window as unknown as { __BENCH__: unknown }).__BENCH__ = result;
  out.textContent = JSON.stringify(result, null, 2);
  console.log('[bench]', JSON.stringify(result));
}

/**
 * Renderer-only pan/zoom (A2-T2 review item 3): no EngineCore, no document validation, no
 * controller. The production PixiRenderer is fed the generated document directly and queried
 * through a SpatialIndex. Same camera path and frame loop as the engine-driven rows.
 */
async function runDirect(o: {
  strokeCount: number;
  width: number;
  height: number;
  forcedDpr: number;
  capped: boolean;
  seconds: number;
  hz: number;
  nextFrame: () => Promise<number>;
  host: HTMLElement;
  out: HTMLElement;
  heapBefore: number | null;
  nativeHz: number;
}): Promise<void> {
  const t0 = performance.now();
  const doc = makeDocument(o.strokeCount, false);
  const genMs = performance.now() - t0;
  const text = createTextLayout();
  const geometry = { measureText: text.measureText };
  const index = new SpatialIndex(geometry);
  index.rebuild(doc.elements);
  const pageId = req(doc.pageOrder[0]);
  const renderer = new PixiRenderer({
    geometry,
    layoutText: text.layout,
    queryVisible: (p, b) => index.searchBox(p, b),
  });
  const resolution = backingResolution({
    cssWidth: o.width,
    cssHeight: o.height,
    dpr: o.forcedDpr,
    ...(o.capped ? {} : { maxBackingPixels: Number.POSITIVE_INFINITY }),
  });
  const size = { width: o.width, height: o.height, resolution, dpr: o.forcedDpr };
  await renderer.mount(o.host, size);
  renderer.setDocument(doc, pageId);
  renderer.setViewport({ x: 0, y: 0, zoom: 1 });
  renderer.renderFrame();
  await o.nextFrame();
  const setupMs = round(performance.now() - t0 - genMs);
  const docBytes = JSON.stringify(doc).length;

  const deltas: number[] = [];
  const cpu: number[] = [];
  const start = await o.nextFrame();
  let last = start;
  for (;;) {
    const now = await o.nextFrame();
    renderer.setViewport(cameraAt((now - start) / 1000, { width: o.width, height: o.height }));
    const c0 = performance.now();
    renderer.renderFrame();
    cpu.push(performance.now() - c0);
    if (now - start > 1000) deltas.push(now - last);
    last = now;
    if (now - start > 1000 + o.seconds * 1000) break;
  }
  const measured = deltas.reduce((a, b) => a + b, 0);
  const result = {
    bench: 'a2t2',
    mode: 'renderer-only (no EngineCore, no document validation)',
    scenario: `strokes${String(o.strokeCount)}`,
    css: { width: o.width, height: o.height },
    resolution,
    backing: { width: Math.round(o.width * resolution), height: Math.round(o.height * resolution) },
    capped: o.capped,
    nativeHz: o.nativeHz,
    pacedHz: o.hz || null,
    strokes: o.strokeCount,
    serialisedBytes: docBytes,
    setupMs,
    dataGenerationMs: round(genMs),
    panZoom: {
      frames: deltas.length,
      avgFps: round((deltas.length / measured) * 1000),
      frameMs: { p50: pct(deltas, 50), p95: pct(deltas, 95), p99: pct(deltas, 99), max: pct(deltas, 100) },
      framesOver33ms: deltas.filter((d) => d > 33.4).length,
      renderCpuMs: { avg: round(cpu.reduce((a, b) => a + b, 0) / cpu.length), p95: pct(cpu, 95) },
    },
    heapMB: { before: o.heapBefore, after: heapMB() },
  };
  renderer.destroy();
  o.out.textContent = JSON.stringify(result, null, 2);
  (window as unknown as { __BENCH__: unknown }).__BENCH__ = result;
}
