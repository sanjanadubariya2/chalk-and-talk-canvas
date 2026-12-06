// THROWAWAY spike code (A2-T1). URL: ?renderer=pixi|konva[&renderGroup=0]&scenario=strokes5k|strokes10k|textures20|ink5k|text&seconds=10&zoom=1
import { KonvaBench, PixiBench, glInfo, type BenchRenderer } from './renderers';
import {
  SAMPLE_TEXT,
  WORLD,
  cameraAt,
  createPacer,
  freehandOutline,
  makeStrokes,
  makeTextures,
  req,
} from './scene';

const params = new URLSearchParams(location.search);
const rendererName = params.get('renderer');
const scenario = params.get('scenario') ?? 'strokes5k';
const seconds = Number(params.get('seconds') ?? 10);
const out = req(document.getElementById('out'), '#out');
const stage = req(document.getElementById('stage'), '#stage');

declare global {
  interface Window {
    __BENCH__?: unknown;
  }
}

const pct = (xs: number[], p: number) => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  return round(req(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]));
};
const round = (n: number) => Math.round(n * 100) / 100;
const heapMB = () => {
  const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  return m ? round(m.usedJSHeapSize / 1048576) : null;
};
const pace = createPacer(Number(params.get('hz') ?? 0));
const nextFrame = () => new Promise<number>((r) => pace(r));

async function measureRefresh(): Promise<number> {
  const ts: number[] = [];
  for (let i = 0; i < 61; i++) ts.push(await nextFrame());
  const d = ts.slice(1).map((t, i) => t - req(ts[i]));
  return round(1000 / (pct(d, 50) ?? 16.7));
}

function environment() {
  const probe = document.createElement('canvas').getContext('webgl');
  return {
    userAgent: navigator.userAgent,
    devicePixelRatio: window.devicePixelRatio,
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemoryGB: (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? null,
    webgl: probe ? glInfo(probe) : 'unavailable',
  };
}

async function run() {
  if (rendererName !== 'pixi' && rendererName !== 'konva') {
    out.textContent = 'Pick a run from the list above.';
    return;
  }
  const view = { width: Math.min(1280, window.innerWidth - 16), height: Math.min(720, window.innerHeight - 140) };
  const r: BenchRenderer = rendererName === 'pixi' ? new PixiBench(params.get('renderGroup') !== '0') : new KonvaBench();
  out.textContent = `running ${r.name} / ${scenario} …`;
  const heapBefore = heapMB();
  const refreshHz = await measureRefresh();

  const t0 = performance.now();
  await r.init(stage, view.width, view.height);
  const strokeCount = scenario === 'strokes10k' ? 10000 : scenario === 'strokes5k' || scenario === 'ink5k' ? 5000 : scenario === 'textures20' ? 0 : 0;
  const tGen = performance.now();
  const strokes = makeStrokes(strokeCount);
  const textures = scenario === 'textures20' ? makeTextures(20) : [];
  const genMs = performance.now() - tGen;
  r.addTextures(textures);
  r.addStrokes(strokes);
  if (scenario === 'text') {
    r.addText(SAMPLE_TEXT, 40, 40, 16);
    r.addText(SAMPLE_TEXT, 40, 80, 32);
  }
  r.setCamera(cameraAt(0, view));
  r.render();
  await nextFrame();
  const setupMs = round(performance.now() - t0 - genMs);

  const result: Record<string, unknown> = {
    renderer: r.name,
    scenario,
    view,
    refreshHz,
    environment: environment(),
    rendererInfo: r.info(),
    counts: { strokes: strokeCount, textures: textures.length },
    setupMs,
    dataGenerationMs: round(genMs),
  };

  if (scenario === 'text') {
    const zoom = Number(params.get('zoom') ?? 1);
    r.setCamera({ x: 30, y: 30, zoom });
    r.render();
    result.zoom = zoom;
    result.note = 'Text quality: inspect the screenshot at this zoom.';
  } else if (scenario === 'ink5k') {
    Object.assign(result, await inkTest(r, view));
  } else {
    Object.assign(result, await panZoomTest(r, view));
  }
  result.heapMB = { before: heapBefore, after: heapMB() };
  window.__BENCH__ = result;
  out.textContent = JSON.stringify(result, null, 2);
  console.log('[bench]', JSON.stringify(result));
}

async function panZoomTest(r: BenchRenderer, view: { width: number; height: number }) {
  const deltas: number[] = [];
  const cpu: number[] = [];
  const warmupMs = 1000;
  const start = await nextFrame();
  let last = start;
  for (;;) {
    const now = await nextFrame();
    const t = (now - start) / 1000;
    r.setCamera(cameraAt(t, view));
    const c0 = performance.now();
    r.render();
    cpu.push(performance.now() - c0);
    if (now - start > warmupMs) deltas.push(now - last);
    last = now;
    if (now - start > warmupMs + seconds * 1000) break;
  }
  const measured = deltas.reduce((a, b) => a + b, 0);
  return {
    panZoom: {
      frames: deltas.length,
      avgFps: round((deltas.length / measured) * 1000),
      frameMs: { p50: pct(deltas, 50), p95: pct(deltas, 95), p99: pct(deltas, 99), max: pct(deltas, 100) },
      framesOver33ms: deltas.filter((d) => d > 33.4).length,
      renderCpuMs: { avg: round(cpu.reduce((a, b) => a + b, 0) / cpu.length), p95: pct(cpu, 95) },
      note: 'renderCpuMs is main-thread time of the render call. WebGL work completes asynchronously on the GPU, so compare frame times for throughput.',
    },
  };
}

/**
 * Synthetic inking: pointermove events dispatched on a timer (~4 ms) over a 5,000-stroke
 * board. Each event appends a point and rebuilds the live stroke outline. Latency =
 * time after the render call in the frame that consumed the event − event.timeStamp. This is
 * a SOFTWARE proxy (event → frame submitted). It excludes compositor and display latency and
 * real digitiser latency.
 */
async function inkTest(r: BenchRenderer, view: { width: number; height: number }) {
  r.setCamera({ x: WORLD.width / 2 - view.width / 2, y: WORLD.height / 2 - view.height / 2, zoom: 1 });
  r.render();
  const target = stage.firstElementChild as HTMLElement;
  const pts: number[][] = [];
  let pending: number[] = [];
  const latencies: number[] = [];
  const deltas: number[] = [];
  target.addEventListener('pointermove', (e) => {
    pts.push([WORLD.width / 2 - view.width / 2 + e.clientX, WORLD.height / 2 - view.height / 2 + e.clientY, e.pressure || 0.5]);
    pending.push(e.timeStamp);
  });
  let i = 0;
  const timer = setInterval(() => {
    i++;
    const x = 100 + ((i * 3) % (view.width - 200));
    const y = view.height / 2 + Math.sin(i / 10) * 120;
    target.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, pressure: 0.5, pointerType: 'pen', bubbles: true }));
    if (pts.length > 400) pts.splice(0, pts.length - 400); // keep live stroke size bounded, like a real stroke
  }, 4);
  const start = await nextFrame();
  let last = start;
  while (last - start < seconds * 1000) {
    const now = await nextFrame();
    if (pending.length > 0) {
      r.setLiveStroke(freehandOutline(pts, 4));
      r.render();
      const done = performance.now();
      for (const ts of pending) latencies.push(done - ts);
      pending = [];
    }
    deltas.push(now - last);
    last = now;
  }
  clearInterval(timer);
  r.setLiveStroke(null);
  return {
    ink: {
      events: latencies.length,
      eventToFrameMs: { p50: pct(latencies, 50), p95: pct(latencies, 95), max: pct(latencies, 100) },
      avgFps: round((deltas.length / deltas.reduce((a, b) => a + b, 0)) * 1000),
      note: 'Software proxy only: excludes compositor/display/digitiser latency. Synthetic events, not a real pen.',
    },
  };
}

const fail = (err: unknown) => {
  out.textContent = `ERROR: ${String((err as Error)?.stack ?? err)}`;
  window.__BENCH__ = { error: String(err) };
};
if (params.get('driver') === 'fresh') {
  driveFreshTabs();
} else if (params.get('bench') === 'a2t2') {
  // A2-T2 re-measurement with the production view (see a2t2.ts).
  void import('./a2t2').then((m) => m.runA2T2(params, out, stage)).catch(fail);
} else run().catch((err) => {
  out.textContent = `ERROR: ${String(err?.stack ?? err)}`;
  window.__BENCH__ = { error: String(err) };
});

const appendResult = (mode: string) => {
  const results = JSON.parse(localStorage.getItem('benchResults') ?? '[]') as unknown[];
  results.push({ query: location.search, result: window.__BENCH__, visibility: document.visibilityState, mode });
  localStorage.setItem('benchResults', JSON.stringify(results));
};

// Fresh-tab driver (`?driver=fresh`): each click on "Open next run" opens the next query in
// 'benchFreshQueue' in a new top-level tab with `noopener` (a new browsing context group, normally
// a new renderer process). The tab records its result and closes itself. A click is needed because
// popup blockers allow one `window.open` per user gesture. Used for the memory figures: same-tab
// navigation does not reset the heap.
function driveFreshTabs() {
  const queue = JSON.parse(localStorage.getItem('benchFreshQueue') ?? '[]') as string[];
  let i = 0;
  const button = document.createElement('button');
  button.textContent = 'Open next run';
  button.style.cssText = 'position:fixed;left:16px;top:16px;font-size:24px;padding:12px 24px;z-index:10';
  const status = () => {
    out.textContent = `fresh-tab driver: ${i} of ${queue.length} opened`;
  };
  button.addEventListener('click', () => {
    const q = queue[i];
    if (!q) return;
    i++;
    status();
    window.open(`/?${q}&fresh=1`, '_blank', 'noopener');
  });
  document.body.appendChild(button);
  status();
}
if (params.get('fresh') === '1') {
  void (async () => {
    while (!window.__BENCH__) await new Promise((r) => setTimeout(r, 250));
    appendResult('fresh-tab');
    window.close();
  })();
}

// Run queue: localStorage 'benchQueue' = JSON array of query strings. Each run is a full page
// navigation in the same tab (a fresh document, but the renderer-process heap carries over, so
// use the fresh-tab driver above for memory). Results go to 'benchResults'.
const queueRaw = localStorage.getItem('benchQueue');
if (queueRaw) {
  const waitForResult = async () => {
    while (!window.__BENCH__) await new Promise((r) => setTimeout(r, 250));
    appendResult('same-tab');
    const queue = JSON.parse(queueRaw) as string[];
    const next = queue.shift();
    if (next) {
      localStorage.setItem('benchQueue', JSON.stringify(queue));
      setTimeout(() => location.assign(`/?${next}`), 1500);
    } else {
      localStorage.removeItem('benchQueue');
    }
  };
  void waitForResult();
}
