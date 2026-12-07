# Proposal: `teaching-tools/function-graph` custom element (A4-T3)

Status: **Approved (Architect, 2026-12-07, PR #76).** The plugin is implemented against the approved plugin API (`docs/modules/canvas-engine/plugin-api.md`). It is not offered in the shell yet (`TOOL_CATALOGUE`: `engine-only`). Owner: Agent 4.

## What it is

A graph of one to six functions y = f(x) on a pair of axes, of the kind drawn in school maths lessons. Each curve has its own colour, and its equation is written in that colour in the top-left corner. Optional grid lines and numbers sit on the axes. It is drawn entirely through `RenderContext`:

- `rect` for the white paper and the frame;
- `path` for the grid, the axes and the curves;
- `text` for the axis numbers and the equations, as plain text drawn literally.

Code: `frontend/packages/teaching-tools/src/function-graph/`.

## Data, `customVersion: 1`

This refines the §4.7 summary `{ expressions: {expr, color}[], xRange, yRange, showGrid }`:

```ts
{
  expressions: {
    expr: string;
    color: "#RRGGBB";
  }
  []; // 1..6 curves
  xRange: {
    min: number;
    max: number;
  }
  yRange: {
    min: number;
    max: number;
  }
  showGrid: boolean;
}
```

Validation (`FunctionGraphDataSchema`, Zod `strictObject`s; unknown keys are rejected):

- `expr` has 1 to 200 characters and must **compile** (see below). A document with an expression this version cannot read loads as a placeholder; it is not drawn wrongly.
- `color` matches `^#[0-9A-Fa-f]{6}$`. The default palette (`GRAPH_COLORS`) meets 3:1 contrast on white (WCAG 1.4.11).
- Each bound is finite with |bound| ≤ 1,000,000, and `max − min ≥ 0.1`. Saving keeps two decimals (schema §2), so this keeps every saved window valid.

The data describes the graph, not the drawing. The curves are sampled on every render and fitted to the element's box, so resizing never changes `data` (`resize: 'free'`).

## Expressions: a safe parser, no `eval`

`expr` is untrusted input (plugin-api.md §1.6). It is parsed by the package's own hand-written tokenizer and recursive-descent parser (the scientific calculator's, `src/calculator`) and evaluated by walking the syntax tree. There is no `eval`, `Function` or other dynamic code; a test fails if the calculator sources contain them.

- **Grammar:** numbers, `x`, `pi` (or `π`), `e`, `+ − * / ^`, `!`, `%`, brackets, implicit multiplication (`2x`, `3(x+1)`, `2pi x`), and the calculator's functions: `sin cos tan asin acos atan` (also `arcsin …`), `sinh cosh tanh`, `ln`, `log(x)` and `log(x, base)`, `sqrt` (or `√`), `cbrt`, `root(x, n)`, `abs`, `exp`, `nCr`, `nPr`. Angles are in **radians**. A leading `y =` is allowed.
- **Names:** only `x`, `pi` and `e`. Any other name (`y`, `Ans`, `constructor`, `window`) is an error. Lookups never touch JavaScript objects.
- **Bounds:** at most 200 characters and 200 syntax-tree nodes, so the work per sample is bounded.
- **Undefined points** (`sqrt(-1)`, `1/0`, `ln(0)`) are gaps in the curve, not errors.

## Drawing

- **Sampling:** about one sample per world unit of the box width, between 100 and 2,000 per curve. The curve breaks where f is undefined, where it leaves the window, and at jumps: a step that crosses more than the window's height is checked at its midpoint, and if f there is not between the two ends it is a jump (asymptotes such as `tan(x)` at π/2 and `1/x` at 0). Every point is clipped to the window, so nothing is drawn outside the element.
- **Point limit:** at most 6 curves × (2,001 samples + clip points), far below the 100,000 points one `path` call allows.
- **Grid:** 1, 2 or 5 × 10ⁿ spacing, about ten intervals per axis (never more than about 40 lines). Numbers sit along the axes, or along the bottom and left edges when an axis is outside the window.
- **Hit testing:** the default, the whole box (the graph is opaque paper).
- **describe:** "Graph of y = sin(x) and y = cos(x), x from -10 to 10, y from -2 to 2".

## Editing and insertion

- `createFunctionGraphElement({ id, pageId, index, centre, data, width?, height? })` returns a validated element (default 480 × 360) for `engine.commands.insertElements`. One insert is one undo step.
- Edits are `updateElements` with new `data`; invalid data (for example an expression that does not compile) is rejected by the engine and changes nothing.
- **Edit form (`openEditor`, `src/function-graph/editor.ts`):** a double-click, or Enter with the graph selected, opens a form panel under the graph. The panel is 360 CSS px wide at every zoom.
  - Fields: the curves ("Curve n: y =", a colour and Remove; Add curve up to six; at least one curve stays), x from and to, y from and to, and Show grid.
  - Each valid change is written at once, with `updateElements`. One editing session is one undo step ("Edit graph").
  - Invalid input is shown beside its field and is not written. The parser's message appears under the expression, and "Must be at least 0.1 more than From" under a window bound.
  - Esc (handled by the canvas) or Done closes the panel.
  - The panel uses the shared helper `src/editing/panel.ts` (also in the number-line PR, #106; the copies are identical).
- Nothing in the shell inserts the element yet; the catalogue keeps it `engine-only`.

## Not in version 1

Parametric and polar curves, inequalities and shading, points and labels on curves, sliders, equal-aspect locking, and degrees mode. Each would be a new optional field and a `customVersion` bump with a `migrate`.

## Tests

- `src/function-graph/editor.test.ts`: the editor through `openEditor`: writes, one undo step, parser and window errors, adding and removing curves, and Done.
- `src/function-graph/function-graph.test.ts`: the parser and its bounds, undefined points, sampling and clipping, asymptotes (`tan(x)` has 7 branches in [-10, 10], `1/x` has 2), sample bounds, grid steps and the data schema.
- `src/function-graph/function-graph-plugin.test.ts`: through the public entry points only: registration, insert and undo, rejected invalid edits, editing as one undo step, save and load round trip, rendering only through `RenderContext` and inside the box, the point limit with six curves over the widest window, the grid switch, and `describe`.
