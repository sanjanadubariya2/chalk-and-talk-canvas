# CR-A2-2 proposal: canonical canvas v1 types and rounding

Status: **Proposal (Open)**. Owner of the canonical files: Lead Architect. Submitted by Agent 2, 2026-11-22.

## 1. Proposed location

```
frontend/packages/contracts/src/canvas/
  types.ts        ← the types below (canonical; replaces canvas-engine/src/model/types.ts)
  schema.ts       ← Zod schemas incl. element-level schemas (CR-A6-4), authored in AR-T2
  limits.ts       ← schema §5.6 limits (optional; or keep in types.ts)
  migrations/     ← vN → vN+1 (schema §6)
contracts/canvas/canvas-document.schema.json   ← JSON Schema export incl. $defs/Element
```

`@cat/contracts` exports them from its `index.ts`. `@cat/canvas-engine` then imports from `@cat/contracts`, deletes its local copy, and stops exporting canvas types (consumers import them from `@cat/contracts`).

## 2. Proposed types

These are **identical, field for field, to the approved schema v1** (§3–§4) and to the engine's temporary copy. They add, rename and omit nothing. The source of this listing is `frontend/packages/canvas-engine/src/model/types.ts` on `agent-2/canvas`.

```ts
export type PageId = string;
export type ElementId = string;

export interface CanvasDocument {
  schemaVersion: 1;
  boardId: string;
  pages: Record<PageId, Page>;
  pageOrder: PageId[];
  elements: Record<ElementId, Element>;
  meta: { createdAt: string; updatedAt: string };
}

export type BackgroundPattern =
  "none" | "grid" | "dots" | "lines" | "music-staff";

export interface PageBackground {
  color: string;
  pattern: BackgroundPattern;
  patternSpacing?: number;
  patternColor?: string;
}

export interface Page {
  id: PageId;
  title: string;
  background: PageBackground;
}

export type ElementType =
  "stroke" | "shape" | "line" | "text" | "image" | "group" | "custom";

export interface ElementBase {
  id: ElementId;
  type: ElementType;
  pageId: PageId;
  index: string;
  x: number;
  y: number;
  rotation: number;
  opacity: number;
  locked: boolean;
  groupId?: ElementId;
}

export interface StrokeElement extends ElementBase {
  type: "stroke";
  tool: "pen" | "highlighter";
  points: number[];
  color: string;
  size: number;
  smoothing: number;
  isComplete: boolean;
}

export type Dash = "solid" | "dashed" | "dotted";

export interface StrokeStyle {
  color: string;
  width: number;
  dash: Dash;
}

export type ShapeKind =
  "rectangle" | "ellipse" | "triangle" | "diamond" | "star" | "polygon";

export interface ShapeElement extends ElementBase {
  type: "shape";
  shape: ShapeKind;
  width: number;
  height: number;
  sides?: number;
  stroke: StrokeStyle | null;
  fill: { color: string } | null;
  label?: RichText;
}

export type ArrowHead = "none" | "arrow" | "triangle" | "dot";

export interface LineElement extends ElementBase {
  type: "line";
  points: number[];
  curve: "straight" | "smooth";
  stroke: StrokeStyle;
  startArrow: ArrowHead;
  endArrow: ArrowHead;
}

export interface TextRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export interface RichText {
  paragraphs: { runs: TextRun[] }[];
}

export type FontFamily = "sans" | "serif" | "mono" | "handwriting";

export interface TextElement extends ElementBase {
  type: "text";
  text: RichText;
  width: number | null;
  fontFamily: FontFamily;
  fontSize: number;
  color: string;
  align: "left" | "center" | "right";
}

export interface ImageElement extends ElementBase {
  type: "image";
  assetId: string;
  width: number;
  height: number;
  crop: { x: number; y: number; width: number; height: number } | null;
}

export interface GroupElement extends ElementBase {
  type: "group";
}

export interface CustomElement<D = unknown> extends ElementBase {
  type: "custom";
  customType: string;
  customVersion: number;
  width: number;
  height: number;
  data: D;
}

export type Element =
  | StrokeElement
  | ShapeElement
  | LineElement
  | TextElement
  | ImageElement
  | GroupElement
  | CustomElement;

/** Schema §5.6 limits for v1. */
export const LIMITS = {
  maxDocumentBytes: 5 * 1024 * 1024,
  maxElementsPerPage: 10_000,
  maxPages: 100,
  maxStrokePoints: 5_000,
  minStrokeSize: 0.5,
  maxStrokeSize: 200,
  minFontSize: 8,
  maxFontSize: 400,
  maxPageTitle: 200,
  minPatternSpacing: 8,
  maxPatternSpacing: 200,
  defaultPatternSpacing: 32,
} as const;
```

`LIMITS` mirrors §5.6, plus the per-field ranges from §3–§4 (stroke size, font size, title length, pattern spacing). Keeping them in contracts lets the backend JSON Schema and the frontend share one source.

## 3. Proposed rounding rule (schema §2 text change)

Current:

> Numbers are rounded to 2 decimal places on serialisation.

Proposed:

> Numbers are rounded to 2 decimal places on serialisation, with two exceptions: `rotation` is stored at full precision, and `custom.data` is stored verbatim (it is plugin-owned and opaque; see §4.7 and §1.5).

Reasons:

- `rotation` is in radians. 2 dp gives steps of about 0.57°, so snapped angles drift (15° = 0.2618 is stored as 0.26 = 14.9°), and repeated saves of a rotated element are not stable against the angle snapping UI.
- `custom.data` belongs to plugins. Rounding it could corrupt plugin values, and §1.5 requires unknown custom elements to round-trip unchanged.

Compatibility: this relaxes the rule. Existing documents stay valid, and neither a migration nor a backend change is needed.

## 4. Current engine behaviour (until approval)

The contracts-before-code rule applies, so:

| Field         | Engine today                       | After approval                                                            |
| ------------- | ---------------------------------- | ------------------------------------------------------------------------- |
| `rotation`    | rounded to 2 dp (current contract) | one-line change in `src/model/serialize.ts` → full precision, plus a test |
| `custom.data` | copied verbatim                    | unchanged                                                                 |

Note for the Architect: the engine already leaves `custom.data` unrounded. Its reading is that §1.5 (preserve unknown custom elements on round-trip) takes precedence over the general §2 rule. If the Architect rules otherwise, the engine will round `custom.data` until the contract changes.
