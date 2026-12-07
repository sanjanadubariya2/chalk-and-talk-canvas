import type { ApiClient } from '@cat/api-client';
import { CommandError, type EngineCore } from '@cat/canvas-engine';
import {
  browserPdfLoader,
  createApiAssetUploader,
  importFileIntoBoard,
  type AssetUploader,
  type BoardImportDeps,
  type BoardImportResult,
  type ImportKind,
} from '@cat/curriculum';
import type { BoardPluginGate } from './board-plugins';

/** What the canvas controller tells about the visible board. */
interface ViewSource {
  getViewport(): { x: number; y: number; zoom: number };
  getSize(): { width: number; height: number };
}

/**
 * The dependencies for `importFileIntoBoard` on a board page (CR-A5-11, reused by the Library tab
 * in CR-A5-13). The target document is read when the batch is built, after the upload, so edits
 * made meanwhile are taken into account. pdf.js is offered only while the server has PDF import
 * on. Null until the server's limits are known.
 */
export function importDepsFor(
  engine: EngineCore,
  client: ApiClient,
  gate: BoardPluginGate,
  pageId: string,
  view: ViewSource | null,
  uploader: AssetUploader = createApiAssetUploader(client),
): BoardImportDeps | null {
  const capabilities = gate.capabilities;
  if (!capabilities) return null;
  let viewport: BoardImportDeps['viewport'];
  if (view) {
    const { x, y, zoom } = view.getViewport();
    const { width, height } = view.getSize();
    viewport = { x, y, width: width / zoom, height: height / zoom };
  }
  return {
    uploader,
    limits: {
      maxImageBytes: capabilities.limits.maxImageBytes,
      maxPdfBytes: capabilities.limits.maxPdfBytes,
    },
    target: {
      get doc() {
        return engine.doc;
      },
      pageId,
      newId: engine.newId,
    },
    ...(viewport ? { viewport } : {}),
    ...(capabilities.features.pdfImport ? { pdfLoader: browserPdfLoader } : {}),
  };
}

/**
 * Imports one picked file and applies it to the board as one undo step. Anything but `ready`
 * changed nothing, and says why in plain text.
 */
export async function importOntoBoard(
  engine: EngineCore,
  deps: BoardImportDeps | null,
  file: File,
  kind: ImportKind,
): Promise<BoardImportResult> {
  if (!deps) {
    return {
      status: 'failed',
      filename: file.name,
      code: undefined,
      message: 'The server’s upload limits haven’t loaded yet. Try again in a moment.',
    };
  }
  const result = await importFileIntoBoard(file, 'picker', { ...deps, accept: [kind] });
  if (result.status !== 'ready') return result;
  try {
    engine.applyOperations(deps.target.pageId, result.operations, {
      label: kind === 'pdf' ? 'Add PDF' : 'Add picture',
    });
    return result;
  } catch (error) {
    if (!(error instanceof CommandError)) throw error;
    return {
      status: 'failed',
      filename: result.filename,
      code: error.code,
      message: `It was uploaded but couldn’t be placed on the board: ${error.message}`,
    };
  }
}
