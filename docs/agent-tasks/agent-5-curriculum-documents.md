# Agent 5: Curriculum and Documents

Branch: `agent-5/curriculum` · Worktree: `C:/Desktop/chalk-and-talk-curriculum`
Read first: `CLAUDE.md`, API contracts §5 and §7, `canvas-document-schema.md` §4.5 and §4.7, `database-design.md` §3.4

**Files owned:** `frontend/packages/curriculum/**`, `frontend/e2e/specs/curriculum/**`, `docs/modules/curriculum/**`.

---

## A5-T1: Curriculum module UI (start after A1-T3)

**Objective:** teachers can organise lessons into courses and units and open each lesson's board.

**Scope:**
- Route contributions: `/courses`, `/courses/:id` (an outline editor) and `/lessons/:id`.
- Course CRUD. Unit and lesson CRUD with drag-and-drop reordering that is also keyboard-accessible.
- Lesson details: objectives, notes, duration and resources.
- "Open board" and "Create board for lesson".
- TanStack Query hooks with `['curriculum', ...]` keys and optimistic reordering with rollback.
- Before writing code, confirm the §7 contract with the Architect and Agent 3. Propose any changes through the change process.

**Dependencies:**
- A1-T2 and A1-T3.
- A3-T5 for live data. Until then, the module is hidden behind `capabilities.features.curriculum`.
- Mock Service Worker fixtures are allowed **only in tests**.

**Acceptance criteria:**
- The full outline flow works against the real backend: create a course, add units and lessons, reorder, link a board, and open it.
- A failed reorder rolls back and shows a toast.

**Tests required:**
- RTL tests for the outline editor, including keyboard reorder.
- Hook tests with MSW.
- A Playwright spec under `e2e/specs/curriculum/`.

**Definition of done:** CLAUDE.md DoD.

---

## A5-T2: Image import onto the canvas

**Objective:** drag, paste or pick images onto a board.

**Scope:**
- An engine plugin or command helper:
  - uploads through `POST /assets`, with progress
  - inserts an `image` element scaled to fit the viewport
- Handles failed uploads with a clear error and no orphan element.

**Dependencies:** A2-T3 and A3-T4.

**Acceptance criteria:**
- PNG, JPEG, WebP and GIF import correctly.
- Rejected types show the server's problem message.
- The insert is undoable.

**Tests required:**
- Unit tests with a fake API.
- A Playwright upload spec.

**Definition of done:** CLAUDE.md DoD.

---

## A5-T3: PDF import (`curriculum/pdf-page` custom element)

**Objective:** annotate PDF worksheets and slides on the board.

**Scope:**
- Upload the PDF as an asset, then insert one `curriculum/pdf-page` element per selected page. Pages can go onto the current page or onto new board pages.
- The renderer uses pdf.js in a Web Worker. It re-rasterises the page to a texture at a resolution matching the zoom level, within memory limits, and caches the result.

**Dependencies:** A2-T3, A3-T4, and Architect approval of the `data` schema (already approved: `{ assetId, pageNumber }`).

**Acceptance criteria:**
- A 30-page PDF imports.
- Pan and zoom stay at ≥ 45 fps with 20 PDF pages visible on the reference laptop.
- Text is legible at 200 % zoom.
- A missing or deleted asset shows a placeholder.

**Tests required:**
- Unit tests for the page selection and layout logic.
- A renderer cache eviction test.
- A Playwright import spec.

**Definition of done:** CLAUDE.md DoD.
