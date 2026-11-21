# Canvas Document Schema: v1

Status: **Approved contract (v1)** · Owner: Lead Architect · Implementations: `@cat/contracts` (TS and Zod), `contracts/canvas/canvas-document.schema.json` (JSON Schema, used by the backend)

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
- Numbers are rounded to 2 decimal places on serialisation.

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
  shape: 'rectangle' | 'ellipse' | 'triangle' | 'diamond' | 'star' | 'polygon';
  width: number; height: number;          // > 0
  sides?: number;                         // polygon only, 3..12
  stroke: { color: string; width: number; dash: 'solid' | 'dashed' | 'dotted' } | null;
  fill: { color: string } | null;
  label?: RichText;                       // optional centred label
}
```

### 4.3 `line`: lines and arrows

```ts
interface LineElement extends ElementBase {
  type: 'line';
  points: number[];                       // flattened [x,y,...], at least 2 points, relative
  curve: 'straight' | 'smooth';
  stroke: { color: string; width: number; dash: 'solid' | 'dashed' | 'dotted' };
  startArrow: 'none' | 'arrow' | 'triangle' | 'dot';
  endArrow:   'none' | 'arrow' | 'triangle' | 'dot';
}
```

Binding arrows to shapes is deferred to v2.

### 4.4 `text`

```ts
interface TextElement extends ElementBase {
  type: 'text';
  text: RichText;
  width: number | null;                   // null means auto-width
  fontFamily: 'sans' | 'serif' | 'mono' | 'handwriting';
  fontSize: number;                       // 8..400
  color: string;
  align: 'left' | 'center' | 'right';
}

// v1 rich text: plain paragraphs with simple marks. HTML is never stored.
type RichText = { paragraphs: { runs: { text: string; bold?: boolean; italic?: boolean; underline?: boolean }[] }[] };
```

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
| `curriculum/pdf-page` | Agent 5 | `{ assetId, pageNumber }` | Approved for A5-T3 |
| `teaching-tools/function-graph` | Agent 4 | `{ expressions: {expr, color}[], xRange, yRange, showGrid }` | Proposed |
| `teaching-tools/model-3d` | Agent 4 | `{ assetId \| builtinModelId, cameraState }` | Proposed |
| `teaching-tools/math` | Agent 4 | `{ latex, fontSize, color }` | Proposed |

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

The backend enforces the structural JSON Schema (types, required fields and limits) and invariants 1–3. It treats `custom.data` as opaque.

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
