# Chalk-and-Talk Canvas: UI/UX prototype (design phase)

Owner: Agent 1 (shell and design system). Status: **approved by the product owner on 2026-11-22 as the design reference** (master-product-definition §2).

> **Reference only.** Production code must not import anything from this directory, copy its SVG stand-in renderer, or ship its fixture data or scripted responses (CLAUDE.md §4, module-boundaries §1.2). The `cat-boundaries/no-prototype` lint rule (A1-T12) rejects such imports. Production rebuilds the layout in `frontend/` against the real engine, API and persistence. This directory is not part of the pnpm workspace and has its own npm lockfile, used only to run the prototype locally.

This is a clickable design prototype, not production code. It is kept outside `frontend/` on purpose, so nothing here is mistaken for a shipped feature. All content is fictional and labelled as prototype data. The Copilot replies are scripted, and the UI says so. Nothing calls a backend.

## Run

```sh
npm install
npm run dev            # http://localhost:5180
npm run build:single   # dist/index.html, one self-contained file for sharing
```

## Generative tools (2026-12-06)

- `src/modules/teaching-tools/chem.ts`: SMILES parser, formula-to-structure builder, VSEPR 3D geometry, 2D structure drawing, exact equation balancing and electron configurations. Windows in `chem-ui.tsx`: Molecule builder, Equation balancer, Atoms and electrons.
- `maths-gen.tsx`: Graph studio (sliders, roots, turning points, intersections), Practice question generator, Prime factors, Sequences, Probability tree, Written methods, Tracing sheet.
- Test: `tests/generative-tools.mjs` (26 checks). The catalogue now lists 151 features.

## Canvas first and second HueCanvas review (2026-12-06)

- Opening the prototype with no address goes straight to a canvas: the last board on this device, or a new blank board. Boards are saved on this device (IndexedDB).
- Draw tray: Marker, Fading ink, Fill, two-colour pen, eraser sizes and remove-all by type. Settings: palm eraser, snap to grid, easy-read, high contrast, reduce motion. Languages: Telugu and Kannada. More menu: Replay drawing, Print or save as PDF, Draw on a screen capture.
- Tests live in `tests/`: `regression.mjs` and `canvas-first-and-gaps.mjs` (run from `frontend/e2e`, which has Playwright), and `gen-inventory.mjs` writes `../feature-inventory.md` (143 features).

## Insert, Tools and voice (2026-11-22, second round)

- **Insert** (dock): formats built from a text outline with live preview (table, mind map, tree, process flow, cycle, timeline, kanban, Venn, T-chart, document, slide, quiz, poll, chart), templates, stickers and stamps, files (picture, PDF via pdf.js, video or sound, CSV), web link and games.
- **Tools** (dock): Maths, Geometry, Science and Geography as tabs with one search. New: equation solver with steps, fractions, unit converter, statistics, hundred square, teaching clock, triangle solver, area and volume, coordinate geometry, nets, molar mass, lab and circuit symbols, pendulum and projectile simulations, world clock.
- **Speech**: dictation, live captions, and a command bar (Ctrl K or the microphone button) for typed or spoken commands, including "start screen recording". Commands are parsed on the device (`src/modules/shell/commands.ts`) and run through the board's launch dispatcher.
- New dependency: pdfjs-dist 4.4.168 (Apache-2.0).

## Final consolidated prototype (2026-11-22)

The whole product in one prototype, organised by teaching category. Start at **Toolbox** (`#toolbox`) or open any board.

- **One feature catalogue:** `src/features.ts` drives the dock trays, the Toolbox page, the sidebar Toolbox tab and `../feature-inventory.md` (151 features, each marked Existing, New, Needs integration or Deferred, with a reason). Regenerate the inventory after editing the catalogue.
- **Dock:** Select, Pan, then Draw, Text, Shapes, Maths, Science, Geography, Classroom, Media & web, Live lesson. Each opens a tray.
- **Sidebar:** Properties (selection, size in cm, rotation, page background for this page or all pages), Toolbox, Library (notebook search while teaching), Copilot.
- **Tool windows:** 21 floating windows (calculators, number line, graph, timer, molecules, planets, world map, periodic table, YouTube, recording, document camera and more). Each can put its result on the page.
- **Honest integrations:** YouTube, search, translate, meeting, share link and notebook search say exactly what they do. Nothing claims a connection that does not exist.
- **Checks:** a behaviour suite (30 checks) and a smoke suite (47 checks) ran against `dist/index.html`; screenshots are in `../review/final-prototype-2026-11-22/`.
- **Completion report:** `../final-prototype-report.md`.

New dependencies (prototype only): three, d3-geo, topojson-client, world-atlas (Natural Earth, public domain), @fontsource/playpen-sans and @fontsource/playwrite-gb-j (SIL OFL).

## Revision 2026-11-22 (Slate approved)

- **App appearance:** Light, Dark or Auto (Prototype settings, or the board's More menu). Chalkboard is no longer an app theme.
- **Page background:** per page, from the brush button on a board. Surface: Paper, Graphite or Chalkboard. Pattern: Plain, Dots, Grid, Lines or Staff. It is independent of app appearance, undoable, and never edits content. The picker warns how many items would be hard to see on each surface.
- **Ink:** the palette is a set of slots (Default, Red, Blue, Green, Orange, Purple, Yellow, plus a custom colour), each with a shade for light pages and one for dark pages. New ink stores the resolved hex, so a later background change never recolours it. Default ink: charcoal on Paper, near-white on Graphite, warm white on Chalkboard.
- **Typed text:** Regular (default), Print (Playpen Sans) or Cursive (Playwrite GB J), with size, colour and alignment. Select a text box to restyle it. The handwriting fonts are bundled (@fontsource, SIL OFL), so they work offline.
- **Handwriting:** Pen and Highlighter with stylus pressure where the hardware reports it. Strokes are elements: select, move, erase, undo. There is no handwriting recognition.
- **Typography:** Atkinson Hyperlegible Next and Bricolage Grotesque remain a documented proposal, not frozen tokens.

## What to review

Open **Design review** in the app (`#review`). It holds:
- the three explored directions and the recommendation (Slate)
- the tokens, with a live WCAG contrast table for all three themes
- the component inventory and a live gallery
- links to the five screens
- the responsive rules, and the touch and stylus rules
- the mapping from design elements to package owners
- the decisions needed from the product owner

## What carries into production

| Prototype file | Becomes |
|---|---|
| `src/modules/ui/tokens.css` | `@cat/ui` tokens (A1-T2), used unchanged |
| `tailwind.config.ts` | the `@cat/ui` Tailwind preset |
| `src/modules/ui/ui.css`, `src/modules/ui/index.tsx` | the visual spec for the `@cat/ui` primitives (rebuilt with tests on Radix) |
| everything else | reference only; feature agents build the real versions in their own packages |

The canvas here is SVG, written only to explore the interaction model. The production renderer follows ADR-004.
