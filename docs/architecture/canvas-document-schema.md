# Canvas Document Schema: v1

Status: **Approved contract (v1)**, amended in AR-T2 (2026-12-06, see §8) · Owner: Lead Architect · Implementations: `@cat/contracts` (Zod schemas in `src/canvas/schema.ts`, the single source; TS types are inferred from them), `contracts/canvas/canvas-document.schema.json` (JSON Schema 2020-12, **generated** from the Zod schemas and used by the backend; a test fails if the committed file is stale)

The canvas document is the persisted content of one board. The engine, the backend, the plugins and the AI proposals all depend on this format. Changes require a `contract-change` PR and a migration.

## 1. Design principles

1. **Flat element map keyed by stable ID.** It allows per-element updates, cheap diffs and future CRDT sync (ADR-008).
2. **Renderer-independent.** No PixiJS or Konva concepts appear in the format.
3. **Fractional indices for z-order** (`index` string, `fractional-indexing` package), so items can be reordered without renumbering.
4. **Versioned.** `schemaVersion` is an integer. Migrations are pure functions `vN → vN+1` in `@cat/contracts`.
5. **Forward-safe extension.** Plugin elements use `type: "custom"` with a namespaced `customType`. Unknown custom types are preserved on round-trip and rendered as a labelled placeholder. They are never dropped.
6. **No UI or session state.** Viewport, selection and active tool are not part of the document.

## 2. Coordinate system

- World units equal CSS pixels at zoom 1. The origin is arbitrary. +x points right and +y points down.
- An element's `x` and `y` are the top-left of its unrotated local box in world space.
- `rotation` is in radians, clockwise, about the centre of the element's local bounding box.
- Stroke and line points are stored **relative to the element's (x, y)**.
- Numbers are rounded to 2 decimal places on serialisation, **except `rotation`**, which is stored at full precision so repeated rotations do not drift (CR-A2-2).

## 3. Top-level structure

```ts
interface CanvasDocument {
  schemaVersion: 1;
  boardId: string;                       // UUID; equals the board's ID
  pages: Record<PageId, Page>;
  pageOrder: PageId[];                   // at least one page
  elements: Record<ElementId, Element>;  // every element belongs to exactly one page
  meta: { createdAt: string; updatedAt: string; }  // ISO-8601, informational
}

interface Page {
  id: PageId;                            // UUID
  title: string;                         // max 200 chars; may be ""
  background: PageBackground;
}

interface PageBackground {
  color: string;                         // "#RRGGBB"
  pattern: 'none' | 'grid' | 'dots' | 'lines' | 'music-staff';
  patternSpacing?: number;               // world units, 8..200, default 32
  patternColor?: string;                 // "#RRGGBB"
}
```

IDs are UUID strings generated on the client, with v7 preferred. The backend does not reassign them.

**Default first page (CR-A3-5).** A new board has one page with `title: ""` and the Paper background `{ "color": "#FFFFFF", "pattern": "none" }` (`DEFAULT_PAGE_BACKGROUND` in `@cat/contracts`). Canvas surfaces (Paper, Graphite, Chalkboard; ADR-017) are stored as ordinary `background.color` values.

## 4. Elements

```ts
interface ElementBase {
  id: ElementId;
  type: ElementType;
  pageId: PageId;
  index: string;        // fractional index; unique per page
  x: number; y: number;
  rotation: number;     // radians
  opacity: number;      // 0..1
  locked: boolean;
  groupId?: ElementId;  // references a "group" element on the same page
}

type Element =
  | StrokeElement | ShapeElement | LineElement | TextElement
  | ImageElement | GroupElement | CustomElement;
```

### 4.1 `stroke`: freehand ink

```ts
interface StrokeElement extends ElementBase {
  type: 'stroke';
  tool: 'pen' | 'highlighter';
  points: number[];      // flattened [x0,y0,p0, x1,y1,p1, ...]; p = pressure 0..1
  color: string;         // "#RRGGBB"
  size: number;          // base width, world units, 0.5..200
  smoothing: number;     // 0..1, input to perfect-freehand
  isComplete: boolean;   // false only while drawing; never persisted as false
}
```

A stroke has at most 5,000 points. The engine splits longer strokes. The eraser deletes whole strokes in v1. Partial (pixel) erase is deferred.

### 4.2 `shape`

```ts
interface ShapeElement extends ElementBase {
  type: 'shape';
  shape: ShapeKind;
  width: number; height: number;          // > 0
  sides?: number;                         // polygon only (required there), 3..12
  cornerRadius?: number;                  // rounded-rectangle and sticky-note only; world units >= 0; default 12% of the shorter side
  sweep?: number;                         // sector only; radians, (0, 2π]; default π/2
  innerRatio?: number;                    // ring only; inner radius / outer radius, 0.05..0.95; default 0.5
  stroke: { color: string; width: number; dash: 'solid' | 'dashed' | 'dotted' } | null;
  fill: { color: string } | null;
  label?: RichText;                       // optional centred label
}

type ShapeKind =
  | 'rectangle' | 'ellipse' | 'triangle' | 'diamond' | 'star' | 'polygon'          // original v1 set
  | 'rounded-rectangle' | 'right-triangle' | 'parallelogram' | 'trapezium' | 'kite' // CR-A1-5a
  | 'semicircle' | 'sector' | 'ring' | 'heart' | 'cross' | 'block-arrow' | 'cloud' | 'speech-bubble'
  | 'sticky-note';                                                                  // CR-A1-5c
```

- A parameter on a shape kind it does not apply to is invalid.
- Square, circle, rhombus and isosceles triangle are `rectangle`, `ellipse`, `diamond` and `triangle` with suitable dimensions. They have no kinds of their own.
- A reader that does not recognise a kind renders it as `rectangle`, keeping the stroke, fill and label (CR-A1-5a).
- **Sticky notes (CR-A1-5c, decided in AR-T2)** are a labelled shape, `shape: 'sticky-note'`, with a fill and a `label`. They are not a separate element type. A reader that does not recognise the kind still shows a filled rectangle with its text, so nothing is lost.

### 4.3 `line`: lines and arrows

```ts
interface LineElement extends ElementBase {
  type: 'line';
  points: number[];                       // flattened [x,y,...], at least 2 points, relative
  curve: 'straight' | 'smooth';
  stroke: { color: string; width: number; dash: 'solid' | 'dashed' | 'dotted' };
  startArrow: 'none' | 'arrow' | 'triangle' | 'dot';
  endArrow:   'none' | 'arrow' | 'triangle' | 'dot';
  measure?: { unit: 'cm' | 'mm' | 'in'; decimals?: 0 | 1 | 2 };  // measured line (CR-A1-5d); decimals default 1
}
```

Binding arrows to shapes is deferred to v2.

**Measured lines (CR-A1-5d, decided in AR-T2).** A line with `measure` is labelled with its length in the given unit. The label is derived from the geometry when rendering and is never stored, so it cannot go stale. 1 world unit = 1 CSS px = 1/96 in (`WORLD_UNITS_PER_CM` = 96 / 2.54).

### 4.4 `text`

```ts
interface TextElement extends ElementBase {
  type: 'text';
  text: RichText;
  width: number | null;                   // null means auto-width
  fontFamily: 'sans' | 'serif' | 'mono' | 'handwriting' | 'cursive';  // handwriting = print, cursive = joined (CR-A1-4)
  handwritingStyle?: string;              // handwriting font registry id (ADR-016), 1..64 chars
  fontSize: number;                       // 8..400
  color: string;
  align: 'left' | 'center' | 'right';
}

// v1 rich text: plain paragraphs with simple marks. HTML is never stored.
type RichText = { paragraphs: { runs: { text: string; bold?: boolean; italic?: boolean; underline?: boolean }[] }[] };
```

`handwritingStyle` names an entry in the handwriting font registry in `@cat/ui` (ADR-016). The registry and its defaults are configuration, not contract. An unknown id falls back to the default for the style, and an unknown `fontFamily` falls back to `handwriting`. No migration is needed.

Math (LaTeX) text is a candidate custom element for Agent 4 (`teaching-tools/math`). It is not part of core text.

### 4.5 `image`

```ts
interface ImageElement extends ElementBase {
  type: 'image';
  assetId: string;                        // backend asset UUID, status READY
  width: number; height: number;
  crop: { x: number; y: number; width: number; height: number } | null; // in source pixels
}
```

### 4.6 `group`

```ts
interface GroupElement extends ElementBase { type: 'group'; }
```

A group has no geometry of its own. Its bounds are the union of its members, which are the elements whose `groupId` equals the group's ID. Groups do not nest in v1.

**Group opacity (CR-A2-5, approved 2026-12-06).** A group's `opacity` applies to its members. The members are rendered as one composited layer, then drawn at the group's opacity, so overlapping members blend once. A member's effective opacity is therefore its own opacity inside the layer, times the group's. A group with `opacity: 1` renders exactly as before. This changes no validation rule or stored field. How the group's own `x`, `y` and `rotation` relate to its members is not changed by this CR.

### 4.7 `custom`: plugin-owned elements

```ts
interface CustomElement<D = unknown> extends ElementBase {
  type: 'custom';
  customType: string;      // "<package>/<name>", e.g. "curriculum/pdf-page"
  customVersion: number;   // plugin-owned data version, starting at 1
  width: number; height: number;
  data: D;                 // JSON-serialisable; validated by the plugin's dataSchema
}
```

Registered `customType` values form part of the contract. Each one is listed here once approved:

| customType | Owner | Data (summary) | Status |
|---|---|---|---|
| `curriculum/pdf-page` | Agent 5 | `{ assetId, pageNumber, pageSize: { width, height } }` (page size in PDF points, used for layout before the page is rasterised; CR-A5-7) | Approved for A5-T3 |
| `teaching-tools/function-graph` | Agent 4 | `{ expressions: {expr, color}[] (1–6; expr 1–200 chars, must compile with the package's own parser, no `eval`), xRange: {min,max}, yRange: {min,max}, showGrid }`; spec `docs/modules/teaching-tools/proposals/function-graph-custom-element.md` | Approved for A4-T3 (2026-12-07) |
| `teaching-tools/model-3d` | Agent 4 | `{ model: {source:'builtin', id}, camera: {yaw, pitch, distance}, background: '#RRGGBB' \| null, autoRotate }`; v1 is built-in models only, with no URLs (`source:'asset'` needs separate approval); spec `docs/modules/teaching-tools/proposals/model-3d-custom-element.md` | Data approved for A4-T4 (2026-12-07); implementation waits for the engine overlay host (plugin-api §8) |
| `teaching-tools/math` | Agent 4 | `{ latex (1–500 chars, closed TeX subset parsed by the package, no HTML or TeX engine), fontSize (8–200), color }`; spec `docs/modules/teaching-tools/proposals/math-custom-element.md` | Approved for A4-T5 (2026-12-07) |
| `teaching-tools/number-line` | Agent 4 | `{ min, max, majorStep, subdivisions (0–20), labels: 'decimal' \| 'fraction', jumps: {from, to, color}[] (≤ 50), color }`; length is the element `width`; no stored ticks or direction (ADR-013); spec `docs/modules/teaching-tools/proposals/number-line-custom-element.md` | Approved (CR-004, 2026-12-07) |
| `teaching-tools/solid` | Agent 4 | `{ shape: {kind, …dimensions}, view: 'solid' \| 'net', projection: 'oblique' \| 'isometric' \| 'elevated', showHiddenEdges, strokeColor, strokeWidth, fillColor \| null }`; spec in `docs/modules/teaching-tools/proposals/solid-custom-element.md` | Approved for A4-T7 (ADR-022 Type 1, 2026-12-07) |

Teaching instruments such as the ruler, protractor and compass are **tools and overlays, not persisted elements**. The marks a user makes with them persist as normal `stroke` or `line` elements. The timer is a widget and is not persisted in the document.

## 5. Invariants (validated by the engine on load and by the backend on save)

1. `pageOrder` is non-empty, has no duplicates and lists exactly the keys of `pages`.
2. Every element's `pageId` exists. Every `groupId` references a `group` element on the same page.
3. Every key in `elements` equals `elements[key].id`.
4. `index` values are unique within a page.
5. Colours match `^#[0-9A-Fa-f]{6}$`.
6. Limits for v1, to be revisited after A2-T1:
   - The serialised document is at most **5 MB**.
   - A page holds at most **10,000** elements.
   - A board holds at most **100** pages.

The backend (A3-T3b) validates every save against `contracts/canvas/canvas-document.schema.json`, copied onto its classpath at build time and checked by a test, and enforces every invariant in §5, the per-page limit, and the point-tuple and shape-parameter rules in code. It treats `custom.data` as opaque. Asset references are checked with A3-T4.

**Where each rule is checked:**
- The Zod schemas check structure, all limits except the per-page element count, colours (invariant 5), stroke `[x, y, pressure]` triples with pressure 0..1, line `[x, y]` pairs, and the shape-parameter rules.
- `canvasInvariantIssues()` checks invariants 1–4 and the per-page limit. `parseCanvasDocument()` runs the schemas and then the invariants.
- The generated JSON Schema cannot express the point-tuple rules, the shape-parameter rules, invariants 1–4 or the per-page limit. The backend checks those in code.
- `$defs/Element` validates a single element (CR-A6-4).

## 6. Versioning and migration

- Migrations live in `@cat/contracts/src/canvas/migrations/`. Agent 2 implements them through PRs that the Architect approves.
- The client migrates documents on load. It always saves at the current `schemaVersion`.
- The backend accepts writes only at the current version. It reports the version it supports through `GET /api/v1/system/capabilities` (`canvasSchemaVersion`).
- Plugin data versions are migrated by the plugin's `CustomElementDefinition.migrate?(data, fromVersion)`.

## 7. Example

```json
{
  "schemaVersion": 1,
  "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
  "pageOrder": ["0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02"],
  "pages": {
    "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02": {
      "id": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
      "title": "Fractions",
      "background": { "color": "#1F3B2D", "pattern": "grid", "patternSpacing": 32, "patternColor": "#2E5240" }
    }
  },
  "elements": {
    "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e10": {
      "id": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e10",
      "type": "stroke", "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
      "index": "a0", "x": 120, "y": 80, "rotation": 0, "opacity": 1, "locked": false,
      "tool": "pen", "points": [0,0,0.5, 4.2,1.1,0.55, 9.8,3.0,0.6],
      "color": "#FFFFFF", "size": 4, "smoothing": 0.5, "isComplete": true
    }
  },
  "meta": { "createdAt": "2026-11-21T10:00:00Z", "updatedAt": "2026-11-21T10:05:00Z" }
}
```

## 8. Change log

| Date | Change | Source | Compatibility |
|---|---|---|---|
| 2026-12-06 | Machine-readable contract: Zod schemas and inferred types in `@cat/contracts`, generated `contracts/canvas/canvas-document.schema.json` with `$defs/Element` | AR-T2, CR-A2-2a, CR-A6-4 | — |
| 2026-12-06 | `rotation` exempt from 2 dp rounding | CR-A2-2b | Compatible |
| 2026-12-06 | Default first page recorded (Paper, `#FFFFFF`, `none`) | CR-A3-5 | Compatible (already what the backend writes) |
| 2026-12-06 | `fontFamily: 'cursive'` and optional `handwritingStyle` | CR-A1-4, ADR-016 | Additive; `schemaVersion` stays 1, no migration |
| 2026-12-06 | 14 shape kinds (including `sticky-note`) and the optional `cornerRadius`, `sweep`, `innerRatio` | CR-A1-5a, CR-A1-5c | Additive; unknown kinds render as `rectangle` |
| 2026-12-06 | Optional `LineElement.measure` | CR-A1-5d | Additive |
| 2026-12-06 | `Vec2` type in `@cat/contracts` | CR-A4-2 | — |
