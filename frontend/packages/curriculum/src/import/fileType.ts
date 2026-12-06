/**
 * Client-side pre-checks for document import. They mirror the server's
 * allow-list (API contract §5, architecture §6): PDF, PNG, JPEG, WebP and GIF.
 * SVG is not allowed in phase 1.
 *
 * These checks are only there for fast feedback. The server checks magic bytes
 * and size limits authoritatively, and its problem message wins.
 */

export type ImportKind = 'pdf' | 'image';

export interface DetectedType {
  kind: ImportKind;
  mimeType: 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
}

/** The number of leading bytes `detectFileType` needs. */
export const SNIFF_BYTES = 16;

function startsWith(bytes: Uint8Array, sig: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + sig.length) return false;
  return sig.every((b, i) => bytes[offset + i] === b);
}

/** Identifies a file from its first bytes. Returns null for anything outside the allow-list. */
export function detectFileType(head: Uint8Array): DetectedType | null {
  if (startsWith(head, [0x25, 0x50, 0x44, 0x46, 0x2d]))
    return { kind: 'pdf', mimeType: 'application/pdf' }; // %PDF-
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return { kind: 'image', mimeType: 'image/png' };
  if (startsWith(head, [0xff, 0xd8, 0xff])) return { kind: 'image', mimeType: 'image/jpeg' };
  if (startsWith(head, [0x52, 0x49, 0x46, 0x46]) && startsWith(head, [0x57, 0x45, 0x42, 0x50], 8)) {
    return { kind: 'image', mimeType: 'image/webp' }; // RIFF....WEBP
  }
  if (
    startsWith(head, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) ||
    startsWith(head, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61])
  ) {
    return { kind: 'image', mimeType: 'image/gif' }; // GIF87a / GIF89a
  }
  return null;
}

/** Size limits from `GET /system/capabilities` → `limits`. */
export interface ImportLimits {
  maxPdfBytes: number;
  maxImageBytes: number;
}

export interface ImportCandidate {
  name: string;
  size: number;
  /** The browser-reported MIME type. Informational only. */
  declaredType: string;
  head: Uint8Array;
}

export type ImportCheck =
  | { ok: true; detected: DetectedType }
  | { ok: false; code: 'EMPTY' | 'UNSUPPORTED_TYPE' | 'TOO_LARGE'; message: string };

function formatMb(bytes: number): string {
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
}

export function checkImportCandidate(file: ImportCandidate, limits: ImportLimits): ImportCheck {
  if (file.size <= 0) return { ok: false, code: 'EMPTY', message: `"${file.name}" is empty` };
  const detected = detectFileType(file.head);
  if (!detected) {
    return {
      ok: false,
      code: 'UNSUPPORTED_TYPE',
      message: `"${file.name}" is not a supported file. Use PDF, PNG, JPEG, WebP or GIF.`,
    };
  }
  const limit = detected.kind === 'pdf' ? limits.maxPdfBytes : limits.maxImageBytes;
  if (file.size > limit) {
    return {
      ok: false,
      code: 'TOO_LARGE',
      message: `"${file.name}" is ${formatMb(file.size)}. The limit for this type is ${formatMb(limit)}.`,
    };
  }
  return { ok: true, detected };
}
