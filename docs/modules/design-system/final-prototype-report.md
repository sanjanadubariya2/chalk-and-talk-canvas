# Final consolidated prototype: completion report

Agent 1 (shell and design system) · 2026-11-22 · Status: delivered for product owner review

> **Updated 2026-12-06.** Rounds 1b and 1c were added to the prototype on 2026-12-06, after the product owner approved it as the design reference on 2026-11-22. They are now recorded as backlog tasks (implementation-backlog.md, "Tasks added 2026-12-06"). Their v1 scope is still open (product-owner decision **D1**), and until it is decided they stay "Not available yet" in production. Corrected 2026-12-07 (A1-T16): §5 and §6 now reflect the decisions recorded since this report was written.

The prototype is at `docs/modules/design-system/prototype` and can also be shared as a single file (`npm run build:single` → `dist/index.html`). It contains every existing and agreed feature, plus the features added after the HueCanvas research, organised into one coherent toolbox. Nothing in `frontend/` or any shared contract was changed in this round.

## 1. Research

HueCanvas (huecanvas.app) was examined in a browser on 2026-11-22, covering every dock menu, tool panel, insert option, settings and the file and share menus. It was used as a reference for scope. Its layout, names and visuals were not copied. The capability-by-capability comparison is in the prototype under **Design review → Features and organisation**. In summary:

- **Adopted and adapted:**
  - geometry instruments (ruler, protractor, set square, compass), calculators, function graphs, periodic table, molecules, 3D models;
  - classroom tools (timer, stopwatch, dice, name picker, team points, spotlight, shade);
  - laser pointer, find on board, document camera, screen recording;
  - board file save and open, PNG and SVG export;
  - offline status, low-power mode, multiple interface languages.
- **Adapted to our constraints:**
  - tools grouped by subject rather than by kind;
  - a side dock that a teacher can reach on a flat panel;
  - 44 curated teaching shapes instead of a very large clip-art library.
- **Deferred or excluded, with reasons:**
  - shape uploads, equation editor, step-by-step solving, simulations, quizzes and polls, phone remote, PDF export and version history;
  - attendance is excluded because the product is not school management;
  - handwriting-to-text conversion and smart shape recognition.

## 1a. Insert, Tools and voice round (2026-11-22)

Requested after the first delivery: an Insert option, Maths, Science and Geometry inside Tools with more functionality, speech-to-text, and voice commands such as "start screen recording".

- **Dock:** it is now Select, Pan, Draw, Text, Shapes, **Insert**, **Tools**, Classroom, Media & web and Live lesson. **Tools** holds Maths, Geometry, Science and Geography as tabs, with one search across them.
- **Insert** has five sections:
  - **Formats:** a table (rows × columns, typed cells or a CSV), mind map, tree diagram, process flow, cycle, timeline, kanban, Venn diagram, T-chart, document block, slide (a new page), quiz, poll and chart. Each format is built from a short text outline with a live preview, and the result is ordinary editable shapes, lines and text.
  - **Templates:** KWL, T-chart, Venn, Frayer model, lesson plan, 3-2-1 exit ticket, Cornell notes, storyboard, handwriting lines, week planner and coordinate axes.
  - **Stickers:** 60 emoji and six praise stamps.
  - **Files and web:** picture, **PDF** (each page becomes a board page, rendered in the browser with pdf.js, up to 30 pages), video or sound (with "put this frame on the board"), CSV, a web link and YouTube. Word, Excel and PowerPoint are deferred, and the tray points to the PDF or CSV workaround.
  - **Games:** spin the wheel, word guess, quiz, poll, dice, name picker, team points and timer.
- **Maths:**
  - **Equation solver:** linear and quadratic equations, with every step and a check.
  - **Number tools:** fractions (bars and working), a unit converter, statistics with a bar chart (mean, median, mode, range), a hundred square and a teaching clock (time in words).
  - Plus the earlier calculators, number line and graph.
- **Geometry:**
  - **Instruments:** ruler, protractor, set square, compass and measure.
  - **Triangle solver:** works from SSS, SAS, ASA or a right triangle, finds every side, angle and the area, and draws the triangle to scale.
  - **Area, perimeter and volume:** 11 shapes and solids plus regular polygons, with the formulas and substitutions shown.
  - **Coordinate geometry:** with a graph.
  - **Nets of solids:** fold lines dashed.
  - Plus the earlier 3D solids explorer.
- **Science:** molar mass with percentage composition, lab equipment and circuit symbols, and two in-house simulations: a pendulum (full equation of motion, measured period against the formula, four planets) and a projectile. These are in addition to molecules, the periodic table, solar system and planets.
- **Geography:** a world clock in addition to the world map and globe.
- **Speech:**
  - **Dictation** (Text tray) types what you say onto the page in the interface language.
  - **Live captions** (Live lesson) show speech across the bottom of the screen.
  - Both use the browser's Web Speech API.
- **Voice and typed commands** (microphone button, Ctrl K):
  - An on-device parser turns a phrase into a board action (a tool call) through the same dispatcher the dock uses, so anything it changes can be undone.
  - Examples: "start/stop/pause screen recording", "set a timer for 5 minutes", "open the periodic table", "next page", "go to page 3", "red pen", "chalkboard background", "what is 15 percent of 80", "plot y = x squared", "write …", "add a note saying …", "start captions" and "undo".
  - Hands-free mode only acts on phrases that start with "Board, …".
  - Phrases it does not recognise are refused, never guessed.

**Limits stated in the product:**
- **Speech service:** Chrome and Edge send audio to their speech service, so speech needs the internet, and Firefox does not support it. Commands are understood in English; dictation and captions follow the interface language.
- **Screen recording by voice:** browsers require one tap to choose what to share. The command opens the recorder and starts the request; if the browser refuses without a tap, the window says so.
- **PDF import:** pdf.js runs on the main thread, so the prototype stays one file. Large PDFs pause the page briefly.
- **Single-file size:** the build grew to about 4.8 MB.

## 1b. Canvas-first start and second HueCanvas review (2026-12-06)

**Requested:** the first thing a user sees is a canvas, not the dashboard. Then fill the remaining gaps after another look at HueCanvas.

**Canvas first:**
- Opening the prototype with no address goes straight to the board used last on this device, or to a new blank board ("Untitled board", Paper, dots).
- The Boards screen is the back arrow on the board.

**Saved on this device:**
- Boards are now kept in the browser (IndexedDB), so a reload or a lost connection keeps the lesson.
- The board header shows "Saved on this device" (or "Saving…"). It replaces "Prototype · not saved".
- Settings has "Clear saved data", with a confirmation.
- If the browser blocks storage, the header says "Not saved on this device".
- Saving to an account still needs the backend (A1-T4).

> **Design note (production).** "Saved on this device" is a prototype label only. It must not become production behaviour. In production the server is the source of truth (ADR-020). The save statuses are `saved`, `saving`, `unsaved`, `offline`, `error` and `conflict`, and local storage is used only as a recovery fallback, offered on reopen when it is newer than the server copy.

**From the second HueCanvas review** (the parts that need no login were checked: the pen and eraser panels, Insert, Hue, More, Settings, Menu and File):
- **Draw tray:**
  - Marker, Fading ink (shown for about three seconds and never saved) and Fill (tap a shape, solid or note).
  - A two-colour pen: the stylus's other end, or its eraser button, writes a second colour. When it is off, that end rubs out.
  - Eraser sizes, and "remove all drawing, text or shapes" on a page (undoable).
- **Helpers in Settings:** a palm eraser (a broad touch contact rubs out, on by default) and snap to the grid (moves and new shapes, 32 px).
- **Accessibility in Settings:** easy-read text, high contrast and reduce motion. They change the interface only, never board content.
- **Languages:** Telugu and Kannada join English, Hindi, Tamil and Spanish (navigation, dock and sidebar; native review needed). Speech also uses te-IN and kn-IN.
- **More menu:**
  - **Replay drawing:** the page rebuilds item by item.
  - **Print or save as PDF:** every page on its own sheet, through the browser print dialog, which closes the earlier "PDF export" gap.
  - **Draw on a screen capture:** captures the screen, a window or a tab onto a new page to annotate.

**Deferred, with reasons:**
- **Rubbing out part of a stroke:** the v1 schema erases whole strokes.
- **Hand-drawn look for shapes:** an engine rendering style, not agreed for phase 1.
- **Any board colour:** it would break the tested ink-contrast guarantee of the three surfaces.
- **Drawing over other apps:** needs a desktop app.

**Not reviewed:** HueCanvas features behind its login (simulations, 3D models, Room, Subject resources, Hue AI and games) could not be inspected without an account.

**Verification:**
- The new suite (`prototype/tests/canvas-first-and-gaps.mjs`) passes 24 of 24.
- The regression suite (`prototype/tests/regression.mjs`) passes 32 of 32: routes, all eight trays, pen, shapes, move, eraser and undo, commands opening windows, the sidebar, share, teach mode and phone width.
- Both now live in the prototype folder. The earlier scratch suites were temporary files and have been cleared.

## 1c. Generative teaching tools (2026-12-06)

**Requested:** tools should work from the teacher's input rather than hardcoded examples. For example, the molecule tool should build the structure from a formula. Look for more such gaps and fill them.

Every tool below computes its result from what is typed or chosen. Nothing is a stored picture.

**Molecule builder** (replaces the six preset molecules):
- **Input:** type a name, a molecular formula (C2H6O) or SMILES (CC(=O)O).
- **Parser** (`chem.ts`): reads SMILES with branches, rings, aromatic atoms, charges and brackets, and fills in implicit hydrogens.
- **From a formula alone:** it builds one valid isomer (C2H6O becomes ethanol, C2H4O2 ethanoic acid, C6H6 a benzene ring) and says that other isomers exist.
- **3D model:** VSEPR distance geometry. Bonds and lone pairs set the angles: water 104.5°, ammonia 107°, methane 109.5°, BF3 120°, CO2 180°. Five- and six-domain centres (PCl5, SF6, XeF4) use domain repulsion.
- **Measured against ideal angles:** 0° average error for small molecules, about 1–2° for benzene, glucose and aspirin, and 5° for caffeine, whose fused ring is genuinely strained.
- **Displayed and skeletal formulas:** a structure-drawing layout with rings as regular polygons, fused rings across their shared bond, zigzag chains, and branches placed on the side with more room. They can go on the board as editable lines and labels.
- **Also shown:** molar mass, the shape at each centre (model and ideal angle) and functional groups.

**Science:**
- **Equation balancer:** solves the atom-count (and charge) equations exactly over rationals, for example KMnO4 + 16 HCl, and checks the atoms.
- **Atoms and electrons:** electron configuration for any element or ion (Aufbau order with the Cr and Cu family of exceptions; positive ions lose 4s before 3d), the noble-gas short form, shells and a Bohr diagram.

**Maths:**
- **Graph studio** (replaces Function graph): up to two functions. Any letter becomes a slider, and roots, turning points, the y-intercept and intersections are found numerically. The graph goes on the board as editable ink.
- **Practice question generator:** 11 topics and three levels. Every answer is computed, and the linear equations are verified by substitution in the tests. Answers go on their own page.
- **Prime factors:** a factor tree, index form, HCF and LCM.
- **Sequences:** finds linear, geometric, quadratic or Fibonacci-type rules, with a difference table and any term.
- **Probability tree:** from a bag, with or without replacement, using exact fractions.
- **Written methods:** column addition and subtraction, long multiplication and division, drawn digit by digit with steps.

**Text:** a handwriting tracing sheet from any words, in print or cursive, on four-line paper.

**Verification:**
- `tests/generative-tools.mjs`: 26 of 26 browser checks pass.
- Maths logic: 89 of 89 pass.
- Chemistry: hydrogen counts (caffeine C8H10N4O2), balancing and configurations are checked against known values.
- The earlier suites still pass: regression 32/32 and canvas-first 24/24.

**Limits:**
- Structures are limited to main-group elements and 90 atoms.
- Stereochemistry (wedges, cis/trans) is not drawn.
- The equation balancer does not handle redox half-equations with explicit electrons beyond simple ions.

## 2. Information architecture

| Surface | Purpose |
|---|---|
| Dock (left, right or bottom on phones) | Select, Pan and eight trays: Draw, Text, Shapes, Insert, Tools (Maths, Geometry, Science, Geography tabs), Classroom, Media & web, Live lesson |
| Command bar (Ctrl K, microphone button) | Typed or spoken commands; hands-free mode; recent replies |
| Category tray | The tools of one category. Draw and Text show their options directly. Unavailable tools are folded under "Not available yet", with the reason. |
| Top bars | Board title; undo and redo, find, split screen, sidebar, share, teach, more |
| Bottom bars | Zoom and fit; pages (add, duplicate, delete, move, rename) |
| Sidebar | Properties, Toolbox (search everything), Library (notebooks while teaching), Copilot |
| Tool windows | Floating, draggable, minimisable; each can put its result on the page as editable content |
| Toolbox page | Every feature by category with status, search and an inventory table |
| Settings | Appearance, language, low power, device density, dock side, stylus-only, service status |

A single catalogue (`prototype/src/features.ts`) feeds the dock, the trays, the Toolbox page, the sidebar search and `feature-inventory.md`, so they cannot disagree.

## 3. Feature inventory

Full list: [`feature-inventory.md`](feature-inventory.md), generated from the catalogue.

| Category (ADR-021) | Count |
|---|---:|
| 1. In-app (26 from earlier rounds, 105 added later, plus the YouTube embed) | 132 |
| 2. External service, new tab (search, translate, meeting) | 3 |
| 3. Needs backend or API integration (share link, notebook search) | 2 |
| 4. Deferred, with reason | 14 |
| **Total** | **151** |

(Earlier rounds: 88 in the first delivery, 126 after the Insert, Tools and voice round, 143 after the canvas-first round.)

## 4. Verification

- `tsc --noEmit` is clean, and the single-file build succeeds (about 3 MB, including the 3D library, map data and handwriting fonts).
- **Insert, Tools and voice suite: 46 of 46 checks pass.** It covers:
  - Insert: the table builder at a chosen size; a mind map whose root is the first line; a slide as a new page; the KWL template; stickers and stamps; an honest Office notice.
  - Files: PDF to two board pages; CSV to a table; a video file in the player.
  - Tools: the tabs and the cross-subject search; the solver (linear, and a factorised quadratic); a 3-4-5 triangle; the molar mass of H2O; a pendulum period of about 2.0 s for 1 m; circuit symbols.
  - Classroom: quiz reveal; poll percentages and the chart; the wheel.
  - Commands: timer, next page, background, red pen, "12 × 8 = 96" on the page, opening and closing windows, a recording request with no fake success, refusing an unknown phrase, undo.
  - Microphone and captions: listening or an honest error.
  - Tablet: no horizontal scroll; no runtime errors.
- **Logic checks: 42 of 42 pass.** They cover the solver, command parser, molar mass, triangle solver, CSV and outline parsing.
- **Behaviour suite: 30 of 30 checks pass.** It covers:
  - shapes: 3D cube by drag, pentagon by tap, shape search, resize and rotate handles;
  - maths: measure line in cm; laser not saved; sticky note; calculator precedence (2 + 3 × 4 = 14); scientific calculator in degrees; number line placement; compass arc;
  - pages and boards: duplicate page and undo; split-screen drawing; find on another page; image import; board file round trip;
  - honesty and language: "no link" share state; Hindi interface; offline badge and YouTube offline notice;
  - Copilot: places content only after "Add to board";
  - layout: 56 px dock targets on a flat panel; no horizontal scroll on tablet and phone; no runtime errors.
- **Smoke suite: 46 of 46 checks pass** (one fewer tray, since Maths, Science and Geography moved into Tools). It covers every route, all nine trays, all 21 tool windows, the four sidebar tabs, share export, find, split screen and teach mode.
- Screenshots are in `review/final-prototype-2026-11-22/`: laptop light and dark, flat panel 1920 × 1080, tablet landscape and portrait, phone, Toolbox, inventory, Home, Settings, periodic table and the Design review.
- Defects found and fixed in the second round:
  - a mind map placed its first line under a made-up "Topic" centre;
  - the Insert tray overflowed sideways;
  - "Write …" commands were case-sensitive;
  - the sidebar search listed description matches before name matches;
  - the captions bar ran under the sidebar;
  - the recorder showed a raw error name.
- Defects found and fixed during verification:
  - a hidden sidebar panel took half the sidebar's height and clipped Properties;
  - truncated dock labels on phones;
  - number inputs without accessible names;
  - a missing space in find results;
  - transform handles did not appear after placing a shape.

## 5. Genuinely unavailable features and technical limitations

**Needs a real integration (shown honestly, never faked):**
- **YouTube:** uses the privacy-enhanced embed, which needs network access and a content-security policy that allows it. Where the host blocks it, the window says so, and "Open on YouTube" always works.
- **Google search and Translate:** open Google in a new tab. In-board results need a search or translation API agreement.
- **Join a meeting:** opens the provider's page. In-app calls need a provider SDK.
- **Share a link:** the dialog states that no link is created, because the prototype has no backend. v1 sharing is planned (ADR-019): revocable view links and Copy board. The backend shipped in A3-T9. Production keeps saying "Not available yet" until the share dialog (A1-T7) is merged.
- **Notebook search while teaching:** searches clearly labelled fictional notebooks. Real teacher or institution storage needs the curriculum and storage APIs (A3-T4, A3-T5).

**Prototype limitations:**
- **Renderer:** the canvas is an SVG prototype renderer. Production uses the PixiJS engine (Agent 2, ADR-004). Performance on large boards is not representative.
- **Hosted preview:** the hosted single-file preview runs in a sandbox. It may block embeds, downloads, camera and screen capture. The tools show their error states there. A local `npm run dev` run behaves fully.
- **Translations:** the Hindi, Tamil, Spanish, Telugu and Kannada interface strings (Telugu and Kannada since §1b) cover navigation, the dock and the sidebar. They need review by native speakers. Tool content is English. The v1 language scope is not decided: it is product-owner decision **D2** (A1-T15).
- **Persistence:** boards are kept in this browser only (IndexedDB, §1b). There is no server persistence, and nothing calls a backend.
- **Data:** moon counts and similar facts carry dates. Map boundaries are Natural Earth 1:110m, simplified, and some borders are disputed.

## 6. Decisions and change requests (decided since)

When this report was written, these items were open for the product owner and Lead Architect. All of them have been decided since; two still wait on an assessment or on hardware (below). The records are in `docs/architecture/system-architecture.md` (Decision Log) and `docs/agent-tasks/change-requests.md`.

1. **Typography:** decided in **ADR-015**: Atkinson Hyperlegible Next for UI and body text, Bricolage Grotesque for headings, self-hosted. Inter and Plus Jakarta Sans are removed from `@cat/ui`.
2. **CR-004 → CR-A1-4:** approved with an amendment (**ADR-016**): `'cursive'` plus an optional `handwritingStyle` registry id.
3. **CR-005 → CR-A1-5:** approved and split: more shape values, 3D solids as a teaching-tools element (ADR-022), sticky notes as `shape: 'sticky-note'`, and measured lines as `LineElement.measure`. Production keeps radians.
4. **CR-006 → CR-A1-6:** approved. Recording and document camera belong to Agent 4; link-outs belong to Agent 1.
4a. **CR-007 → CR-A1-7:** speech is behind a feature flag that is off (**ADR-024**) until the privacy assessment is approved. The shell owns the command registry, and Agent 6 only invokes registered intents. Insert-format builders belong to Agent 4.
5. **Flat-panel reach layout:** approved as part of the prototype layout. **ADR-025** extends it to every device size (44 px targets on coarse pointers, 48 px or more at flat-panel density, a UI size setting). Only validation on physical panels is outstanding (A1-T9).
6. **Ink shades and cursive variant:** decided in **ADR-017** (surfaces and theme-aware ink) and **ADR-018** (a background change never recolours content; Improve visibility is optional). Cursive is decided in ADR-016.

Still outstanding from this list: the speech privacy assessment (4a, ADR-024) and validation on physical panels (5, A1-T9). Rounds 1b and 1c raised two new product-owner decisions, D1 (their v1 scope) and D2 (v1 languages).
