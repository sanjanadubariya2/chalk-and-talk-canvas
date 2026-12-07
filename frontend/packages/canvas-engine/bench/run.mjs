// Canvas engine performance harness runner (docs/modules/canvas-engine/performance.md).
//
//   pnpm --filter @cat/canvas-engine bench [-- options]
//
// Builds bench/ with Vite, serves it on 127.0.0.1 (cross-origin isolated, for 5 µs timers),
// then for every scenario and run launches a FRESH headed browser (one process per run), loads
// the page, waits for `window.__PERF__` and closes the browser. Prints medians and writes every
// run to bench/results/<time>.json (gitignored). Stops the server and browsers before exiting.
//
// Options:
//   --scenario all|elements10k|handwriting2k|pdf   (default all: the first two)
//   --runs 3          runs per scenario; the median is reported
//   --seconds 10      measured pan/zoom seconds (after 1 s of warm-up)
//   --w 1920 --h 1080 --dpr 1   canvas CSS size and device pixel ratio
//   --browser chrome|chromium   installed Chrome (default) or Playwright's Chromium
//   --headless        headless run: software or offscreen GPU; labelled, not comparable
//   --check           exit 1 when a median is over its budget in bench/budgets.json
//   --no-build        reuse bench/dist
//   --csp             serve with the production Content-Security-Policy without 'unsafe-eval'
//   --query "&types=shape,line"  extra page parameters (diagnostics; recorded in the results)
//
// Rendering fidelity (performance.md §3):
//   --scenario fidelity --label <name>   screenshots of bench/fidelity.ts at each view, with the
//                                        selection and a hover, to bench/results/fidelity/<name>/
//   --filter all|half                    with --scenario fidelity: draw through a display filter
//                                        (CR-A1-10) listing every element (must match the normal
//                                        view) or the first half by id
//   --scene pdf                          with --scenario fidelity: the PDF scene (bench/pdf.ts) at
//                                        zoom 0.6, 1.2 and 2.4 instead
//                                        The standard scene also writes its page export: export-png.png
//                                        (CanvasController.exportPng), export.svg (exportPageSvg) and
//                                        export-svg.png (that SVG drawn by the browser)
//   --compare <a>,<b>                    pixel difference between two labels' screenshots
import { build, preview, runnerImport } from 'vite';
import { chromium } from 'playwright-core';
import { format, resolveConfig } from 'prettier';
import os from 'node:os';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const benchDir = fileURLToPath(new URL('.', import.meta.url));
const packageDir = join(benchDir, '..');
const outDir = join(benchDir, 'dist');
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
};

const SCENARIOS = ['elements10k', 'handwriting2k'];
/**
 * `--csp`: the web app's production policy (#140, `chalkandtalk.spa.content-security-policy`)
 * without 'unsafe-eval', to show the renderer needs no eval (`pixi.js/unsafe-eval`).
 */
const CSP_WITHOUT_EVAL =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; " +
  "worker-src 'self' blob:; media-src 'self' blob:; object-src 'none'; base-uri 'self'; " +
  "form-action 'self'; frame-ancestors 'none'";
/** Run only when asked for (`--scenario pdf`): zoomDependent PDF pages (bench/pdf.ts). */
const EXTRA_SCENARIOS = ['pdf'];
const fidelityDir = join(benchDir, 'results', 'fidelity');
const headless = flag('headless');
const channel = arg('browser', 'chrome') === 'chromium' ? undefined : 'chrome';

if (arg('compare', null)) {
  await compareFidelity(...arg('compare', '').split(','));
  process.exit(0);
}

const scenarioArg = arg('scenario', 'all');
const fidelity = scenarioArg === 'fidelity';
const scenarios = scenarioArg === 'all' ? SCENARIOS : [scenarioArg];
if (!fidelity && !scenarios.every((s) => [...SCENARIOS, ...EXTRA_SCENARIOS].includes(s))) {
  console.error(`unknown scenario: ${scenarioArg}`);
  process.exit(2);
}
const runs = Number(arg('runs', '3'));
const query = new URLSearchParams({
  seconds: arg('seconds', '10'),
  w: arg('w', '1920'),
  h: arg('h', '1080'),
  dpr: arg('dpr', '1'),
});

/** Key figures: [label, path in a run result]. The table and the budgets use these paths. */
const KEY = [
  ['native refresh Hz', 'nativeHz'],
  ['document bytes', 'documentBytes'],
  ['open (parse + EngineCore) ms', 'openMs'],
  ['first frame ms', 'firstFrameMs'],
  ['pan/zoom avg fps', 'panZoom.avgFps'],
  ['pan/zoom frame p50 ms', 'panZoom.frameMs.p50'],
  ['pan/zoom frame p95 ms', 'panZoom.frameMs.p95'],
  ['pan/zoom frame p99 ms', 'panZoom.frameMs.p99'],
  ['pan/zoom frames > 33 ms', 'panZoom.framesOver33ms'],
  ['render CPU p50 ms', 'panZoom.renderCpuMs.p50'],
  ['render CPU p95 ms', 'panZoom.renderCpuMs.p95'],
  ['settle zoom 0.6→1.2 ms', 'settle.zoomIn12.ms'],
  ['settle zoom 1.2→2.4 ms', 'settle.zoomIn24.ms'],
  ['hit-test point p50 µs', 'hitTest.pointUs.p50'],
  ['hit-test point p95 µs', 'hitTest.pointUs.p95'],
  ['marquee p50 µs', 'hitTest.marqueeUs.p50'],
  ['marquee p95 µs', 'hitTest.marqueeUs.p95'],
  ['save serialise p50 ms', 'saveSerialiseMs.p50'],
  ['save serialise p95 ms', 'saveSerialiseMs.p95'],
  ['commit stroke total p50 ms', 'commit.append.totalMs.p50'],
  ['commit stroke total p95 ms', 'commit.append.totalMs.p95'],
  ['commit stroke frame p95 ms', 'commit.append.frameMs.p95'],
  ['move in full chunk total p50 ms', 'commit.move.totalMs.p50'],
  ['move in full chunk total p95 ms', 'commit.move.totalMs.p95'],
  ['move in full chunk frame p95 ms', 'commit.move.frameMs.p95'],
];
/** Key figures of the pdf scenario. */
const PDF_KEY = [
  ['native refresh Hz', 'nativeHz'],
  ...['zoomIn12', 'zoomIn24'].flatMap((step) => {
    const name = step === 'zoomIn12' ? '0.6→1.2' : '1.2→2.4';
    return [
      [`${name} pages on screen`, `pdf.${step}.onScreenPages`],
      [`${name} bucket frame CPU ms`, `pdf.${step}.bucketFrameCpuMs`],
      [`${name} max frame CPU ms`, `pdf.${step}.maxFrameCpuMs`],
      [`${name} max frame ms`, `pdf.${step}.maxFrameMs`],
      [`${name} frames > 33 ms`, `pdf.${step}.framesOver33ms`],
      [`${name} on-screen pages sharp ms`, `pdf.${step}.onScreenSharpMs`],
      [`${name} all pages sharp ms`, `pdf.${step}.allSharpMs`],
      [`${name} page renders`, `pdf.${step}.pageRenders`],
      [`${name} renders up to the last on-screen page`, `pdf.${step}.onScreenRenderRank`],
    ];
  }),
];
const keysFor = (scenario) => (scenario === 'pdf' ? PDF_KEY : KEY);

const at = (value, path) =>
  path.split('.').reduce((v, k) => (v !== null && typeof v === 'object' ? v[k] : undefined), value);
const median = (xs) => {
  const s = xs.filter((x) => typeof x === 'number').sort((a, b) => a - b);
  if (s.length === 0) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round(((s[m - 1] + s[m]) / 2) * 100) / 100;
};

const { module: perf } = await runnerImport(join(packageDir, 'src/perf/scenes.ts'), {
  configFile: false,
  logLevel: 'error',
});

if (!flag('no-build')) {
  await build({
    root: benchDir,
    base: './',
    logLevel: 'warn',
    build: { outDir, emptyOutDir: true },
  });
}
const server = await preview({
  root: benchDir,
  configFile: false,
  logLevel: 'warn',
  build: { outDir },
  preview: {
    host: '127.0.0.1',
    port: 4791,
    strictPort: false,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
      ...(flag('csp') ? { 'Content-Security-Policy': CSP_WITHOUT_EVAL } : {}),
    },
  },
});

const results = Object.fromEntries(scenarios.map((s) => [s, []]));
let failed = false;
try {
  const base = server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:4791/';
  const timeout = (Number(query.get('seconds')) + 120) * 1000;
  if (fidelity) await captureFidelity(base, arg('label', 'current'));
  for (let run = 1; run <= (fidelity ? 0 : runs); run++) {
    for (const scenario of scenarios) {
      const browser = await launch();
      try {
        const width = Number(query.get('w'));
        const height = Number(query.get('h'));
        const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
        await page.goto(`${base}?scenario=${scenario}&${query.toString()}${arg('query', '')}`);
        await page.waitForFunction(() => window.__PERF__?.done === true, null, { timeout });
        const out = await page.evaluate(() => window.__PERF__);
        if (out.error) throw new Error(`${scenario} run ${run}: ${out.error}`);
        results[scenario].push(out.result);
        console.log(
          scenario === 'pdf'
            ? `${scenario} run ${run}: on-screen sharp ${at(out.result, 'pdf.zoomIn12.onScreenSharpMs')} / ${at(out.result, 'pdf.zoomIn24.onScreenSharpMs')} ms`
            : `${scenario} run ${run}: ${at(out.result, 'panZoom.avgFps')} fps`,
        );
      } finally {
        await browser.close();
      }
    }
  }
} catch (error) {
  failed = true;
  console.error(error);
} finally {
  await new Promise((resolve) => server.httpServer.close(resolve));
}
if (failed) process.exit(1);
if (fidelity) process.exit(0);

/** Medians of the key figures, nested like a run result (so budget paths apply to both). */
const medians = {};
for (const s of scenarios) {
  medians[s] = {};
  for (const [, path] of keysFor(s)) {
    const keys = path.split('.');
    let node = medians[s];
    for (const k of keys.slice(0, -1)) node = node[k] ??= {};
    node[keys.at(-1)] = median(results[s].map((r) => at(r, path)));
  }
}
const first = results[scenarios[0]][0];
const report = {
  harness: 'canvas-engine bench (performance.md)',
  date: new Date().toISOString(),
  machine: {
    cpu: os.cpus()[0]?.model.trim(),
    cores: os.cpus().length,
    memoryGB: Math.round(os.totalmem() / 2 ** 30),
    os: `${os.type()} ${os.release()}`,
    node: process.version,
  },
  browser: {
    userAgent: first?.userAgent,
    gpu: first?.gpu,
    headless,
    channel: channel ?? 'chromium',
  },
  options: { ...Object.fromEntries(query), extra: arg('query', ''), csp: flag('csp') },
  runs,
  medians,
  results,
};
const resultsDir = join(benchDir, 'results');
mkdirSync(resultsDir, { recursive: true });
const file = join(resultsDir, `${report.date.replace(/[:.]/g, '-')}.json`);
// Formatted like the workspace's Prettier, so `pnpm lint` passes with results on disk.
writeFileSync(file, await asJson(report, file));

console.log(
  `\n${report.machine.cpu} · ${report.browser.gpu} · ${headless ? 'HEADLESS' : 'headed'}`,
);
console.log(`${report.browser.userAgent}\n`);
console.log(`| Metric (median of ${String(runs)}) | ${scenarios.join(' | ')} |`);
console.log(`| --- | ${scenarios.map(() => '---').join(' | ')} |`);
const rows = [...new Map(scenarios.flatMap((s) => keysFor(s)).map((k) => [k[1], k])).values()];
for (const [label, path] of rows) {
  const cells = scenarios.map((s) => {
    const all = results[s].map((r) => at(r, path)).join(', ');
    return `${String(at(medians[s], path))} (${all})`;
  });
  console.log(`| ${label} | ${cells.join(' | ')} |`);
}
console.log(`\nResults: ${file}`);

if (flag('check')) {
  const budgets = JSON.parse(readFileSync(join(benchDir, 'budgets.json'), 'utf8')).budgets;
  const checks = perf.checkBudgets(
    medians,
    budgets.filter((b) => scenarios.includes(b.scenario) && !(headless && b.headedOnly)),
  );
  for (const c of checks) {
    console.log(
      `${c.ok ? 'ok  ' : 'OVER'} ${c.scenario} ${c.path}: ${String(c.value)} (budget ${String(c.max)})`,
    );
  }
  if (checks.some((c) => !c.ok)) process.exit(1);
}

function launch() {
  return chromium.launch({
    headless,
    ...(channel ? { channel } : {}),
    args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
  });
}

/** Screenshots of the fidelity scene at each view, after a hover, in a fresh browser. */
async function captureFidelity(base, label) {
  const dir = join(fidelityDir, label);
  mkdirSync(dir, { recursive: true });
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
    });
    const scene = arg('scene', null);
    const filter = arg('filter', null);
    await page.goto(
      `${base}?scenario=fidelity&dpr=1${scene ? `&scene=${scene}` : ''}${filter ? `&filter=${filter}` : ''}`,
    );
    await page.waitForFunction(() => window.__PERF__?.done === true, null, { timeout: 60_000 });
    const out = await page.evaluate(() => window.__PERF__);
    if (out.error) throw new Error(`fidelity: ${out.error}`);
    for (const [i, view] of out.result.views.entries()) {
      await page.evaluate((n) => window.__FID__.show(n), i);
      await page.mouse.move(view.hover.x, view.hover.y);
      await page.evaluate(() => window.__FID__.render());
      await page.screenshot({
        path: join(dir, `${view.label}.png`),
        clip: { x: 0, y: 0, width: 1280, height: 720 },
      });
    }
    if (!scene) await captureExports(browser, page, dir);
    writeFileSync(
      join(dir, 'meta.json'),
      await asJson({ gpu: out.result.gpu, date: new Date().toISOString() }, join(dir, 'meta.json')),
    );
    console.log(`fidelity screenshots: ${dir}`);
  } finally {
    await browser.close();
  }
}

/**
 * The fidelity scene's page export (performance.md §3): the PNG as exported, the SVG text, and the
 * SVG drawn by the browser at 1 CSS pixel per unit, so both formats go through `--compare`.
 */
async function captureExports(browser, page, dir) {
  const out = await page.evaluate(() => window.__FID__.exports());
  writeFileSync(join(dir, 'export-png.png'), Buffer.from(out.png, 'base64'));
  writeFileSync(join(dir, 'export.svg'), out.svg);
  const size = /<svg[^>]*\swidth="([\d.]+)"[^>]*\sheight="([\d.]+)"/u.exec(out.svg);
  if (!size) throw new Error('fidelity: the exported SVG has no width and height');
  const width = Math.ceil(Number(size[1]));
  const height = Math.ceil(Number(size[2]));
  const svgPage = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  try {
    const src = `data:image/svg+xml;base64,${Buffer.from(out.svg).toString('base64')}`;
    await svgPage.setContent(
      `<body style="margin:0"><img id="svg" src="${src}" width="${width}" height="${height}"></body>`,
    );
    await svgPage.waitForFunction(() => document.getElementById('svg').complete);
    await svgPage.locator('#svg').screenshot({ path: join(dir, 'export-svg.png') });
  } finally {
    await svgPage.close();
  }
}

/** Pixel difference between two labels' screenshots (decoded in a headless page). */
async function compareFidelity(a, b) {
  const files = readdirSync(join(fidelityDir, a)).filter((f) => f.endsWith('.png'));
  const browser = await chromium.launch({ headless: true, ...(channel ? { channel } : {}) });
  try {
    const page = await browser.newPage();
    console.log(`| View | pixels | differing | over 16/255 | max channel delta |`);
    console.log(`| --- | --- | --- | --- | --- |`);
    for (const f of files) {
      const read = (label) => readFileSync(join(fidelityDir, label, f)).toString('base64');
      const d = await page.evaluate(
        async ([x, y]) => {
          const pixels = async (b64) => {
            const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
            const bitmap = await createImageBitmap(blob);
            const c = new OffscreenCanvas(bitmap.width, bitmap.height);
            const g = c.getContext('2d');
            g.drawImage(bitmap, 0, 0);
            return g.getImageData(0, 0, bitmap.width, bitmap.height).data;
          };
          const p = await pixels(x);
          const q = await pixels(y);
          let differing = 0;
          let over16 = 0;
          let max = 0;
          for (let i = 0; i < p.length; i += 4) {
            let m = 0;
            for (let c = 0; c < 4; c++) m = Math.max(m, Math.abs(p[i + c] - q[i + c]));
            if (m > 0) differing++;
            if (m > 16) over16++;
            max = Math.max(max, m);
          }
          return { pixels: p.length / 4, differing, over16, max, sameSize: p.length === q.length };
        },
        [read(a), read(b)],
      );
      console.log(
        `| ${f} | ${d.pixels} | ${d.sameSize ? d.differing : 'size differs'} | ${d.over16} | ${d.max} |`,
      );
    }
    for (const f of readdirSync(join(fidelityDir, a)).filter((n) => n.endsWith('.svg'))) {
      const same =
        readFileSync(join(fidelityDir, a, f), 'utf8') ===
        readFileSync(join(fidelityDir, b, f), 'utf8');
      console.log(`| ${f} (text) | | ${same ? 'identical' : 'differs'} | | |`);
    }
  } finally {
    await browser.close();
  }
}

async function asJson(value, file) {
  const config = (await resolveConfig(file)) ?? {};
  return format(JSON.stringify(value), { ...config, filepath: file });
}
