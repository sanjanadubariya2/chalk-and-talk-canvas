/**
 * The contract's `Asset` (API §5), checked on every response. Anything else is an `UploadError`
 * with code `UNEXPECTED_RESPONSE`, never guessed at.
 */
import { z } from 'zod';
import { UploadError, type ImportedAsset } from '../import/importer';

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

export function parseAssetResponse(body: unknown): ImportedAsset {
  const parsed = assetSchema.safeParse(body);
  if (!parsed.success) {
    throw new UploadError(
      'The server answered in a way this version of the app does not understand.',
      'UNEXPECTED_RESPONSE',
    );
  }
  return parsed.data;
}
