# @cat/curriculum

Owner: **Agent 5 (Curriculum and Documents)** · Tasks: **A5-T0** (foundations), **A5-T3** (PDF page element and import batch) · Status: logic only, no UI

This package holds the curriculum library and textbook catalogue model, faceted filtering, book and chapter navigation, the PDF reader foundations, the document import pipeline, and highlights, notes and bookmarks.

## v1 scope decisions (product owner, 2026-11-22)

- **CR-001:** v1 works with **teacher-uploaded PDFs and institution-provided documents** whose usage rights are confirmed. External textbook catalogue integration is **out of scope** until a source and licence are approved. The catalogue code below is kept as tested groundwork. It ships empty, and no catalogue UI should be exposed in v1.
- **CR-002:** annotation persistence has a proposal only (`docs/modules/curriculum/proposals/CR-002-document-annotations-api.md`). Nothing is implemented against it.
- **The PDF browser Worker path is UNVERIFIED** (`BROWSER_PDF_WORKER_STATUS = 'unverified'`) until `frontend/e2e/specs/curriculum/pdf-worker.spec.ts` (committed as `test.fixme`) passes in the real Vite app.

## Honesty rules this package enforces

- **No real textbook records ship.** `CONFIGURED_SOURCES` and `EMPTY_CATALOGUE` are empty. A catalogue view must render `catalogueStatus(catalogue).message`, which reads **"No catalogue source configured"**.
- **Sample data and verified data cannot be confused.** Every entry carries `provenance: { kind: 'sample' } | { kind: 'verified', sourceId, ... }`. `createCatalogue` enforces these rules:
  - It rejects sample entries unless `allowSampleEntries: true` is set (tests only). Sample entries may not link anywhere.
  - A verified entry must reference a registered `CatalogueSource`. The source records its authority, official domains, licence terms and the decision that approved it (`approval.decisionRef`).
  - Links must be `https` on the source's official domains.
  - A hosted file (`licensed-asset`) is allowed only if the licence permits redistribution. Otherwise the entry may only link out to the official site. We never scrape or redistribute restricted textbooks.
- **Fixtures are fictional** and live only in `src/__tests__/__fixtures__/`. They are not exported from `src/index.ts`. They use the publisher "Fixture Press", "(fictional)" boards, the ISO user-assigned country `XA` and `example.org` domains.
- **Annotations are not persisted yet.** `InMemoryAnnotationRepository.durability === 'session'`. The UI must say "Annotations are not saved yet" until a server API exists (CR-002).
- **Uploads go to the real server only.** `createApiAssetUploader(client)` uploads with `POST /assets` through `@cat/api-client` and resolves only with a `READY` asset. Tests inject stand-in uploaders.

## Modules

| Path                            | What it does                                                                                                                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/catalogue/jurisdiction.ts` | Countries (ISO 3166-1), education boards, level systems, subjects, plus a validated registry. Works for any country.                                                           |
| `src/catalogue/india.ts`        | India **structure** profile: Class 1–12 with NEP 2020 stages, medium, academic session (`2024-25`), reprint year, book code, parts and authority kind. It contains no records. |
| `src/catalogue/schema.ts`       | Zod schema for catalogue entries (title, publisher, edition, ISBN, subject, levels, languages, boards, framework, chapters, provenance, access)                                |
| `src/catalogue/sources.ts`      | The `CatalogueSource` schema, the empty `CONFIGURED_SOURCES`, and the official-domain check                                                                                    |
| `src/catalogue/catalogue.ts`    | `createCatalogue` integrity rules, `catalogueStatus`                                                                                                                           |
| `src/catalogue/isbn.ts`         | ISBN-10 and ISBN-13 validation and canonicalisation                                                                                                                            |
| `src/catalogue/filter.ts`       | `queryCatalogue`: facets (country, board, level, subject, language, edition, framework, kind, provenance), text search, sorting and disjunctive facet counts                   |
| `src/catalogue/library.ts`      | Library navigation, country → board → class → subject → books, with breadcrumbs. Browsing a path equals filtering by its facets.                                               |
| `src/catalogue/book.ts`         | Chapter tree: flattening, breadcrumb trail, previous and next chapter, page ranges, chapter at a page                                                                          |
| `src/pdf/loader.ts`             | pdf.js loader (an injected module, so it runs in the browser Worker or in Node), metadata, page sizes, single-page rasterising with a pixel cap and abort support              |
| `src/pdf/pageRange.ts`          | `"1-3, 5"`, `"8-"`, `"all"` parsing and formatting                                                                                                                             |
| `src/pdf/layout.ts`             | Lays out selected pages as board positions (vertical, horizontal or grid). Used by A5-T3.                                                                                      |
| `src/pdf/renderCache.ts`        | Byte-budgeted LRU cache with `onEvict` for releasing bitmaps, plus scale quantisation                                                                                          |
| `src/pdf/readerNavigation.ts`   | Reader reducer: page navigation, zoom steps, fit-width and fit-page                                                                                                            |
| `src/annotations/*`             | Highlight, note and bookmark schemas (normalised page coordinates), immutable operations, the repository port                                                                  |
| `src/import/*`                  | Magic-byte detection (PDF, PNG, JPEG, WebP, GIF; no SVG), size limits from capabilities, and the import pipeline with progress, cancellation and the server's problem messages |

## Commands

The package uses the canonical workspace toolchain (A1-T1): `tsconfig.json` extends `../../tsconfig.base.json`, and tests run under the workspace Vitest config. There is no package-local Vitest config or lockfile. Run from `frontend/`:

```sh
corepack pnpm install
corepack pnpm lint
corepack pnpm typecheck                         # includes @cat/curriculum
corepack pnpm test                              # all workspace tests
corepack pnpm exec vitest run packages/curriculum  # this package only
```

Tests live in `src/__tests__/` (the workspace collects `packages/*/src/**/*.test.ts`). Each test file opts into the Node environment with `// @vitest-environment node`, because the PDF tests run pdf.js's legacy build in Node with `@napi-rs/canvas`. All dependencies are pinned exactly: `pdfjs-dist` 6.5.438, `zod` 4.6.7 (the same as `@cat/contracts`), and the dev dependencies `@napi-rs/canvas` 1.2.1 and `pdf-lib` 1.17.1. The package imports `Vec2` from `@cat/contracts`.

## PDF pages on the canvas (A5-T3)

- **`curriculum/pdf-page`** (`createDocumentsPlugin(rasteriser)`, plugin id `curriculum/documents`). The data is `{ assetId, pageNumber, pageSize: { width, height } }` in PDF points, strictly validated: no URL and no other field. `render` is synchronous and never touches the DOM. It draws a cached bitmap, or a loading frame, and asks the rasteriser for a render at `zoom × resolution` (`zoomDependent: true`). The PDF is fetched only through `ctx.assetUrl(assetId)`, so the engine's asset URL check applies. The work is tied to `ctx.signal`, and `ctx.invalidate()` is called when it is done. Missing, deleted or foreign assets (`null` URL or HTTP 404), unreadable files and out-of-range pages are drawn as labelled placeholders.
- **`PdfPageRasteriser`** (`createBrowserPdfRasteriser()` in the browser). pdf.js parses in a module Worker and fetches byte ranges on demand. Parsing is bounded: no XFA, and embedded images are capped at 50 MP. Renders are capped at 4096 × 4096 pixels. Bitmaps live in a byte-budgeted LRU cache (192 MiB by default) and are released on eviction. At most 2 renders run at once and at most 4 documents stay open. A job shared by several renders is cancelled when none of them wants it any more.
- **`importPdfAsset({ asset, bytes, loader, doc, pageId, newId, pages?, origin?, targetWidth? })`** turns an uploaded PDF asset into `InsertOperation[]`. It produces one element per selected page, in a vertical column at printed size (1 pt = 4/3 world units) or at `targetWidth`. The elements are keyed above the page's top element and validated. It imports at most 100 pages per call and refuses a batch that would exceed `LIMITS` (`DocumentImportError`). Page sizes are read from the uploaded bytes, so no URL is needed. `buildPdfPageInserts` is the pure core.
- **Applying the batch is the shell's job** (A1-T4): `engine.applyOperations(pageId, ops)` once the engine exports it, or `engine.commands.insertElements(ops.map((o) => o.element))` until then. Both are one undo step.
- **Feature flag.** The shell registers the plugin and offers import only when `capabilities.features.pdfImport` is true. The backend keeps that flag false until the upload UI exists.

## Image import (A5-T2)

- **`importFile`** reads an image's dimensions from its header (`readImageDimensions`: PNG, JPEG, GIF, WebP) and refuses anything over **50 megapixels** before uploading (`IMAGE_TOO_LARGE`). This is the server's rule (API §5); the server's answer stays authoritative.
- **`buildImageInsert({ asset, doc, pageId, newId, viewport? | origin? })`** turns an uploaded image asset into one core `image` element (schema §4.5) with `crop: null`. The element is scaled down, never up, to fit 80% of the visible board area and centred in it. It is returned as `InsertOperation[]`, keyed above the page's top element, validated, and checked against `LIMITS` and the 50 MP rule (`DocumentImportError`). The element holds only the asset id, and the canvas loads it through `resolveAsset` and the engine's URL check.
- **Applying the batch is the shell's job** (A1-T4), the same way as for PDF pages above.

## Importing into a board (A5-T2, A5-T3)

The shell's insert menu, drop and paste handlers call **`importFileIntoBoard(file, origin, deps)`**. It checks the file (magic bytes, size limits from capabilities, the 50 MP rule), uploads it with **`createApiAssetUploader(apiClient)`**, and returns `{ status: 'ready', kind, asset, operations }`. The shell applies `operations` with `engine.applyOperations(pageId, operations)` as one undo step. Expected failures come back as `rejected`, `failed` or `cancelled` with a message to show; the function does not throw for them.

- `deps`: `uploader`, `limits` (`capabilities.limits`), `target` (`{ doc: engine.doc, pageId, newId }`), and `viewport` (the visible world rectangle). Pictures are fitted into 80% of the viewport. PDF pages form a column 80% of the viewport wide.
- `accept` limits what one entry takes. For example, `['pdf']` for "PDF document" rejects a picture before upload with `KIND_NOT_ALLOWED`. `BOARD_IMPORT_ACCEPT` has the matching `accept` strings for file inputs.
- PDFs need `pdfLoader: browserPdfLoader` (pdf.js in a module Worker) and the documents plugin registered in the engine. Pass both only while `capabilities.features.pdfImport` is true. Without `pdfLoader`, PDFs are rejected before upload.
- `pages` (for example `"1-3, 5"`) chooses PDF pages. The default is all pages, at most 100.
- If placing fails after the upload succeeded, the asset stays on the server unused.

## Not in this package yet

- **React UI** for the library, book details, reader and import. It needs `@cat/ui` (A1-T2) and shell routes and slots (A1-T5). Building local primitives would duplicate `@cat/ui`.
- **The insert-menu entries, drop and paste handlers** are the shell's (A1-T4 board page, CR-A5-11). This package provides `importFileIntoBoard` for them.
- **Real catalogue data.** It waits for the textbook metadata source decision (backlog "Open decisions", CR-001).
- **Annotation persistence** (CR-002).
- **The browser Worker path** (`loadBrowserPdfJs`) is written but **unverified**. The Node path of pdf.js is covered by unit and integration tests (`src/__tests__/integration/`: loading, rendering, navigation, errors, large documents). The browser spec `frontend/e2e/specs/curriculum/pdf-worker.spec.ts` is `test.fixme` until the A1-T4 board page and a dev-only harness route that exposes `window.__catPdfHarness` exist.
