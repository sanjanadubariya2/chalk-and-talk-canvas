# Catalogue gap list: entries that are not available

Owner: Agent 1. Written 2026-12-07 as input for the requirement traceability matrix. It is documentation only; it changes no code and decides nothing. V1 scope is decided by the product owner and the Architect.

## What this covers

- **Snapshot.** The list covers every entry of `frontend/apps/web/src/catalogue/catalogue.ts` whose status is not `available`. The catalogue was evaluated as code, not read by eye, so ids, names, statuses and reasons are copied exactly.
  - **Version.** It is the catalogue at the head of the queued A1-T14 chain: PR #128, `1ba53af`, which stacks #95 → #96 → #102 → #115 → #120 → #125 → #126 → #128.
  - **Counts there.** 151 entries: 36 available, 103 not available and 12 deferred. This list has 115 rows.
  - **On `main` (`9bee8df`).** Only 7 entries are available, and each of them is also available at #128. Every row here is therefore also not available on `main`.
  - **After #133.** #133 is a sibling of #126 in the queue. It makes `image` available.
- **Line references** are to files on `main` at `9bee8df`:

  | Key | File |
  |---|---|
  | MPD | `docs/architecture/master-product-definition.md` |
  | BL | `docs/agent-tasks/implementation-backlog.md` |
  | DP | `docs/agent-tasks/delivery-plan.md` |
  | CRL | `docs/agent-tasks/change-requests.md` |
  | T1, T2, T4, T5 | `docs/agent-tasks/agent-1-shell-design-system.md`, `agent-2-canvas-engine.md`, `agent-4-teaching-tools.md`, `agent-5-curriculum-documents.md` |

- **"Open PR"** means a PR open on 2026-12-07 that implements all or part of the entry. "None" means no open PR implements it.

## How V1 is decided here

| V1 value | Rule |
|---|---|
| **Yes** | A line in the MPD, or a backlog task line or task scope, names the feature. That task is in Phases 2 to 5, which the product owner approved (BL l.151), and it is not marked D1 or (d). |
| **Yes, behind a flag that stays off** | The feature is a V1 task, but MPD l.145 and l.185 keep it behind the `speech` flag until ADR-024 is approved. |
| **Unclear: D1 / D2** | The backlog puts the feature inside that open product-owner decision (BL l.121, l.129–131; DP l.215–216). |
| **Unclear** | No MPD or backlog line settles it. The deciding line is quoted. In most of these cases the only attribution is the catalogue's own `owner` field, which Agent 1 set in A1-T6, not the Architect. |
| **No (deferred)** | MPD §5 or a backlog line marked (d) defers it. |

The prototype alone does not make a feature V1. MPD l.27 makes the prototype the reference for "layout, structure, navigation, tool placement and visual experience". MPD l.17 says a feature that exists only in the prototype "is not implemented". It does not say every prototype feature is in scope.

## Counts

All 115 entries, by V1 value:

| V1 | Entries |
|---|---:|
| Yes | 48 |
| Yes, behind a flag that stays off | 3 |
| Unclear | 24 |
| Unclear: D1 | 27 |
| Unclear: D2 | 1 |
| No (deferred) | 12 |

**V1-required and not available: 51** (the two "Yes" rows above). 30 of them have an open PR that implements them in full or in part; 21 have none.

By owning agent (the agent of the backlog task that owns the feature):

| Owner | Yes | Yes, flag off | Total | Entries |
|---|---:|---:|---:|---|
| Agent 1 | 6 | 3 | 9 | `dictation`, `web-link`, `captions`, `replay`, `split`, `share-link`, `export-pdf`, `voice-commands`, `ink-aware` |
| Agent 2 | 6 | 0 | 6 | `stylus-only`, `text-styles`, `zoom`, `export-image`, `board-file`, `offline` |
| Agent 3 | 1 | 0 | 1 | `versions` |
| Agent 4 | 28 | 0 | 28 | `equation`, `shapes-3d`, `templates-insert`, `media-file`, `graph`, `calculator`, `scientific`, `ruler`, `protractor`, `set-square`, `compass`, `solids-explorer`, `nets`, `molecules`, `planet-3d`, `pendulum`, `projectile`, `globe`, `timer`, `stopwatch`, `dice`, `picker`, `points`, `spotlight`, `shade`, `record`, `doccam`, `screen-capture` |
| Agent 5 | 5 | 0 | 5 | `image`, `pdf-import`, `worksheet`, `courses`, `reader` |
| Agent 6 | 2 | 0 | 2 | `copilot`, `ai-preview` |

By who must act next. Many Agent 4 and Agent 5 features are built in their packages and wait only on a merge or on Agent 1's wiring (DP l.90):

| Next action | Entries | Which |
|---|---:|---|
| Agent 1 | 15 | `stylus-only`, `text-styles`, `shapes-3d`, `templates-insert`, `web-link`, `calculator`, `scientific`, `nets`, `timer`, `stopwatch`, `split`, `zoom`, `voice-commands`, `ink-aware`, `offline` |
| Agent 1 (build, flag off); Product owner (ADR-024) | 2 | `dictation`, `captions` |
| Agent 2 | 1 | `replay` |
| Agent 5 | 2 | `pdf-import`, `worksheet` |
| Architect | 3 | `media-file`, `screen-capture`, `versions` |
| Architect (merge #71), then Agent 1 | 1 | `export-pdf` |
| Architect (merge) | 2 | `image`, `courses` |
| Architect (merge), then Agent 1 | 23 | `equation`, `graph`, `ruler`, `protractor`, `set-square`, `compass`, `solids-explorer`, `molecules`, `planet-3d`, `pendulum`, `projectile`, `globe`, `dice`, `picker`, `points`, `spotlight`, `shade`, `record`, `doccam`, `export-image`, `board-file`, `share-link`, `reader` |
| Product owner (ADR-009) | 2 | `copilot`, `ai-preview` |

## The list

### Draw

| # | Entry | Status and reason (catalogue text) | V1 | Source | Owner (agent · backlog ID) | Waiting on | Open PR |
|---:|---|---|---|---|---|---|---|
| 1 | `laser` Laser pointer | Not available: Not connected to the board canvas yet. | Unclear | MPD l.27 (§2.1): the prototype "defines the layout, structure, navigation, tool placement and visual experience. Production reproduces them." No backlog task or task scope names it: A2-T3's tool list (T2 l.82) does not include it. | Agent 2 · A2-T3 (catalogue attribution only) | An Architect decision on scope and owner | None |
| 2 | `clear` Clear page | Not available: Not connected to the board canvas yet. | Unclear | MPD l.27 (§2.1): the prototype "defines the layout, structure, navigation, tool placement and visual experience. Production reproduces them." No backlog task or task scope names it: A2-T3's tool list (T2 l.82) does not include it. | Agent 2 · A2-T3 (catalogue attribution only) | An Architect decision on scope and owner | None |
| 3 | `stylus-only` Stylus-only drawing (palm rejection) | Not available: Not available until the board canvas supports pen input. | Yes | BL l.64 (A2-T2 acceptance: "palm rejection"); MPD l.83 (§3.5, ADR-025) | Agent 2 · A2-T2 (Done, BL l.64) | The engine already routes touch to pan once a pen is seen (`touchPolicy: 'auto'`, input-router.ts l.17–19). The catalogue reason looks stale. Agent 1 must verify it on the board and decide whether a setting is needed. Real pens need A1-T9 hardware. | None |
| 4 | `smart-shapes` Smart shape recognition | Deferred: Needs a shape-recognition model, which isn’t planned for this version. | No (deferred) | MPD l.162 (§5): "Handwriting recognition and smart shapes."; BL l.142 (d) | Deferred (Agent 2 when un-deferred, BL l.142) | — | None |
| 5 | `handwriting-recognition` Handwriting to text | Deferred: Needs a handwriting-recognition model or service, which is not in the agreed scope. Handwriting stays as ink. | No (deferred) | MPD l.162 (§5): "Handwriting recognition and smart shapes."; BL l.142 (d) | Deferred (Agent 2 when un-deferred, BL l.142) | — | None |
| 6 | `marker` Marker | Not available: Not connected to the board canvas yet. | Unclear: D1 | BL l.129: "A2-T8 \| Ink behaviours (**D1**): marker, fading ink (never persisted), two-colour pen, palm eraser, snap to grid … Blocked: D1"; DP l.215: "Not built." | Agent 2 · A2-T8 (the catalogue says A2-T3 or A2-T2: a mismatch) | Product-owner decision D1 | None |
| 7 | `fading` Fading ink | Not available: Not connected to the board canvas yet. | Unclear: D1 | BL l.129: "A2-T8 \| Ink behaviours (**D1**): marker, fading ink (never persisted), two-colour pen, palm eraser, snap to grid … Blocked: D1"; DP l.215: "Not built." | Agent 2 · A2-T8 (the catalogue says A2-T3 or A2-T2: a mismatch) | Product-owner decision D1 | None |
| 8 | `fill` Fill | Not available: Not connected to the board canvas yet. | Unclear | MPD l.27 (§2.1): the prototype "defines the layout, structure, navigation, tool placement and visual experience. Production reproduces them." No backlog task or task scope names it: A2-T3's tool list (T2 l.82) does not include it. | Agent 2 · A2-T3 (catalogue attribution only) | An Architect decision on scope and owner | None |
| 9 | `two-colour` Two-colour pen | Not available: Not available until the board canvas supports pen input. | Unclear: D1 | BL l.129: "A2-T8 \| Ink behaviours (**D1**): marker, fading ink (never persisted), two-colour pen, palm eraser, snap to grid … Blocked: D1"; DP l.215: "Not built." | Agent 2 · A2-T8 (the catalogue says A2-T3 or A2-T2: a mismatch) | Product-owner decision D1 | None |
| 10 | `eraser-options` Eraser sizes and remove all by type | Not available: Not connected to the board canvas yet. | Unclear | MPD l.27 (§2.1): the prototype "defines the layout, structure, navigation, tool placement and visual experience. Production reproduces them." No backlog task or task scope names it: A2-T3's tool list (T2 l.82) does not include it. | Agent 2 · A2-T3 (catalogue attribution only) | An Architect decision on scope and owner | None |
| 11 | `partial-erase` Rub out part of a stroke | Deferred: The eraser removes whole strokes in this version. | No (deferred) | BL l.142: "`partial-erase` (d)". The MPD does not list it. | Deferred (Agent 2 when un-deferred, BL l.142) | — | None |
| 12 | `palm-eraser` Palm eraser | Not available: Not available until the board canvas supports pen input. | Unclear: D1 | BL l.129: "A2-T8 \| Ink behaviours (**D1**): marker, fading ink (never persisted), two-colour pen, palm eraser, snap to grid … Blocked: D1"; DP l.215: "Not built." | Agent 2 · A2-T8 (the catalogue says A2-T3 or A2-T2: a mismatch) | Product-owner decision D1 | None |

### Text

| # | Entry | Status and reason (catalogue text) | V1 | Source | Owner (agent · backlog ID) | Waiting on | Open PR |
|---:|---|---|---|---|---|---|---|
| 13 | `text-styles` Regular, Print and Cursive styles | Not available: Not available until the board canvas supports handwriting text. | Yes | MPD l.45 (§3.2, Confirmed): "Board text styles are **Regular**, **Print** … and **Cursive**" | Agent 2 · A2-T6 (engine merged, #68); Agent 1 for fonts and the style control | Board fonts (#102) and a style control in the text tray or the Properties tab (no PR). The catalogue reason ("until the board canvas supports handwriting text") is stale since #68. | #102 (fonts only; in the A1-T14 chain) |
| 14 | `text-format` Size, colour, alignment, bold, italic, underline | Not available: The Properties tab for changing a selected item isn’t built yet. | Unclear | MPD l.32 (§2.3) names the Properties tab: "A right sidebar with the Properties, Toolbox, Library and Copilot tabs." No source lists the formatting controls it must offer. | Agent 1 · A1-T6 (recorded Done, BL l.47; no open task covers the Properties tab content) | An Architect decision on the task for the Properties tab content | None |
| 15 | `symbols` Maths and science symbols | Not available: Not connected to the board canvas yet. | Unclear | MPD l.27 (§2.1): the prototype "defines the layout, structure, navigation, tool placement and visual experience. Production reproduces them." No backlog task or task scope names it: A2-T3's tool list (T2 l.82) does not include it. | Agent 2 · A2-T3 (catalogue attribution only) | An Architect decision on scope and owner | None |
| 16 | `equation` Equation editor (LaTeX) | Not available: Not available until the board canvas supports the equation editor. | Yes | BL l.97: "A4-T5 \| Math/LaTeX element" (Phase 5, approved BL l.151) | Agent 4 · A4-T5 | Merge of #60 and #109, then shell wiring through `BOARD_PLUGINS` (Agent 1, DP l.90) | #60 (plugin), #109 (editor) |
| 17 | `dictation` Dictation (speech to text) | Not available: Speech features stay off until their privacy review is complete. | Yes, behind a flag that stays off | BL l.54 (A1-T13, behind the `speech` flag, off); MPD l.145: "**Behind a feature flag, off**, until the audio, retention and privacy assessment is approved (ADR-024)"; MPD l.185 (§7.6) | Agent 1 · A1-T13 | ADR-024 (product owner) before the flag can turn on; A1-T13 not started | None |
| 18 | `tracing` Handwriting tracing sheet | Not available: This insert format isn’t built yet. | Unclear | No backlog task or task scope names it. A4-T10's scope (T4 l.162) is "table, mind map, tree, process flow, cycle, timeline, Venn, T-chart and templates". | Agent 4 · A4-T10 (catalogue attribution only) | An Architect decision on scope and owner | None |

### Shapes

| # | Entry | Status and reason (catalogue text) | V1 | Source | Owner (agent · backlog ID) | Waiting on | Open PR |
|---:|---|---|---|---|---|---|---|
| 19 | `shapes-3d` 3D shape library | Not available: Not available until the board canvas supports 2D drawings of solids. | Yes | MPD l.122 (§4.4, Type 1): "Cube, cuboid, cone, cylinder, sphere, pyramids, prisms; hidden edges dashed; nets … Planned (A4-T7)" | Agent 4 · A4-T7 (Done, #36) | Shell wiring: a `BOARD_PLUGINS` entry plus a dock or tray entry (Agent 1, DP l.90) | None |
| 20 | `shape-style` Fill, outline and dashed styles | Not available: The Properties tab for changing a selected item isn’t built yet. | Unclear | MPD l.32 (§2.3) names the Properties tab: "A right sidebar with the Properties, Toolbox, Library and Copilot tabs." No source lists the formatting controls it must offer. | Agent 1 · A1-T6 (recorded Done, BL l.47; no open task covers the Properties tab content) | An Architect decision on the task for the Properties tab content | None |
| 21 | `custom-shapes` Upload your own shapes and icons | Deferred: Uploading your own shapes isn’t planned for this version. | No (deferred) | MPD l.163 (§5): "Uploading shapes or SVG files." | Deferred (Agent 2 when un-deferred, BL l.142) | — | None |
| 22 | `hand-drawn` Hand-drawn look for shapes | Deferred: Not planned for this version. | No (deferred) | BL l.142: "`hand-drawn` (d)". The MPD does not list it. | Deferred (Agent 2 when un-deferred, BL l.142) | — | None |

### Insert

| # | Entry | Status and reason (catalogue text) | V1 | Source | Owner (agent · backlog ID) | Waiting on | Open PR |
|---:|---|---|---|---|---|---|---|
| 23 | `image` Picture from device | Not available: Not available until the board canvas supports image import. | Yes | MPD l.131 (§4.5): "PDF and image import go onto the canvas (Planned, Agent 5)."; BL l.105 (A5-T2) | Agent 5 · A5-T2 (package merged, #40 and #70); Agent 1 for wiring (CR-A5-11) | Merge of #133 after #125 | #133 (makes it available) |
| 24 | `office-files` Word, Excel and PowerPoint files | Deferred: Needs a document conversion service. Save the file as PDF from Office instead; CSV tables import directly. | No (deferred) | MPD l.159 (§5): "Office file conversion."; BL l.147 | Deferred, not in V1 (BL l.147) | — | None |
| 25 | `builder-kanban` Kanban board | Not available: This insert format isn’t built yet. | Unclear | No backlog task or task scope names it. A4-T10's scope (T4 l.162) is "table, mind map, tree, process flow, cycle, timeline, Venn, T-chart and templates". | Agent 4 · A4-T10 (catalogue attribution only) | An Architect decision on scope and owner | None |
| 26 | `builder-doc` Document block | Not available: This insert format isn’t built yet. | Unclear | No backlog task or task scope names it. A4-T10's scope (T4 l.162) is "table, mind map, tree, process flow, cycle, timeline, Venn, T-chart and templates". | Agent 4 · A4-T10 (catalogue attribution only) | An Architect decision on scope and owner | None |
| 27 | `builder-slide` Slide | Not available: This insert format isn’t built yet. | Unclear | No backlog task or task scope names it. A4-T10's scope (T4 l.162) is "table, mind map, tree, process flow, cycle, timeline, Venn, T-chart and templates". | Agent 4 · A4-T10 (catalogue attribution only) | An Architect decision on scope and owner | None |
| 28 | `templates-insert` Templates | Not available: This insert format isn’t built yet. | Yes | BL l.92 (A4-T10: "… timeline, templates"); T4 l.162 | Agent 4 · A4-T10 (builders merged, #39) | Shell wiring. #115 wired tables and diagrams but left Templates "Not available yet". | None |
| 29 | `stickers` Stickers and emoji | Not available: This insert format isn’t built yet. | Unclear | No backlog task or task scope names it. A4-T10's scope (T4 l.162) is "table, mind map, tree, process flow, cycle, timeline, Venn, T-chart and templates". | Agent 4 · A4-T10 (catalogue attribution only) | An Architect decision on scope and owner | None |
| 30 | `pdf-import` PDF document | Not available: Not available until the board canvas supports PDF import. | Yes | MPD l.131 (§4.5): "PDF and image import go onto the canvas (Planned, Agent 5)."; BL l.104 (A5-T3) | Agent 5 · A5-T3 (package merged, #37 and #70); Agent 1 for wiring (CR-A5-11) | Agent 5's real-backend E2E, which turns `pdfImport` on (DP l.174). Then the "PDF document" input (CR-A5-11 step 2, Agent 1). | #133 (the documents plugin registers once `pdfImport` is on); #92 (the Library reader adds PDF pages); #108 |
| 31 | `media-file` Video or sound from device | Not available: This tool isn’t built yet. | Yes | BL l.143: "Insert: `media-file`; Live lesson: `screen-capture` \| A4-T9". Neither is marked D1 or (d) (BL l.121). **Conflict:** #74 says both "are outside its backlog scope" (T4 l.158). | Agent 4 · A4-T9 (assignment disputed in #74) | The Architect to settle the A4-T9 scope | None |
| 32 | `csv-import` Spreadsheet (CSV) | Not available: This insert format isn’t built yet. | Unclear | No backlog task or task scope names it. A4-T10's scope (T4 l.162) is "table, mind map, tree, process flow, cycle, timeline, Venn, T-chart and templates". | Agent 4 · A4-T10 (catalogue attribution only) | An Architect decision on scope and owner | None |
| 33 | `web-link` Web link | Not available: Opening outside services isn’t available yet. | Yes | MPD l.143 (§4.6): "Web link on the board \| 2. External service, new tab"; T1 l.209 (A1-T10) | Agent 1 · A1-T10 (#49 merged without this entry) | Agent 1, not started | None |

### Tools: Maths

| # | Entry | Status and reason (catalogue text) | V1 | Source | Owner (agent · backlog ID) | Waiting on | Open PR |
|---:|---|---|---|---|---|---|---|
| 34 | `number-line` Number line | Not available: The number line can’t be placed on the board yet. | Unclear | Conflicting sources. BL l.130 lists the number line in A4-T11 under **D1**, and BL l.121 says D1 tasks "stay 'Not available yet' … until the product owner decides their v1 scope". DP l.156 assigns it: "**Number line (CR-004):** implement the plugin. The proposal is approved alongside this plan." DP l.5 says the plan "does not change scope". | Agent 4 · A4-T11 / CR-004 | Merge of #106, plus a ruling on D1 versus DP l.156, then shell wiring | #106 |
| 35 | `graph` Graph studio | Not available: Not available until the board canvas supports graphs on the board. | Yes | MPD l.126 (§4.4): "function graphs and maths tools (Planned, Agent 4)"; BL l.96 (A4-T3) | Agent 4 · A4-T3 | Merge of #52 and #107, then shell wiring (Agent 1) | #52 (plugin), #107 (editor) |
| 36 | `calculator` Calculator | Not available: The calculator window isn’t available yet. | Yes | MPD l.126 (§4.4): "calculators … (Planned, Agent 4)"; BL l.89 (A4-T6 widgets) | Agent 4 · A4-T6 (widgets merged, #50) | Shell wiring of the widget in a tool window (Agent 1, DP l.90) | None |
| 37 | `scientific` Scientific calculator | Not available: The calculator window isn’t available yet. | Yes | MPD l.126 (§4.4): "calculators … (Planned, Agent 4)"; BL l.89 (A4-T6 widgets) | Agent 4 · A4-T6 (widgets merged, #50) | Shell wiring of the widget in a tool window (Agent 1, DP l.90) | None |
| 38 | `solver` Equation solver, step by step | Not available: This tool isn’t built yet. | Unclear: D1 | BL l.130: "A4-T11 \| Generative and classroom teaching tools (**D1** for the 2026-12-06 additions)"; BL l.121; DP l.215: "Not built." | Agent 4 · A4-T11 | Product-owner decision D1 | None |
| 39 | `fractions` Fractions | Not available: This tool isn’t built yet. | Unclear: D1 | BL l.130: "A4-T11 \| Generative and classroom teaching tools (**D1** for the 2026-12-06 additions)"; BL l.121; DP l.215: "Not built." | Agent 4 · A4-T11 | Product-owner decision D1 | None |
| 40 | `units` Unit converter | Not available: This tool isn’t built yet. | Unclear: D1 | BL l.130: "A4-T11 \| Generative and classroom teaching tools (**D1** for the 2026-12-06 additions)"; BL l.121; DP l.215: "Not built." | Agent 4 · A4-T11 | Product-owner decision D1 | None |
| 41 | `stats` Statistics and charts | Not available: This tool isn’t built yet. | Unclear: D1 | BL l.130: "A4-T11 \| Generative and classroom teaching tools (**D1** for the 2026-12-06 additions)"; BL l.121; DP l.215: "Not built." | Agent 4 · A4-T11 | Product-owner decision D1 | None |
| 42 | `hundred` Hundred square | Not available: This tool isn’t built yet. | Unclear: D1 | BL l.130: "A4-T11 \| Generative and classroom teaching tools (**D1** for the 2026-12-06 additions)"; BL l.121; DP l.215: "Not built." | Agent 4 · A4-T11 | Product-owner decision D1 | None |
| 43 | `clock` Teaching clock | Not available: This tool isn’t built yet. | Unclear: D1 | BL l.130: "A4-T11 \| Generative and classroom teaching tools (**D1** for the 2026-12-06 additions)"; BL l.121; DP l.215: "Not built." | Agent 4 · A4-T11 | Product-owner decision D1 | None |
| 44 | `practice` Practice question generator | Not available: This tool isn’t built yet. | Unclear: D1 | BL l.130: "A4-T11 \| Generative and classroom teaching tools (**D1** for the 2026-12-06 additions)"; BL l.121; DP l.215: "Not built." | Agent 4 · A4-T11 | Product-owner decision D1 | None |
| 45 | `factors` Prime factors, HCF and LCM | Not available: This tool isn’t built yet. | Unclear: D1 | BL l.130: "A4-T11 \| Generative and classroom teaching tools (**D1** for the 2026-12-06 additions)"; BL l.121; DP l.215: "Not built." | Agent 4 · A4-T11 | Product-owner decision D1 | None |
| 46 | `sequence` Sequences | Not available: This tool isn’t built yet. | Unclear: D1 | BL l.130: "A4-T11 \| Generative and classroom teaching tools (**D1** for the 2026-12-06 additions)"; BL l.121; DP l.215: "Not built." | Agent 4 · A4-T11 | Product-owner decision D1 | None |
| 47 | `probtree` Probability tree | Not available: This tool isn’t built yet. | Unclear: D1 | BL l.130: "A4-T11 \| Generative and classroom teaching tools (**D1** for the 2026-12-06 additions)"; BL l.121; DP l.215: "Not built." | Agent 4 · A4-T11 | Product-owner decision D1 | None |
| 48 | `written` Written methods | Not available: This tool isn’t built yet. | Unclear: D1 | BL l.130: "A4-T11 \| Generative and classroom teaching tools (**D1** for the 2026-12-06 additions)"; BL l.121; DP l.215: "Not built." | Agent 4 · A4-T11 | Product-owner decision D1 | None |

### Tools: Geometry

| # | Entry | Status and reason (catalogue text) | V1 | Source | Owner (agent · backlog ID) | Waiting on | Open PR |
|---:|---|---|---|---|---|---|---|
| 49 | `ruler` Ruler (scale) | Not available: Not available until the board canvas supports the instruments. | Yes | MPD l.126 (§4.4): "instruments (ruler, protractor, set square, compass)"; BL l.90 (A4-T2) | Agent 4 · A4-T2 | Merge of #82, then shell wiring: a `BOARD_PLUGINS` entry plus tools in the dock (Agent 1) | #82 |
| 50 | `protractor` Protractor | Not available: Not available until the board canvas supports the instruments. | Yes | MPD l.126 (§4.4): "instruments (ruler, protractor, set square, compass)"; BL l.90 (A4-T2) | Agent 4 · A4-T2 | Merge of #82, then shell wiring: a `BOARD_PLUGINS` entry plus tools in the dock (Agent 1) | #82 |
| 51 | `set-square` Set square | Not available: Not available until the board canvas supports the instruments. | Yes | MPD l.126 (§4.4): "instruments (ruler, protractor, set square, compass)"; BL l.90 (A4-T2) | Agent 4 · A4-T2 | Merge of #82, then shell wiring: a `BOARD_PLUGINS` entry plus tools in the dock (Agent 1) | #82 |
| 52 | `compass` Compass | Not available: Not available until the board canvas supports the instruments. | Yes | MPD l.126 (§4.4): "instruments (ruler, protractor, set square, compass)"; BL l.90 (A4-T2) | Agent 4 · A4-T2 | Merge of #82, then shell wiring: a `BOARD_PLUGINS` entry plus tools in the dock (Agent 1) | #82 |
| 53 | `measure` Measure distance | Not available: Not available until the board canvas supports the instruments. | Unclear | No backlog task or task scope names it. MPD l.126 lists the instruments as "ruler, protractor, set square, compass"; A4-T2's scope (T4 l.85–89) has no measuring tool; #82 does not add one. | Agent 4 · A4-T2 (catalogue attribution only) | An Architect decision on scope and owner | None |
| 54 | `solids-explorer` 3D solids explorer | Not available: Interactive 3D models aren’t available yet. | Yes | MPD l.123 (§4.4, Type 2): "Solids explorer, molecules, planets, globe … Planned (A4-T4)"; BL l.93 | Agent 4 · A4-T4 | Merge of #101, then shell wiring (CR-A4-9, recorded in #98, Agent 1) | #101 |
| 55 | `triangle` Triangle solver | Not available: This tool isn’t built yet. | Unclear: D1 | BL l.130: "A4-T11 \| Generative and classroom teaching tools (**D1** for the 2026-12-06 additions)"; BL l.121; DP l.215: "Not built." | Agent 4 · A4-T11 | Product-owner decision D1 | None |
| 56 | `mensuration` Area, perimeter and volume | Not available: This tool isn’t built yet. | Unclear: D1 | BL l.130: "A4-T11 \| Generative and classroom teaching tools (**D1** for the 2026-12-06 additions)"; BL l.121; DP l.215: "Not built." | Agent 4 · A4-T11 | Product-owner decision D1 | None |
| 57 | `coordinates` Coordinate geometry | Not available: This tool isn’t built yet. | Unclear: D1 | BL l.130: "A4-T11 \| Generative and classroom teaching tools (**D1** for the 2026-12-06 additions)"; BL l.121; DP l.215: "Not built." | Agent 4 · A4-T11 | Product-owner decision D1 | None |
| 58 | `nets` Nets of solids | Not available: Not available until the board canvas supports 2D drawings of solids. | Yes | MPD l.122 (§4.4, Type 1): "Cube, cuboid, cone, cylinder, sphere, pyramids, prisms; hidden edges dashed; nets … Planned (A4-T7)" | Agent 4 · A4-T7 (Done, #36) | Shell wiring: a `BOARD_PLUGINS` entry plus a dock or tray entry (Agent 1, DP l.90) | None |

### Tools: Science

| # | Entry | Status and reason (catalogue text) | V1 | Source | Owner (agent · backlog ID) | Waiting on | Open PR |
|---:|---|---|---|---|---|---|---|
| 59 | `molecules` Molecule builder | Not available: Interactive 3D models aren’t available yet. | Yes | MPD l.123 (§4.4, Type 2): "Solids explorer, molecules, planets, globe … Planned (A4-T4)"; BL l.93 | Agent 4 · A4-T4 | Merge of #101, then shell wiring (CR-A4-9, recorded in #98, Agent 1) | #101 |
| 60 | `periodic` Periodic table | Not available: This tool isn’t built yet. | Unclear: D1 | BL l.130: "A4-T11 \| Generative and classroom teaching tools (**D1** for the 2026-12-06 additions)"; BL l.121; DP l.215: "Not built." | Agent 4 · A4-T11 | Product-owner decision D1 | None |
| 61 | `solar` Solar system | Not available: This tool isn’t built yet. | Unclear: D1 | BL l.130: "A4-T11 \| Generative and classroom teaching tools (**D1** for the 2026-12-06 additions)"; BL l.121; DP l.215: "Not built." | Agent 4 · A4-T11 | Product-owner decision D1 | None |
| 62 | `planet-3d` 3D planet views | Not available: Interactive 3D models aren’t available yet. | Yes | MPD l.123 (§4.4, Type 2): "Solids explorer, molecules, planets, globe … Planned (A4-T4)"; BL l.93 | Agent 4 · A4-T4 | Merge of #101, then shell wiring (CR-A4-9, recorded in #98, Agent 1) | #101 |
| 63 | `simulations` Third-party simulations (PhET and others) | Deferred: Needs licensing review and an embed integration. | No (deferred) | MPD l.161 (§5): "Third-party simulation libraries."; BL l.145 | Deferred (A4-T8 in the catalogue, BL l.145) | — | None |
| 64 | `molar` Molar mass | Not available: This tool isn’t built yet. | Unclear: D1 | BL l.130: "A4-T11 \| Generative and classroom teaching tools (**D1** for the 2026-12-06 additions)"; BL l.121; DP l.215: "Not built." | Agent 4 · A4-T11 | Product-owner decision D1 | None |
| 65 | `lab` Lab equipment and circuit symbols | Not available: This tool isn’t built yet. | Unclear: D1 | BL l.130: "A4-T11 \| Generative and classroom teaching tools (**D1** for the 2026-12-06 additions)"; BL l.121; DP l.215: "Not built." | Agent 4 · A4-T11 | Product-owner decision D1 | None |
| 66 | `pendulum` Pendulum simulation | Not available: Simulations aren’t available yet. | Yes | MPD l.124 (§4.4, Type 3): "Pendulum, projectile motion … Planned (A4-T8)"; BL l.94 | Agent 4 · A4-T8 | Merge of #63, then shell wiring (Agent 1) | #63 |
| 67 | `projectile` Projectile simulation | Not available: Simulations aren’t available yet. | Yes | MPD l.124 (§4.4, Type 3): "Pendulum, projectile motion … Planned (A4-T8)"; BL l.94 | Agent 4 · A4-T8 | Merge of #63, then shell wiring (Agent 1) | #63 |
| 68 | `equation-balancer` Equation balancer | Not available: This tool isn’t built yet. | Unclear: D1 | BL l.130: "A4-T11 \| Generative and classroom teaching tools (**D1** for the 2026-12-06 additions)"; BL l.121; DP l.215: "Not built." | Agent 4 · A4-T11 | Product-owner decision D1 | None |
| 69 | `atom` Atoms and electrons | Not available: This tool isn’t built yet. | Unclear: D1 | BL l.130: "A4-T11 \| Generative and classroom teaching tools (**D1** for the 2026-12-06 additions)"; BL l.121; DP l.215: "Not built." | Agent 4 · A4-T11 | Product-owner decision D1 | None |

### Tools: Geography

| # | Entry | Status and reason (catalogue text) | V1 | Source | Owner (agent · backlog ID) | Waiting on | Open PR |
|---:|---|---|---|---|---|---|---|
| 70 | `world-map` World map | Not available: This tool isn’t built yet. | Unclear: D1 | BL l.130: "A4-T11 \| Generative and classroom teaching tools (**D1** for the 2026-12-06 additions)"; BL l.121; DP l.215: "Not built." | Agent 4 · A4-T11 | Product-owner decision D1 | None |
| 71 | `globe` 3D globe | Not available: Interactive 3D models aren’t available yet. | Yes | MPD l.123 (§4.4, Type 2): "Solids explorer, molecules, planets, globe … Planned (A4-T4)"; BL l.93 | Agent 4 · A4-T4 | Merge of #101, then shell wiring (CR-A4-9, recorded in #98, Agent 1) | #101 |
| 72 | `world-clock` World clock | Not available: This tool isn’t built yet. | Unclear: D1 | BL l.130: "A4-T11 \| Generative and classroom teaching tools (**D1** for the 2026-12-06 additions)"; BL l.121; DP l.215: "Not built." | Agent 4 · A4-T11 | Product-owner decision D1 | None |

### Classroom

| # | Entry | Status and reason (catalogue text) | V1 | Source | Owner (agent · backlog ID) | Waiting on | Open PR |
|---:|---|---|---|---|---|---|---|
| 73 | `timer` Timer | Not available: The timer window isn’t available yet. | Yes | MPD l.126 (§4.4): "timer and stopwatch … (Planned, Agent 4)"; BL l.89 (A4-T1 timer) | Agent 4 · A4-T1 (widgets merged, #50) | Shell wiring of the widget in a tool window (Agent 1, DP l.90) | None |
| 74 | `stopwatch` Stopwatch | Not available: The stopwatch window isn’t available yet. | Yes | MPD l.126 (§4.4): "timer and stopwatch … (Planned, Agent 4)"; BL l.89 (A4-T1 timer) | Agent 4 · A4-T1 (widgets merged, #50) | Shell wiring of the widget in a tool window (Agent 1, DP l.90) | None |
| 75 | `dice` Dice and random numbers | Not available: Classroom widgets aren’t available yet. | Yes | MPD l.126 (§4.4): "Classroom tools such as the dice, name picker, team points, spotlight and shade are Planned, Agent 4"; T4 l.158 (A4-T9) | Agent 4 · A4-T9 | Merge of #69, then shell wiring (Agent 1) | #69 |
| 76 | `picker` Name picker and teams | Not available: Classroom widgets aren’t available yet. | Yes | MPD l.126 (§4.4): "Classroom tools such as the dice, name picker, team points, spotlight and shade are Planned, Agent 4"; T4 l.158 (A4-T9) | Agent 4 · A4-T9 | Merge of #69, then shell wiring (Agent 1) | #69 |
| 77 | `points` Team points | Not available: Classroom widgets aren’t available yet. | Yes | MPD l.126 (§4.4): "Classroom tools such as the dice, name picker, team points, spotlight and shade are Planned, Agent 4"; T4 l.158 (A4-T9) | Agent 4 · A4-T9 | Merge of #69, then shell wiring (Agent 1) | #69 |
| 78 | `spotlight` Spotlight | Not available: Classroom widgets aren’t available yet. | Yes | MPD l.126 (§4.4): "Classroom tools such as the dice, name picker, team points, spotlight and shade are Planned, Agent 4"; T4 l.158 (A4-T9) | Agent 4 · A4-T9 | Merge of #111 (stacked on #69), then shell wiring (Agent 1) | #111 |
| 79 | `shade` Screen shade | Not available: Classroom widgets aren’t available yet. | Yes | MPD l.126 (§4.4): "Classroom tools such as the dice, name picker, team points, spotlight and shade are Planned, Agent 4"; T4 l.158 (A4-T9) | Agent 4 · A4-T9 | Merge of #111 (stacked on #69), then shell wiring (Agent 1) | #111 |
| 80 | `attendance` Attendance | Deferred: Out of scope by product constraint: Chalk-and-Talk is a teaching canvas, not a school-management system. | No (deferred) | MPD l.164 (§5): "Attendance (out of scope)." | Deferred, not in V1 (BL l.147) | — | None |
| 81 | `quiz` Quiz cards | Not available: Classroom widgets aren’t available yet. | Unclear | MPD l.126: "Classroom tools **such as** the dice, name picker, team points, spotlight and shade are Planned". It does not name these. A4-T9's scope (T4 l.158) does not list them. | Agent 4 · A4-T9 (catalogue attribution only) | An Architect decision on scope and owner | None |
| 82 | `poll` Show-of-hands poll | Not available: Classroom widgets aren’t available yet. | Unclear | MPD l.126: "Classroom tools **such as** the dice, name picker, team points, spotlight and shade are Planned". It does not name these. A4-T9's scope (T4 l.158) does not list them. | Agent 4 · A4-T9 (catalogue attribution only) | An Architect decision on scope and owner | None |
| 83 | `wheel` Spin the wheel | Not available: Classroom widgets aren’t available yet. | Unclear | MPD l.126: "Classroom tools **such as** the dice, name picker, team points, spotlight and shade are Planned". It does not name these. A4-T9's scope (T4 l.158) does not list them. | Agent 4 · A4-T9 (catalogue attribution only) | An Architect decision on scope and owner | None |
| 84 | `wordguess` Word guess | Not available: Classroom widgets aren’t available yet. | Unclear | MPD l.126: "Classroom tools **such as** the dice, name picker, team points, spotlight and shade are Planned". It does not name these. A4-T9's scope (T4 l.158) does not list them. | Agent 4 · A4-T9 (catalogue attribution only) | An Architect decision on scope and owner | None |
| 85 | `student-devices` Answers from student devices | Deferred: Student accounts and live answers from student devices aren’t planned for this version. | No (deferred) | MPD l.156 (§5): "Student-device answers." | Deferred, not in V1 (BL l.147) | — | None |

### Media & web

| # | Entry | Status and reason (catalogue text) | V1 | Source | Owner (agent · backlog ID) | Waiting on | Open PR |
|---:|---|---|---|---|---|---|---|
| 86 | `worksheet` Worksheets and PDFs | Not available: Not available until the board canvas supports PDF import. | Yes | MPD l.131 (§4.5): "PDF and image import go onto the canvas (Planned, Agent 5)."; BL l.104 (A5-T3) | Agent 5 · A5-T3 (package merged, #37 and #70); Agent 1 for wiring (CR-A5-11) | Agent 5's real-backend E2E, which turns `pdfImport` on (DP l.174). Then the "PDF document" input (CR-A5-11 step 2, Agent 1). | #133 (the documents plugin registers once `pdfImport` is on); #92 (the Library reader adds PDF pages); #108 |
| 87 | `web-page` Web page on the board | Deferred: Most websites don’t allow being shown inside another page. Open them in a new tab instead. | No (deferred) | MPD l.160 (§5): "Embedding arbitrary web pages." | Deferred, not in V1 (BL l.147) | — | None |

### Live lesson

| # | Entry | Status and reason (catalogue text) | V1 | Source | Owner (agent · backlog ID) | Waiting on | Open PR |
|---:|---|---|---|---|---|---|---|
| 88 | `record` Screen recording | Not available: Screen recording and the document camera aren’t available yet. | Yes | MPD l.144 (§4.6): "Screen recording, document camera \| 1. In-app, browser APIs, local only"; T4 l.158 (A4-T9) | Agent 4 · A4-T9 | Merge of #74 (stacked on #69), then shell wiring (Agent 1) | #74 |
| 89 | `doccam` Document camera | Not available: Screen recording and the document camera aren’t available yet. | Yes | MPD l.144 (§4.6): "Screen recording, document camera \| 1. In-app, browser APIs, local only"; T4 l.158 (A4-T9) | Agent 4 · A4-T9 | Merge of #74 (stacked on #69), then shell wiring (Agent 1) | #74 |
| 90 | `remote` Phone as a remote | Deferred: Pairing a phone with the board isn’t planned for this version. | No (deferred) | MPD l.157 (§5): "Phone remote." | Deferred, not in V1 (BL l.147) | — | None |
| 91 | `captions` Live captions | Not available: Speech features stay off until their privacy review is complete. | Yes, behind a flag that stays off | BL l.54 (A1-T13, behind the `speech` flag, off); MPD l.145: "**Behind a feature flag, off**, until the audio, retention and privacy assessment is approved (ADR-024)"; MPD l.185 (§7.6) | Agent 1 · A1-T13 | ADR-024 (product owner) before the flag can turn on; A1-T13 not started | None |
| 92 | `replay` Replay drawing | Not available: Not connected to the board canvas yet. | Yes | BL l.127: "A1-T14 \| … teach/presentation mode (present, replay)"; BL l.138 | Agent 1 · A1-T14 | CR-A1-10: a view-only display filter on CanvasController (Agent 2, approved and queued) | None |
| 93 | `screen-capture` Draw on a screen capture | Not available: Not connected to the board canvas yet. | Yes | BL l.143: "Insert: `media-file`; Live lesson: `screen-capture` \| A4-T9". Neither is marked D1 or (d) (BL l.121). **Conflict:** #74 says both "are outside its backlog scope" (T4 l.158). | Agent 4 · A4-T9 (assignment disputed in #74) | The Architect to settle the A4-T9 scope | None |

### Pages & workspace

| # | Entry | Status and reason (catalogue text) | V1 | Source | Owner (agent · backlog ID) | Waiting on | Open PR |
|---:|---|---|---|---|---|---|---|
| 94 | `split` Split screen | Not available: Not connected to the board canvas yet. | Yes | BL l.127: "A1-T14 \| … split view"; BL l.177 (S8: "split screen usable") | Agent 1 · A1-T14 | Agent 1, not started. No external blocker is recorded. | None |
| 95 | `zoom` Zoom, pan and fit | Not available: Not connected to the board canvas yet. | Yes | T2 l.52 (A2-T2: "pan, zoom (pinch, wheel and trackpad), zoom-to-fit"); BL l.64 | Agent 2 · A2-T2 (Done); Agent 1 for the controls | The engine has `zoomTo` and `zoomToFit` (viewport.ts) and handles pinch and wheel. The shell has no zoom buttons or Fit. The catalogue reason ("Not connected to the board canvas yet") is partly stale. | None |
| 96 | `templates` Board templates | Not available: Not connected to the board canvas yet. | Unclear | No backlog task or task scope names it. A1-T4's scope (T1 l.135–157, l.192–193) covers the board list, board page, save status and recovery, not templates or reopening the last board. | Agent 1 · A1-T4 (catalogue attribution only) | An Architect decision on scope | None |
| 97 | `start-canvas` Opens straight to a canvas | Not available: Not connected to the board canvas yet. | Unclear | No backlog task or task scope names it. A1-T4's scope (T1 l.135–157, l.192–193) covers the board list, board page, save status and recovery, not templates or reopening the last board. | Agent 1 · A1-T4 (catalogue attribution only) | An Architect decision on scope | None |
| 98 | `saved-device` Saved on this device | Not available: Open boards already keep unsaved changes in this browser and offer to restore them, but opening straight to the last board isn’t built yet. | Unclear | MPD l.94 (§4.1) covers "Local recovery of unsaved changes (IndexedDB) and a recovery prompt on reopen". That part is built (A2-T4, A1-T4). The remaining part, "opening straight to the last board", is not in any source. | Agent 2 · A2-T4 (Done, BL l.65) | An Architect decision on scope | None |
| 99 | `snap` Snap to the grid | Not available: Not connected to the board canvas yet. | Unclear: D1 | BL l.141: "Pages: `snap` \| A2-T8 (D1)"; BL l.129; DP l.215 | Agent 2 · A2-T8 (BL l.141) | Product-owner decision D1 | None |
| 100 | `custom-surface` Any board colour | Deferred: Pages use three backgrounds tested so that every ink colour stays visible; any colour could make ink hard to see. | No (deferred) | BL l.147: "Pages: `custom-surface` (d) \| Deferred, not in v1"; MPD l.51 (§3.3) fixes three surfaces | Deferred, not in V1 (BL l.147) | — | None |

### Share & export

| # | Entry | Status and reason (catalogue text) | V1 | Source | Owner (agent · backlog ID) | Waiting on | Open PR |
|---:|---|---|---|---|---|---|---|
| 101 | `export-image` Export page as PNG or SVG | Not available: Not connected to the board canvas yet. | Yes | BL l.126 (A2-T7: "PNG and SVG rendering export; board-file serialise and validate"); BL l.127 (A1-T14: "File menu (open/save board file, export image)"); BL l.139 | Agent 2 · A2-T7 (engine); Agent 1 · A1-T14 (menu); AR-T12 (format, Done) | Merge of #71, then the File menu (Agent 1) | #71 (engine only) |
| 102 | `board-file` Save and open a board file | Not available: Not connected to the board canvas yet. | Yes | BL l.126 (A2-T7: "PNG and SVG rendering export; board-file serialise and validate"); BL l.127 (A1-T14: "File menu (open/save board file, export image)"); BL l.139 | Agent 2 · A2-T7 (engine); Agent 1 · A1-T14 (menu); AR-T12 (format, Done) | Merge of #71, then the File menu (Agent 1) | #71 (engine only) |
| 103 | `share-link` Share a link to the board | Not available: Share links aren’t available yet. No link is created, and nobody else can open this board. | Yes | MPD l.105–107 (§4.2, Planned); MPD l.147: "Share link \| 3. Needs backend and APIs \| Planned (§4.2)"; BL l.50 (A1-T7) | Agent 1 · A1-T7 (backend A3-T9 Done, #31) | Merge of #46. Even then, the tray entry stays "Not available yet" until it is wired to the dialog (per #46). | #46 (dialog and `/s/{token}` viewer) |
| 104 | `export-pdf` Print or save as PDF | Not available: Not connected to the board canvas yet. | Yes | BL l.127: "A1-T14 \| … print or save as PDF"; BL l.138 | Agent 1 · A1-T14 | Merge of #71 (coordinator decision) | None |
| 105 | `versions` Version history | Not available: Version history isn’t available yet. | Yes | MPD l.97 (§4.1): "Version history and restore \| Planned later (A3-T6) \| Agent 3" | Agent 3 · A3-T6 (backend Done, #28). No frontend task exists. | The Architect to assign the version-history UI | None |

### Curriculum

| # | Entry | Status and reason (catalogue text) | V1 | Source | Owner (agent · backlog ID) | Waiting on | Open PR |
|---:|---|---|---|---|---|---|---|
| 106 | `notebook-search` Search notebooks while teaching | Not available: Needs courses and file storage, which aren’t available yet. | Unclear | MPD l.146 (§4.6) gives only its interim state: "Notebook search while teaching \| 3. Needs backend and APIs \| 'Not available yet' until the curriculum and storage APIs exist." DP l.168 assigns it to the Library tab; CR-A5-12 approves the endpoint (CRL l.219). | Agent 5 · A5-T1 (catalogue); Agent 3 for the endpoint (CR-A5-12) | The CR-A5-12 endpoint (Agent 3, "after A3-T7", CRL l.220). Then `curriculumSearch` in `FEATURE_FLAGS` with CR-A5-13 (Agent 1, CRL l.221). | None (#92 shows only the "Not available yet" state) |
| 107 | `courses` Courses, units and lessons | Not available: Courses, units and lessons aren’t available yet. | Yes | MPD l.132 (§4.5): "Courses, units and lessons (Planned, A5-T1)." | Agent 5 · A5-T1 (UI merged, #56); Agent 3 · A3-T5 (API) | Merge of #84, which sets `features.curriculum`, and #89 (routes and flag). Then #92 and CR-A5-13 (Agent 1). | #84 (API), #89 (routes), #92 (Library tab) |
| 108 | `reader` PDF reader with page selection | Not available: Needs document storage and PDF import, which aren’t available yet. | Yes | MPD l.131 (§4.5, PDF import); T5 l.25–29 (A5-T0: "page-range selection … ready for A5-T3"); DP l.167 | Agent 5 · A5-T3 | Merge of #92, then CR-A5-13 (Agent 1), and `pdfImport` on (DP l.174) | #92 |

### AI & voice

| # | Entry | Status and reason (catalogue text) | V1 | Source | Owner (agent · backlog ID) | Waiting on | Open PR |
|---:|---|---|---|---|---|---|---|
| 109 | `copilot` Teaching Copilot | Not available: The Copilot panel isn’t available yet. | Yes | MPD l.35 (§2.4) and l.113–115 (§4.3, Planned) | Agent 6 · A6-T2 (panel merged); Agent 1 · A1-T8 (host); Agent 3 · A3-T7 (backend) | ADR-009 provider (product owner). Until then `features.ai` "stays false in every non-test profile" (DP l.135). The PRs also need to merge. | #120 (host), #93 (privacy controls), #100 (CR-A6-1), #113, #124 and #130 (backend) |
| 110 | `ai-suggestions` Contextual teaching suggestions | Not available: The Copilot panel isn’t available yet. | Unclear | MPD §4.3 (l.113–116) describes the Copilot and proposals but not proactive "contextual teaching suggestions". | Agent 6 · A6-T2 (catalogue attribution) | An Architect decision on scope | None |
| 111 | `ai-preview` Previewable proposals the teacher accepts | Not available: Previews of Copilot suggestions need the board canvas, which isn’t connected yet. | Yes | MPD l.114 (§4.3): "The teacher sees a preview and must approve or reject. Approved changes apply as one undo step."; BL l.116 (A6-T3) | Agent 6 · A6-T3 | ADR-009, plus merge of #120 and #124 | #120 (proposal port), #124 (server proposals) |
| 112 | `voice-commands` Voice and typed commands | Not available: Typed and voice commands aren’t available yet. Voice stays off until its privacy review is complete. | Yes, behind a flag that stays off | Typed: T1 l.210 (A1-T10: "The command registry … handles typed commands only"), BL l.52. Voice: BL l.54 (A1-T13, flag off), MPD l.145 | Agent 1 · A1-T10 (typed) and A1-T13 (voice) | Typed commands: Agent 1, not started (#49 merged without them). Voice: ADR-024. | None |

### Appearance & access

| # | Entry | Status and reason (catalogue text) | V1 | Source | Owner (agent · backlog ID) | Waiting on | Open PR |
|---:|---|---|---|---|---|---|---|
| 113 | `ink-aware` Theme-aware ink | Not available: Not connected to the board canvas yet. | Yes | MPD l.52 (§3.3): "Ink is chosen as a **colour slot**, resolved to the surface's shade"; BL l.128 (A1-T18: "ink-aware palette") | Agent 1 · A1-T18 | Agent 1, not started | None |
| 114 | `languages` Interface languages | Not available: Other interface languages aren’t available yet. | Unclear: D2 | BL l.131: "A1-T15 \| … the approved v1 languages … \| Blocked: D2"; DP l.216: "**D2: v1 languages** … English only. The framework ships (#59)." | Agent 1 · A1-T15 | Product-owner decision D2 | None |
| 115 | `offline` Offline-aware | Not available: The board shows when it is offline and saves once the connection is back; the rest isn’t built yet. | Yes | MPD l.93 (§4.1: an "offline" save status, built); BL l.174 (S7: "offline states are honest"); T1 l.209 | Agent 2 · A2-T4 (Done); Agent 1 · A1-T10 (offline states) | Agent 1: offline states for the tools and services that need the internet (S7) | None |


## Catalogue corrections found (Agent 1, separate PR)

These are wrong or stale texts in the catalogue itself. They are recorded here and not changed in this PR.

1. **`office-files` claims features that don't work.** Its deferred reason says "Save the file as PDF from Office instead; CSV tables import directly." But `csv-import` is not available, and PDF import is off (`pdfImport`). The text presents unavailable features as working, so it must change.
2. **Stale "board canvas" reasons:**
   - `stylus-only`: the engine already has `touchPolicy: 'auto'` palm rejection (A2-T2, done).
   - `zoom`: pinch and wheel zoom already work; only the buttons and Fit are missing.
   - `text-styles`: A2-T6 has merged (#68).

   Each reason should name what is actually missing.
3. **Owner field disagrees with BL l.129.** The catalogue's `owner` field says A2-T3 for `marker` and `fading`, and A2-T2 for `two-colour` and `palm-eraser`. BL l.129 assigns all four to A2-T8 (D1).

## Questions for the Architect

1. **Entries that no backlog task names** need a decision: in V1 with an owner and a task, or deferred. They are:
   - `laser`, `clear`, `fill`, `eraser-options`, `symbols`;
   - `tracing`, `builder-kanban`, `builder-doc`, `builder-slide`, `stickers`, `csv-import`;
   - `measure`;
   - `quiz`, `poll`, `wheel`, `wordguess`;
   - `templates`, `start-canvas`, `saved-device` (its remaining part);
   - `text-format`, `shape-style`;
   - `notebook-search`, `ai-suggestions`.
2. **`media-file` and `screen-capture`.** BL l.143 assigns them to A4-T9, but #74 says they are outside A4-T9's scope.
3. **`number-line`.** BL l.130 puts it under D1, but DP l.156 assigns it (CR-004, #106).
4. **Version history UI (`versions`).** MPD l.97 plans it, and the backend is done, but no frontend task exists.
5. **Properties tab content (`text-format`, `shape-style`).** A1-T6 is recorded as Done, and no open task covers the tab's controls.
