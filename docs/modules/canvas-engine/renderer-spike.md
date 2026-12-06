# A2-T1 Renderer Spike: PixiJS v8 vs Konva

Status: **In progress. The ADR-004 gate stays OPEN.** · Owner: Agent 2 · Last updated: 2026-11-22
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

| ID  | Device                                                   | CPU                        | GPU used by Chrome                                                                                                  | Display                                                                   | Browser                |
| --- | -------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------- |
| D1  | ASUS ROG Strix G513RM laptop, AC power                   | AMD Ryzen 7 6800H (8C/16T) | AMD Radeon 680M **integrated** (ANGLE D3D11). The laptop also has an RTX 3060 Laptop GPU, which Chrome did not use. | 1920×1080 at 300 Hz panel; rAF measured at 99 Hz during the run; DPR 1.25 | Chrome 157, Windows 11 |
| D2  | Lowest-spec target (classroom panel or Chromebook class) | —                          | —                                                                                                                   | —                                                                         | not yet measured       |

D1 is **above** the "mid-range laptop" reference class in CPU. Its integrated GPU is a reasonable mid-range proxy, but the results are not representative of low-end classroom panels.

### 3.3 Pan and zoom (higher fps is better; target ≥ 55 fps with 5,000 strokes)

| Scenario    | Renderer                   | Device | avg fps | frame p50 / p95 / p99 ms | frames > 33 ms | render CPU avg / p95 ms | Status                                                                     |
| ----------- | -------------------------- | ------ | ------- | ------------------------ | -------------- | ----------------------- | -------------------------------------------------------------------------- |
| 5k strokes  | Pixi, plain container      | D1     | 34.44   | 30.0 / 46.6 / 80.0       | 73 of 345      | 15.23 / 25.4            | **preliminary**: single run, browser shared with another automated session |
| 5k strokes  | Pixi, render group         | D1     | —       | —                        | —              | —                       | not yet measured                                                           |
| 5k strokes  | Konva                      | D1     | —       | —                        | —              | —                       | not yet measured                                                           |
| 10k strokes | Pixi, plain / render group | D1     | —       | —                        | —              | —                       | not yet measured                                                           |
| 10k strokes | Konva                      | D1     | —       | —                        | —              | —                       | not yet measured                                                           |
| 20 textures | Pixi / Konva               | D1     | —       | —                        | —              | —                       | not yet measured                                                           |
| all         | both                       | D2     | —       | —                        | —              | —                       | not yet measured                                                           |

Setup time for the preliminary Pixi run (creating 5,000 `Graphics` objects plus the first render) was 1,427 ms. Generating the data took a further 189 ms and is excluded from that figure.

### 3.4 Live inking (software proxy latency, 5k-stroke board)

| Renderer                 | Device | event→frame p50 / p95 / max ms | fps while inking | Status           |
| ------------------------ | ------ | ------------------------------ | ---------------- | ---------------- |
| Pixi                     | D1     | —                              | —                | not yet measured |
| Konva                    | D1     | —                              | —                | not yet measured |
| Real pen (camera method) | any    | —                              | —                | not yet measured |

### 3.5 Text quality at 25 %, 100 % and 400 %

| Renderer | 25 % | 100 % | 400 % | Status           |
| -------- | ---- | ----- | ----- | ---------------- |
| Pixi     | —    | —     | —     | not yet measured |
| Konva    | —    | —     | —     | not yet measured |

### 3.6 Memory (JS heap after run)

Not yet measured for any run. The preliminary run's heap value was not captured.

## 4. Observations so far (not a decision)

1. With the naive one-`Graphics`-per-stroke, plain-container setup, PixiJS reached only about 34 fps for 5,000 strokes on the Radeon 680M, with about 15 ms of main-thread CPU per frame. This is **below the 55 fps target** and is one preliminary run. It shows that, for Pixi, the scene-graph strategy matters as much as the library. Render groups, merging finished strokes into batched geometry per spatial tile, and culling through the engine's spatial index are the levers. The spike already includes the render-group variant (`renderGroup` defaults to on, and `&renderGroup=0` gives the plain container).
2. Konva has not been measured, so no comparison can be drawn yet.

## 5. Recommendation (against the ADR-004 decision rule)

**No recommendation yet.** The ADR-004 rule asks whether PixiJS beats Konva by ≥ 1.5× fps under load without blocking issues in text quality or input latency. That needs both renderers measured on at least one real device. So far there is one preliminary Pixi run and no Konva runs, and the preliminary run was taken in a shared browser. **ADR-004 remains Provisional and the gate remains open.**

**Preconditions for completing the benchmark** (product owner, 2026-11-22):

1. An **isolated browser session** is available. No row is recorded from a shared or automated-contention browser.
2. Every D1 row is measured: Pixi plain container, **Pixi render group**, and **equivalent Konva** for 5k strokes, 10k strokes, 20 textures, inking and text at 25/100/400 %.
3. **Low-end device (D2)** results are recorded. The ADR-004 gate cannot close on D1 alone.

Then the one-paragraph recommendation is written here and handed to the Lead Architect.
