/**
 * The real `AssetUploader`: `POST /assets` (API contract §5) through `@cat/api-client`, so the
 * session cookie, CSRF header and problem+json handling are the app's own. The response is checked
 * against the contract's `Asset`; anything else is an `UploadError`, never guessed at.
 */
import { isApiError, type ApiClient } from '@cat/api-client';
import { z } from 'zod';
import { UploadError, type AssetUploader, type ImportedAsset } from '../import/importer';

const assetSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['IMAGE', 'PDF', 'MODEL_3D']),
  mimeType: z.string(),
  byteSize: z.number().int().min(0),
  originalFilename: z.string(),
  status: z.enum(['PENDING', 'READY', 'FAILED']),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  pageCount: z.number().int().nullable(),
});

/** How often, and how many times, a `PENDING` asset is checked again before giving up. */
export const ASSET_READY_POLL = { intervalMs: 500, attempts: 20 } as const;

export interface ApiAssetUploaderOptions {
  /** Waits between status checks. Tests pass an immediate one. */
  readonly wait?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

function defaultWait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason as Error);
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(signal.reason as Error);
      },
      { once: true },
    );
  });
}

function parseAsset(body: unknown): ImportedAsset {
  const parsed = assetSchema.safeParse(body);
  if (!parsed.success) {
    throw new UploadError(
      'The server answered in a way this version of the app does not understand.',
      'UNEXPECTED_RESPONSE',
    );
  }
  return parsed.data;
}

/** A user-facing message for a refused upload. Server text is shown as plain text only. */
function uploadMessage(error: unknown): UploadError {
  if (!isApiError(error)) return new UploadError('The upload failed. Try again.', undefined);
  switch (error.code) {
    case 'PAYLOAD_TOO_LARGE':
      return new UploadError(
        error.problem?.detail ?? 'The file is too large for this server.',
        error.code,
      );
    case 'UNSUPPORTED_MEDIA_TYPE':
      return new UploadError('This kind of file cannot be uploaded.', error.code);
    case 'NETWORK_ERROR':
      return new UploadError('The server could not be reached. Try again.', error.code);
    case 'UNAUTHENTICATED':
      return new UploadError('Your session has ended. Sign in again.', error.code);
    default:
      return new UploadError(error.message || 'The upload failed. Try again.', error.code);
  }
}

/**
 * Uploads with `POST /assets` and resolves with the stored asset once it is `READY`. A `PENDING`
 * asset is checked again with `GET /assets/{id}` a bounded number of times. Progress is reported
 * as 0 and 1 only: `fetch` has no upload progress events.
 */
export function createApiAssetUploader(
  client: ApiClient,
  options: ApiAssetUploaderOptions = {},
): AssetUploader {
  const wait = options.wait ?? defaultWait;
  return {
    async upload(file, filename, { onProgress, signal }) {
      const form = new FormData();
      form.append('file', file, filename);
      onProgress?.(0);
      let asset: ImportedAsset;
      try {
        asset = parseAsset(
          await client.fetch<unknown>('/assets', {
            method: 'POST',
            body: form,
            ...(signal ? { signal } : {}),
          }),
        );
        for (let attempt = 0; asset.status === 'PENDING'; attempt += 1) {
          if (attempt >= ASSET_READY_POLL.attempts) {
            throw new UploadError(
              'The server is still processing the file. Try again in a moment.',
              'ASSET_PENDING',
            );
          }
          await wait(ASSET_READY_POLL.intervalMs, signal);
          asset = parseAsset(
            await client.fetch<unknown>(`/assets/${encodeURIComponent(asset.id)}`, {
              ...(signal ? { signal } : {}),
            }),
          );
        }
      } catch (error) {
        if (error instanceof UploadError) throw error;
        if ((error as { name?: string } | null)?.name === 'AbortError') throw error;
        throw uploadMessage(error);
      }
      if (asset.status === 'FAILED') {
        throw new UploadError('The server could not process this file.', 'ASSET_FAILED');
      }
      onProgress?.(1);
      return asset;
    },
  };
}
