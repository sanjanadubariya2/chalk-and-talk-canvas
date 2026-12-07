# 3D models: `teaching-tools/model-3d` (A4-T4, ADR-022 Type 2)

Owner: Agent 4. Data approved in canvas-document-schema §4.7 (PR #76); spec in
[`proposals/model-3d-custom-element.md`](proposals/model-3d-custom-element.md).

Interactive 3D objects on the board: solids, molecules, planets and a globe. On the board each model
is a **still picture**. Opening it (double-click, or Enter with it selected) shows the **live view**,
where the teacher turns and zooms it. Only one live view is open at a time.

## Public API (`@cat/teaching-tools`)

| Export | Use |
|---|---|
| `model3dPlugin` | `plugins.registerPlugin(model3dPlugin)` registers the element type and its editor |
| `createModel3dElement({ id, pageId, index, centre, modelId, size? })` | A new element with the default camera, for `engine.commands.insertElements` |
| `BUILTIN_MODELS`, `BUILTIN_MODEL_IDS`, `builtinModel(id)` | The model picker: `id`, `group` (`solid`, `molecule`, `planet`, `globe`), `name`, `detail` |
| `Model3dDataSchema`, `defaultModel3dData`, `describeModel3d`, `CAMERA_LIMITS`, `DEFAULT_CAMERA` | Data and its description |
| `closeLiveView()`, `isLiveViewOpen()` | Close the live view, for example when the shell leaves the board |

Nothing in the shell inserts a model yet. Agent 1 adds the insert entry (CR-A4-9 below).

## Built-in models

All 37 models are generated in code from parameters (`src/model-3d/models.ts`). There are no model
files, so nothing is fetched or licensed.

| Group | Ids |
|---|---|
| Solids | `cube`, `cuboid`, `prism-3` to `prism-6`, `pyramid-3` to `pyramid-6`, `cylinder`, `cone`, `sphere`, `hemisphere`, `tetrahedron`, `octahedron`, `dodecahedron`, `icosahedron` (edges outlined) |
| Molecules | `water`, `carbon-dioxide`, `methane`, `ammonia`, `ethane`, `ethene`, `benzene`, `sodium-chloride-lattice` (ball and stick, CPK colours, double bonds as two rods) |
| Planets | `sun`, `mercury` to `neptune`, `moon` (flat colours, no photographic textures; Saturn has its rings; all planets are shown at the same size) |
| Globe | `globe-graticule` (latitude and longitude every 15°, with the equator, tropics and polar circles marked) |

`describe` gives, for example, "3D model: methane, 1 carbon atom bonded to 4 hydrogen atoms,
arranged as a tetrahedron".

## Data (version 1)

```ts
{
  model: { source: 'builtin', id },          // a BUILTIN_MODEL_IDS entry
  camera: { yaw, pitch, distance },          // degrees -180..180, -89..89; 0.5..10 bounding radii
  background: '#RRGGBB' | null,              // null: transparent
  autoRotate: boolean,
}
```

A Zod `strictObject`. `source: 'asset'` (an uploaded GLB) is rejected: it needs separate approval.
No URL is stored.

## Rendering

- **Still:** `render` draws `RenderContext.bitmap`. The shared renderer (below) draws each
  (model, camera, background, pixel size) once. The picture is copied to a 2D canvas and kept in a
  24-entry cache, so the WebGL context can be freed or lost without losing pictures. Sizes follow
  the zoom (`zoomDependent`), rounded up to 64 px steps and capped at 1024 px.
- **Until a still is ready:** `render` draws a dashed outline with the model's name. It calls
  `ctx.invalidate()` when the still is ready.
- **No WebGL:** the element shows the engine placeholder: "3D model: methane (needs WebGL, which is
  not available here)". The live view says the same.
- **Live view** (`openEditor`): an interactive world layer (`sizing: 'resize'`), labelled
  "‹name›, 3D view". It holds a 2D canvas and follows the element if it moves while open.

## One WebGL context per tab

Architect decision on proposal question 2 (2026-12-07): one shared offscreen WebGL context is
approved, with conditions. `src/model-3d/renderer.ts` (`createModelRenderer`) meets them as follows.

| Condition | How |
|---|---|
| (a) The live view reuses the same renderer; at most one Three.js context per tab besides PixiJS | The live view draws each frame with the shared renderer and copies it into its own 2D canvas. Opening it creates no context (`live-view.test.ts`: two views, one context). |
| (b) Created lazily, on the first model render | The first still or live view calls `ready()`, which loads Three.js and creates the renderer. Registering the plugin creates nothing. |
| (c) Disposed when the board unmounts and when no model-3d element remains | The plugin has a lifecycle overlay with no DOM, mounted once per canvas. It disposes the renderer when the last canvas unmounts, and when no mounted board has a model-3d element left (deletion, undo of an insert). The next model drawn creates it again. |
| (d) `webglcontextlost` and `webglcontextrestored` | On lost, `preventDefault` lets the browser restore the context. Stills not yet cached show the labelled outline and wait. The live view shows "paused" and stops drawing. On restored, both draw again. |
| (e) A test for dispose-on-unmount | `model-3d.test.ts`: "disposes the shared context when the board unmounts", and "…when the last model-3d element is deleted, not before". |

`dispose()` also closes an open live view (it can no longer draw) and clears the still cache.

## Live view controls

| Action | Pointer | Keyboard | Button |
|---|---|---|---|
| Turn | Drag | ← → (15°) | Turn left, Turn right |
| Tilt | Drag | ↑ ↓ (15°) | Tilt up, Tilt down |
| Zoom | Pinch, wheel | `+`, `−` | Zoom in, Zoom out |
| Reset | | Home | Reset |
| Auto-rotate | | | Spin (hidden with reduced motion) |
| Close | | Esc (the canvas closes it and takes focus back) | Done |

Every button is at least 44 × 44 px and has an accessible name. The camera is announced in a polite
live region ("methane: turned 45° left, tilted 20° down, distance 3").

Closing writes the camera and the auto-rotate switch back with one `updateElements`, which is one
undo step ("Turn 3D model"). Nothing is written when neither changed. Opening another model closes
the open one first. Auto-rotate turns the model on screen only: the stored camera does not change
while it spins.

## Bundle

Three.js is reached only through the dynamic `import('three')` in `src/model-3d/scene.ts`, so
bundlers put it in its own chunk, fetched the first time a model is drawn. `bundle.test.ts` checks:

- no file in the package imports `three` statically (type-only imports are erased);
- `scene.ts` is the only file with `import('three')`;
- the model-3d code that registering the plugin loads eagerly is under 80 kB of source.

A budget on the web app's built initial chunk belongs to the shell's build (CR-A4-9).

## Performance

Target: at least 30 fps with the largest built-in model. Measured on 2026-12-07 on the development laptop, which is not the reference laptop.

- **Machine:**
  - AMD Ryzen 7 6800H, 16 GB RAM, Windows 11;
  - Chromium 1248 (Playwright 1.64.1, headed);
  - WebGL on the integrated AMD Radeon 680M (ANGLE Direct3D 11);
  - the laptop also has an RTX 3060, which Chromium did not pick, so the figures are for the weaker GPU.
- **Method:**
  - a scratch Vite page draws the live view's path: the shared `createModelRenderer().drawFrame` into a 1280 × 720 2D canvas at DPR 1, once per `requestAnimationFrame`, turning the camera every frame;
  - each model ran for 5 s;
  - the page and its runner are not in the repository: they import `renderer.ts` directly and report frames per second and the 95th-percentile frame time.
- **Results:**

| Model | fps | p95 frame time |
|---|---|---|
| `sodium-chloride-lattice` (largest: 27 atoms, 54 bonds) | 171.5 | 7.1 ms |
| `benzene` | 200.8 | 9.9 ms |
| `saturn` | 276.8 | 3.7 ms |
| `globe-graticule` | 287.2 | 3.5 ms |
| `icosahedron` | 295.4 | 3.5 ms |

Frames are not capped at the display rate in this run, so fps here is throughput. The largest model is more than 5 times over the target. The same Vite build put Three.js in its own chunk (`three.module-*.js`, 743 kB minified), separate from the page's entry chunk.

## Security (plugin-api.md §1.6)

- DOM is built with `createElement` and `textContent`. There are no HTML sinks (`no-html-sinks.test.ts`).
- Every label comes from the built-in tables or this module, never from `data`.
- `background` reaches CSS only after the `#RRGGBB` check.
- There are no URLs.

## Change request

**CR-A4-9 (Agent 1), approved by the Architect on 2026-12-07 and scheduled after the core tools:**

- Behind the `teachingTools` flag, register `model3dPlugin`.
- Add an insert entry: a picker grouped by `BUILTIN_MODELS[].group`, then `createModel3dElement` at the view centre.
- Add a check to the web build that the initial chunk does not contain Three.js.
- Call `closeLiveView()` when leaving the board.

## Known gaps

- The interactive flat panel (IFP) figure is still pending; it waits for A1-T9 hardware.
- WebGL rendering itself is not covered by the unit tests, because jsdom has no WebGL. The tests use real Three.js scene objects with a recording renderer. A browser check comes with the Playwright spec.
- Planets are flat-coloured spheres: the banding the proposal mentions (Jupiter, Saturn) is not drawn yet.
- Uploaded GLB models (version 2) are not implemented.
- There is no Playwright spec until Agent 1 wires the insert entry.
