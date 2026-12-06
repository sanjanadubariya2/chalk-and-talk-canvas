# @cat/contracts

**Owner:** Lead Architect · Changes need a `contract-change` PR (CLAUDE.md §3 rule 3).

Shared contracts for the frontend. This package imports nothing internal.

## Canvas document schema v1

Contract: `docs/architecture/canvas-document-schema.md`.

| Export                                                                                                                                     | What it is                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| `CanvasDocumentSchema`, `ElementSchema`, `StrokeElementSchema` … `CustomElementSchema`, `PageSchema`, `RichTextSchema`                     | Zod 4 schemas (`src/canvas/schema.ts`): the single source                          |
| `CanvasDocument`, `CanvasElement` (alias `Element`), `StrokeElement` … `CustomElement<D>`, `Page`, `RichText`, `ShapeKind`, `FontFamily` … | Types inferred from the schemas                                                    |
| `parseCanvasDocument(input)`                                                                                                               | Schema, then invariants; returns the document or every issue                       |
| `canvasInvariantIssues(doc)`                                                                                                               | Invariants 1–4 and the per-page element limit (§5)                                 |
| `LIMITS`, `CANVAS_SCHEMA_VERSION`, `DEFAULT_PAGE_BACKGROUND`, `WORLD_UNITS_PER_CM`                                                         | Constants                                                                          |
| `toCanvasJsonSchema()`                                                                                                                     | Builds the JSON Schema committed at `contracts/canvas/canvas-document.schema.json` |
| `Vec2`                                                                                                                                     | 2D vector type (CR-A4-2); the helpers live in `@cat/canvas-engine`                 |

## Changing the schema

1. Get the change approved and update `docs/architecture/canvas-document-schema.md` first, including §8.
2. Edit `src/canvas/schema.ts`.
3. Regenerate the JSON Schema: from `frontend/`, run `pnpm vitest run packages/contracts -u`.
4. Commit both. CI fails if `contracts/canvas/canvas-document.schema.json` is stale.

Tests also check that the generated JSON Schema (via Ajv) accepts and rejects the same fixtures as the Zod schemas, including the document the backend creates for a new board.
