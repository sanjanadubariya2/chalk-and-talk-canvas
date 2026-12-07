# Proposal: `teaching-tools/model-3d` custom element (A4-T4, ADR-022 Type 2)

Status: **Approved (Architect, 2026-12-07, PR #76).** The data and security rules are approved. Implemented in A4-T4 (`src/model-3d/`, see `../model-3d.md`). Question 2 was decided on 2026-12-07: one shared offscreen WebGL context, under conditions (a) to (e), which `../model-3d.md` records. Owner: Agent 4.

Implementation is blocked on the **engine overlay host** (plugin-api.md §8). ADR-022 places Type 2 in an engine overlay, and two things are not available yet (plugin-api.md §12): registering an overlay throws "plugin overlays are not available yet" (`registry.ts`), and `openEditor` is not honoured. This document fixes the data, the security rules and the plan, so that the work can start when the host lands.

## What it is

An interactive 3D object on the board that a teacher can rotate and zoom: a solid, a molecule, a planet or a globe. On the board it is a **still picture**. It becomes **live** (WebGL, Three.js) when the teacher opens it. Only **one live view** exists at a time; every other model shows its still.

## Data, `customVersion: 1`

This refines the §4.7 summary `{ assetId | builtinModelId, cameraState }`:

```ts
{
  model:
    | { source: 'builtin'; id: BuiltinModelId }  // closed list, below
    | { source: 'asset'; assetId: string };      // uploaded GLB, version 2 only (see "Uploads")
  camera: {
    yaw: number;      // degrees, -180..180
    pitch: number;    // degrees, -89..89
    distance: number; // 0.5..10, multiples of the model's bounding radius
  };
  background: '#RRGGBB' | null;  // null: transparent
  autoRotate: boolean;           // off by default; always off with reduced motion
}
```

Validation is a Zod `strictObject`, and unknown keys are rejected:
- `id` is one of the built-in ids.
- `assetId` is a UUID, as for every asset in the schema (a backend asset with status `READY`).
- The camera numbers are finite and in range.

**No URL is stored, ever.** Version 1 accepts only `source: 'builtin'`. The schema rejects `source: 'asset'` until the upload path below is approved.

## Built-in models only (version 1)

Built-in models are **generated in code** from parameters, with no model files, so there are no assets to license and nothing to fetch:

| Group | Ids | Built from |
|---|---|---|
| Solids explorer | `cube`, `cuboid`, `prism-3` … `prism-6`, `pyramid-3` … `pyramid-6`, `cylinder`, `cone`, `sphere`, `hemisphere`, `octahedron`, `tetrahedron`, `dodecahedron`, `icosahedron` | Three.js geometries, edges highlighted. Shared definitions with Type 1 (`src/solids`) where they overlap |
| Molecules | `water`, `carbon-dioxide`, `methane`, `ammonia`, `ethane`, `ethene`, `benzene`, `sodium-chloride-lattice` | Ball-and-stick from a built-in table of atoms (CPK colours, covalent radii) and bonds |
| Planets | `sun`, `mercury` … `neptune`, `moon` | Spheres with relative sizes, flat colours and banding drawn in code (no photographic textures), plus Saturn's rings |
| Globe | `globe-graticule` | Latitude and longitude lines, equator, tropics and poles. A coastline globe needs a licensed texture and is a version 2 asset |

Every model has a `describe` text ("3D model: methane, 1 carbon atom bonded to 4 hydrogen atoms").

## Rendering

- **The still on the board:** `render` draws a bitmap through `RenderContext.bitmap`. The bitmap comes from one shared offscreen Three.js renderer. It is rendered at the element's size × zoom bucket (`zoomDependent: true`), from the stored camera, asynchronously (`ctx.signal`, then `ctx.invalidate()`), and cached per (model, camera, size bucket). Until it is ready, `render` draws a labelled outline with `RenderContext.path` and `text`. With no WebGL, the still is a placeholder that says why.
- **The live view:** `openEditor` (double-click or Enter) mounts a world layer through the overlay host, with one WebGL canvas, and makes it interactive:
  - drag to rotate, pinch or wheel to zoom;
  - arrow keys rotate by 15°, `+` and `−` zoom, Home resets;
  - Esc closes and returns focus to the canvas.

  Closing writes the camera back as one `updateElements`, which is one undo step. Opening a second model closes the first: one live view at a time.
- **Bundle:** Three.js and the model builders are loaded with dynamic `import()` the first time a model is rendered. They are not in the shell's initial bundle; a size budget test checks the web build.
- **Performance target:** at least 30 fps on the reference laptop with the largest built-in model. The IFP figure is recorded when hardware is available (A1-T9).
- **Reduced motion:** no auto-rotate and no animated camera transitions.

## Security (plugin-api.md §1.6)

- **No HTML sinks.** The live view builds its DOM with `createElement` only: a `<canvas>`, and buttons with `textContent`. Labels such as atom names come from the built-in tables, never from `data`.
- **No URLs from data.** Version 1 has no URLs at all.
- **Uploads (version 2, separate approval):** `source: 'asset'` with a GLB `assetId`.
  - The file is fetched only through `OverlayHost.asset(assetId)` or `RenderContext.assetUrl(assetId)`, which return same-origin `resolveAsset` URLs or `null`.
  - The loader is Three.js `GLTFLoader` with external URI references disabled: a GLB must be self-contained, and a buffer or image URI is rejected.
  - Bounded by file size (from A3-T4), triangle count and texture size, with a placeholder when a bound is exceeded.
  - Uploaded models need A3-T4 content types for `model/gltf-binary`. That is a contract question for Agent 3 and the Architect.

## Accessibility

- The still has `describe` text.
- The live view has a keyboard alternative for every gesture (WCAG 2.5.1), and a visible and announced camera state ("rotated 30° left, tilted 15°").
- Controls are at least 44 px for touch.

## Plan once the overlay host lands

1. Data schema, built-in model table and `describe` (pure, testable now).
2. Offscreen still renderer and cache, with a WebGL-missing fallback.
3. The live view in `openEditor`, with one-live-view enforcement, gestures and keyboard, and camera write-back as one undo step.
4. Performance and bundle checks. Playwright spec under `frontend/e2e/specs/teaching-tools/`.

## Questions for the Architect

1. Approve the data above, including the version 1 restriction to built-in models.
2. The still uses `RenderContext.bitmap` with an offscreen WebGL renderer. Is one shared offscreen WebGL context acceptable alongside PixiJS's context (ADR-004), or should stills come from a 2D software projection (like Type 1) instead? The second option is slower to build, but uses no extra GPU context.
3. Uploaded GLB models (version 2) need `model/gltf-binary` in A3-T4's allowed types. Should that be raised now with Agent 3, or after version 1 ships?
