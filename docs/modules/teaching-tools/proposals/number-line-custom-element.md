# Proposal: `teaching-tools/number-line` custom element (CR-004)

Status: **Proposed, awaiting Architect approval** (`contract-change`). Owner: Agent 4. Ownership is approved (ADR-012).

## Constraints (Lead Architect, 2026-11-22)

1. Persist the **mathematical configuration**, not generated ticks.
2. Values increase **left to right** in every locale (ADR-013).
3. Use the approved **custom-element / plugin mechanism** (`CustomElementDefinition`, A2-T3). Add no new top-level element type.

## Element

This uses the existing `CustomElement` (schema §4.7) unchanged:

```ts
{
  type: 'custom',
  customType: 'teaching-tools/number-line',
  customVersion: 1,
  width: number,   // rendered line length, world units (the line runs along local +x)
  height: number,  // room for labels and jump arcs; recomputed by the plugin on data change
  rotation: number,// schema rotation; 0 = horizontal. Values still increase toward local +x.
  data: NumberLineElementData,
  ...ElementBase
}
```

## `data` (v1)

```ts
interface NumberLineElementData {
  min: number;                 // finite, |min| ≤ 1e9
  max: number;                 // finite, |max| ≤ 1e9, max > min
  majorStep: number;           // > 0, distance between labelled ticks
  subdivisions: number;        // integer 0..20, minor ticks between majors
  labels: 'decimal' | 'fraction';
  jumps: { from: number; to: number; color: string }[]; // ≤ 50, endpoints within [min, max]
  color: string;               // "#RRGGBB"
}
```

| Rule | Reason |
|---|---|
| No `ticks`, `labelsText` or geometry fields | Constraint 1. These are derived by `numberLineTicks` and `numberLineJump`. The validator rejects them with an explanatory message. |
| No `direction` or `reversed` field | Constraint 2 / ADR-013. The validator rejects them. |
| Length lives in `width`, not `data` | Avoids two sources of truth. `numberLineConfigFromData(data, width)` combines them. |
| (max − min) / majorStep × (subdivisions + 1) ≤ 2000 | The same cap as tick generation, which bounds render cost and document size. |
| Unknown keys rejected | Keeps `data` small and versionable. New fields mean `customVersion: 2` with a migration. |

The default for a new element is `{ min: 0, max: 10, majorStep: 1, subdivisions: 0, labels: 'decimal', jumps: [], color: '#1F2937' }`.

Example:

```json
{ "min": -2, "max": 2, "majorStep": 1, "subdivisions": 3, "labels": "fraction",
  "jumps": [{ "from": -1.5, "to": 0.25, "color": "#B91C1C" }], "color": "#1F2937" }
```

## Plugin capabilities needed (from A2-T3)

- `CustomElementDefinition` with a `dataSchema`. The draft validator becomes a Zod schema with the same rules once `@cat/contracts`/Zod is available to plugins.
- `createRenderNode` using the approved `RenderContext` drawing surface (lines, text). There is no separate renderer (ADR-004).
- `getBounds` from `width` and `height`; `hitTest` along the line and the jump arcs.
- An edit overlay (a DOM form for the range, step, labels and jumps) that writes through `updateElements`, so every change is undoable.

## Implementation status

The draft is implemented and tested **package-locally only** in `src/number-line/element-data.draft.ts`, with 27 tests in `element-data.draft.test.ts`. It is not exported from the package index (coordination protocol §6, enforced by `public-api.test.ts`). It has no persistence, rendering or plugin code. If this proposal is approved, the Architect adds the row to schema §4.7 through a `contract-change` PR, and the plugin is built after A2-T3 is approved.
