# Master Product Definition

Status: **Approved by the product owner, 2026-11-22** · Owner: Lead Architect · Last updated: 2026-11-22
Companion documents: `system-architecture.md` (ADRs), `module-boundaries.md`, `../agent-tasks/implementation-backlog.md`, `../agent-tasks/change-requests.md`

This document says **what** the product is and the status of each capability. The ADRs record **why**, and the backlog records **who does what and when**. If this document conflicts with an approved contract, the contract wins until it is changed through the change process.

## 0. Status vocabulary

| Status | Meaning |
|---|---|
| **Confirmed** | Decided by the product owner and recorded. Do not reopen it without a new product-owner decision. |
| **Planned** | In scope for v1, with an owner and a backlog task |
| **Deferred** | Out of v1 scope, deliberately. The design must not prevent it. |
| **Open** | A decision is still needed. The owner and the blocker are named. |

"Implemented" means merged to `main`, passing CI, with its acceptance criteria demonstrated. A feature that exists only in the prototype, or only as UI, is **not implemented**.

## 1. Product

Chalk-and-Talk Canvas is a browser-based teaching whiteboard. Teachers prepare and deliver lessons on laptops, tablets and classroom interactive flat panels (IFPs) with an infinite, multi-page canvas. It includes teaching tools, curriculum organisation, document import and a teacher-controlled AI Copilot.

Primary users are teachers. There are no student accounts in v1. Students may *view* a board that a teacher shares through a view link (§4.2).

## 2. Design baseline (Confirmed)

1. **The approved prototype is the design reference.** It is at `docs/modules/design-system/prototype` (Agent 1). It defines the layout, structure, navigation, tool placement and visual experience. Production reproduces them. **No redesign.**
2. **The prototype is a reference only, not production code.** Production uses the real canvas engine, APIs, persistence and AI workflow. Production code never imports from `prototype/`, and lint enforces this. The prototype's SVG stand-in renderer, scripted Copilot responses, fictional notebooks and sample data are never treated as completed features.
3. **Layout.**
   - A dock with Select, Pan, Draw, Text, Shapes, Insert, Tools, Classroom, Media & web and Live lesson.
   - Category trays, a command bar, top bars and bottom bars.
   - A right sidebar with the Properties, Toolbox, Library and Copilot tabs.
   - Floating tool windows.
   - On flat panels, the prototype's bottom action placement and lower sidebar start are kept.
4. **AI Copilot placement.** The Copilot stays exactly where the prototype puts it, as a tab in the right sidebar. It is not moved, and there is no new AI layout. The real Agent 6 implementation fills that tab.

## 3. Confirmed design decisions

### 3.1 Typography (ADR-015)
- **Atkinson Hyperlegible Next** for UI and body text, and **Bricolage Grotesque** for headings. Both are self-hosted under SIL OFL.
- No other UI typefaces, and only the weights the design system defines.
- This supersedes the earlier Inter and Plus Jakarta Sans choice.

### 3.2 Handwriting fonts (ADR-016)
- Board text styles are **Regular**, **Print** (unjoined handwriting) and **Cursive** (joined handwriting). Both handwriting styles are opt-in.
- The document stores the *style* and an optional handwriting-style id. Fonts come from a configurable registry chosen per locale or institution.
- Playwrite GB J and Playpen Sans are default entries, **not** an assumption that the product is UK-only. New styles and scripts can be added without a schema change.
- Freehand ink is never converted to text.

### 3.3 Canvas surfaces and theme-aware ink (ADR-017)
- **App appearance:** Light, Dark or Auto. **Canvas surface:** Paper, Graphite or Chalkboard, each with Plain, Dots, Grid, Lines or Staff patterns. The surface is chosen per page and is independent of the app appearance.
- Ink is chosen as a **colour slot**, resolved to the surface's shade when the element is created, and **stored as a fixed hex colour**.

| Surface | Background | Default ink | Ink slots used (red, blue, green, orange, purple, yellow) |
|---|---|---|---|
| Paper | `#ffffff` | `#111827` (charcoal) | light shades: `#c42b23` `#1c5bc0` `#17773f` `#b04f00` `#6a3dbd` `#8a6400` |
| Graphite | `#1a1f25` | `#f1f4f7` (near-white) | dark shades: `#ff8f80` `#8cb8ff` `#86dba0` `#ffb36b` `#c9a8ff` `#f5d565` |
| Chalkboard | `#1f3b2d` | `#f3f0e2` (warm white) | dark shades, as for Graphite |

**Contrast** was computed by the Architect from these values on 2026-11-22, using WCAG relative luminance:
- Default ink against its own surface: 17.7 (Paper), 15.0 (Graphite), 10.7 (Chalkboard).
- Every slot shade against its intended surface: 5.3 to 11.5.
- Everything meets the 4.5:1 text target, which is higher than the 3:1 needed for graphics.

**After a background change, existing ink usually becomes unreadable:**
- Default ink drops to 1.07 to 1.45.
- Slot shades drop to 1.4 to 3.1.

Graphite and Chalkboard share the dark shades, so switching between those two keeps contrast. The final values live in `@cat/ui` (Agent 1). A1-T2 re-verifies them with automated tests.

### 3.4 Background changes never recolour content (ADR-018)
- Changing the background **never** changes existing strokes or other content automatically.
- When existing content falls below 3:1 on the new surface, the teacher is offered an optional **Improve visibility** action. It:
  1. shows a **preview** of the proposed colours before anything changes;
  2. needs **explicit confirmation**;
  3. is applied as **one undoable step**;
  4. leaves all content untouched if cancelled.
- Known slot shades map to the same slot's shade for the new surface. Custom colours below 3:1 get a suggested replacement, which is shown in the preview.

### 3.5 Interactive flat-panel layout
The prototype's flat-panel layout is kept. **Real-device validation is outstanding** (A1-T9). Development continues without hardware, but the product is **not production-ready** until A1-T9 passes on real panels (§7).

## 4. Capabilities

### 4.1 Boards, saving and recovery (Planned; ADR-005, ADR-020)

| Capability | Status | Owner |
|---|---|---|
| Create, list, rename and delete boards | Planned (backend built, under review) | Agent 3 (API), Agent 1 (UI) |
| Server-side saving of the canvas document, with revision and conflict handling (`If-Match`, `412`) | Planned (backend built, under review) | Agent 3 |
| Autosave (debounced 2 s), save-status model (saved, saving, unsaved changes, offline, error, conflict) | Planned | Agent 2 (engine), Agent 1 (UI) |
| Local recovery of unsaved changes (IndexedDB) and a recovery prompt on reopen | Planned | Agent 2 (engine), Agent 1 (prompt) |
| Warning before leaving with unsaved changes | Planned | Agent 1 |
| Conflict dialog: reload, or save as a copy | Planned | Agent 1 |
| Version history and restore | Planned later (A3-T6) | Agent 3 |

**Teacher guarantee:** a teacher can create a board, draw, leave, return later and find the work intact. If the browser crashes, at most 5 seconds of work is lost.

### 4.2 Sharing (Planned v1 scope; ADR-019)

| Item | Status |
|---|---|
| **Owner**: full control, including creating and revoking links | Planned |
| **View link**: anyone with the link can view the board read-only, without signing in. It covers exactly that board and the assets it references. It is revocable, can expire, and shows the current saved revision. | Planned |
| **Copy board**: an *action*, not an access level. A signed-in teacher who opens a view link can copy the board into their own boards. The copy is independent. | Planned |
| Named viewers, named editors, simultaneous editing | **Deferred** (ADR-008, ADR-019) |

The existing Share dialog only counts as complete when it creates and revokes real links against the backend (contract: `../api-contracts/sharing.md`).

### 4.3 AI Copilot (Planned; ADR-009, ADR-023)
- It is a real assistant behind the backend `AiProvider` port. **Provider-independent:** no provider is locked in. A provider comparison (A6-T5) comes before any recommendation.
- Changes to the board come back as structured canvas proposals. The teacher sees a preview and must approve or reject. Approved changes apply as one undo step. The AI never changes the canvas directly or on its own.
- When the service is not connected, the Copilot says so honestly. Scripted prototype responses never ship.
- Contract: `../api-contracts/ai/ai-contract-proposal.md`, revision 3 (proposal; approval pending, §8).

### 4.4 Teaching tools and the three kinds of 3D (ADR-022)

| Kind | Examples | What it is | Status |
|---|---|---|---|
| **Type 1: 2D drawings of 3D solids** | Cube, cuboid, cone, cylinder, sphere, pyramids, prisms; hidden edges dashed; nets | Flat canvas illustrations stored as a `teaching-tools/solid` element. **Not** interactive 3D. | Planned (A4-T7) |
| **Type 2: interactive 3D objects** | Solids explorer, molecules, planets, globe | Rotatable, inspectable Three.js objects stored as `teaching-tools/model-3d`, loaded only when needed | Planned (A4-T4) |
| **Type 3: educational simulations** | Pendulum, projectile motion | Adjustable parameters, documented equations, measured outputs; results can be placed on the board | Planned (A4-T8) |

Other teaching tools: instruments (ruler, protractor, set square, compass), calculators, timer and stopwatch, function graphs and maths tools (Planned, Agent 4). Classroom tools such as the dice, name picker, team points, spotlight and shade are Planned, Agent 4, after the core workflow.

### 4.5 Curriculum and documents (Planned)
- v1 uses teacher-uploaded and institution-provided documents with confirmed usage rights.
- No third-party textbooks are ingested or redistributed without explicit licensing approval, and there is no external textbook catalogue in v1 (Confirmed, CR-A5-1).
- PDF and image import go onto the canvas (Planned, Agent 5).
- Courses, units and lessons (Planned, A5-T1).

### 4.6 External services (ADR-021)
Each feature has exactly one integration category, and the UI states it truthfully.

| Feature | Category | Production behaviour |
|---|---|---|
| YouTube player | 1. In-app embed of an external player | Privacy-enhanced embed in a tool window. It needs network access and CSP permission, and always offers "Open on YouTube". Saving a video on the board needs a contract (category 3). |
| Google search | 2. External service, new tab | Labelled "opens in a new tab". In-board results are **Deferred**. |
| Translate | 2. External service, new tab | Labelled "opens in a new tab". In-app translation needs a service and a privacy review: **Deferred**. |
| Join a meeting | 2. External service, new tab | Opens the provider's page. In-app calls are **Deferred**. |
| Web link on the board | 2. External service, new tab | |
| Screen recording, document camera | 1. In-app, browser APIs, local only | Saving recordings to the server needs asset uploads (category 3, later) |
| Dictation, live captions, voice commands | 1. In-app, but they use the browser vendor's speech service | **Behind a feature flag, off**, until the audio, retention and privacy assessment is approved (ADR-024) |
| Notebook search while teaching | 3. Needs backend and APIs | "Not available yet" until the curriculum and storage APIs exist. The fictional prototype data never ships. |
| Share link | 3. Needs backend and APIs | Planned (§4.2) |

An external launcher is never described as an integrated in-app feature.

## 5. Deferred (v1)

- Real-time collaboration (ADR-008).
- Named viewers and editors.
- Student accounts and classes.
- Student-device answers.
- Phone remote.
- In-board search, translation and meetings.
- Office file conversion.
- Embedding arbitrary web pages.
- Third-party simulation libraries.
- Handwriting recognition and smart shapes.
- Uploading shapes or SVG files.
- Attendance (out of scope).
- External textbook catalogue.
- Native apps.

## 6. Open decisions

| Item | Decision needed | Owner |
|---|---|---|
| ADR-004 renderer | Confirm PixiJS or switch to Konva, using spike evidence that includes a low-end or IFP-class device | Architect, with Agent 2's evidence |
| ADR-009 AI provider | Provider and model, after the A6-T5 comparison | Product owner and Architect |
| ADR-024 speech | Approve the audio-processing, retention and privacy assessment | Product owner |
| ADR-012, ADR-013, ADR-014 | Recorded on Agent 4's branch as "decided by the Lead Architect" (geometry ownership, maths direction is the same in right-to-left languages, the Escape-key rule). Not yet confirmed. | Product owner |
| Repository visibility | The GitHub repository is currently public. Confirm the intended visibility before pushing implementation work or opening PRs. | Product owner |
| Sticky notes in the schema | A dedicated element type, or a shape with a fill and label | Architect (AR-T2) |

## 7. Production-readiness gates

The product is not production-ready, and must not be described as such, until all of these pass:
1. **Real interactive flat-panel validation (A1-T9)** on physical hardware.
2. ADR-004 is decided using measurements from a low-end or IFP-class device.
3. The end-to-end acceptance scenarios S1 to S8 (backlog §E2E) pass in CI.
4. The security review (AR-T5), including the sharing authorisation matrix.
5. For AI: ADR-009 is decided; `DELETE /ai/conversations/{id}` is implemented; disconnect detection is verified behind the production proxy.
6. For speech: ADR-024 is approved, or the features stay flagged off.
