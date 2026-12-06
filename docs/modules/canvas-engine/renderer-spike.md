# A2-T1 Renderer Spike: PixiJS v8 vs Konva

Status: **D1 complete (both renderers, three runs each). D2 not yet measured, so ADR-004 stays Provisional** (A2-T1 scope note). · Owner: Agent 2 · Last updated: 2026-12-06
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

**Not reliably measured.** `performance.memory.usedJSHeapSize` grew across iframe runs, from 141 MB after the first run to over 1 GB later, because the driver page and earlier frames share one renderer-process heap. These numbers are invalid as per-renderer memory, so none are recorded. GPU memory is not visible to the page. Re-measure with one fresh tab per run.

## 4. Observations

1. **Stroke-heavy pan and zoom (the riskiest requirement):** Pixi with a render group holds the 60 Hz cap at 5k and 10k strokes, with under 0.5 ms of main-thread render time. Konva reaches 14.4 fps (5k) and 7.0 fps (10k) with 32 to 64 ms CPU per frame, and every frame exceeds 33 ms. That is **≥ 4.1× (5k) and ≥ 8.5× (10k) in fps**, and both are lower bounds because Pixi is vsync-capped. The 10k plain-container row (35 fps) shows that the **render group is required**, not optional.
2. **Textures:** parity. Both reach the cap, so 20 PDF-page-sized textures do not differentiate the renderers on D1.
3. **Ink latency:** worse for Pixi in the spike's configuration: p50 25.6 ms versus 9.2 ms. This follows from redrawing the whole stage per ink frame. It is a **risk to close in A2-T2**, not evidence that Pixi cannot ink fast.
4. **Text at high zoom:** Pixi's default `Text` is soft at 400 %. A mitigation is needed (see §3.5).
5. **Bundle:** Pixi costs about 118 kB more gzip, in a lazy-loaded chunk.

## 5. Recommendation (against the ADR-004 decision rule)

**Recommendation: confirm PixiJS v8 for ADR-004 once D2 confirms the trend, with two binding conditions for A2-T2. Until D2 is measured, ADR-004 stays Provisional.** On D1, the rule's main test, PixiJS beating Konva by ≥ 1.5× fps under load, is met by a wide margin. With the camera container as a render group, PixiJS holds about 60 fps (vsync-capped) at 5,000 and 10,000 strokes, where Konva manages 14.4 and 7.0 fps. Pixi spends under 0.5 ms of main-thread time per frame where Konva spends 32 to 64 ms, which matters most on the weak classroom hardware ADR-004 is worried about. Textures are at parity. The rule also asks about blocking issues in text quality and input latency. Neither is blocking on this evidence, but both need fixes. (1) **Live ink must be drawn on its own layer or canvas, so the static scene is not re-rendered per ink frame.** The spike's whole-stage redraw gave a software-proxy p50 of 25.6 ms against Konva's 9.2 ms. A2-T2 acceptance should include an ink-latency measurement no worse than the Konva spike figure. (2) **Text must be re-rasterised for zoom** (resolution tied to zoom × DPR) or use MSDF or the DOM overlay, because default Pixi text is soft at 400 %. If D2 (an IFP-class panel) shows a different picture, for example a GPU or driver where WebGL underperforms Canvas 2D, Konva remains the documented fallback, and the engine's renderer-independent core makes that switch cheap.

**Gate status:** A2-T1 acceptance criterion 1 (complete results for both renderers on at least one device) is met for fps, latency, text and bundle size. Memory is not reliably measured (§3.6). The scope note's D2 requirement is **open**: no IFP-class or low-end device is available to Agent 2. The Architect decides whether to record ADR-004 as Accepted now or wait for D2.
