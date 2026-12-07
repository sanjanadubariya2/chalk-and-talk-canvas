# Insert formats: layout specification (A4-T10)

Owner: Agent 4. Code: `frontend/packages/teaching-tools/src/insert-formats/`. Status: builders implemented. They are not offered in the shell yet; that needs an insert menu (Agent 1).

This specification is published so AI layouts (Agent 3 and Agent 6 proposals) can produce the same structures. **Any producer that follows it gets editable output made of core elements and nothing else.**

## Contract

- **Pure functions.** `buildTable`, `buildMindMap`, `buildTree`, `buildTimeline`, `buildTChart`, `buildVenn`, `buildProcessFlow` and `buildCycle` take an input and a placement `{ pageId, origin, newId, above? }`.
- **Never throws.** Each returns a `Result`. On success it gives `{ operations, groupId, bounds }`. On failure it gives a typed error `{ kind: 'invalid' | 'too-large', message }`.
- **One batch.** `operations` are `InsertOperation` items: `Extract<ElementOperation, { op: 'insert' }>`, the engine's own type (plugin-api.md §7). Pass them to `engine.applyOperations(pageId, operations)`: one batch, one undo step. The engine re-keys them above the page's top element and selects the group. The tests apply every format this way.
  - `commands.insertElements(...)` with the elements also works in one call. In that case, pass `above` (the page's top index) so the indices are already above existing elements.
- **One group.** The first operation is a `group`. Every other element is a `shape`, `line` or `text` with `groupId` set to it, so the format moves as one and can be ungrouped to edit.
  - Indices ascend in operation order, with the group just below its members (as the `group` command does).
  - No new element types and no custom elements.
- **Order.** Connectors come before nodes, so nodes paint over the ends of their lines.
- **Text.** Labels are plain text stored as `RichText` runs, never parsed as markup (plugin-api.md §1.6). A newline starts a new paragraph.
- **Bounded.** Each label is at most 500 characters. Each format has its own count limits (below), and no format inserts more than 2,000 elements. The largest table is 50 × 20, which is 1,001 elements.
- **Position.** `origin` is the top-left corner of the format's bounds. Coordinates are rounded to two decimals, as the document is saved (schema §2).
- **Style.** `{ stroke, strokeWidth, fill, accent, text, fontSize }` is optional. The defaults are `#1E1E1E`, 2, `#FFFFFF`, `#E3ECFA`, `#1E1E1E` and 18. Colours must be `#RRGGBB`.

## Layouts (world units, y down)

| Format | Limits | Layout |
|---|---|---|
| Table | 1–50 rows, 1–20 columns | One `rectangle` per cell, 160 × 48 by default (`cellWidth`, `cellHeight` 8–2000). Cells tile without gaps, row by row. Short rows are padded with empty cells. With `header` (default true), the first row has the accent fill and bold labels. |
| Mind map | 1–12 branches, 0–8 children each | Centre: a 220 × 110 `ellipse` with the accent fill and a bold label. Branches: 170 × 60 `rounded-rectangle`s, 280 from the centre, evenly spaced clockwise from the top. Children: 150 × 44 rounded rectangles, 500 from the centre, fanned across 80 % of their branch's slice. Straight connectors run edge to edge. |
| Tree | depth ≤ 6, ≤ 200 nodes | Top-down. Nodes are 150 × 50 rounded rectangles. Leaves sit side by side 174 apart (24 gap), in input order. Each parent is centred over its first and last child. Levels are 130 apart (80 gap). Elbow connectors run from the parent's bottom centre to mid-gap, across, and down to the child's top centre. The root has the accent fill and a bold label. |
| Timeline | 2–50 events | A horizontal axis with an end arrow, from 0 to (n − 1) × spacing + 120 (spacing default 180). Each event has a 16-long tick, 60 + i × spacing from the start, and a 160-wide centred text: `when` on the first line, `label` on the next. Labels alternate above (ending 24 above the axis) and below (starting 24 below). Events read left to right in input order (ADR-013). |
| T-chart | width and height 8–2000 (default 640 × 420) | Two bold centred headings, each half the width. A horizontal rule at 2.5 × fontSize, and a vertical divider from the rule to the bottom. |
| Venn | 2 or 3 sets | Circles of radius r (default 150) with fills `#F8C9C9`, `#C9DDF8` and `#CFF0C9` at opacity 0.6, so overlaps show. Two sets have centres r apart. Three sets sit on an equilateral triangle with sides r, two above and one below. Each set's bold name sits outside its circle, on the side away from the middle. Optional bold title above. |
| Process flow | 2–12 steps | 170 × 70 rounded rectangles, 70 apart, `perRow` per row (default 4). Arrows run between neighbours. Moving to a new row uses an elbow arrow from the bottom of the last box to the top of the next row's first box. |
| Cycle | 3–10 steps | 160 × 64 rounded rectangles on a circle of radius r (default 220), clockwise from the top. An arrow goes from each step to the next, edge to edge, closing the loop. |

## Not in this task

- **Shell UI.** The shell's insert menu, an input form or AI prompt wiring are not included.
- **Templates beyond these four.** A template library (for example lesson-plan frames) would follow the same contract.
- **AI producers.** Agents 3 and 6 should match this table, or call the builders and pass `operations` straight through as a proposal.
