# A2-T1 Renderer Spike: PixiJS v8 vs Konva

Status: **D1 complete (both renderers, three runs each), plus the A2-T2 production-view re-measurement in §6. D2 not yet measured, so ADR-004 stays Provisional** (A2-T1 scope note). · Owner: Agent 2 · Last updated: 2026-12-06
Spike code: `frontend/packages/canvas-engine/spike/` (throwaway). It has no `package.json` or lockfile of its own: its libraries are devDependencies of `@cat/canvas-engine`, resolved by the workspace lockfile. It sits outside `src/`, so it is excluded from the package typecheck, tests and every build.

> **Evidence rule (task A2-T1):** only measured numbers appear below. Rows that have not been measured say "not yet measured". Headless or software-rendered runs must be labelled. A run taken while the browser was shared with another automated session is labelled **preliminary** and does not count towards the gate.

## 1. Candidates (qualitative evaluation)

The evaluation criteria come from system-architecture §9.1: performance on weak GPUs with thousands of strokes, low-latency pen input, plugin-contributed custom elements, coexistence with Three.js and DOM overlays, a permissive licence, and full ownership of the document format.

| Option           | Rendering               | Fit with our engine design                                                                                                                                                                    | Main risks                                                                                                                                                    | Licence                       |
| ---------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| **PixiJS v8**    | WebGL (WebGPU optional) | Used as a pure scene renderer. Our engine already owns the model, hit-testing, selection and transforms, so Pixi's missing editor features cost nothing. Textures (PDF pages) are GPU-native. | Per-object CPU cost for thousands of `Graphics` if not batched or grouped (see §4). Text is rasterised, so it needs re-rasterising at high zoom. Bundle size. | MIT                           |
| **Konva**        | Canvas 2D               | Also usable as a pure renderer (`listening:false`). Its built-in hit graph, drag and Transformer would duplicate our engine, so we would not use them.                                        | CPU-bound full-layer redraws during pan and zoom with many nodes. Large `drawImage` textures are CPU and GPU-compositor bound. Weak hardware is the concern.  | MIT                           |
| Fabric.js        | Canvas 2D               | Its object model tends to become the document model, which conflicts with schema ownership.                                                                                                   | Same CPU ceiling as Konva                                                                                                                                     | MIT                           |
| tldraw SDK       | DOM/SVG + canvas        | A complete whiteboard, but with its own store and document model.                                                                                                                             | Production use needs a licence key (terms to be verified by the Architect). We would build inside its framework.                                              | Source-available / commercial |
| Excalidraw       | Canvas 2D               | An application component, not an engine. Limited custom-element extension points.                                                                                                             | Fixed aesthetic                                                                                                                                               | MIT                           |
| Custom Canvas 2D | Canvas 2D               | Full control                                                                                                                                                                                  | Same ceiling as Konva, and everything is built ourselves                                                                                                      | —                             |

Only PixiJS and Konva meet the hard constraints (permissive licence, our own document model, usable as a renderer behind the engine's `Renderer` interface). Both are benchmarked. The engine core is renderer-independent (`engine-architecture.md` §1), so the decision affects only the renderer adapter and the plugin `RenderContext`.

## 2. Method

**Scene** (`spike/src/scene.ts`, deterministic seed):

- Strokes are random-walk "handwriting": 20–60 points, size 2–8, perfect-freehand outlines (thinning 0.6, smoothing 0.5), 6 colours, spread over a 6,000 × 4,000 world. There is one display object per stroke on both renderers, matching the engine design (per-element updates).
- Textures: 20 canvases of 2,000 × 2,800 (text plus lines, like a PDF page), shown at 500 × 700 world units.
- Text: Arial at 16 and 32 px, captured at zoom 0.25, 1 and 4 for visual quality.

**Renderer settings:**

- PixiJS 8.23.0: WebGL preference, `antialias: true`, `resolution = devicePixelRatio`, ticker stopped. Rendered manually. Two variants: a plain `Container`, and `isRenderGroup: true` (the v8 recommendation for camera containers).
- Konva 10.10.0: `listening: false`, `perfectDrawEnabled: false`, stroke disabled on fills, and live ink on a separate layer (documented best practice).

**Runs** (`?renderer=…&scenario=…`): `strokes5k`, `strokes10k`, `textures20`, `ink5k`, `text&zoom=…`. Both renderers render synchronously inside one `requestAnimationFrame` loop. The view is 1280 × up to 720 CSS px.

- **Pan and zoom:** the camera orbits the board while zoom oscillates 0.25 → 2 (log scale). There is 1 s of warm-up, then 10 s of measurement. Reported: average fps (from rAF deltas), frame-time p50/p95/p99/max, frames over 33 ms, and render-call CPU ms. WebGL work is asynchronous, so compare frame times rather than CPU ms.
- **Ink:** synthetic `pointermove` events about every 4 ms over the 5,000-stroke board. The live outline is rebuilt for each frame. **Latency here is a software proxy** (event timestamp → after the render call in the consuming frame). It excludes compositor, display and digitiser latency. Real pen latency needs a high-speed-camera measurement on hardware, which is not done.
- **Memory:** `performance.memory.usedJSHeapSize` (Chrome only; JS heap only, GPU memory not visible).
- **Bundle:** `spike:bundle-size` builds each library's minimal import surface (`spike/bundle-entries/*.ts`) as a minified ES bundle and gzips it at level 9.

**Reproduce** (after A1-T1, from `frontend/`):

```
pnpm install
pnpm --filter @cat/canvas-engine spike:bundle-size                 # bundle table
pnpm --filter @cat/canvas-engine spike:build
pnpm --filter @cat/canvas-engine spike:preview                     # http://127.0.0.1:4789/ — click each run link
# Each run prints JSON on the page and in the console ("[bench] …"), also window.__BENCH__.
# Pixi variants: default = render group; add &renderGroup=0 for the plain container.
```

Run on AC power, in a **dedicated browser session** (no other tabs, extensions or automation), in a visible foreground tab. Use three runs per row and report the median. Record the hardware for every run.

## 3. Results

### 3.1 Bundle size (measured 2026-11-22, machine-independent)

| Library       | Import surface                                          | Minified | gzip         |
| ------------- | ------------------------------------------------------- | -------- | ------------ |
| PixiJS 8.23.0 | Application, Container, Graphics, Sprite, Text, Texture | 715.8 kB | **180.0 kB** |
| Konva 10.10.0 | Stage, Layer, Line, Image, Text                         | 239.3 kB | **62.2 kB**  |

The canvas chunk is lazy-loaded (system-architecture §7), so neither library counts against the 250 kB shell budget. Both add to board-open time.

### 3.2 Devices

| ID  | Device                                                                         | CPU                        | GPU used by Chrome                                                                                                                               | Display                                                                   | Browser                                                       |
| --- | ------------------------------------------------------------------------------ | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------- |
| D1  | ASUS ROG Strix G513RM laptop                                                   | AMD Ryzen 7 6800H (8C/16T) | AMD Radeon 680M **integrated** (`ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001681) Direct3D11)`). The RTX 3060 Laptop GPU was not used by Chrome. | 1920×1080, DPR 1.25; **rAF measured at 59.88 Hz** in every 2026-12-06 run | Chrome (desktop), Windows 11                                  |
| D2  | IFP-class device, preferably an Android-based panel browser (A2-T1 scope note) | —                          | —                                                                                                                                                | —                                                                         | **not yet measured**: no physical device available to Agent 2 |

D1 is **above** the mid-range reference class in CPU. Its integrated GPU is a reasonable mid-range proxy. These results are **not** representative of low-end classroom panels. The power state was not re-verified for the 2026-12-06 runs.

**Run conditions (2026-12-06):** a dedicated Chrome tab group used only by this session, a visible foreground tab (`document.visibilityState` was `visible` for all 36 runs), and no other tabs in the group. Each run loaded in a fresh same-origin iframe (1300 × 880) driven by a small in-page script, with 1.5 s between runs. Order: run 1 of every row, then run 2, then run 3. Real GPU, not headless or software-rendered. Browser automation (the Claude in Chrome extension) was attached to drive the runs.

**Vsync cap.** rAF ran at 60 Hz, so **no row can exceed about 60 fps**. Where both renderers sit at the cap, the fps ratio understates the difference, so frame-time percentiles and render-call CPU time are also given.

### 3.3 Pan and zoom (median of 3 runs; target ≥ 55 fps with 5,000 strokes)

| Scenario                | Renderer              | avg fps (runs)      | median fps | frame p50 / p95 / p99 ms | frames > 33 ms | render CPU avg / p95 ms | setup ms |
| ----------------------- | --------------------- | ------------------- | ---------- | ------------------------ | -------------- | ----------------------- | -------- |
| 5k strokes              | Pixi, render group    | 48.4 / 60.0 / 59.6  | **59.6**   | 16.7 / 17.0 / 17.5       | 2 of 596       | **0.17 / 0.3**          | 560      |
| 5k strokes              | Pixi, plain container | 58.1 / 60.0 / 59.2  | **59.2**   | 16.7 / 17.0 / 33.2       | 3 of 593       | 10.96 / 16.6            | 503      |
| 5k strokes              | Konva                 | 14.4 / 6.73 / 14.8  | **14.4**   | 66.7 / 100 / 116.7       | 144 of 144     | 31.92 / 45.3            | 149      |
| 10k strokes             | Pixi, render group    | 59.4 / 58.5 / 59.9  | **59.4**   | 16.7 / 17.1 / 17.6       | 2 of 595       | **0.21 / 0.4**          | 1,121    |
| 10k strokes             | Pixi, plain container | 35.24 / 39.4 / 34.6 | **35.2**   | 33.2 / 33.5 / 50.1       | 49 of 353      | 24.61 / 31.4            | 1,128    |
| 10k strokes             | Konva                 | 7.01 / 6.49 / 7.11  | **7.0**    | 133.4 / 183.4 / 233.3    | 71 of 71       | 63.85 / 88.7            | 363      |
| 20 textures (2000×2800) | Pixi, render group    | 49.19 / 58.6 / 58.9 | **58.6**   | 16.7 / 16.9 / 17.7       | 3 of 586       | 0.2 / 0.4               | 113      |
| 20 textures             | Pixi, plain container | 58.3 / 59.8 / 52.3  | **58.3**   | 16.7 / 16.9 / 33.3       | 4 of 583       | 0.24 / 0.4              | 189      |
| 20 textures             | Konva                 | 59.8 / 53.2 / 59.1  | **59.1**   | 16.7 / 16.8 / 17.2       | 2 of 592       | 0.21 / 0.4              | 31       |

Setup = creating display objects plus the first render; data generation is excluded. The low first-run Pixi render-group values (48.4 and 49.19) each come from a single long frame (max about 1 s) during the first run after the page loaded, likely shader compilation and warm-up. The median excludes them.

The preliminary 2026-11-22 Pixi plain-container run (34.44 fps) is superseded. It ran in a browser shared with another automated session, at 99 Hz rAF.

### 3.4 Live inking (software proxy latency, 5k-stroke board; median of 3 runs)

| Renderer                          | fps while inking (runs)         | event→frame p50 / p95 / max ms | events consumed  |
| --------------------------------- | ------------------------------- | ------------------------------ | ---------------- |
| Pixi, render group                | 46.62 / 55.5 / 52.76 → **52.8** | **25.6 / 38.4 / 102.6**        | 872              |
| Pixi, plain container             | 58.1 / 54.7 / 37.6 → **54.7**   | 25.3 / 35.2 / 52.4             | 903              |
| Konva (live ink on its own layer) | 59.9 / 48.6 / 59.8 → **59.8**   | **9.2 / 16.3 / 32.7**          | 2,483            |
| Real pen (camera method)          | —                               | —                              | not yet measured |

**The configurations differ, so read this carefully.** In the spike, Pixi re-renders the **whole stage**, including the 5,000 static strokes, on every frame that has new ink. Konva redraws only the live-ink layer. Konva also processed about 2.8× more synthetic events, because the main thread was less busy. This measures the spike's scene strategy as much as the library. A Pixi configuration with live ink on a separate layer or canvas, so that the static scene is not redrawn per ink frame, was **not measured**.

### 3.5 Text quality at 25 %, 100 % and 400 % (visual inspection, Arial 16 and 32 px)

| Renderer                              | 25 %                                                                     | 100 %                      | 400 %                                                                           |
| ------------------------------------- | ------------------------------------------------------------------------ | -------------------------- | ------------------------------------------------------------------------------- |
| Pixi (`Text`, rasterised once at DPR) | 16 px line illegible (expected at 4 px); the em dash is lost to aliasing | Sharp, equivalent to Konva | **Visibly soft or blurred.** The glyph texture is scaled up, not re-rasterised. |
| Konva (Canvas 2D `fillText` per draw) | 16 px line illegible but glyph shapes kept                               | Sharp                      | **Crisp.** Re-rasterised at the current scale.                                  |

Screenshots were captured during the session; they are not committed. Pixi's 400 % softness is a **known, fixable behaviour**: re-rasterise on zoom (`resolution` = zoom × DPR, with hysteresis), MSDF `BitmapText`, or the DOM-overlay text the engine already plans for editing. It was **not measured** with a fix applied.

### 3.6 Memory

**Not reliably measured.** `performance.memory.usedJSHeapSize` grew across iframe runs, from 141 MB after the first run to over 1 GB later, because the driver page and earlier frames share one renderer-process heap. These numbers are invalid as per-renderer memory, so none are recorded. GPU memory is not visible to the page. Re-measured with a fresh renderer process per run in §6.5.

## 4. Observations

1. **Stroke-heavy pan and zoom (the riskiest requirement):** Pixi with a render group holds the 60 Hz cap at 5k and 10k strokes, with under 0.5 ms of main-thread render time. Konva reaches 14.4 fps (5k) and 7.0 fps (10k) with 32 to 64 ms CPU per frame, and every frame exceeds 33 ms. That is **≥ 4.1× (5k) and ≥ 8.5× (10k) in fps**, and both are lower bounds because Pixi is vsync-capped. The 10k plain-container row (35 fps) shows that the **render group is required**, not optional.
2. **Textures:** parity. Both reach the cap, so 20 PDF-page-sized textures do not differentiate the renderers on D1.
3. **Ink latency:** worse for Pixi in the spike's configuration: p50 25.6 ms versus 9.2 ms. This follows from redrawing the whole stage per ink frame. It is a **risk to close in A2-T2**, not evidence that Pixi cannot ink fast.
4. **Text at high zoom:** Pixi's default `Text` is soft at 400 %. A mitigation is needed (see §3.5).
5. **Bundle:** Pixi costs about 118 kB more gzip, in a lazy-loaded chunk.

## 5. Recommendation (against the ADR-004 decision rule)

**Recommendation: confirm PixiJS v8 for ADR-004 once D2 confirms the trend, with two binding conditions for A2-T2. Until D2 is measured, ADR-004 stays Provisional.** On D1, the rule's main test, PixiJS beating Konva by ≥ 1.5× fps under load, is met by a wide margin. With the camera container as a render group, PixiJS holds about 60 fps (vsync-capped) at 5,000 and 10,000 strokes, where Konva manages 14.4 and 7.0 fps. Pixi spends under 0.5 ms of main-thread time per frame where Konva spends 32 to 64 ms, which matters most on the weak classroom hardware ADR-004 is worried about. Textures are at parity. The rule also asks about blocking issues in text quality and input latency. Neither is blocking on this evidence, but both need fixes. (1) **Live ink must be drawn on its own layer or canvas, so the static scene is not re-rendered per ink frame.** The spike's whole-stage redraw gave a software-proxy p50 of 25.6 ms against Konva's 9.2 ms. A2-T2 acceptance should include an ink-latency measurement no worse than the Konva spike figure. (2) **Text must be re-rasterised for zoom** (resolution tied to zoom × DPR) or use MSDF or the DOM overlay, because default Pixi text is soft at 400 %. If D2 (an IFP-class panel) shows a different picture, for example a GPU or driver where WebGL underperforms Canvas 2D, Konva remains the documented fallback, and the engine's renderer-independent core makes that switch cheap.

**Gate status:** A2-T1 acceptance criterion 1 (complete results for both renderers on at least one device) is met for fps, latency, text and bundle size. Memory is not reliably measured (§3.6). The scope note's D2 requirement is **open**: no IFP-class or low-end device is available to Agent 2. The Architect decides whether to record ADR-004 as Accepted now or wait for D2.

## 6. A2-T2 re-measurement with the production view (D1, 2026-12-06)

> **All figures are agent-reported** (Agent 2, one session, D1 only). Ink latency is a **software proxy** with **emulated 60 Hz** frame pacing. The 3840 × 2160 rows are a **4K-sized canvas emulated on D1's 1920 × 1080 panel** (the canvas is laid out at 3840 × 2160 CSS px, and only the GPU and CPU cost is real). Nothing here is a real-pen, real-panel or D2 result, so ADR-004 condition 3, D2 and A1-T9 stay open.

### 6.1 What was measured and how

- **Production code path.** `spike/src/a2t2.ts` (`?bench=a2t2`) drives the real `PixiRenderer` and `CanvasController` from `src/view/` over an `EngineCore` loaded with the same deterministic 5,000-stroke scene as §2. Pen input goes through the controller's Pointer Events path (`PenTool`, coalesced samples), and each committed stroke goes through `EngineCommands`. The spike rows (Konva, and Pixi with whole-stage redraw) use the unchanged §2 code.
- **Conditions 1 and 2 applied.** Live ink is drawn on its own low-latency layer (§6.2), so the scene canvas is redrawn only when a stroke is committed. Text is re-rasterised for the zoom (§6.4).
- **Frame pacing.** D1's panel ran at 303 Hz in most runs and at 60 Hz in some (the OS switched modes; it was not controlled). Ink rows use `&hz=60`, which renders only on rAF ticks 16.7 ms apart, so all three renderers are compared at an emulated 60 Hz, as in §3.4. Pan and zoom rows run at the native rate, and the table gives it per run.
- **Fresh process per run.** Each run loaded in a tab that had first navigated to another site (`localhost` and then `127.0.0.1`), which forces a new renderer process. The JS heap at the start of every run was 4.1 to 5.4 MB, which confirms a fresh heap. The tab was visible and in the foreground for all 24 runs, and nothing else ran on the machine. Three runs per row; medians are reported, and the runs are listed where they differ.
- **Discarded runs, for the record:** a first same-tab batch ran while lint, typecheck and tests were running on the same machine (native rAF fell to 4 to 10 Hz), and a first fresh-tab batch let two runs overlap in background tabs. Neither batch is used.

### 6.2 Ink latency (A2-T2 review: production p50 and p95 no worse than Konva in the same session)

The A2-T2 review (system-architecture §9.4) replaced the fixed 9.2 / 16.3 ms target with a **paired criterion**. In each pair, production and the Konva spike run back to back, each in a fresh process, using the §3.4 method, at an emulated 60 Hz, on a 5,000-stroke board, with the run order alternated. The check is that production's p50 and p95 are each ≤ Konva's in the same pair.

**What changed since the first A2-T2 measurement:**

- **Low-latency ink layer.** Live ink is drawn on its own Canvas 2D layer (`InkLayer`, `getContext('2d', { desynchronized: true })`). It is filled with the non-zero rule, so a self-overlapping highlighter cap is not blended twice. The WebGL overlay now holds only previews and selection chrome, and the WebGL overlay is the fallback when the browser provides no 2D context. The bench recorded `{ layer: '2d', desynchronized: true }` in every production run. Ink-only frames take 0.1 ms p50 and 0.3 ms p95 in `renderFrame`, against 0.7 / 1.5 ms on the WebGL overlay.
- **Commit path.** The engine applied each command's patches twice: once to validate and once in the store. `DocumentStore.commit` now installs the validated result and rejects one based on a stale document. Invariant checks look only at the changed indices. A new top-most element is appended to the last chunk without an ordering pass. An ordering bug also flagged every new element as reordered, which disabled that fast path; it is fixed. On D1 a warm stroke commit went from 8.6 ms (command) + 6.7 ms (frame) to about 4–5 ms + 2–3 ms. The first commit in a process is still cold, at about 24 ms.
- **Not done:** `pointerrawupdate` and predicted events (`getPredictedEvents`). The bench synthesises events, so neither can be measured with this method, and neither was added.

**Six pairs, fresh process per run, all with native rAF at 60 Hz** (agent-reported, D1). Three pairs were run first. Three more followed to check repeatability, and all six are listed:

| Pair        | Order          | Production p50 / p95 / max ms | Konva p50 / p95 / max ms | Production no worse on p50 and p95? |
| ----------- | -------------- | ----------------------------- | ------------------------ | ----------------------------------- |
| 1           | Production 1st | 8.7 / 16.2 / 26.8             | 8.7 / 16.4 / 41.8        | Yes                                 |
| 2           | Konva 1st      | 8.6 / 16.4 / 28.2             | 8.8 / 16.6 / 32.2        | Yes                                 |
| 3           | Production 1st | 8.6 / 16.3 / 28.5             | 8.7 / 16.4 / 28.8        | Yes                                 |
| 4           | Konva 1st      | **9.2 / 19.2 / 166.8**        | 8.7 / 16.4 / 26.3        | **No**                              |
| 5           | Production 1st | 8.5 / 16.2 / 34.1             | 8.6 / 16.4 / 30.5        | Yes                                 |
| 6           | Konva 1st      | 8.7 / 16.3 / 25.9             | 8.8 / 16.4 / 28.2        | Yes                                 |
| Median of 6 | —              | 8.65 / 16.3                   | 8.7 / 16.4               | —                                   |

**The paired criterion is met in 5 of 6 pairs (including all of pairs 1–3). Pair 4 is a miss and is not discarded.** In that run production consumed 2,225 events against about 2,490 in the others, averaged 57 fps, and had one 166.8 ms event→frame stall. Its own `renderFrame` times were normal (ink 0.1 / 0.4 ms, scene redraw 5.1 ms p50 and 20.4 ms max), so the stall happened outside the renderer's frame: GC, host scheduling or the commit path. This run cannot tell which. It has not been reproduced. Production events were 2,490–2,492 and scene redraws 6 per run in the other five runs.

The bench also records a **diagnostic** figure that excludes events consumed by a commit frame. It is not the criterion. It equalled the primary figure within 0.1 ms in pairs 1–3, 5 and 6, and was 9.2 / 18.8 in pair 4.

Superseded pairs measured before the commit-path fixes, for the record: production 8.9 / 17.1 against Konva 9.1 / 16.5, and 8.7 / 17.3 against 8.9 / 16.6 (p95 missed in both). The first A2-T2 measurement (WebGL overlay ink) was 9.7 / 16.7 against Konva 8.9 / 16.4. The Pixi spike with whole-stage redraw measured 17.6 / 31.6 in that session. With 60 Hz pacing, about 8.3 ms of every figure is frame quantisation (half a frame).

### 6.3 Pan and zoom, 5,000 strokes (fresh process per run)

| Configuration                                                     | Backing     | native Hz (runs) | avg fps (runs)          | frame p99 ms (runs) | frames > 33 ms (runs)      | render CPU avg / p95 ms | setup ms | JS heap after run |
| ----------------------------------------------------------------- | ----------- | ---------------- | ----------------------- | ------------------- | -------------------------- | ----------------------- | -------- | ----------------- |
| **Production**, 1920 × 1080, DPR 1                                | 1920 × 1080 | 303, 303, 60     | 299.9, 299.4, 60.0      | 3.5, 3.5, 17.2      | 0, 0, 0                    | **0.34 / 0.8**          | 829      | 96.0 MB           |
| **Production**, 3840 × 2160 (emulated), DPR 1, **uncapped**       | 3840 × 2160 | 294, 294, 60     | 224.5, 209.4, 60.0      | 16.7, 16.6, 17.2    | 16 of 2,303, 7 of 2,095, 0 | 0.49 / 0.9              | 1,102    | 113.5 MB          |
| **Production**, 3840 × 2160 (emulated), DPR 1, **capped** (0.625) | 2400 × 1350 | 303, 303, 60     | 247.1, 270.3, 60.0      | 9.9, 13.3, 17.1     | 3 of 2,517, 6 of 2,703, 0  | 0.51 / 0.9              | 915      | 93.8 MB           |
| Pixi spike (render group), 1280 × 534                             | DPR 1.25    | 303, 60, 60      | 298.7, 60.0, 60.0       | 3.6, 17.1, 17.2     | 0, 0, 0                    | 0.20 / 0.4              | 526      | 76.2 MB           |
| Konva spike, 1280 × 534                                           | DPR 1.25    | n/a              | 17.1, 15.3, 15.8 → 15.8 | 76.6, 100.1, 83.4   | all frames                 | 29.1 / 37.6             | 144      | 18.4 MB           |

The production renderer holds the native rate at 1920 × 1080, with **0 frames over 33 ms** and **under 1 ms** of main-thread render time at p95. That keeps the A2-T1 margin over Konva (about 85× less render CPU).

**A regression was found and fixed during this measurement.** The first production version hid off-screen elements every frame (`visible = false/true` through the spatial index). In PixiJS v8, any `visible` change, add or remove rebuilds the render group's instruction set. Profiling in the page measured about 4 µs per element: 20 ms for a 5,000-element group against 0.05 ms to draw all 5,000 without a rebuild. With per-frame culling, production averaged 6.9 ms of render CPU (p95 13.9 ms) and 143 fps where the spike ran at 0.19 ms and 299 fps. The fix (engine-architecture §12):

- No per-element culling. All committed elements of the page are drawn, and the 5 MiB document limit bounds how many there can be.
- Elements sit in **render-group chunks of 256** in paint order, so a commit rebuilds one chunk (measured at 1.6 ms) instead of the page (20 ms).
- An updated element is replaced in place. This also fixes an ordering bug in which an updated element jumped to the top of the paint order.

**10,000 strokes through `EngineCore`** are not possible. The benchmark's 10,000-stroke document serialises to 10.1 MB, and `EngineCore` correctly rejects it (`LIMITS.maxDocumentBytes` = 5 MiB). Per the A2-T2 review the 5 MiB limit stays for v1, and 10,000 strokes are measured renderer-only in §6.8.

### 6.4 Text at 400 % (criterion 3)

Captured in the same session at zoom 4 with the §3.5 text scene (Arial, 16 and 32 px), using the production renderer, the Konva spike and the Pixi spike. Screenshots were inspected and are not committed. **Production: crisp, indistinguishable from Konva.** The text is re-rasterised at resolution 4 (zoom 4 × backing 1, power-of-two bucket). **The Pixi spike's default `Text` is visibly soft**, as in §3.5. Criterion 3 is met on D1 (visual inspection, agent-reported).

The demo scene (`?bench=a2t2&scenario=demo`: every element type, a grid background, and a selected rotated star) was also inspected. It showed one defect, which is fixed: a **translucent highlighter showed a darker blob at its end cap**, because PixiJS applies alpha per triangle and the outline overlaps itself there. Elements with opacity below 1 are now rendered once into a zoom-aware cached texture and drawn with the element's alpha (engine-architecture §12). The defect is gone after the fix and the highlighter stays crisp at 400 %.

### 6.5 Memory (JS heap, fresh process per run)

`performance.memory.usedJSHeapSize` after each run, in MB. The median is shown first, then the three runs. This measures the JS heap only. GPU memory is not visible to the page, and Chrome reports the value coarsened.

| Run                                         | Heap after run (median; runs) |
| ------------------------------------------- | ----------------------------- |
| Production, pan/zoom, 1920 × 1080           | 96.0 (95.2, 96.0, 97.5)       |
| Production, pan/zoom, 3840 × 2160 uncapped  | 113.5 (114.3, 113.5, 97.6)    |
| Production, pan/zoom, 3840 × 2160 capped    | 93.8 (91.9, 93.8, 97.9)       |
| Production, ink (5,000 strokes + 6 commits) | 118.5 (110.0, 119.4, 118.5)   |
| Pixi spike, pan/zoom                        | 76.2 (73.6, 126.5, 76.2)      |
| Pixi spike, ink                             | 137.2 (137.2, 127.4, 142.3)   |
| Konva spike, pan/zoom                       | 18.4 (20.3, 18.4, 17.6)       |
| Konva spike, ink                            | 26.5 (29.9, 22.8, 26.5)       |

Pixi keeps tessellated stroke geometry in JS (about 60 MB more than Konva for 5,000 strokes), where Konva redraws paths from points. Production adds the engine (validated document, spatial index, history), about 20 MB over the Pixi spike. This supersedes §3.6.

### 6.6 Backing-resolution cap (criterion 5)

`DEFAULT_MAX_BACKING_PIXELS` = **2560 × 1440 (3,686,400 px)**. The resolution is reduced in 1/8 steps, never above DPR and never below 0.5. A 4K panel at 100 % scaling therefore renders at 0.625 (2400 × 1350 backing), and a 4K panel at 200 % scaling (CSS 1920 × 1080, DPR 2) at 1.25.

Why this value:

1. **Fill rate.** On D1's integrated GPU, the uncapped 4K canvas could not hold the native rate: 224.5 and 209.4 fps in the two runs at the native rate (mean 217), with 16 and 7 frames over 33 ms and p99 at 16.7 ms. The capped canvas ran 19 % faster (247.1 and 270.3 fps, mean 259) with fewer long frames (3 and 6). Render CPU is the same (about 0.5 ms), so the cost is GPU fill. IFP panels usually pair 4K glass with weaker GPUs than D1's Radeon 680M, so they will gain at least as much.
2. **Memory.** Two full-screen canvases (scene and overlay) at 4K need 2 × 8.3 MP × 4 bytes, about 66 MB of colour buffers before MSAA. At the cap (2400 × 1350 = 3.2 MP) they need about 26 MB.
3. **Legibility.** The cap only bites on 4K panels at low OS scaling. At 100 % scaling, canvas content renders at 2400 × 1350 and is upscaled 1.6× to the panel. That is softer than native 4K but has more pixels than a 1080p panel, which is acceptable at classroom viewing distance. At 200 % scaling, the usual setting for 4K panels, the resolution is 1.25 per CSS px (2400 × 1350 as well). Text and translucent elements are rasterised at zoom × backing resolution, so they follow the cap.

The value is a starting point. It is configurable per view (`maxBackingPixels`) and should be tuned on real panels in A1-T9. It has not been validated on a real 4K panel.

### 6.7 Status against the A2-T2 measurement criteria

| Criterion                                                              | Status on D1 (agent-reported)                                                       |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 1. Render-group camera container                                       | Met (§6.3), with chunked render groups and no per-element culling                   |
| 2. Ink latency no worse than Konva, paired (software proxy)            | Met in 5 of 6 pairs (pairs 1–3 all met); pair 4 missed with a 166.8 ms stall (§6.2) |
| 3. Text crisp at 400 %                                                 | Met (visual, §6.4)                                                                  |
| 5. Resize, DPR, 4K cap documented                                      | Implemented and unit-tested; cap rationale in §6.6 (emulated 4K only)               |
| 6. Re-measure at 1920 × 1080 and 3840 × 2160, memory per fresh process | Done for 5,000 strokes; 10,000 strokes renderer-only (no `EngineCore`, §6.8)        |
| Real pen, real panels, D2, A1-T9                                       | **Open**                                                                            |

### 6.8 10,000 strokes, renderer only (no `EngineCore`; A2-T2 review item 3)

> **Renderer-only, not a product path.** `?bench=a2t2&scenario=strokes10k&direct=1` builds the 10,000-stroke document (10,093,978 bytes serialised, over the 5 MiB v1 limit) and passes it straight to `PixiRenderer.setDocument`, with no `EngineCore`, no document validation, no history and no commands. Queries go to a bare `SpatialIndex`. The renderer, chunking and the pan/zoom script are the production ones. The bench labels every result `mode: 'renderer-only (no EngineCore, no document validation)'`.

Fresh process per run, three runs per row, agent-reported on D1. Native rAF was 60 Hz in all nine runs.

| Configuration (10,000 strokes, renderer only) | Backing     | avg fps (runs) | frame p50 / p95 / p99 / max ms (median) | frames > 33 ms | render CPU avg / p95 ms (runs) | setup ms (runs)     | JS heap after (runs) |
| --------------------------------------------- | ----------- | -------------- | --------------------------------------- | -------------- | ------------------------------ | ------------------- | -------------------- |
| 1920 × 1080, DPR 1                            | 1920 × 1080 | 60, 60, 60     | 16.7 / 17.1 / 17.3 / 17.8               | 0, 0, 0        | 0.59/0.9, 0.55/0.8, 0.53/0.8   | 1,442, 1,458, 1,395 | 185.4, 168.9, 185.0  |
| 3840 × 2160 (emulated), DPR 1, capped (0.625) | 2400 × 1350 | 60, 60, 60     | 16.7 / 17.1 / 17.4 / 17.9               | 0, 0, 0        | 0.52/0.7, 0.57/0.8, 0.55/0.8   | 1,417, 1,482, 1,462 | 187.5, 187.6, 187.1  |
| 3840 × 2160 (emulated), DPR 1, uncapped       | 3840 × 2160 | 60, 60, 60     | 16.7 / 17.1 / 17.3 / 17.7               | 0, 0, 0        | 0.66/1.0, 0.57/0.8, 0.61/0.7   | 1,523, 1,586, 1,451 | 186.9, 187.2, 187.0  |

The renderer holds 60 Hz with 10,000 strokes at both sizes, with no frame over 33 ms and about 0.6 ms of render CPU per frame. These runs are capped by the 60 Hz panel, so unlike §6.3 they do not show fill-rate headroom above 60 fps. Setup (about 1.4–1.6 s) is building all elements once. The JS heap is about 185 MB without the engine. None of this changes the v1 5 MiB limit.

### 6.9 Stall instrumentation (A2-T2 re-review follow-up, 2026-12-06)

> **Agent-reported, D1, diagnostic only.** `&diag=1` on the ink bench records long tasks (`longtask`), long animation frames (`long-animation-frame`, with script attribution and render timing), every stroke commit split into engine work and the renderer's `applyChanges`, drops in `usedJSHeapSize` between frames (a coarse GC signal), gaps in the 4 ms input timer, and every event→frame latency over 50 ms with the records that overlap it. `&inklayer=0` (bench only) removes the 2D ink layer so live ink uses the WebGL overlay, for an A/B. None of this is on in the §6.2 criterion runs.

Nine fresh-process runs. One was discarded because rAF ran at 1 Hz (throttled window). Runs 2–4 also took a screenshot right after navigation; the others did not.

| Run | Ink layer | p50 / p95 / max ms | First commit ms (engine + `applyChanges`) | Later commits ms | Stalls > 50 ms                                    |
| --- | --------- | ------------------ | ----------------------------------------- | ---------------- | ------------------------------------------------- |
| 2   | 2D        | 8.6 / 16.2 / 37.3  | 7.4 (6.7 + 0.7)                           | 3.1–5.9          | none                                              |
| 3   | 2D        | 8.5 / 16.2 / 31.9  | 8.2 (7.5 + 0.7)                           | 3.7–5.2          | none                                              |
| 4   | 2D        | 8.8 / 16.7 / 313.6 | 6.7 (6.0 + 0.7)                           | 3.8–6.0          | **one, 313.6 ms**, 1.0 s into inking              |
| 5   | 2D        | 8.2 / 16.1 / 31.7  | 6.7 (6.0 + 0.7)                           | 2.9–4.4          | none                                              |
| 6   | 2D        | 8.3 / 16.0 / 30.2  | 6.6 (5.9 + 0.7)                           | 3.6–4.3          | none during ink; **one 323 ms frame just before** |
| 7   | WebGL     | 9.4 / 16.4 / 35.7  | 7.9                                       | 3.6–5.2          | none                                              |
| 8   | 2D        | 8.3 / 16.3 / 39.3  | 5.9                                       | 3.1–6.2          | none                                              |
| 9   | WebGL     | 9.3 / 16.4 / 28.9  | 4.8                                       | 3.3–4.7          | none                                              |

**What the stall is.** Both stalls have the same signature: one long animation frame (316.7 ms and 323 ms) with **0 ms blocking time and no script attribution**, where rendering started about 320 ms after the frame began. There was no long task, no stroke commit and no heap drop in the window, and the 4 ms input timer kept firing on time, so the page's main thread was idle. The delay is in Chrome's frame production outside the page's JavaScript (compositor, GPU process or display scheduling). This run cannot tell which one.

**What it is not.** It is not GC: minor collections free about 24 MB every 2.3 s during inking in every run (about 10 MB/s allocated during inking; the allocation source was not profiled) and never coincide with a stall. It is not the commit path: commits never overlap a stall.

**Not established.** The cause inside the browser. It happened in 2 of 8 valid runs, one of them before inking started. The ink-layer A/B (2 WebGL runs, no stall) is too small to rule the 2D desynchronized layer in or out. Runs 2–4 took a screenshot through the browser extension right after navigation, which may itself delay frames; the stall in run 4 is in one of those runs, but run 6's frame is not. A Chrome performance trace with the GPU and compositor tracks on a stalling run is the next step. It needs DevTools tracing, which this bench cannot drive. Real-panel and real-pen testing (ADR-004 condition 3) stays open.

**Cold first commit.** With this instrumentation the first stroke commit takes 4.8–8.2 ms (about 6–7.5 ms engine work, 0.7 ms `applyChanges`), against 2.9–6.2 ms for later commits. The cost is in the engine (validation and patching code running for the first time), not the renderer. The earlier figure of about 24 ms came from a single in-page profile and is not reproduced here. The one-time setup frame before inking (about 600 ms: module evaluation, then building 5,000 elements in the first rAF) is load cost, not a commit.

The 2D ink layer is about 1 ms better at p50 than the WebGL overlay in this sample (8.2–8.8 against 9.3–9.4 ms), consistent with §6.2.

### 6.10 Chrome traces of the ink bench (Architect follow-up to §6.9, 2026-12-06)

> **Agent-reported, D1, diagnostic only.** `spike/scripts/trace-ink.mjs` drives the ink bench (`&diag=1`) with Playwright. Each run launches its own headed Chrome (installed Chrome, one browser per run, no extension and no screenshots) and records a browser-wide CDP trace of every process. Categories: `devtools.timeline`, `disabled-by-default-devtools.timeline`, `disabled-by-default-devtools.timeline.frame`, `gpu`, `viz`, `cc`, `toplevel`, `blink.user_timing` and `v8`. A `performance.mark('a2t2:diag-start')` maps the page's stall times onto trace time. For each event→frame stall over 50 ms and each long animation frame of 100 ms or more, the script reports per-thread busy time (the union of top-level tasks), the events that overlap the window, and every event of 20 ms or more. Traces are 50–60 MB per run and are not committed (`spike/traces/`, gitignored).
>
> **Confounds.** Playwright starts each Chrome with an empty profile, so the GPU shader disk cache is cold on every run, and tracing adds overhead. Cold-start costs are therefore likely larger here than for a user with a warm cache. The trace is in the same process as the measurement, so latency figures in this section are not criterion figures (§6.2).

Nine traced runs, all at native 60 Hz: five default (2D desynchronized ink layer) and four with `&inklayer=0` (live ink on the WebGL overlay).

| Runs                  | p50 / p95 ms (range) | `DCompSurfaceImageBacking::Create` on the GPU main thread                                   | First-commit shader link (`GetProgramiv`) stall > 50 ms | Stall in the first 10 ms of inking |
| --------------------- | -------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ---------------------------------- |
| 2D ink layer (5)      | 8.5–9.6 / 16.1–19.9  | **3 of 5**: 57, 93 and 163 ms, causing stalls of 54, 107 and 195 ms, 0.09–0.3 s into inking | 2 of 5 (77 and 86 ms stalls; 29 ms link)                | 1 of 5                             |
| WebGL overlay ink (4) | 9.8–10.5 / 16.6–17.1 | **0 of 4**                                                                                  | **4 of 4** (78–92 ms stalls; 20–43 ms link)             | 4 of 4 (56–87 ms)                  |

**What the traces show.**

1. **The idle-main-thread stall is the GPU process's main thread creating a DirectComposition surface.** `DCompSurfaceImageBacking::Create` blocks `CrGpuMain` for 57–163 ms. Every other frame waits behind it, while the renderer main thread is idle. That is the §6.9 signature: a long animation frame with no blocking script and a late render start. It appears only with the 2D desynchronized ink layer, which Chrome on Windows presents through a DirectComposition surface, and never in the four WebGL-overlay runs. It happens once, early in inking. The §6.2 pair-4 stall (166.8 ms) and the §6.9 run-4 stall (313.6 ms) were not traced, so it is likely, but not proven, that they are the same event.
2. **Our code: the first stroke commit links a shader synchronously.** In the first scene redraw after a commit, PixiJS calls `GLES2Implementation::GetProgramiv` (20–43 ms), which waits for the GPU to link a program. The frame runs 60–90 ms. This is most of the "cold first commit" cost (§6.9 measured the command at about 7 ms). It occurred in all four WebGL-overlay runs, where the link at the commit took 36–43 ms; why it is more frequent there was not investigated.
3. **Start of inking:** 25–40 ms of WebGL command-buffer flushes on `CrGpuMain` (cold GPU after loading 5,000 strokes) delay the first frames by 55–87 ms.
4. **Not seen:** GC and the commit command itself never cause a stall over 50 ms in the traces.

**Possible mitigations (not implemented; for the Architect).** (a) Warm up the ink canvas at mount, for example by drawing and clearing one transparent pixel during setup, so the DirectComposition surface is created during load rather than at the first stroke. (b) Pre-compile the scene's shaders at mount (draw one hidden committed-style element and one opacity-cached element once), so the first commit does not link a program. Both are renderer-internal and need a measurement before and after. The WebGL-overlay fallback avoids (1) but is about 1 ms worse at p50 (§6.9) and pays more in (2).

### 6.11 Load-time warm-up for the ink surface and WebGL pipelines (A2-T2 fix, 2026-12-06)

> **Agent-reported, D1, Windows 11, installed Chrome.** The Architect approved two renderer-internal mitigations for the stalls found in the traces (§6.9 and §6.10 are in PR #5): (a) warm up the desynchronized ink canvas during load, and (b) pre-compile the scene's pipelines during load. Traces use `spike:trace` from PR #5 under the same conditions as §6.10. Each run uses a fresh headed Chrome with an **empty profile, so the GPU shader cache is cold, which is a confound**, and no extension. The "before" build is PR #5 (= #4 + diagnostics). The "after" build is this fix merged locally with #5. Both carry the same bench change (`&inkdelay`, below), so only the renderer differs.

**What the fix does.**

- **Pipelines (b).** The first committed pen stroke is a Graphics with 400 or more geometry attributes, so PixiJS draws it unbatched with its `graphics` program. Until then the scene had only used the `batch` program, so the first commit linked a program and `getProgramParameter` waited for the GPU (14–20 ms on D1). `warmUpPipelines` draws one batched and one non-batched Graphics into a 4 × 4 offscreen texture in both WebGL contexts during `mount`.
- **Ink surface (a).** The trace showed that `DCompSurfaceImageBacking::Create` (1924 × 1093) is the **window's root surface**, not the ink canvas. Chrome on Windows switches the window to DirectComposition compositing once the desynchronized canvas updates on consecutive frames. One static warm-up pixel was presented but did not trigger the switch; that first version was measured and superseded. The ink layer now updates one top-left pixel (alpha 1/255 and 2/255, alternating) for 8 consecutive frames after each resize, and real ink ends the warm-up. A bench-only experiment had shown 10 consecutive frames move the switch to load time, where it takes 0.4–0.8 ms instead of 7–163 ms. **DirectComposition is Windows-specific.** Chrome on Android, as on IFP panels, composites differently, so the ink-layer behaviour there needs its own D2 check.

**Bench condition `&inkdelay=ms` (new, default 0).** The ink bench starts drawing about two frames after the board first paints, which is sooner than a person can put a pen down. At 0 ms the ink warm-up gets only 3 frames before the first stroke ends it, so the root-surface switch still happens during inking. Both conditions are reported. The §6.2 criterion runs keep the default 0.

Traced runs, 8 per build, interleaved in batches of 4, all at native 60 Hz:

| Condition (8 runs each)      | Build  | Root DComp surface created during inking                 | Program link after inking starts (first commit) | p50 / p95 ms (ranges) | Worst latency ms                |
| ---------------------------- | ------ | -------------------------------------------------------- | ----------------------------------------------- | --------------------- | ------------------------------- |
| `inkdelay=500`               | before | **8 of 8**, 35–37 ms in, 7.7–47.4 ms                     | **8 of 8**, 14.5–19.7 ms                        | 8.3–8.7 / 15.7–16.2   | 36.7–44.8                       |
| `inkdelay=500`               | after  | **0 of 8**: at load, 0.4–0.8 ms                          | **0 of 8**                                      | 8.3–9.0 / 15.6–17.0   | 18.5–31.5; one 69.4 (see below) |
| `inkdelay=0` (bench default) | before | 8 of 8, 52–93 ms in, 2.9–61.8 ms                         | 8 of 8, 14.2–17.7 ms                            | 8.3–8.8 / 15.9–16.5   | 38.8–55.8                       |
| `inkdelay=0` (bench default) | after  | **8 of 8**, 53–91 ms in, 6.9–72.7 ms (warm-up cut short) | **0 of 8**                                      | 8.4–8.8 / 15.8–16.6   | 35.8–91.6                       |

The 69.4 ms stall in one `inkdelay=500` after run is a 45 ms WebGL command-buffer flush on the GPU main thread at the third stroke commit. It is neither of the two targeted events, and it is not addressed here.

**Cost moved to load (board open).** The bench's `setupMs` covers engine, renderer and controller start up to the first frame:

| Condition      | before: median (range) ms | after: median (range) ms | Added, median |
| -------------- | ------------------------- | ------------------------ | ------------- |
| `inkdelay=500` | 550 (514–637)             | 604 (554–716)            | **+54 ms**    |
| `inkdelay=0`   | 566 (525–628)             | 606 (550–700)            | **+40 ms**    |

`warmUpPipelines` itself takes 85–121 ms of main-thread time under Playwright (median 96 ms over 16 runs). Part of that is linking that previously happened in the first frame anyway, so board open grows less than the warm-up takes. In the extension-driven Chrome used for §6.2, it took 182.7 ms on the first run of the new build and 30–32 ms afterwards, consistent with the GPU program cache. The ink warm-up adds 8 frames of a one-pixel update after load and does not delay the first paint. The added board-open cost is under the 100 ms budget on D1 by median, but individual runs vary by ±80 ms.

**Paired ink latency after the fix (criterion method, §6.2; extension-driven Chrome, fresh process per run, `hz=60`, `inkdelay=0`):**

| Pair        | Order          | Production p50 / p95 / max | Konva p50 / p95 / max | No worse on p50 and p95? |
| ----------- | -------------- | -------------------------- | --------------------- | ------------------------ |
| 1           | Production 1st | 8.4 / **16.7** / 129.7     | 8.8 / 16.3 / 19.6     | **No** (p95)             |
| 2           | Konva 1st      | 8.6 / 16.2 / 30.7          | 8.8 / 16.3 / 31.4     | Yes                      |
| 3           | Production 1st | 8.4 / 16.1 / 27.8          | 8.9 / 16.3 / 40.7     | Yes                      |
| Median of 3 | —              | 8.4 / 16.2                 | 8.8 / 16.3            | —                        |

Met in 2 of 3 pairs and on the median. Pair 1 missed on p95 with a 129.7 ms stall. It was the first run of the new build in that Chrome profile, the same run where the pipeline warm-up took 182.7 ms. It was not traced, so the stall's cause is not established. In the bench default condition the root-surface switch still happens during inking (table above), so pair 1's stall may be that event; this is not proven.

**Status against the Architect's acceptance:**

1. Program links at the first commit: **gone** (0 of 16 after runs, against 16 of 16 before). Root DComp surface creation during inking: **gone when there is idle time before the first stroke** (0 of 8 at 500 ms), and **still present when inking starts about two frames after the first paint** (8 of 8 at 0 ms). Board open grows by a median of 40–54 ms.
2. Paired latency: met in 2 of 3 pairs and on the median; pair 1 missed (above).
3. The 2D desynchronized layer stays the default, and the WebGL overlay stays the fallback.

**Architect decision (2026-12-06, PR #12 review).** The 500 ms idle condition is accepted as the realistic case: the document fetch, the shell and human reaction time all come before a first stroke. The `inkdelay=0` result is recorded as a **known residual**, not a failure. The first stroke's rendering is not to be delayed to hide the switch. Ink latency is accepted on the median (8.4 / 16.2 against Konva's 8.8 / 16.3). Follow-ups, in a later small PR: start the warm-up at `<CanvasView>` mount so it overlaps the document fetch, and add a dev-only long-animation-frame logger behind a debug flag, to catch the untraced 129.7 ms stall and the 69 ms WebGL flush during A1-T4 manual testing.

### 6.12 Warm-up while the board loads (PR #12 follow-up, 2026-12-06)

> **Agent-reported, D1 (Windows 11, Chrome, fresh headed Chrome per run with a cold profile), `spike:trace` as in §6.10.** `<CanvasView engine={null}>` now mounts the renderer as soon as the view mounts, so `warmUpPipelines` and the 8 ink warm-up frames (§6.11) run during the document fetch. The renderer is handed to the controller when the engine arrives. The bench mirrors this with `&prewarm=ms`, which mounts the renderer and runs frames for `ms` (standing in for the fetch) before `CanvasController.start({ rendererMounted })`. Inking starts about two frames after the document appears (`inkdelay=0`), the §6.11 known-residual condition. Interleaved pairs, same build, only `&prewarm` differing.

| Condition                                                                  | Runs | Root DComp surface creation | Time and duration                              | Program links during inking | Latency p95 (ms)  |
| -------------------------------------------------------------------------- | ---- | --------------------------- | ---------------------------------------------- | --------------------------- | ----------------- |
| `prewarm=300`, renderer mounted within the 300 ms                          | 8    | **before inking in 8 of 8** | 221–464 ms before the first stroke, 0.7–1.6 ms | 0 of 8                      | 15.7–16.9         |
| `prewarm=300`, mount slower than 300 ms (first, coldest run: mount 445 ms) | 1    | during inking               | 376 ms after the start, **477 ms**             | 0                           | 111.8 (max 540.7) |
| `prewarm=0` (as before)                                                    | 8    | during inking in 8 of 8     | 50–84 ms after the start, 8.6–21.9 ms          | 0 of 8                      | 15.8–16.6         |

- **The §6.11 residual is gone when the fetch outlasts the mount.** With the renderer mounted before the document arrived, the compositor switch happened during loading in 8 of 8 runs and never during inking.
- **Mount time:** 156–445 ms in these runs (cold profile each time; `warmUpPipelines` 93–247 ms). When the fetch is shorter than the mount, the warm-up has not run when the board appears and the residual remains. The one such run was the slowest seen (a cold first launch).
- **Time from the document arriving to the board being ready:** median about 470 ms with the pre-warm against 614 ms without (bench `setupMs` minus the 300 ms; the loop can overrun by up to one frame, so this is an upper bound). This is about 140 ms less, because mount and pipeline warm-up have moved into the fetch.
- **Not shown here:** a real fetch (A1-T4), real pen input, and D2. DComp is Windows-only, so Android panels need their own check (§6.11).
