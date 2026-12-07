/**
 * Reading an asset the teacher already uploaded (API §5), for `importAssetIntoBoard`. The metadata
 * comes from `GET /assets/{id}` through `@cat/api-client`. pdf.js reads PDF bytes from the
 * owner-checked, same-origin content endpoint `GET /assets/{id}/content`, with byte ranges and the
 * session cookie. A missing, deleted or foreign asset answers `404` on both.
 */
import { assetContentPath, isApiError, type ApiClient } from '@cat/api-client';
import { UploadError, type ImportedAsset } from '../import/importer';
import type { PdfSource } from '../pdf/loader';
import { parseAssetResponse } from './assetResponse';

export interface AssetSource {
  /**
   * The caller's asset. Rejects with `UploadError`. The code is `NOT_FOUND` for a missing,
   * deleted or foreign asset.
   */
  get(assetId: string, signal?: AbortSignal): Promise<ImportedAsset>;
  /** Where pdf.js reads the asset's bytes. */
  pdfSource(assetId: string): PdfSource;
}

function lookupError(error: unknown): UploadError {
  if (!isApiError(error))
    return new UploadError('The file could not be read. Try again.', undefined);
  switch (error.code) {
    case 'NOT_FOUND':
      return new UploadError('This picture or document is no longer available.', error.code);
    case 'NETWORK_ERROR':
      return new UploadError('The server could not be reached. Try again.', error.code);
    case 'UNAUTHENTICATED':
      return new UploadError('Your session has ended. Sign in again.', error.code);
    default:
      return new UploadError(error.message || 'The file could not be read. Try again.', error.code);
  }
}

/** The real `AssetSource` over the app's API client. */
export function createApiAssetSource(client: ApiClient): AssetSource {
  return {
    async get(assetId, signal) {
      if (assetContentPath(assetId) === null) {
        throw new UploadError('This picture or document is no longer available.', 'NOT_FOUND');
      }
      try {
        return parseAssetResponse(
          await client.fetch<unknown>(`/assets/${encodeURIComponent(assetId)}`, {
            ...(signal ? { signal } : {}),
          }),
        );
      } catch (error) {
        if (error instanceof UploadError) throw error;
        if ((error as { name?: string } | null)?.name === 'AbortError') throw error;
        throw lookupError(error);
      }
    },
    pdfSource(assetId) {
      const url = assetContentPath(assetId);
      if (url === null) throw new UploadError('This document is no longer available.', 'NOT_FOUND');
      return { url };
    },
  };
}
