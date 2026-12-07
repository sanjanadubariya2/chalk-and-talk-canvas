# Proposal: `teaching-tools/solid` custom element (A4-T7, ADR-022 Type 1)

Status: **Proposed. The Architect must approve it before it is added to `canvas-document-schema.md` §4.7.** The plugin is implemented against the approved plugin API (`docs/modules/canvas-engine/plugin-api.md`, PR #26 and #29). It is not offered in the shell yet (`TOOL_CATALOGUE`: `engine-only`). Owner: Agent 4.

## What it is

A 2D vector drawing of a solid, of the kind used in school textbooks, or its net. It is not interactive 3D (that is Type 2, `teaching-tools/model-3d`). It is drawn entirely through `RenderContext.path`:
- visible edges are solid lines;
- hidden edges are dashed with an explicit `[on, off]` pattern, or left out;
- net fold lines are dashed;
- an optional fill is drawn under the edges.

Code: `frontend/packages/teaching-tools/src/solids/`.

## Data, `customVersion: 1`

```ts
{
  shape:
    | { kind: 'cube'; edge }
    | { kind: 'cuboid'; width; height; depth }
    | { kind: 'prism'; sides: 3..10; edge; length }   // right prism, regular cross-section facing the viewer
    | { kind: 'pyramid'; sides: 3..10; edge; height } // right pyramid, regular base
    | { kind: 'cylinder'; radius; height }
    | { kind: 'cone'; radius; height }
    | { kind: 'sphere'; radius }
    | { kind: 'hemisphere'; radius }
    | { kind: 'octahedron'; edge };
  view: 'solid' | 'net';
  projection: 'oblique' | 'isometric' | 'elevated'; // ignored for nets
  showHiddenEdges: boolean;
  strokeColor: '#RRGGBB';
  strokeWidth: number;       // 0.5..20 world units
  fillColor: '#RRGGBB' | null;
}
```

Validation (`SolidDataSchema`, Zod `strictObject`s; unknown keys are rejected):
- Every dimension is finite, > 0 and ≤ 10,000.
- Two dimensions of one solid differ by at most a factor of 100.
- `sides` is an integer from 3 to 10.
- `view: 'net'` is rejected for spheres and hemispheres.
- Colours use the schema's `HexColorSchema`.

The data holds no text and no URLs, so nothing from it can reach an HTML sink (plugin-api.md §1.6).

Dimensions are in the solid's own units; only their ratios affect the drawing. The drawing is fitted, keeping its proportions, into the element's `width` × `height`, so resizing never changes `data` (§4.1). The schema rounds saved numbers to two decimals (§2), and this applies to `data` too.

## Projections

All three are parallel projections, so one view direction decides which edges are hidden.

| Preset | Drawing |
|---|---|
| `oblique` | Cabinet: the front face true to size, depth at half length and 45°. The usual textbook drawing. |
| `isometric` | True isometric: the axes at 120° to each other with equal foreshortening. |
| `elevated` | Orthographic, 25° round from the front and 20° above. Suits cylinders and cones. |

## Hidden edges

Every solid is convex. A point on an edge is hidden exactly when no surface meeting at that point faces the viewer:
- polyhedron edges: both faces point away;
- circular rims: the cap and the curved side next to the point both point away;
- silhouette lines (cylinder and cone generators, a sphere's outline) are always visible.

**Tests:** every edge of every solid in every preset is checked against an independent test: a point on a hidden edge, moved a tiny step towards the viewer, goes inside the solid, and a point on a visible edge does not. Known counts are also tested:
- cube and cuboid: 3 of 12 edges hidden, all at the far corner;
- square pyramid: 3 edges hidden;
- cylinder: the back half of the bottom rim is hidden;
- cone: two silhouette lines, or none when the apex lies inside the base outline;
- sphere: the back half of the equator is hidden.

## Nets

- Cube, cuboid: a cross of six faces.
- Prism: a strip of rectangles with the two polygon ends on the middle one.
- Pyramid: the base with a triangle on each edge.
- Octahedron: four triangles round a vertex, each with one more triangle on its outer edge.
- Cylinder: a rectangle with two circles touching it.
- Cone: a sector with a circle touching its arc.

**Tests:** a net's area equals the solid's surface area. Polyhedral nets have one face per solid face and F − 1 fold lines, and no two faces overlap.

## Plugin

`solidsPlugin` (id `teaching-tools/solids`) registers one `CustomElementDefinition`:
- `version: 1`;
- the Zod `dataSchema`;
- `resize: 'keep-aspect'` (not honoured by the engine yet, plugin-api.md §12);
- `getBounds`, the element box (§4.1);
- `hitTest`, inside the drawn outline or a net face, or near a drawn line, so a sphere is round;
- `describe`, plain text such as "Cone, radius 2, height 5, oblique drawing, hidden edges dashed";
- `render`.

`createSolidElement` builds an element whose box has the drawing's proportions, for `insertElements` or an `applyOperations` insert.

Rendering is bounded. A circle is 96 segments and every drawing has fewer than 1,000 points. Dash lengths grow with the element, so a pattern never comes near the renderer's limit of 10,000 dashes.

## Not in this task

- **Editing in place:** `openEditor` is not honoured yet (plugin-api.md §12). Dimensions are edited through `commands.updateElements`, which validates and is undoable.
- **PNG and SVG export:** the engine has no export path yet (plugin-api.md §6, "Not in A2-T3"). `render` is renderer-neutral, so an export surface can call it unchanged.
- **Insert UI:** a toolbox entry needs the shell (A1-T6 tool windows).
- **Dimension labels** on the drawing: a later version. It would bump `customVersion` and add a `migrate`.
