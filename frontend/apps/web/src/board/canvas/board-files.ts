import {
  ApiError,
  assetContentPath,
  createBoard,
  deleteBoard,
  putBoardDocument,
  type ApiClient,
} from '@cat/api-client';
import {
  applyAssetMap,
  BoardFileError,
  boardFileAssetIds,
  embedAssetBytes,
  planImport,
  serializeBoardFile,
  type EngineCore,
  type PageId,
  type TextElement,
} from '@cat/canvas-engine';
import {
  createAssetEmbedder,
  exportPageSvg,
  type AssetResolver,
  type CanvasController,
  type TextLayout,
} from '@cat/canvas-engine/view';
import { BOARD_FILE_LIMITS, type EmbeddedAsset } from '@cat/contracts';

/**
 * The File menu's work on the open board (A1-T14): pictures of pages for printing and export
 * (A2-T7), and board files (board-file-format.md, AR-T12). It lives in the canvas chunk with the
 * engine; the menu in the main chunk only calls it and reports the outcome.
 */
export interface BoardFileApi {
  /** Every page as a PNG, in page order: for printing and saving as PDF. */
  pagePngs(): Promise<Blob[]>;
  /** The page on screen as a PNG. */
  pagePng(): Promise<Blob>;
  /** The page on screen as a standalone SVG, pictures embedded. */
  pageSvg(): Promise<Blob>;
  /** The whole board as a `.board.json` file (§6). */
  boardFile(options: { title: string; withAssets: boolean }): Promise<BoardFileOutcome>;
  /** Imports a board file as a new board (§4). */
  openBoardFile(file: File): Promise<OpenBoardFileOutcome>;
}

export type BoardFileOutcome =
  | {
      ok: true;
      blob: Blob;
      /** Pictures that couldn't be fetched and were left out. */ missing: number;
    }
  /** The file would break a limit: offer it without pictures and documents (§6). */
  | { ok: false; reason: 'too-large' | 'too-many-assets' };

export type OpenFileFailure =
  'too-large' | 'not-a-board-file' | 'newer-version' | 'invalid' | 'too-many-assets' | 'not-saved';

export type OpenBoardFileOutcome =
  | { ok: true; boardId: string; title: string; /** §4 step 7. */ unresolved: number }
  | { ok: false; reason: OpenFileFailure };

/** What `POST /assets` needs: `@cat/curriculum`'s uploader, loaded only when a file is opened. */
export interface AssetUpload {
  upload(file: Blob, filename: string): Promise<{ id: string }>;
}

export interface BoardFileDeps {
  readonly engine: EngineCore;
  readonly client: ApiClient;
  controller(): CanvasController | null;
  pageOnScreen(): PageId;
  layoutText(el: TextElement): TextLayout;
  readonly resolveAsset: AssetResolver;
  /** Test seam; default: `createApiAssetUploader(client)` from `@cat/curriculum`. */
  uploader?(): Promise<AssetUpload>;
  /** Test seam for asset bytes; default `fetch`. */
  readonly fetch?: typeof fetch;
}

const svgBlob = (svg: string) => new Blob([svg], { type: 'image/svg+xml' });

async function defaultUploader(client: ApiClient): Promise<AssetUpload> {
  const { createApiAssetUploader } = await import('@cat/curriculum');
  const uploader = createApiAssetUploader(client);
  return { upload: (file, filename) => uploader.upload(file, filename, {}) };
}

interface AssetMeta {
  mimeType: string;
  originalFilename: string;
  byteSize: number;
}

function parseAssetMeta(body: unknown): AssetMeta | null {
  if (body === null || typeof body !== 'object') return null;
  const { mimeType, originalFilename, byteSize } = body as Record<string, unknown>;
  return typeof mimeType === 'string' &&
    typeof originalFilename === 'string' &&
    originalFilename.length > 0 &&
    typeof byteSize === 'number'
    ? { mimeType, originalFilename: originalFilename.slice(0, 255), byteSize }
    : null;
}

export function createBoardFileApi(deps: BoardFileDeps): BoardFileApi {
  const { engine, client } = deps;

  const controller = () => {
    const c = deps.controller();
    if (!c) throw new Error('the canvas is not running');
    return c;
  };

  /** The embedded pictures of the board (§6), or a limit it would break. */
  async function collectAssets(): Promise<
    | { ok: true; assets: Record<string, EmbeddedAsset>; missing: number }
    | { ok: false; reason: 'too-large' | 'too-many-assets' }
  > {
    const ids = boardFileAssetIds(engine.doc);
    if (ids.length > BOARD_FILE_LIMITS.maxEmbeddedAssets) {
      return { ok: false, reason: 'too-many-assets' };
    }
    const assets: Record<string, EmbeddedAsset> = {};
    let missing = 0;
    // Base64 grows the bytes by a third: stop early rather than build a file import would refuse.
    let budget = (BOARD_FILE_LIMITS.maxFileBytes * 3) / 4;
    for (const id of ids) {
      const path = assetContentPath(id);
      const meta = path
        ? parseAssetMeta(await client.fetch<unknown>(`/assets/${id}`).catch(() => null))
        : null;
      if (!path || !meta) {
        missing += 1;
        continue;
      }
      budget -= meta.byteSize;
      if (budget < 0) return { ok: false, reason: 'too-large' };
      const response = await (deps.fetch ?? fetch)(path, { credentials: 'same-origin' }).catch(
        () => null,
      );
      if (!response?.ok) {
        missing += 1;
        continue;
      }
      assets[id] = embedAssetBytes(new Uint8Array(await response.arrayBuffer()), meta);
    }
    return { ok: true, assets, missing };
  }

  return {
    async pagePngs() {
      const view = controller();
      const pngs: Blob[] = [];
      for (const pageId of engine.doc.pageOrder) {
        pngs.push((await view.exportPng({ pageId })).blob);
      }
      return pngs;
    },

    async pagePng() {
      return (await controller().exportPng({ pageId: deps.pageOnScreen() })).blob;
    },

    async pageSvg() {
      const embedder = createAssetEmbedder(deps.resolveAsset);
      const { svg } = await exportPageSvg(engine, deps.pageOnScreen(), {
        layoutText: deps.layoutText,
        embedAsset: embedder.embedAsset,
        loadBitmap: embedder.loadBitmap,
      });
      return svgBlob(svg);
    },

    async boardFile({ title, withAssets }) {
      let assets: Record<string, EmbeddedAsset> | undefined;
      let missing = 0;
      if (withAssets) {
        const collected = await collectAssets();
        if (!collected.ok) return collected;
        assets = collected.assets;
        missing = collected.missing;
      }
      try {
        const text = serializeBoardFile(engine.doc, { title, ...(assets ? { assets } : {}) });
        return { ok: true, blob: new Blob([text], { type: 'application/json' }), missing };
      } catch (error) {
        if (
          error instanceof BoardFileError &&
          (error.reason === 'too-large' || error.reason === 'too-many-assets')
        ) {
          return { ok: false, reason: error.reason };
        }
        throw error;
      }
    },

    async openBoardFile(file) {
      // §4 step 1: refuse before reading.
      if (file.size > BOARD_FILE_LIMITS.maxFileBytes) return { ok: false, reason: 'too-large' };
      let plan;
      try {
        // Steps 2 to 5: envelope, migration and validation, embedded asset checks, fresh ids.
        plan = planImport(await file.text(), { newId: engine.newId });
      } catch (error) {
        if (!(error instanceof BoardFileError)) throw error;
        return {
          ok: false,
          reason: error.reason === 'not-json' ? 'not-a-board-file' : error.reason,
        };
      }
      // Step 6.1: upload what passed; a refused upload leaves that asset unresolved.
      const uploaded = new Map<string, string>();
      if (plan.assetsToUpload.length > 0) {
        const uploader = await (deps.uploader?.() ?? defaultUploader(client));
        for (const asset of plan.assetsToUpload) {
          try {
            const blob = new Blob([asset.bytes as Uint8Array<ArrayBuffer>], {
              type: asset.mimeType,
            });
            uploaded.set(asset.assetId, (await uploader.upload(blob, asset.originalFilename)).id);
          } catch (error) {
            if (!(error instanceof Error)) throw error;
          }
        }
      }
      // Step 6.2 to 6.5.
      const applied = applyAssetMap(plan, uploaded);
      const board = await createBoard(client, plan.title);
      const now = new Date().toISOString();
      try {
        await putBoardDocument(
          client,
          board.id,
          { ...applied.document, boardId: board.id, meta: { createdAt: now, updatedAt: now } },
          1,
        );
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        await deleteBoard(client, board.id).catch(() => undefined);
        return { ok: false, reason: 'not-saved' };
      }
      return {
        ok: true,
        boardId: board.id,
        title: board.title,
        unresolved: applied.unresolved.length,
      };
    },
  };
}
