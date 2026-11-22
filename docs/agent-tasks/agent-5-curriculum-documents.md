# Agent 5: Curriculum and Documents

Branch: `agent-5/curriculum` · Worktree: `C:/Desktop/chalk-and-talk-curriculum`
Read first: `CLAUDE.md`, API contracts §5 and §7, `canvas-document-schema.md` §4.5 and §4.7, `database-design.md` §3.4

**Files owned:** `frontend/packages/curriculum/**`, `frontend/e2e/specs/curriculum/**`, `docs/modules/curriculum/**`.

---

**Wave plan:**
- **Wave 2** (after A1-T1 merges): A5-T0.
- **Canvas insertion** (A5-T2, A5-T3) waits for the Architect-approved plugin API from A2-T3.

---

## A5-T0: Curriculum package foundations: catalogue structures, filtering and PDF reader (Wave 2)

**Objective:** the data model and logic the curriculum UI and PDF import will build on, without inventing data or integrating with the canvas.

**Scope:**
- Confirm the A1-T1 package skeleton for `@cat/curriculum`, and add a module README.
- **Catalogue structures** in `src/catalogue/`: package-local TypeScript types and Zod schemas for catalogue entries, such as a textbook or resource with title, publisher, edition, ISBN, subject, grade or level, curriculum framework, language, and source and licence attribution. They are drafts and not a shared contract. If a backend API is needed, raise a change request for the Architect.
- **Filtering** in `src/catalogue/`: pure functions for faceted filtering (subject, grade, framework, language), text search, sorting and facet counts, with ISBN-10/13 validation.
- **No real textbook records.** The package ships an empty catalogue. Where a catalogue view is shown it reads "No catalogue source configured". Test fixtures use obviously fictional entries (for example "Example Algebra, Fixture Press"), live only under `test/` or `__fixtures__/`, and are labelled as fixtures. Real records are added only from the verified, authorised source recorded in the backlog's Open decisions.
- **PDF reader foundations** in `src/pdf/`:
  - a pdf.js (`pdfjs-dist`) loader that runs parsing in a Web Worker and exposes document info and page count
  - a page renderer that rasterises a single page to a bitmap at a requested scale
  - pure logic for page-range selection (for example "1-3, 5") and for laying out selected pages as board positions, ready for A5-T3
  - a size-bounded render cache with eviction
- Do not insert anything into the canvas. That is A5-T2 and A5-T3, after the plugin API is approved.

**Dependencies:** A1-T1. Adding `pdfjs-dist` to your own `package.json` is allowed.

**Acceptance criteria:**
- Filtering and search are correct across combined facets, and facet counts match the filtered set.
- ISBN validation accepts valid ISBN-10 and ISBN-13 values and rejects bad checksums.
- The PDF loader reads page count and renders a page from a PDF generated in the test (not a real textbook).
- The cache never exceeds its configured budget.
- No real textbook records appear anywhere in the package.

**Tests required:**
- Unit tests for schemas, filtering, facet counts, search, ISBN validation, page-range parsing, layout and cache eviction.
- A PDF loader test against a generated fixture PDF, for example one created with `pdf-lib` as a dev dependency.

**Definition of done:** CLAUDE.md DoD.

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

---

## Plan update, 2026-11-22

- **Source policy (CR-A5-1, product owner):** v1 uses teacher-uploaded and institution-provided documents with confirmed rights. No third-party textbook records, and no external catalogue.
- **Records:** the widened A5-T0 scope is recorded (CR-A5-3). The annotations API is deferred (CR-A5-2), so annotations stay session-only and labelled as such.
- **Before merging:** drop your worktree copy of `change-requests.md`; replace the package-local tsconfig, vitest config and npm install with the canonical workspace; pin `zod` and `pdfjs-dist` exactly.
- **Phase 3:** A5-T3 (PDF import) and A5-T2 (image import), after A2-T3 and A3-T4. The prototype's fictional notebooks and main-thread pdf.js are not production behaviour; the production pdf.js worker path must be verified in the browser.
