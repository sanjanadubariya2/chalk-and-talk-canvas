import {
  BOARD_FILE_FORMAT,
  BOARD_FILE_LIMITS,
  BOARD_FILE_VERSION,
  BoardFileSchema,
  CANVAS_SCHEMA_VERSION,
  parseBoardFile,
  type BoardFileEnvelope,
  type EmbeddedAsset,
} from '@cat/contracts';
import { createUuidV7Generator, type IdGenerator } from '../model/ids';
import type { CanvasDocument, CustomElement, Element, ElementId, PageId } from '../model/types';
import { formatIssues, validateDocument } from '../model/validate';
import { migrateDocument, type DocumentMigration } from '../persistence/migrate';
import type { CustomElementModel, PluginCatalog } from '../plugins/plugin-api';
import { base64Decode, base64Encode, sha256Hex } from '../util/bytes';

/**
 * Board files (`.board.json`, board-file-format.md, AR-T12), engine side of A2-T7: serialising a
 * document, collecting the assets it needs, and planning an import with fresh ids. Everything
 * here is pure: no network, no storage. Uploads and board creation are Agent 1's (§4 step 6).
 */

export type BoardFileErrorReason =
  'too-large' | 'not-json' | 'not-a-board-file' | 'newer-version' | 'invalid' | 'too-many-assets';

export class BoardFileError extends Error {
  constructor(
    readonly reason: BoardFileErrorReason,
    message: string,
    readonly issues: readonly { path: string; message: string }[] = [],
  ) {
    super(message);
    this.name = 'BoardFileError';
  }
}

/** Plugin data at the plugin's current version, or `undefined` when it cannot be read. */
function currentData(model: CustomElementModel, el: CustomElement): unknown {
  let data: unknown = el.data;
  if (el.customVersion > model.version) return undefined;
  try {
    if (el.customVersion < model.version) {
      if (!model.migrate) return undefined;
      data = model.migrate(data, el.customVersion);
    }
    const parsed = model.dataSchema.safeParse(data);
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The asset ids `doc` references (§5, §6): every `ImageElement.assetId` and, through the plugin's
 * `assetRefs`, the ids inside custom element data. Sorted and unique. Types that are not
 * registered or have no `assetRefs` contribute nothing.
 */
export function boardFileAssetIds(doc: CanvasDocument, plugins?: PluginCatalog): string[] {
  const ids = new Set<string>();
  for (const el of Object.values(doc.elements)) {
    if (el.type === 'image') ids.add(el.assetId);
    else if (el.type === 'custom') {
      const model = plugins?.elementModel(el.customType);
      if (!model?.assetRefs) continue;
      const data = currentData(model, el);
      if (data === undefined) continue;
      try {
        for (const id of model.assetRefs(data)) if (typeof id === 'string' && id) ids.add(id);
      } catch {
        // A plugin bug leaves that element's assets out; the file is still valid.
      }
    }
  }
  return [...ids].sort();
}

/** One asset for the file (§2): the decoded bytes are hashed and base64-encoded here. */
export function embedAssetBytes(
  bytes: Uint8Array,
  meta: { mimeType: string; originalFilename: string },
): EmbeddedAsset {
  return {
    mimeType: meta.mimeType,
    originalFilename: meta.originalFilename,
    byteSize: bytes.length,
    sha256: sha256Hex(bytes),
    data: base64Encode(bytes),
  };
}

export interface BoardFileExportInput {
  readonly title: string;
  /** Default now. */
  readonly exportedAt?: Date;
  /** Keyed by the asset id used in the document. Omit for "without pictures and documents". */
  readonly assets?: Readonly<Record<string, EmbeddedAsset>>;
}

/**
 * The board file for `doc` as text (§2, §6). The document must be valid; the envelope is checked
 * with `BoardFileSchema`, and a file import would refuse (over 64 MiB, over 200 assets) is never
 * produced: it throws `BoardFileError` instead, so the UI can offer the file without assets.
 */
export function serializeBoardFile(doc: CanvasDocument, input: BoardFileExportInput): string {
  const valid = validateDocument(doc);
  if (!valid.ok)
    throw new BoardFileError('invalid', `the document is invalid:\n${formatIssues(valid.issues)}`);
  const assets = input.assets ?? undefined;
  if (assets && Object.keys(assets).length > BOARD_FILE_LIMITS.maxEmbeddedAssets)
    throw new BoardFileError(
      'too-many-assets',
      `at most ${BOARD_FILE_LIMITS.maxEmbeddedAssets} pictures and documents can be embedded`,
    );
  const envelope: BoardFileEnvelope = {
    format: BOARD_FILE_FORMAT,
    formatVersion: BOARD_FILE_VERSION,
    exportedAt: (input.exportedAt ?? new Date()).toISOString(),
    title: input.title.trim().slice(0, BOARD_FILE_LIMITS.maxTitle) || 'Untitled board',
    document: doc,
    ...(assets ? { assets: { ...assets } } : {}),
  };
  const checked = BoardFileSchema.safeParse(envelope);
  if (!checked.success)
    throw new BoardFileError(
      'invalid',
      'the board file would be invalid',
      checked.error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })),
    );
  const text = JSON.stringify(envelope);
  // A conservative byte bound first (UTF-16 units × 3), then the exact check by the parser.
  if (text.length * 3 > BOARD_FILE_LIMITS.maxFileBytes) {
    const parsed = parseBoardFile(text);
    if (!parsed.success && parsed.reason === 'too-large')
      throw new BoardFileError('too-large', 'the board file would be larger than 64 MiB');
  }
  return text;
}

/* -------------------------------------------------------------------------------- import */

/** An embedded asset that passed its size and hash check (§4 step 4), ready for `POST /assets`. */
export interface AssetToUpload {
  /** The asset id used in the file's document. */
  readonly assetId: string;
  readonly mimeType: string;
  readonly originalFilename: string;
  readonly bytes: Uint8Array;
}

export interface UnresolvedAsset {
  readonly assetId: string;
  readonly reason: 'not-embedded' | 'size-mismatch' | 'hash-mismatch' | 'not-uploaded';
}

export interface ImportPlan {
  readonly title: string;
  /**
   * The document with fresh page and element ids; asset references still use the file's ids
   * until `applyAssetMap`. `boardId` is the file's: the server assigns the new one (§4 step 6).
   */
  readonly document: CanvasDocument;
  readonly assetsToUpload: readonly AssetToUpload[];
  /** Assets the document needs that cannot be imported (`not-embedded`, failed checks). */
  readonly unresolved: readonly UnresolvedAsset[];
  /** File id → new id (§4 step 5). */
  readonly pageIds: ReadonlyMap<PageId, PageId>;
  readonly elementIds: ReadonlyMap<ElementId, ElementId>;
}

export interface ImportOptions {
  /** For custom elements: `assetRefs` and `remapRefs` (§5). */
  readonly plugins?: PluginCatalog;
  /** Default: UUID v7 (§4 step 5). */
  readonly newId?: IdGenerator;
  /** Canvas schema migrations (§4 step 3), as for loading a board. */
  readonly migrations?: readonly DocumentMigration[];
}

/**
 * Plans a board-file import (§4 steps 1–5) without side effects:
 * 1–2. the size and envelope (`parseBoardFile`);
 * 3. the document's migration, schemas, invariants and limits (`migrateDocument`);
 * 4. each embedded asset's decoded size and SHA-256 (a mismatch drops that asset only); assets the
 *    document references but the file does not carry are `unresolved`;
 * 5. fresh UUID v7 ids for every page and element, with `pageId`, `groupId`, `pageOrder` and the
 *    keys rewritten. Element `index` values are kept.
 * Throws `BoardFileError` when the file cannot be imported at all.
 */
export function planImport(file: string, options: ImportOptions = {}): ImportPlan {
  const parsed = parseBoardFile(file);
  if (!parsed.success) {
    const message =
      parsed.reason === 'not-a-board-file' || parsed.reason === 'newer-version'
        ? 'This file is not a Chalk-and-Talk board, or it comes from a newer version.'
        : parsed.reason === 'too-large'
          ? 'The board file is larger than 64 MiB.'
          : 'The board file is damaged.';
    throw new BoardFileError(parsed.reason, message, parsed.issues);
  }
  const envelope = parsed.file;
  let source: CanvasDocument;
  try {
    source = migrateDocument(envelope.document, options.migrations).doc;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const newer = envelope.document.schemaVersion > CANVAS_SCHEMA_VERSION;
    throw new BoardFileError(
      newer ? 'newer-version' : 'invalid',
      newer
        ? 'This file is not a Chalk-and-Talk board, or it comes from a newer version.'
        : message,
    );
  }

  // Step 4: embedded assets.
  const needed = new Set(boardFileAssetIds(source, options.plugins));
  const assetsToUpload: AssetToUpload[] = [];
  const unresolved: UnresolvedAsset[] = [];
  const embedded = envelope.assets ?? {};
  for (const [assetId, asset] of Object.entries(embedded)) {
    if (!needed.has(assetId)) continue; // Not referenced: nothing to upload.
    const bytes = base64Decode(asset.data);
    if (!bytes || bytes.length !== asset.byteSize) {
      unresolved.push({ assetId, reason: 'size-mismatch' });
      continue;
    }
    if (sha256Hex(bytes) !== asset.sha256) {
      unresolved.push({ assetId, reason: 'hash-mismatch' });
      continue;
    }
    assetsToUpload.push({
      assetId,
      mimeType: asset.mimeType,
      originalFilename: asset.originalFilename,
      bytes,
    });
  }
  for (const assetId of needed)
    if (!(assetId in embedded)) unresolved.push({ assetId, reason: 'not-embedded' });

  // Step 5: fresh ids.
  const newId = options.newId ?? createUuidV7Generator();
  const pageIds = new Map<PageId, PageId>();
  const elementIds = new Map<ElementId, ElementId>();
  const fresh = (used: Set<string>): string => {
    for (let i = 0; i < 8; i++) {
      const id = newId();
      if (!used.has(id)) {
        used.add(id);
        return id;
      }
    }
    throw new BoardFileError('invalid', 'could not generate unique ids');
  };
  const used = new Set<string>();
  for (const id of source.pageOrder) pageIds.set(id, fresh(used));
  for (const id of Object.keys(source.pages)) if (!pageIds.has(id)) pageIds.set(id, fresh(used));
  for (const id of Object.keys(source.elements)) elementIds.set(id, fresh(used));

  const pages: CanvasDocument['pages'] = {};
  for (const [id, page] of Object.entries(source.pages)) {
    const nid = pageIds.get(id) as PageId;
    pages[nid] = { ...page, id: nid };
  }
  const elements: CanvasDocument['elements'] = {};
  for (const [id, el] of Object.entries(source.elements)) {
    const nid = elementIds.get(id) as ElementId;
    const next = { ...el, id: nid, pageId: pageIds.get(el.pageId) as PageId } as Element;
    if (el.groupId !== undefined) next.groupId = elementIds.get(el.groupId) ?? el.groupId;
    elements[nid] = next;
  }
  const document: CanvasDocument = {
    ...source,
    pages,
    pageOrder: source.pageOrder.map((id) => pageIds.get(id) as PageId),
    elements,
  };
  const check = validateDocument(document);
  if (!check.ok)
    throw new BoardFileError(
      'invalid',
      `the imported document is invalid:\n${formatIssues(check.issues)}`,
    );
  return {
    title: envelope.title,
    document,
    assetsToUpload,
    unresolved,
    pageIds,
    elementIds,
  };
}

export interface AppliedImport {
  /** The document to `PUT` (after setting `boardId` from `POST /boards`, §4 step 6.4). */
  readonly document: CanvasDocument;
  /** Every asset that did not make it: the plan's plus uploads that were refused or skipped. */
  readonly unresolved: readonly UnresolvedAsset[];
  /** Custom elements kept unchanged because their plugin's `remapRefs` failed or was invalid. */
  readonly remapFailures: readonly ElementId[];
}

/**
 * §4 step 6.2: rewrites asset references with `assets` (file asset id → uploaded asset id):
 * `ImageElement.assetId`, and custom element data through the plugin's `remapRefs`, which also
 * receives the element id map. Its result must pass the plugin's `dataSchema` again; otherwise
 * the element keeps its data and is listed in `remapFailures`. Elements whose asset is not in
 * the map keep their reference and render the missing-asset placeholder (§4 step 7). Pure.
 */
export function applyAssetMap(
  plan: ImportPlan,
  assets: ReadonlyMap<string, string>,
  options: { plugins?: PluginCatalog } = {},
): AppliedImport {
  const elements: CanvasDocument['elements'] = {};
  const remapFailures: ElementId[] = [];
  for (const [id, el] of Object.entries(plan.document.elements)) {
    if (el.type === 'image') {
      const to = assets.get(el.assetId);
      elements[id] = to ? { ...el, assetId: to } : el;
    } else if (el.type === 'custom') {
      const model = options.plugins?.elementModel(el.customType);
      if (!model?.remapRefs) {
        elements[id] = el;
        continue;
      }
      const data = currentData(model, el);
      let next: CustomElement | null = null;
      if (data !== undefined) {
        try {
          const mapped = model.remapRefs(data, { assets, elements: plan.elementIds });
          const reparsed = model.dataSchema.safeParse(mapped);
          if (reparsed.success)
            next = {
              ...el,
              customVersion: model.version,
              data: reparsed.data as CustomElement['data'],
            };
        } catch {
          next = null;
        }
      }
      if (next) elements[id] = next;
      else {
        elements[id] = el;
        remapFailures.push(id);
      }
    } else {
      elements[id] = el;
    }
  }
  const document: CanvasDocument = { ...plan.document, elements };
  const check = validateDocument(document);
  if (!check.ok)
    throw new BoardFileError(
      'invalid',
      `the imported document is invalid:\n${formatIssues(check.issues)}`,
    );
  const unresolved = [...plan.unresolved];
  for (const a of plan.assetsToUpload)
    if (!assets.has(a.assetId)) unresolved.push({ assetId: a.assetId, reason: 'not-uploaded' });
  return { document, unresolved, remapFailures };
}
