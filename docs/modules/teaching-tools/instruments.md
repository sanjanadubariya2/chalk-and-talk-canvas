# Instruments on the canvas (A4-T2)

Status: **Plugin built and tested; the shell does not register it yet** (CR-A4-8). Owner: Agent 4.

`createInstrumentsPlugin()` returns `{ plugin, store, snapProvider }`. `plugin` is a `CanvasPlugin` (plugin-api.md §5.2) with four tools and four overlays: the ruler, the protractor (180°), the set square (45° and 30°-60°) and the compass. The instruments are not persisted (schema §4.7). Their marks are ordinary core elements, a `line` for a straight edge and a `stroke` for an arc, inserted through `EngineCommands` as one undo step each.

## How it works

- **Showing and hiding:**
  - Choosing an instrument's tool shows the instrument in the middle of the view, on the current page.
  - It stays when the teacher switches to another tool, such as the pen, so they can draw along it.
  - Its × button ("Hide ruler") hides it.
  - Positions live in `store`, shared by the tools, the overlays and the snap provider. Nothing is saved.
- **Overlays:**
  - Each instrument is a world layer (`sizing: 'scale'`) that follows its pose, rotated about the layer centre.
  - **Grab areas:** the layer itself lets the pointer through. Only the instrument's body and handles take pointer events, so drawing right next to an edge reaches the canvas (plugin-api.md §8).
  - **DOM:** built with `createElementNS`, `setAttribute` and `textContent` only, with no markup. A test checks that no `<script>`, `<iframe>`, `<object>`, `<embed>` or `<foreignObject>` appears.
- **Snapping (plugin-api.md §5.1):**
  - `snapProvider` covers every visible straight edge: the ruler's measuring edge, the protractor's baseline and the set square's three sides.
  - A gesture that starts within 16 screen pixels of an edge, alongside it, locks to that edge. Every later point is projected onto it, clamped to its ends, so the mark is exactly straight.
  - A gesture that starts elsewhere is never pulled onto an edge.
  - **Status:** the provider is built and tested. It joins `plugin.snapProviders` when the engine accepts snap providers (PR #62). Until then, the pen, line and shape tools do not snap, but the instruments' own tools do.

## Tools

| Tool id | What a drag does |
|---|---|
| `teaching-tools/ruler`, `teaching-tools/protractor`, `teaching-tools/set-square` | **Draw along.** Starting on an instrument edge draws a straight `line` on that edge, from the projected start to the projected end. Starting elsewhere draws a straight line between the two ends. A tap draws nothing. Esc cancels. |
| `teaching-tools/compass` | If the compass is not on the page, a tap places the needle there. Otherwise a drag sweeps the pencil round the needle at the compass's opening, starting in the pointer's direction and following it past half a turn up to a full circle. The arc is a pen `stroke` whose every vertex lies on the circle (`arcPoints`, sagitta at most 0.25 world units). |

**Acceptance (tested):**
- Lines drawn along the ruler are straight to within 0.5 world units; only coordinate rounding (0.01) remains.
- Compass arcs and circles have the correct radius to within 0.05 world units, at every vertex.

## Pointer and keyboard

| Instrument | Pointer | Keys (with the instrument focused) |
|---|---|---|
| All | Drag the body to move it. Drag the ↻ handle to rotate it, snapping to 15° within 2°. Two fingers on the body move and rotate it together (no scaling). | Arrows move 1 unit (Shift: 10). `[` `]` rotate 1° (Shift: to the next 15°). Esc gives focus back to the canvas. |
| Protractor | Drag the arm's handle to read an angle (whole degrees, 0–180). | `,` `.` turn the arm 1° (Shift: 10°). Enter draws the ray from the centre at the arm's reading. |
| Set square | Tap the 45°/30° switch to change the shape. | `K` switches the shape. |
| Compass | Drag the needle to move it. Drag the pencil to open it and turn it. | `+` `−` change the opening by 1 mm (Shift: 1 cm). Enter draws a full circle. Space starts an arc; turn the pencil with `[` `]`, then press Space again to draw it (Esc cancels). |

- **Accessibility (accessibility.md S7):** each instrument is a `role="group"` with `aria-roledescription` and a label that includes its reading, for example "Protractor reading 47 degrees, inner scale 133, rotated 0 degrees". A polite live region repeats the reading at most every 500 ms while it moves.
- **Pointer-only users:** every multi-touch gesture has a single-pointer alternative, the rotate handle (WCAG 2.5.1). Every pointer function has a keyboard alternative (K1), including drawing: the protractor's Enter and the compass's Enter and Space.

## Not done yet

- **CR-A4-8 (Agent 1):**
  - register `createInstrumentsPlugin().plugin` on the board's plugin registry, behind the `teachingTools` flag;
  - put the four tools in the toolbar;
  - link the shell's `A4-T2` catalogue entries to these tool ids;
  - add the E2E spec under `frontend/e2e/specs/teaching-tools/` (A11Y-INST-01 and A11Y-INST-02 in a real browser).

  Until then, `TOOL_CATALOGUE` keeps them `engine-only`.
- **Snap providers:** add `snapProvider` to `plugin.snapProviders` once PR #62 is on `main`.
- **Style:** the overlays' keyboard drawing (protractor Enter, compass Enter and Space) uses the engine's default line and pen style, because `OverlayHost` does not expose the current tool style. The tools use the current style.
- **Not in this PR:**
  - The 360° protractor. The engine supports it; the view draws the 180° one.
  - Inch rulers and scale drawing (1:50). The engine supports both, but the view has no switch yet.
  - Recalibrating the centimetre to a physical screen.
  - The divider (needs a backlog task, CR-003 d).
