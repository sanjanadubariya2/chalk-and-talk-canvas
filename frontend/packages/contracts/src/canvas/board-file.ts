/**
 * Board file format v1 (`.board.json`): docs/architecture/board-file-format.md (AR-T12).
 * The envelope is validated here. The embedded document is migrated and validated by the importer
 * (board-file-format §4 step 3), because it may carry an older `schemaVersion`.
 */
import { z } from 'zod';

export const BOARD_FILE_FORMAT = 'cat-board';
export const BOARD_FILE_VERSION = 1;
export const BOARD_FILE_EXTENSION = '.board.json';
export const BOARD_FILE_MEDIA_TYPE = 'application/vnd.chalkandtalk.board+json';

export const BOARD_FILE_LIMITS = {
  /** Whole file as read, checked before JSON parsing (§3). */
  maxFileBytes: 64 * 1024 * 1024,
  maxEmbeddedAssets: 200,
  maxTitle: 200,
  maxFilename: 255,
} as const;

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const SHA256_HEX = /^[0-9a-f]{64}$/;

export const EmbeddedAssetSchema = z.strictObject({
  mimeType: z.string().min(1).max(255),
  originalFilename: z.string().min(1).max(BOARD_FILE_LIMITS.maxFilename),
  byteSize: z.number().int().nonnegative(),
  sha256: z.string().regex(SHA256_HEX, 'must be lowercase hex sha256'),
  data: z
    .string()
    .regex(BASE64, 'must be standard base64 without line breaks')
    .refine((s) => s.length % 4 === 0, 'base64 length must be a multiple of 4'),
});

export const BoardFileSchema = z.strictObject({
  format: z.literal(BOARD_FILE_FORMAT),
  formatVersion: z.literal(BOARD_FILE_VERSION),
  exportedAt: z.iso.datetime({ offset: true }),
  title: z.string().min(1).max(BOARD_FILE_LIMITS.maxTitle),
  /** Validated separately after migration (§4 step 3); only its object shape is checked here. */
  document: z.looseObject({ schemaVersion: z.number().int().positive() }),
  assets: z
    .record(z.uuid(), EmbeddedAssetSchema)
    .refine(
      (a) => Object.keys(a).length <= BOARD_FILE_LIMITS.maxEmbeddedAssets,
      `at most ${BOARD_FILE_LIMITS.maxEmbeddedAssets} embedded assets`,
    )
    .optional(),
});

export type EmbeddedAsset = z.infer<typeof EmbeddedAssetSchema>;
export type BoardFileEnvelope = z.infer<typeof BoardFileSchema>;

export type BoardFileParseResult =
  | { success: true; file: BoardFileEnvelope }
  | {
      success: false;
      reason: 'too-large' | 'not-json' | 'not-a-board-file' | 'newer-version' | 'invalid';
      issues: { path: string; message: string }[];
    };

/** UTF-8 encoded length without `TextEncoder`, so the package stays free of DOM and Node types. */
export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 0x80) bytes += 1;
    else if (c < 0x800) bytes += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length) {
      const d = text.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) {
        bytes += 4;
        i++;
      } else bytes += 3;
    } else bytes += 3;
  }
  return bytes;
}

/**
 * Parses a board file's text (§4 steps 1 and 2). It never throws. The caller then migrates and
 * validates `file.document` with the canvas migrations and `parseCanvasDocument` (§4 step 3).
 */
export function parseBoardFile(text: string): BoardFileParseResult {
  // UTF-16 length is a lower bound on UTF-8 bytes; the exact check counts the encoded bytes.
  if (
    text.length > BOARD_FILE_LIMITS.maxFileBytes ||
    utf8ByteLength(text) > BOARD_FILE_LIMITS.maxFileBytes
  ) {
    return { success: false, reason: 'too-large', issues: [] };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { success: false, reason: 'not-json', issues: [] };
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { success: false, reason: 'not-a-board-file', issues: [] };
  }
  const head = raw as { format?: unknown; formatVersion?: unknown };
  if (head.format !== BOARD_FILE_FORMAT) {
    return { success: false, reason: 'not-a-board-file', issues: [] };
  }
  if (typeof head.formatVersion === 'number' && head.formatVersion > BOARD_FILE_VERSION) {
    return { success: false, reason: 'newer-version', issues: [] };
  }
  const parsed = BoardFileSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      success: false,
      reason: 'invalid',
      issues: parsed.error.issues.map((i) => ({
        path: i.path.map(String).join('.'),
        message: i.message,
      })),
    };
  }
  return { success: true, file: parsed.data };
}
