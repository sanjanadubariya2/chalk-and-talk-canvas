# CR-002 proposal: persistent document annotations

Status: **PROPOSAL, not approved.** Author: Agent 5 · Date: 2026-11-22
Reviewers: Lead Architect (contract approval), Agent 3 (backend and database)

This document is a proposal only. Nothing in the frontend or backend may be built against it until the Architect copies an approved version into `docs/api-contracts/initial-api-contracts.md` and `docs/database/database-design.md`. Until then `@cat/curriculum` keeps annotations in session memory (`InMemoryAnnotationRepository`, `durability: 'session'`).

## 1. Scope

- Highlights, notes and bookmarks that a teacher makes while **reading** a PDF in the curriculum PDF reader.
- In scope for v1: documents that are `PDF` assets the teacher uploaded themselves (API contract §5). This follows the CR-001 decision: no third-party catalogue documents in v1.
- Out of scope:
  - Ink drawn on a board over a `curriculum/pdf-page` element. That ink is ordinary canvas elements (`stroke`, `shape`, `text`) in the board document and is unaffected by this proposal.
  - Sharing annotations with other users, or student annotations. v1 is owner-only, like every other resource.
  - Annotations on images. They can be added later as a new `documentKind` without breaking this contract.

## 2. Document and page association

An annotation belongs to exactly one **(owner, asset, page)**.

- `assetId` references an `asset` with `kind = 'PDF'`. The server rejects other kinds with `400 VALIDATION_FAILED`.
- `pageNumber` is 1-based and must satisfy `1 ≤ pageNumber ≤ asset.pageCount`.
- The asset must be owned by the caller. Otherwise the API returns `404`, per the ownership convention.
- Annotations are tied to the asset's immutable bytes. Assets are never modified in place, so page numbers and geometry stay valid. A replacement file is a new asset with new annotations.

**Change from the current draft type:** `DocumentRef` in `src/annotations/model.ts` also allows `{ kind: 'catalogue-entry' }`. Under CR-001 that is out of scope for v1. The draft will be narrowed to assets only when this proposal is approved.

## 3. Coordinate handling

All geometry uses **normalised page space**:

| Property | Definition |
|---|---|
| Reference frame | The page as pdf.js shows it at `scale: 1`: the page's CropBox with the page's own `/Rotate` applied, and no extra user rotation (`page.getViewport({ scale: 1 })`) |
| Origin | Top-left corner of that frame. `x` increases to the right and `y` increases downwards. |
| Units | Fractions of the frame's width (`x`, `width`) and height (`y`, `height`), in the range `[0, 1]` |
| Precision | The client rounds to 6 decimal places, which is under 0.01 pt on a 14,400 pt page. The server stores what it receives after range checks. |

Why normalised coordinates:
- They don't depend on zoom, device pixel ratio or render resolution, so the reader can re-rasterise at any scale (A5-T3) without touching stored data.
- They avoid storing PDF user-space units, which depend on the page box and its rotation.

Conversions (client):

```
viewport = page.getViewport({ scale, rotation: userRotation })   // userRotation is a view setting, never stored
// Stored → screen, for userRotation = 0:
screenX = x * viewport.width
screenY = y * viewport.height
// Screen → stored: divide by viewport.width and viewport.height, then clamp to [0, 1].
// For userRotation ≠ 0, apply the inverse rotation about the page centre before dividing.
```

Geometry per kind:
- `HIGHLIGHT`: `rects`, 1–200 rectangles `{ x, y, width, height }`, each with `width > 0`, `height > 0`, `x + width ≤ 1` and `y + height ≤ 1`. The client merges per-glyph boxes into line runs before sending (`mergeLineRects`).
- `NOTE`: `anchor`, `{ x, y }` in `[0, 1]`
- `BOOKMARK`: no geometry. It marks the whole page.

The server stores a `pageSize` snapshot (`{ widthPt, heightPt }` of the reference frame) for diagnostics, and uses it to reject a request whose `pageSize` differs from the asset's page by more than 1 pt. That catches clients that measured the wrong page box.

## 4. Resource

```ts
type AnnotationKind = 'HIGHLIGHT' | 'NOTE' | 'BOOKMARK';
type HighlightColour = 'YELLOW' | 'GREEN' | 'BLUE' | 'PINK';
type NormalisedRect = { x: number; y: number; width: number; height: number };

type DocumentAnnotation = {
  id: string;                 // UUID v7, server-assigned
  assetId: string;
  pageNumber: number;
  kind: AnnotationKind;
  pageSize: { widthPt: number; heightPt: number };
  // HIGHLIGHT
  rects: NormalisedRect[] | null;
  colour: HighlightColour | null;
  quote: string | null;       // plain text, ≤ 2,000 characters, as captured from the text layer
  comment: string | null;     // plain text, ≤ 5,000 characters
  // NOTE
  anchor: { x: number; y: number } | null;
  body: string | null;        // plain text, 1–5,000 characters
  // BOOKMARK
  label: string | null;       // plain text, 1–120 characters
  version: number;            // optimistic locking
  createdAt: string;
  updatedAt: string;
};
```

A field that doesn't belong to the kind must be `null`. The server rejects a non-null field for the wrong kind with `400 VALIDATION_FAILED`.

All text fields are **plain text**. The server trims them and rejects control characters other than `\n` and `\t`. The client renders them as text nodes only, never as HTML (CLAUDE.md §4, security).

## 5. Endpoints

All paths are under `/api/v1`, use the session cookie and CSRF token, and return `application/problem+json` errors, following contract §1.

| Method and path | Request | Response |
|---|---|---|
| `GET /assets/{assetId}/annotations?pdfPage&kind` | Optional filters. The parameter is named `pdfPage` so it can't be confused with the pagination `page`. | `200` with `{ items: DocumentAnnotation[] }`, ordered by `pageNumber`, then `createdAt`. Not paginated, because the per-document cap (§6) bounds the size. |
| `POST /assets/{assetId}/annotations` | `{ pageNumber, kind, pageSize, rects?, colour?, quote?, comment?, anchor?, body?, label? }` | `201` with `DocumentAnnotation` and a `Location` header |
| `GET /annotations/{id}` | — | `200` with `DocumentAnnotation` |
| `PATCH /annotations/{id}` | Header `If-Match: "<version>"` (required). Body: the kind-specific mutable fields only: `colour`, `comment` (HIGHLIGHT), `body`, `anchor` (NOTE), `label` (BOOKMARK). `kind`, `assetId`, `pageNumber` and `rects` are immutable. To move a highlight, delete it and create a new one. | `200` with `DocumentAnnotation` and a new `ETag` |
| `DELETE /annotations/{id}` | — | `204`. A hard delete: annotations are small and not user-facing aggregates, so they don't need soft delete. |

Errors:
- `400 VALIDATION_FAILED` for geometry out of range, a wrong-kind field, a page past `pageCount`, a non-PDF asset or a `pageSize` mismatch.
- `404 NOT_FOUND` for an unknown asset or annotation, or one owned by someone else.
- `409 CONFLICT` when the asset is not `READY`.
- `412 REVISION_MISMATCH` for a stale `If-Match`. The body includes `currentVersion`.
- `428` when `If-Match` is missing on PATCH.
- `409 CONFLICT` when the per-document cap (§6) is reached, with `detail` "Annotation limit reached for this document".

Capabilities: add `features.documentAnnotations: boolean`. The UI keeps the session-only notice while it is `false`.

## 6. Limits

| Limit | Value |
|---|---|
| Annotations per (owner, asset) | 5,000 |
| Rects per highlight | 200 |
| `quote` | 2,000 characters |
| `comment`, `body` | 5,000 characters |
| `label` | 120 characters |
| Request body | 256 KB |

## 7. Data model (for Agent 3)

Proposed owning backend module: **`curriculum`**, which may depend on the `asset` API (module-boundaries §4). It checks ownership, kind, status and `pageCount` through the asset module's `api` service, not through a join.

**`document_annotation`**

| Column | Type | Constraints |
|---|---|---|
| id | uuid | PK (UUID v7) |
| owner_id | uuid | NOT NULL, `fk_document_annotation_owner_id` → app_user(id) |
| asset_id | uuid | NOT NULL, `fk_document_annotation_asset_id` → asset(id) ON DELETE CASCADE |
| page_number | int | NOT NULL, CHECK (page_number >= 1) |
| kind | varchar(20) | NOT NULL, CHECK in (`HIGHLIGHT`,`NOTE`,`BOOKMARK`) |
| page_width_pt, page_height_pt | real | NOT NULL, CHECK (> 0) |
| geometry | jsonb | NULL. `{ "rects": [...] }` for HIGHLIGHT, `{ "anchor": {...} }` for NOTE, NULL for BOOKMARK |
| colour | varchar(10) | NULL, CHECK in (`YELLOW`,`GREEN`,`BLUE`,`PINK`) |
| quote | text | NULL |
| comment | text | NULL |
| body | text | NULL |
| label | varchar(120) | NULL |
| created_at, updated_at | timestamptz | NOT NULL DEFAULT now() |
| version | bigint | NOT NULL DEFAULT 0 |

Constraints:
- CHECK per kind: HIGHLIGHT requires `geometry` and `colour`; NOTE requires `geometry` and `body`; BOOKMARK requires `label` and a NULL `geometry`.

Index:
- `ix_document_annotation_owner_asset_page (owner_id, asset_id, page_number)`

Deletion: when an asset becomes `DELETED`, annotation endpoints for it return `404`. Rows are removed by the `ON DELETE CASCADE` when the purge job hard-deletes the asset. An `AssetDeleted` event can also purge them early, if Agent 3 prefers.

Migration name (Agent 3): `V0NN__curriculum_document_annotations.sql`.

## 8. Frontend integration (after approval)

- Query key: `['curriculum', 'annotations', assetId]`, with an optional `pdfPage` param.
- Mutations are optimistic, with rollback and a toast on failure. On `412`, refetch the item and show "This annotation was changed elsewhere".
- An `ApiAnnotationRepository` (`durability: 'server'`) replaces `InMemoryAnnotationRepository`. The pure operations in `src/annotations/operations.ts` are unchanged, apart from ids now being server-assigned.
- Enum casing: the API uses `UPPER_CASE` (matching `Asset.kind`), while the draft client types use lower case. The client maps between them at the repository boundary.

## 9. Open questions for the Architect

1. Should the module owner be `curriculum` or `asset`? The proposal says `curriculum`, because the reader is a curriculum feature and the asset module stays storage-only.
2. Should v1 include a batch endpoint, for example importing annotations or deleting all of them on a page? The proposal says not for v1.
3. Should text-anchored highlights (storing character offsets from the text layer as well as rects) be added for re-flow robustness? The proposal says no: assets are immutable, so rects are stable.
