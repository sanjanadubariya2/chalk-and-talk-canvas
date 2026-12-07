# Board file format: v1 (AR-T12)

Status: **Approved** (Lead Architect, 2026-12-07). Shared contract: changes need a `contract-change` PR.
Implemented by: `@cat/contracts` (`BoardFileSchema`, `BOARD_FILE_LIMITS`, `parseBoardFile`), Agent 2 (A2-T7: serialise, import planning, ID remapping), Agent 1 (export and import UI, upload of embedded assets).
Inputs: canvas-document-schema.md, plugin-api.md §4, API contract §4 and §5.

## 1. Purpose

A board file lets a teacher save a whole board to their computer and open it again later, on the same account or another one. Its file extension is `.board.json` and its media type is `application/vnd.chalkandtalk.board+json`.

PNG and SVG exports are pictures, not board files. They cannot be imported back and are out of scope here (A2-T7 covers them).

## 2. Shape

```ts
interface BoardFileV1 {
  format: "cat-board"; // exact string
  formatVersion: 1; // this document
  exportedAt: string; // ISO-8601, informational
  title: string; // 1–200 characters; the board title at export
  document: CanvasDocument; // canvas schema, any supported schemaVersion (§4 step 3)
  assets?: Record<AssetId, EmbeddedAsset>; // optional; keyed by the assetId used inside `document`
}

interface EmbeddedAsset {
  mimeType: string; // must be on the server's upload allow-list (API §5)
  originalFilename: string; // 1–255 characters, used for the re-upload
  byteSize: number; // integer, equals the decoded length of `data`
  sha256: string; // lowercase hex of the decoded bytes
  data: string; // standard base64 (RFC 4648 §4), no line breaks
}
```

Unknown top-level keys are rejected (strict object). The file is UTF-8 JSON with no BOM.

**What is not in the file:**

- account data;
- share links;
- revisions;
- AI conversations;
- lesson links;
- thumbnails;
- server-side metadata.

Fading ink is never persisted, so it never appears.

## 3. Limits

| Limit               | Value                                                                                                                            | Why                                                                            |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Whole file, as read | **64 MiB**                                                                                                                       | Checked before parsing, so a huge file is refused without being read into JSON |
| `document`          | The canvas limits: 5 MB serialised, 100 pages, 10,000 elements per page                                                          | Same as a save (`413` otherwise)                                               |
| Embedded assets     | At most **200** entries; each must pass the server's own `POST /assets` checks (allow-list, size limits, 50-megapixel image cap) | The server is the authority on assets                                          |

## 4. Import (client side, then ordinary API calls)

Import never trusts the file. Every step that fails stops the import and changes nothing on the server, except as noted in step 6.

1. **Size:** refuse files over 64 MiB before reading.
2. **Envelope:** parse the JSON and validate it with `BoardFileSchema`. An unknown `format` value, or a `formatVersion` other than 1, is refused with "This file is not a Chalk-and-Talk board, or it comes from a newer version."
3. **Document:** migrate the document to the current `schemaVersion` with the `@cat/contracts` migrations. Then run `parseCanvasDocument` (schemas, invariants 1–5) and the limits. A `schemaVersion` newer than the client supports is refused.
4. **Embedded assets:**
   - Decode each embedded asset, and check `byteSize` and `sha256` against the decoded bytes.
   - A mismatch drops that asset; it does not fail the whole import.
   - Asset IDs referenced by the document but not embedded are **unresolved**.
5. **New IDs:** generate fresh UUIDs (v7 preferred) for every page and element. The board ID comes from the server (step 6). Rewrite:
   - the `pages` keys and `Page.id`, and `pageOrder`;
   - the `elements` keys, `Element.id`, `Element.pageId` and `Element.groupId`.

   Element `index` values are kept, because they are unique per page already. Custom-element `data` is opaque. If a plugin's data holds element IDs, its definition must remap them (§5).

6. **Server calls, in this order:**
   1. `POST /assets` for each embedded asset that passed step 4. Build a map from old asset ID to new asset ID. If an upload is refused, the asset becomes unresolved and the reason is reported.
   2. Rewrite asset references:
      - `ImageElement.assetId`;
      - asset IDs inside custom elements, through the plugin hook (§5).
   3. `POST /boards { title }`, which creates the board with revision 1.
   4. Set `document.boardId` to the new board's ID and update `meta`.
   5. `PUT /boards/{id}/document` with `If-Match: "1"`.

   If the final `PUT` fails, delete the new board (`DELETE /boards/{id}`). Report the failure, and report that uploaded assets may remain until the orphan sweep removes them.

7. **Unresolved references:**
   - Elements whose asset is unresolved are kept. They render the "missing asset" placeholder (API §5).
   - The import result lists them. The teacher sees "N pictures or documents could not be imported" before opening the board.

No new endpoint is needed. Import is ordinary authenticated, owner-scoped API calls, so every server-side check (schema, invariants, limits, asset validation, ownership) applies unchanged.

## 5. Plugin hook (additive change to plugin-api.md §4)

Custom elements may hold references in their opaque `data`. One example is `curriculum/pdf-page` `{ assetId, … }`. `CustomElementDefinition` gains two **optional** members:

```ts
assetRefs?(data: D): string[];                                  // asset IDs this element needs
remapRefs?(data: D, map: { assets: ReadonlyMap<string, string>; elements: ReadonlyMap<string, string> }): D;
```

- On export, the engine collects `assetRefs` from every element, together with `ImageElement.assetId`, to decide which assets to embed.
- On import, the engine calls `remapRefs` with the old-to-new maps. The returned data is validated with the plugin's `dataSchema` again.
- A custom element whose type is not registered, or whose definition has no `remapRefs`, is imported unchanged. If its data references assets, they will not resolve, and it renders as the plugin's placeholder or the unknown-type placeholder.
- Agent 5 implements both members for `curriculum/pdf-page` (CR-AR-5).

## 6. Export

- **Who may export:** only the board's owner can export. Export runs in the board page: the engine serialises the current document, so unsaved local edits are included.
- **Assets:** the client fetches each referenced asset's bytes from `/api/v1/assets/{id}/content`, which is same-origin and owner-checked. Each asset is embedded with its metadata from `GET /assets/{id}`.
- **"Without pictures and documents":** the teacher may choose this option, which omits `assets`.
- **Limits:**
  - If the file would exceed 64 MiB, export offers "without pictures and documents" instead. It never writes a file that import would refuse.
  - The 200-asset cap applies the same way.
- **File name:** the sanitised board title plus `.board.json`.

## 7. Security notes

- The file is untrusted input from disk. It goes through the same validation as an AI proposal or a plugin batch.
- Nothing in it is rendered as HTML (plugin-api.md §1.6). Asset bytes are only uploaded to the server, which validates them by magic bytes, never by the declared `mimeType`, before anything is displayed.
- Text in the file is rendered through the normal text pipeline. Titles are plain text.

## 8. Versioning

- `formatVersion` changes only when the envelope changes.
- A change to the canvas schema does **not** change `formatVersion`; import migrates the embedded document (§4 step 3).
- A future `formatVersion: 2` keeps reading v1 files.
