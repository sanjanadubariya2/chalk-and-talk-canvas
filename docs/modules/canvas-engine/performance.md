# Canvas engine performance harness

Status: **first results (D1 only); budgets proposed for AR-T4** · Owner: Agent 2 · Last updated: 2026-12-07

> **This is not IFP evidence.** Every figure below was measured by Agent 2 on one development laptop (D1) and is agent-reported. None of it is a classroom-panel, low-end-device or real-pen result. **ADR-004 stays Provisional** until A2-T1 runs on IFP-class hardware (renderer-spike §5, system-architecture §9.4). The harness exists so that the same measurement can be repeated on any machine, and so that AR-T4 can turn it into CI budgets.

## 1. Running it

From `frontend/`, after `pnpm install`. Chrome must be installed; `--browser chromium` uses Playwright's Chromium instead (after `pnpm e2e:install`).

```
pnpm --filter @cat/canvas-engine bench                       # both scenarios, 3 runs each, 10 s of pan and zoom
pnpm --filter @cat/canvas-engine bench -- --scenario elements10k --runs 5
pnpm --filter @cat/canvas-engine bench -- --check            # exit 1 if a median is over bench/budgets.json
pnpm --filter @cat/canvas-engine bench -- --scenario fidelity --label before   # screenshots (§3)
pnpm --filter @cat/canvas-engine bench -- --compare before,after                # pixel difference
pnpm --filter @cat/canvas-engine bench -- --scenario pdf --runs 3                # PDF pages (§2), not in "all"
pnpm --filter @cat/canvas-engine bench -- --scenario fidelity --scene pdf --label before   # PDF scene screenshots
pnpm --filter @cat/canvas-engine bench -- --scenario fidelity --filter all --label filtered  # display filter (§3)
```

The command:

1. builds `bench/` with Vite;
2. serves it on `127.0.0.1`, cross-origin isolated so that `performance.now()` has 5 µs resolution;
3. for every run, launches a **fresh headed browser** (a new browser and renderer process), loads the page, waits for the result and closes the browser;
4. prints a table of medians, with every run's value in brackets;
5. writes the full results, with machine and browser details, to `bench/results/<time>.json` (gitignored);
6. stops its server and browsers before exiting.

Other options:

- `--seconds` sets how long pan and zoom is measured.
- `--w`, `--h` and `--dpr` set the canvas size and pixel ratio. The default is 1920 × 1080 at DPR 1.
- `--headless` runs without a window: a software or offscreen GPU, labelled in the results, and not comparable with headed runs. Budgets marked `headedOnly` are skipped.
- `--no-build` reuses the last build.
- `--query "&types=shape,line"` is a diagnostic that keeps only those element types.

Files:

| File                 | Contents                                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `bench/run.mjs`      | The runner                                                                                                                      |
| `bench/main.ts`      | The measurement page                                                                                                            |
| `bench/fidelity.ts`  | The fidelity scene                                                                                                              |
| `bench/pdf.ts`       | The PDF-page scene, its stand-in plugin and rasteriser                                                                          |
| `bench/budgets.json` | The proposed budgets (§5)                                                                                                       |
| `src/perf/scenes.ts` | Deterministic scenes, statistics and the budget check. Unit-tested in `src/perf/scenes.test.ts`; not exported from the package. |

## 2. What is measured

The page drives the **production** code through the package entry points: `EngineCore` (validation, store, spatial index, history), `PixiRenderer` and `CanvasController`, with the select tool active. The page drives frames itself, one controller frame per `requestAnimationFrame` tick, as in renderer-spike §6.

| Scenario        | Document                                                                                                                                                                                                                                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `elements10k`   | 10,000 elements on one page (`LIMITS.maxElementsPerPage`), in a 100 × 100 grid of 60 × 40 cells covering 6,000 × 4,000: 4,000 outlined shapes (rectangles, ellipses and triangles, half of them filled), 2,000 straight lines, 3,000 short pen strokes (10–23 samples) and 1,000 text labels (sans, 12). 4.1 MB of JSON. |
| `handwriting2k` | A handwritten page: 2,000 pen strokes laid out as lines of "words" on 2,400 × 3,200. Each stroke is a letter-sized random walk of 16–40 pressure samples, pen size 2.5–4, mostly dark ink. 1.4 MB of JSON.                                                                                                               |

Both documents are deterministic (seeded generator and ids). Unit tests check that they validate and fit the v1 limits.

**`pdf`** (run only with `--scenario pdf`): four documents of ten US Letter pages each (40 `zoomDependent` plugin elements, one row per document, 6,480 × 3,288). The plugin uses the same pattern as the curriculum `pdf-page` element (A5-T3):

- `render` is synchronous;
- it draws the best bitmap the rasteriser has, or a loading frame;
- it asks the rasteriser for a bitmap at `zoom × resolution`.

The rasteriser is the stand-in part:

- it runs two jobs at a time, in request order;
- it caches bitmaps by scale within 192 MiB and caps a page at 4096 × 4096 pixels;
- it calls `invalidate()` when a bitmap is ready.

**The pages are drawn with canvas 2D** (a heading, 44 lines of text, rules and a curve, at the page scale), not with pdf.js, because the canvas engine cannot depend on `@cat/curriculum`. The renderer side is the production code: render calls, chunk rebuilds, texture uploads and request order. The rasterisation cost is a stand-in.

From a settled view centred on the pages, the scenario zooms in by 2 across a zoom bucket, 0.6 → 1.2 and then 1.2 → 2.4. It runs until every page has drawn a bitmap rendered for the new zoom and the controller is idle, and records:

- the controller CPU of the bucket-change frame, and the longest one;
- the longest frame and the frames over 33 ms, with the controller CPU of each;
- when the pages on screen, and all pages, were first sharp;
- the page renders, and how many of them ran up to and including the last on-screen page's.

| Measurement        | Method                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Open               | `JSON.parse` of the saved JSON plus `new EngineCore` (schema validation, store, spatial index).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| First frame        | From controller start (renderer mount, building every element) to the first rendered frame.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Pan and zoom       | The camera orbits the content while zoom swings from 0.25 to 2 on a log scale, as in renderer-spike §2. 1 s of warm-up, then `--seconds` measured. Frame time is the rAF delta. Render CPU is the main-thread time of the controller frame (`renderFrame`, including the scene render call). WebGL work is asynchronous, so render CPU is the figure that depends least on the GPU and display.                                                                                                                                                                                                                          |
| Settle             | After a zoom bucket change at the middle of the content, the frames and ms until the controller stops asking for frames, that is, until deferred text and opacity-cache re-rasterisation (#127) has finished. Two steps from a settled view: zoom 0.6 → 1.2 and 1.2 → 2.4. Without deferred work it is 1 frame.                                                                                                                                                                                                                                                                                                          |
| Hit-test, point    | 2,000 `EngineCore.elementAt` picks at seeded points over the content, with a tolerance of 4 world units (the select tool's tolerance at zoom 1). Per call, in µs.                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Hit-test, marquee  | 200 `EngineCore.elementsInBox` queries of 600 × 400 at seeded positions, contain mode. Per call, in µs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Save serialisation | `toJson(engine.doc)`, which is what `PersistenceSession` sends (`serializeDocument` plus `JSON.stringify`). 3 warm-up calls, then 15 measured.                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Commit             | At zoom 1 over the middle of the content; 3 warm-up iterations, then 20 measured. **Append:** a 240-sample pen stroke is inserted on top (it joins the last render-group chunk). **Move:** the element at paint position 128, in the first full 256-element chunk, is shifted by 1 unit, so that whole chunk is rebuilt. _Command_ is the engine command. _Frame_ is the next controller frame: renderer update, chunk rebuild and the scene render call. _Total_ is the hitch that a stroke end or a drag step adds. On the full `elements10k` page, the 23 top-most elements are deleted first (untimed) to make room. |

Percentiles are nearest-rank. Each run reports p50, p95, p99 and max; tables give the median across runs, with the runs in brackets.

## 3. Rendering fidelity check

`bench/fidelity.ts` is a 1280 × 720 scene drawn through the production renderer with a plugin registry. It contains:

- 300 overlapping rectangles, so paint order crosses the 256-element chunk boundary;
- every shape kind, with solid, dashed and dotted outlines, and a shape label;
- straight, smooth, dashed and measured lines with arrow heads;
- rich text with bold, italic and underline;
- an image placeholder;
- a plugin element drawn with `rect`, `ellipse`, `path` and `text` through `RenderContext`;
- a 220-sample pen stroke with a 0.4-opacity highlighter across it and across a filled shape;
- a 0.5-opacity group;
- a selected, rotated star, so the selection frame is drawn.

`--scene pdf` captures the PDF scene instead, at zoom 0.6, 1.2 and 2.4 in that order, so each view follows a bucket change. Each view is taken once every page has a bitmap, the rasteriser is idle and the controller stops asking for frames.

The runner shows five views (zoom 1, zoom 2.5 on the ink, zoom 0.6, zoom 4 on the chunk boundary, and `labels`: shape labels on dark, mid and light fills and on no fill), renders until the controller stops asking for frames, moves the mouse, renders and takes a screenshot of each. `--compare a,b` decodes both sets in a page and reports differing pixels, pixels differing by more than 16/255, and the largest channel difference. The engine has no hover overlay ("Nothing depends on hover", `CanvasController`), so the mouse move only checks that hovering changes nothing.

| Comparison (2026-12-07, D1, Chrome 158)                      | Differing pixels in each view (of 921,600) | Max channel delta |
| ------------------------------------------------------------ | ------------------------------------------ | ----------------- |
| Before against after the batching fix (#114)                 | 0, 0, 0, 0                                 | 0                 |
| After against a repeat of after (determinism of the capture) | 0, 0, 0, 0                                 | 0                 |

**Display filter** (CR-A1-10, #136): `--filter all|half` draws the standard scene through `CanvasController.setDisplayFilter`. `all` lists every element on the page and must match the normal capture; `half` lists the first half by id (UUID v7, so creation order, as replay uses it) and shows that the filter is applied.

| Comparison (2026-12-07, D1, Chrome 158, 16:25 UTC) | Canvas views (of 921,600 px each)                         | Export PNG, export SVG, SVG text |
| -------------------------------------------------- | --------------------------------------------------------- | -------------------------------- |
| Normal against `--filter all`                      | 0, 0, 0, 0, 0                                             | 0, 0, identical                  |
| Normal against `--filter half` (control)           | 104,807, 68,114, 184,367, 155,739, 287,889 (labels first) | 0, 0, identical                  |

The export columns show that the filter does not reach export.

**Export snapshots** (A2-T7, #71). For the standard scene the runner also writes the page export, so `--compare` covers both formats:

- `export-png.png` comes from `CanvasController.exportPng`, at 1 pixel per world unit;
- `export.svg` comes from `exportPageSvg`, and is compared as text;
- `export-svg.png` is that SVG drawn by the browser.

Both exports cover the page's content bounds with the background. They come from the document, not the screen, so selection chrome and hover are not in them.

| Export comparison (2026-12-07, D1, Chrome 158)                       | `export-png.png` (of 2,231,544 px) | `export-svg.png` (of 2,234,535 px) | `export.svg` text | Max channel delta |
| -------------------------------------------------------------------- | ---------------------------------- | ---------------------------------- | ----------------- | ----------------- |
| `main` (92e171c, with #71) against a repeat (determinism)            | 0                                  | 0                                  | identical         | 0                 |
| `main` against `main` + #131 (shape label colour rule), as a control | 6,486                              | 5,217                              | differs           | 225               |

The control shows that the snapshots catch an export change: #131 changes the label colour on filled shapes, and so the labels row. It changes the canvas views too (labels 4,859 px, zoom1 487 px, zoom0.6 137 px), matching #131's own captures. Snapshots of `main`: `captures/fidelity-export-png.png` and `captures/fidelity-export-svg.png`.

## 4. Results

### 4.1 Machine and conditions

| Item    | Value                                                                                                                                                                                                                             |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Machine | D1 (renderer-spike §3.2): ASUS ROG Strix G513RM, AMD Ryzen 7 6800H (8 cores, 16 threads), Windows 11                                                                                                                              |
| GPU     | Integrated Radeon 680M, as Chrome reports it: `ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001681) Direct3D11 vs_5_0 ps_5_0, D3D11)`                                                                                                 |
| Browser | Chrome 158 (installed channel), headed, a fresh process for each run                                                                                                                                                              |
| Display | rAF measured at **300 Hz** in every paired run below, so 60 fps is not a cap here                                                                                                                                                 |
| Canvas  | 1920 × 1080 CSS px at DPR 1 (backing 1920 × 1080)                                                                                                                                                                                 |
| Caveats | The machine was shared with other agents' jobs (limited to two heavy jobs at a time). Run-to-run spread is shown in brackets. Earlier runs in the same session, with rAF at 30 to 60 Hz while the machine was busy, are not used. |

### 4.2 The unbatched-Graphics defect and its fix (#114): paired before and after

The first harness run found the defect. A 10,000-element page panned and zoomed at about 25 fps, with about 10 ms of main-thread render time per frame. Two diagnostics located it:

- Keeping one element type at a time (`--query "&types=…"`), the 4,000 outlined shapes alone cost 7.3 ms of render CPU per frame, against 0.8 ms for 3,000 short strokes.
- A CPU profile was dominated by per-draw WebGL calls.

The cause: PixiJS v8 batches a `Graphics` only below 400 vertex attributes (`batchMode: 'auto'`) and draws larger ones one by one on every frame. The fix (`elementGraphics`, engine-architecture §12) batches every element Graphics.

Method: three alternating pairs (before→after, after→before, before→after), one run of each per pair, both scenarios per run, measured in the same session.

| `elements10k`                            | Before                  | After                        |
| ---------------------------------------- | ----------------------- | ---------------------------- |
| Pan/zoom avg fps                         | 25.1 (27.5, 25.1, 23.9) | **79.6** (57.8, 79.6, 101.0) |
| Frame p50 / p95 / p99 ms                 | 33.3 / 60.0 / 223.4     | **10.0 / 13.4 / 76.6**       |
| Frames over 33 ms in 10 s                | 114 (101, 114, 128)     | **16** (17, 14, 16)          |
| Render CPU p50 / p95 ms                  | 9.95 / 15.11            | **2.31 / 3.93**              |
| Commit stroke: command + frame p50 ms    | 11.6 + 13.8             | 13.4 + **6.6**               |
| Commit stroke: frame p95 ms              | 16.5                    | **9.1**                      |
| Commit stroke: total p50 / p95 ms        | 25.8 / 31.2             | **20.0 / 29.8**              |
| Move in a full chunk: frame p95 ms       | 16.4                    | **9.2**                      |
| Move in a full chunk: total p50 / p95 ms | 26.7 / 31.8             | **21.7 / 25.6**              |
| First frame ms                           | 2,231                   | 1,869                        |

| `handwriting2k`                          | Before                      | After                           |
| ---------------------------------------- | --------------------------- | ------------------------------- |
| Pan/zoom avg fps                         | 148.5 (148.5, 155.8, 144.3) | **226.5** (255.4, 206.4, 226.5) |
| Frame p50 / p95 ms                       | 6.65 / 10.07                | **3.36 / 8.18**                 |
| Render CPU p50 / p95 ms                  | 1.49 / 3.12                 | **0.46 / 1.32**                 |
| Commit stroke: total p50 / p95 ms        | 7.1 / 8.5                   | **5.7 / 6.8**                   |
| Move in a full chunk: total p50 / p95 ms | 7.3 / 8.4                   | **6.4 / 7.5**                   |

At 1280 × 720 (one diagnostic pair), `elements10k` went from 29.1 to **117.4** fps (render CPU p50 8.8 → 1.8 ms) and `handwriting2k` from 163.5 to **297.7** fps.

Batching did not make commits slower. The frame after a commit also renders the whole scene, so it gains too, and packing one chunk costs less than the per-element draws it replaces. Hit-testing, opening and serialisation do not involve the renderer; their before and after figures are the same within run-to-run spread.

### 4.3 Current figures (after the fix, with `--check`)

`pnpm --filter @cat/canvas-engine bench --check` (headed, 3 runs) on the harness branch, which includes the fix. It ran on 2026-12-07 on D1, under the §4.1 conditions, with rAF at 300 Hz. Exit code 0: every budget passed.

| Median of 3 (runs)                      | `elements10k`                | `handwriting2k`                 |
| --------------------------------------- | ---------------------------- | ------------------------------- |
| Document                                | 10,000 elements, 4,125,702 B | 2,000 strokes, 1,400,201 B      |
| Open (parse + `EngineCore`) ms          | 269 (270, 233, 269)          | 82 (82, 85, 69)                 |
| First frame ms                          | 1,848 (1,610, 1,848, 1,851)  | 535 (502, 690, 535)             |
| Pan/zoom avg fps                        | **86.5** (77.3, 86.5, 95.0)  | **237.5** (237.5, 166.7, 271.0) |
| Frame p50 / p95 / p99 ms                | 9.95 / 16.64 / 83.3          | 3.35 / 6.80 / 10.2              |
| Frames over 33 ms in 10 s               | 21 (21, 21, 16)              | 2 (1, 13, 2)                    |
| Render CPU p50 / p95 ms                 | 2.23 / 4.24                  | 0.41 / 0.92                     |
| Hit-test point p50 / p95 µs             | 5 / 25                       | 0 / 10 (below the 5 µs timer)   |
| Marquee p50 / p95 µs                    | 175 / 340                    | 180 / 450                       |
| Save serialisation p50 / p95 ms         | 63.2 / 85.2                  | 20.4 / 24.5                     |
| Commit stroke total p50 / p95 ms        | 19.4 / 24.9 (frame p95 10.1) | 5.4 / 6.0 (frame p95 3.3)       |
| Move in a full chunk total p50 / p95 ms | 21.7 / 28.3 (frame p95 11.7) | 6.1 / 7.0 (frame p95 4.2)       |

A headless run (`--headless --runs 1 --check`, same machine) also passed its budgets: `elements10k` render CPU p50 / p95 2.18 / 3.35 ms, save p95 81.6 ms, and commit stroke total p95 19.7 ms. On this Windows machine, headless Chrome still used the real GPU through ANGLE. On a GPU-less CI runner it falls back to software rendering, so headless frame times there are not comparable.

Reading the figures against the product requirements:

- **Pan and zoom at 10,000 elements:** 86.5 fps median, above the 45 fps that the MPD and S8 require. The p99 is 83 ms, because 21 frames in 10 s are over 33 ms; this is the text item in §6.
- **A 2,000-stroke handwriting page:** stays above 160 fps in every run.
- **Hit-testing:** tens of µs at most.
- **Serialisation:** 63–85 ms per save for a 4 MB document. This is off the input path: `PersistenceSession` saves on a debounce (ADR-020).

## 5. Proposed CI budgets (input to AR-T4)

`bench/budgets.json`, checked with `--check` against the median of the runs. The values come from D1 after the fix, with roughly 3× headroom, so a slower CI machine passes while a regression of the size found in §4.2 fails: render CPU p95 for `elements10k` was 15.1 ms before the fix, against a budget of 12. Frame-time budgets need a real GPU and display; they are marked `headedOnly` and are skipped with `--headless`.

| Scenario        | Budget (max, median of runs)                        | D1 after fix | Headed only |
| --------------- | --------------------------------------------------- | ------------ | ----------- |
| `elements10k`   | open ≤ 1,000 ms                                     | 269          |             |
| `elements10k`   | render CPU p50 ≤ 6 ms, p95 ≤ 12 ms                  | 2.23, 4.24   |             |
| `elements10k`   | frame p50 ≤ 22.2 ms (45 fps), p95 ≤ 33.4 ms         | 9.95, 16.64  | yes         |
| `elements10k`   | hit-test point p95 ≤ 100 µs, marquee p95 ≤ 1,000 µs | 25, 340      |             |
| `elements10k`   | save serialisation p95 ≤ 250 ms                     | 85           |             |
| `elements10k`   | engine command p95 ≤ 10 ms (append and move)        | 7.8, 8.2 ¹   |             |
| `elements10k`   | commit frame p95 ≤ 25 ms (append and move)          | 10.1, 11.7   |             |
| `elements10k`   | commit stroke total p95 ≤ 60 ms                     | 24.9         |             |
| `handwriting2k` | open ≤ 400 ms                                       | 82           |             |
| `handwriting2k` | render CPU p50 ≤ 2 ms, p95 ≤ 5 ms                   | 0.41, 0.92   |             |
| `handwriting2k` | frame p50 ≤ 16.7 ms (60 fps)                        | 3.35         | yes         |
| `handwriting2k` | hit-test point p95 ≤ 50 µs, marquee p95 ≤ 1,500 µs  | 10, 450      |             |
| `handwriting2k` | save serialisation p95 ≤ 100 ms                     | 24           |             |
| `handwriting2k` | commit total p95 ≤ 20 ms (append and move)          | 6.0, 7.0     |             |

¹ With the command-cost fix (#122); before it, 13.4 and 15.9 ms. The engine command budget is the target set for it (§6), not a 3× headroom value: until #122 is on the branch, `--check` reports it over budget.

The `elements10k` commit total budget (60 ms) is deliberately loose. Its target is in §6, and the budget should tighten when that item lands.

Recommendations for AR-T4:

- **In CI (headless):** gate on the CPU-side budgets: render CPU, hit-test, serialisation, open and commit. These depend on the CPU, not the GPU or display. Use `--runs 3`, and keep the budgets loose until there are a few weeks of CI history on the runner.
- **On real hardware (headed):** run the frame-time budgets on a reference machine, and on IFP-class hardware for ADR-004. They are not meaningful on a shared or GPU-less runner.
- Record the runner's CPU in each result (`machine` in the results JSON) and compare like with like.

## 6. Known items and follow-ups

| Item                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Owner              | Target                                                                                                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Engine command cost at 10,000 elements.** Inserting one stroke or moving one element took about 12–13 ms in `EngineCommands` on the full `elements10k` page. Cause: two whole-document passes per command, the page scan in `checkInvariants` and the copy of the element record in `applyPatches`. #122 replaces the scan with per-page key bookkeeping (`PageKeys`): command p95 13.4 → 7.8 ms (append) and 15.9 → 8.2 ms (move) in paired runs. **Known item, not planned for v1:** the remaining ~5 ms is the record copy (structural sharing of a 10,000-key object). Removing it needs in-place edits with lazily rebuilt snapshots, or a chunked or `Map`-based store; either needs an ADR, plus a contract change if `CanvasDocument.elements` changes shape.                                                                                                                                                                                                                         | Agent 2            | Command p95 ≤ 10 ms at 10,000 elements on D1 (revised by the architect; met by #122). Budget in `bench/budgets.json`.              |
| **Text re-rasterisation at zoom buckets.** In-view text was rasterised again in one frame when zoom crossed a power-of-two bucket. Each new texture invalidates its render-group chunk, about 3 ms per chunk, plus about 0.15 ms per text, so frames reached 100–450 ms. #127 spreads the work: on-screen text first, chunk by chunk, about 5 ms at most every 16 ms. Paired runs: at 60 Hz, frames over 33 ms went from 10–12 to 0 in all 6 runs; at 300 Hz, the median went from 16–21 to 2–6, against a no-text floor of 0–14. Pixel diff of settled frames: 0 differing pixels. Until it is re-rasterised, text shows its previous texture, scaled, for up to about 1.5 s on this scene.                                                                                                                                                                                                                                                                                                    | Agent 2            | No pan/zoom frame over 33 ms on `elements10k` on D1: met at 60 Hz with #127.                                                       |
| **PDF pages at zoom buckets.** Every `zoomDependent` plugin element on the page (PDF pages) rendered again in the frame of a zoom bucket change, in document order, so on-screen pages asked their rasteriser last. #138 routes these renders through the #127 queue: on screen first, then the in-view box, then the rest of the page. Paired `pdf` runs (6 each, alternating order):<br>- bucket-change frame CPU: 7.8 → 3.1 ms (0.6 → 1.2) and 5.2 → 2.3 ms (1.2 → 2.4);<br>- page renders up to the last on-screen page: 27 → 8 and 26 → 4;<br>- on-screen pages sharp: 104 → 43 ms and 147 → 37 ms;<br>- all pages sharp: 138 → 158 ms and 253 → 306 ms, so slightly later;<br>- frames over 33 ms on 1.2 → 2.4: 3 → 5.5 (median); the renderer took at most 12.8 ms of each, the rest was page rasterisation between frames.<br>Fidelity: 0 differing pixels. An `invalidate` render, such as a finished page bitmap, still runs at once: one texture upload of up to about 10 ms at 2.4. | Agent 2            | Pages on screen first after a bucket change: met with #138 (the stand-in rasteriser; pdf.js costs not measured here).              |
| **Export fidelity** (§3)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Agent 2            | Done: PNG and SVG snapshots of the fidelity scene in the fidelity check (§3), deterministic, and they catch the #131 label change. |
| **IFP-class hardware**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Agent 2 with A1-T9 | Run this harness on D2 and on a classroom panel. ADR-004 stays Provisional until then.                                             |
