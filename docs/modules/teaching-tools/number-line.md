# Number line: `teaching-tools/number-line` (CR-004)

Owner: Agent 4. Data approved in canvas-document-schema §4.7 (CR-004, 2026-12-07); spec in
[`proposals/number-line-custom-element.md`](proposals/number-line-custom-element.md).

## Public API (`@cat/teaching-tools`)

| Export | Use |
|---|---|
| `numberLinePlugin` | `plugins.registerPlugin(numberLinePlugin)` registers the element type and its editor |
| `createNumberLineElement({ id, pageId, index, centre, data?, width?, labelSize? })` | A new element (default 0 to 10, step 1, 600 wide, labels 18 high), for `engine.commands.insertElements`. Throws `RangeError` on invalid data |
| `validateNumberLineData`, `NumberLineDataSchema`, `defaultNumberLineData`, `NUMBER_LINE_LIMITS` | The data rules; the validator explains why a field is rejected (stored ticks, a direction) |
| `describeNumberLine(data)` | "Number line from 0 to 10, marked every 1, with 1 jump: plus 3 from 2 to 5" |
| `numberLineTicks`, `numberLineJump`, `valueToOffset`, … | The pure engine, unchanged |

## Drawing

Through `RenderContext.path` and `text` only (`layout.ts` is the single source of geometry):

- The line runs along local +x from `min` at 0 to `max` at the element width (ADR-013).
- The label size follows the element height. A line without jumps is 2.6 label sizes high. With
  jumps it is 5.6, which leaves room above the line for the hop arcs.
- Major ticks are labelled. When labels would overlap, every k-th is labelled, and every tick
  stays. In fraction mode, the small ticks are labelled too, at 75 % size, when all of them fit.
- Each jump is a quadratic arc above the line in its own colour, with an arrowhead and its change
  ("+3", "−1.5"). The arc's height is capped so that the label stays inside the element.
- Hit-testing covers the line band (ticks and labels) and the arcs, not the empty space above the
  line.

## Editor (`openEditor`)

`src/editing/panel.ts` provides a form panel, shared with the coming function-graph and maths editors.

- **Placement:** an interactive world layer under the element, 360 CSS px wide at every zoom. It
  follows the element.
- **Fields:** From, To, Mark every, Small ticks between marks (0 to 20), Labels (decimals or
  fractions) and Colour. Each jump has From, To and a colour, and there are Add jump and Remove
  jump *n* buttons.
- **Writes:** each valid change is written at once, with `updateElements`. One editing session is
  one undo step ("Edit number line"). Adding the first jump or removing the last one changes the
  height so that the label size stays the same.
- **Invalid input:** shown beside its field in plain words (`aria-invalid`, `aria-describedby`),
  and not written.
- **Closing:** Esc (the canvas closes the editor and takes focus back) or Done.
- **Security:** DOM is built with `createElement` and `textContent` only.

## Change request

**CR-A4-10 (Agent 1):** behind the `teachingTools` flag, register `numberLinePlugin` and add an
insert entry that calls `createNumberLineElement` at the view centre.

## Known gaps

- Label widths are estimated (0.6 × size per character), because `RenderContext` has no text
  metrics. Very long labels in a narrow line can touch.
- There is no Playwright spec until CR-A4-10 is wired.
