// Ink-bench runs with a browser-wide Chrome trace (A2-T2 stall follow-up, renderer-spike §6.10).
//
// Each run launches a fresh headed Chrome (one browser process per run, no extension, no
// screenshots), starts CDP tracing on the browser target so every process is recorded (browser,
// renderer, GPU, viz), loads `?bench=a2t2&scenario=ink5k&diag=1`, waits for the result, and saves
// the trace. It then summarises what the trace shows inside every event→frame stall over 50 ms and
// every long animation frame of 100 ms or more that the page reported.
//
// Needs the spike preview running:  pnpm --filter @cat/canvas-engine spike:build
//                                   pnpm --filter @cat/canvas-engine spike:preview
// Run:     pnpm --filter @cat/canvas-engine spike:trace -- [--runs 5] [--browser chrome|chromium] [--query "&hz=60"]
// Analyse: pnpm --filter @cat/canvas-engine spike:trace -- --analyse spike/traces/<dir>
// Traces are large (tens to hundreds of MB) and are written to spike/traces/ (gitignored).
import { chromium } from 'playwright-core';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CATEGORIES = [
  'devtools.timeline',
  'disabled-by-default-devtools.timeline',
  'disabled-by-default-devtools.timeline.frame',
  'gpu',
  'viz',
  'cc',
  'toplevel',
  'blink.user_timing',
  'v8',
];
const BUSY_TASKS = new Set(['ThreadControllerImpl::RunTask', 'RunTask', 'ThreadPool_RunTask']);
const MARK = 'a2t2:diag-start';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
};
const spikeDir = fileURLToPath(new URL('..', import.meta.url));
const round = (n) => Math.round(n * 10) / 10;

if (args.includes('--analyse')) {
  const dir = arg('analyse');
  const runs = readdirSync(dir)
    .filter((f) => f.endsWith('.result.json'))
    .map((f) => f.replace('.result.json', ''));
  const summary = runs.map((name) => analyseRun(dir, name));
  writeFileSync(join(dir, 'summary.json'), JSON.stringify(summary, null, 2));
  printSummary(summary);
} else {
  const runs = Number(arg('runs', '5'));
  const base = arg('url', 'http://127.0.0.1:4789');
  const query = `?bench=a2t2&scenario=ink5k&w=1280&h=720&hz=60&diag=1${arg('query', '')}`;
  const channel = arg('browser', 'chrome') === 'chromium' ? undefined : 'chrome';
  const dir = join(spikeDir, 'traces', new Date().toISOString().replace(/[:.]/g, '-'));
  mkdirSync(dir, { recursive: true });
  const summary = [];
  for (let run = 1; run <= runs; run++) {
    const name = `run${String(run)}`;
    await captureRun({ url: `${base}/${query}&run=${String(run)}`, channel, dir, name });
    summary.push(analyseRun(dir, name));
    writeFileSync(join(dir, 'summary.json'), JSON.stringify(summary, null, 2));
  }
  console.log(`traces and summary.json in ${dir}`);
  printSummary(summary);
}

async function captureRun({ url, channel, dir, name }) {
  const browser = await chromium.launch({
    ...(channel ? { channel } : {}),
    headless: false,
    args: ['--window-size=1600,1000', '--window-position=0,0'],
  });
  try {
    const context = await browser.newContext({ viewport: null });
    const page = await context.newPage();
    const cdp = await browser.newBrowserCDPSession();
    const complete = new Promise((resolve) => cdp.once('Tracing.tracingComplete', resolve));
    await cdp.send('Tracing.start', {
      transferMode: 'ReturnAsStream',
      traceConfig: { recordMode: 'recordAsMuchAsPossible', includedCategories: CATEGORIES },
    });
    await page.goto(url);
    await page.bringToFront();
    await page.waitForFunction(() => window.__BENCH__, null, { timeout: 120_000, polling: 500 });
    const result = await page.evaluate(() => window.__BENCH__);
    await cdp.send('Tracing.end');
    const { stream } = await complete;
    const chunks = [];
    for (;;) {
      const r = await cdp.send('IO.read', { handle: stream, size: 1 << 20 });
      chunks.push(r.base64Encoded ? Buffer.from(r.data, 'base64') : Buffer.from(r.data));
      if (r.eof) break;
    }
    await cdp.send('IO.close', { handle: stream });
    writeFileSync(join(dir, `${name}.trace.json`), Buffer.concat(chunks));
    writeFileSync(join(dir, `${name}.result.json`), JSON.stringify(result, null, 2));
    console.log(`${name}: captured`);
  } finally {
    await browser.close();
  }
}

/** Intervals (µs) per thread from complete ('X') events and begin/end ('B'/'E') pairs. */
function intervals(events) {
  const out = [];
  const stacks = new Map();
  for (const e of events) {
    const key = `${String(e.pid)}:${String(e.tid)}`;
    if (e.ph === 'X' && typeof e.dur === 'number') {
      out.push({ key, name: e.name, start: e.ts, end: e.ts + e.dur, args: e.args });
    } else if (e.ph === 'B') {
      const s = stacks.get(key) ?? [];
      s.push(e);
      stacks.set(key, s);
    } else if (e.ph === 'E') {
      const b = stacks.get(key)?.pop();
      if (b) out.push({ key, name: b.name, start: b.ts, end: e.ts, args: b.args });
    }
  }
  return out;
}

function analyseRun(dir, name) {
  const result = JSON.parse(readFileSync(join(dir, `${name}.result.json`), 'utf8'));
  const raw = JSON.parse(readFileSync(join(dir, `${name}.trace.json`), 'utf8'));
  const events = Array.isArray(raw) ? raw : raw.traceEvents;
  const threads = new Map();
  const processes = new Map();
  for (const e of events) {
    if (e.ph !== 'M') continue;
    if (e.name === 'thread_name') threads.set(`${String(e.pid)}:${String(e.tid)}`, e.args.name);
    if (e.name === 'process_name') processes.set(e.pid, e.args.name);
  }
  const label = (key) => {
    const pid = Number(key.split(':')[0]);
    return `${processes.get(pid) ?? `pid ${String(pid)}`} / ${threads.get(key) ?? key}`;
  };
  const mark = events.find((e) => e.name === MARK);
  const ink = result.ink ?? {};
  const diag = ink.diagnostics ?? {};
  const base = {
    run: name,
    nativeHz: result.nativeHz,
    valid: (result.nativeHz ?? 0) >= 50,
    eventToFrameMs: ink.eventToFrameMs,
    events: ink.events,
  };
  if (!mark) return { ...base, error: `no "${MARK}" mark in the trace` };
  const at = (relMs) => mark.ts + relMs * 1000;
  const windows = [
    ...(diag.stallsOver50ms ?? []).map((s) => ({
      kind: 'stall',
      ms: s.ms,
      from: at(s.event),
      to: at(s.frame),
      page: { longFrames: s.longFrames, commits: s.commits, heapDrops: s.heapDrops },
    })),
    ...(diag.longAnimationFrames ?? [])
      .filter((l) => l.ms >= 100)
      .map((l) => ({ kind: 'long frame', ms: l.ms, from: at(l.start), to: at(l.start + l.ms), page: l })),
  ];
  const all = intervals(events);
  const inkFrom = at(diag.inkStartAt ?? 0);
  const inkTo = inkFrom + 10_000_000;
  // Busy time per thread: the union of its top-level task intervals (nested tasks counted once).
  const tasksByThread = new Map();
  for (const iv of all) {
    if (!BUSY_TASKS.has(iv.name)) continue;
    const list = tasksByThread.get(iv.key) ?? [];
    list.push(iv);
    tasksByThread.set(iv.key, list);
  }
  for (const list of tasksByThread.values()) list.sort((a, b) => a.start - b.start);
  const busy = (from, to) => {
    const per = new Map();
    for (const [key, list] of tasksByThread) {
      let total = 0;
      let reach = from;
      for (const iv of list) {
        if (iv.end <= reach || iv.start >= to) continue;
        const s0 = Math.max(iv.start, reach);
        const e0 = Math.min(iv.end, to);
        if (e0 > s0) total += e0 - s0;
        reach = Math.max(reach, e0);
      }
      if (total > 0) per.set(key, total);
    }
    return per;
  };
  const inkBusy = busy(inkFrom, inkTo);
  const summariseWindow = (w) => {
    const span = w.to - w.from;
    const perThread = [...busy(w.from, w.to)]
      .map(([key, us]) => ({
        thread: label(key),
        busyMs: round(us / 1000),
        busyPct: round((us / span) * 100),
        inkAvgBusyPct: round(((inkBusy.get(key) ?? 0) / (inkTo - inkFrom)) * 100),
      }))
      .filter((t) => t.busyMs >= 1)
      .sort((a, b) => b.busyMs - a.busyMs)
      .slice(0, 8);
    const byName = new Map();
    const longest = [];
    for (const iv of all) {
      if (iv.end <= w.from || iv.start >= w.to || BUSY_TASKS.has(iv.name)) continue;
      const o = Math.min(iv.end, w.to) - Math.max(iv.start, w.from);
      const k = `${label(iv.key)} :: ${iv.name}`;
      byName.set(k, (byName.get(k) ?? 0) + o);
      if (iv.end - iv.start >= 20_000) longest.push({ k, ms: round((iv.end - iv.start) / 1000) });
    }
    const frameStates = {};
    for (const iv of all) {
      if (iv.name !== 'PipelineReporter' || iv.end <= w.from || iv.start >= w.to) continue;
      const st = iv.args?.chrome_frame_reporter?.state ?? 'unknown';
      frameStates[st] = (frameStates[st] ?? 0) + 1;
    }
    return {
      kind: w.kind,
      ms: w.ms,
      startMsFromDiag: round((w.from - mark.ts) / 1000),
      page: w.page,
      threadBusy: perThread,
      topEvents: [...byName]
        .map(([k, us]) => ({ event: k, ms: round(us / 1000) }))
        .sort((a, b) => b.ms - a.ms)
        .slice(0, 15),
      eventsOver20ms: longest.sort((a, b) => b.ms - a.ms).slice(0, 15),
      pipelineReporterStates: frameStates,
    };
  };
  return { ...base, traceEvents: events.length, windows: windows.map(summariseWindow) };
}

function printSummary(summary) {
  for (const r of summary) {
    const l = r.eventToFrameMs ?? {};
    console.log(
      `\n${r.run}: ${r.valid ? 'valid' : 'INVALID (throttled)'} ${String(r.nativeHz)} Hz, p50/p95/max ${String(l.p50)}/${String(l.p95)}/${String(l.max)} ms, ${String(r.windows?.length ?? 0)} window(s)${r.error ? `, ${r.error}` : ''}`,
    );
    for (const w of r.windows ?? []) {
      console.log(`  ${w.kind} ${String(w.ms)} ms at ${String(w.startMsFromDiag)} ms`);
      for (const t of w.threadBusy) {
        console.log(
          `    busy ${String(t.busyMs)} ms (${String(t.busyPct)}%, ink avg ${String(t.inkAvgBusyPct)}%)  ${t.thread}`,
        );
      }
      for (const e of w.eventsOver20ms.slice(0, 6)) console.log(`    long ${String(e.ms)} ms  ${e.k}`);
      console.log(`    frames ${JSON.stringify(w.pipelineReporterStates)}`);
    }
  }
}
