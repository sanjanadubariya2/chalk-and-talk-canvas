/**
 * The document import interface: one pipeline for picked, dropped and pasted files.
 *
 *   check (magic bytes, size, image pixels) → upload via an injected `AssetUploader` → result
 *
 * The uploader is a port. The real one is `createApiAssetUploader` (`POST /assets` through
 * `@cat/api-client`); tests inject stand-ins. Placing the result on a board is
 * `importFileIntoBoard` (src/board/boardImport.ts).
 */
import {
  checkImportCandidate,
  SNIFF_BYTES,
  type DetectedType,
  type ImportKind,
  type ImportLimits,
} from './fileType';
import {
  imageTooLargeMessage,
  isWithinImagePixelLimit,
  readImageFileDimensions,
} from './imageDimensions';

/** The subset of the contract `Asset` (API contracts §5) that import needs. Draft, package-local. */
export interface ImportedAsset {
  id: string;
  kind: 'IMAGE' | 'PDF' | 'MODEL_3D';
  mimeType: string;
  byteSize: number;
  originalFilename: string;
  pageCount: number | null;
  width: number | null;
  height: number | null;
  /** Processing state. Uploaders resolve only with `READY` assets; absent in older fixtures. */
  status?: 'PENDING' | 'READY' | 'FAILED';
}

/** An error from the server, carrying the problem+json `detail` and `code`, if any. */
export class UploadError extends Error {
  constructor(
    message: string,
    public readonly code: string | undefined,
  ) {
    super(message);
    this.name = 'UploadError';
  }
}

export interface AssetUploader {
  upload(
    file: Blob,
    filename: string,
    options: { onProgress?: (fraction: number) => void; signal?: AbortSignal },
  ): Promise<ImportedAsset>;
}

export type ImportOrigin = 'picker' | 'drop' | 'paste';

export type ImportEvent =
  | { type: 'checking'; filename: string }
  | { type: 'rejected'; filename: string; code: string; message: string }
  | { type: 'uploading'; filename: string; progress: number }
  | { type: 'uploaded'; filename: string; asset: ImportedAsset }
  | { type: 'failed'; filename: string; code: string | undefined; message: string }
  | { type: 'cancelled'; filename: string };

export type ImportOutcome =
  | { status: 'uploaded'; filename: string; detected: DetectedType; asset: ImportedAsset }
  | { status: 'rejected' | 'failed'; filename: string; code: string | undefined; message: string }
  | { status: 'cancelled'; filename: string };

export interface ImportDeps {
  uploader: AssetUploader;
  limits: ImportLimits;
  onEvent?: (e: ImportEvent) => void;
  signal?: AbortSignal;
  /**
   * Refuses a detected kind before upload: return a message to reject it (code
   * `KIND_NOT_ALLOWED`), or null to go on. Default: every supported kind is allowed.
   */
  allowKind?: (kind: ImportKind) => string | null;
}

/** A name for pasted images, which have no filename. */
export function fallbackFilename(
  origin: ImportOrigin,
  detected: DetectedType,
  now = new Date(),
): string {
  const subtype = detected.mimeType.split('/')[1] ?? 'bin';
  const ext = subtype.replace('jpeg', 'jpg');
  const stamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return `${origin === 'paste' ? 'pasted' : 'imported'}-${stamp}.${ext}`;
}

async function readHead(file: Blob): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer());
}

function isAbort(err: unknown): boolean {
  return (err as { name?: string } | null)?.name === 'AbortError';
}

/** Imports one file. It never throws for expected failures; it returns an outcome instead. */
export async function importFile(
  file: Blob & { name?: string },
  origin: ImportOrigin,
  deps: ImportDeps,
): Promise<ImportOutcome> {
  const emit = deps.onEvent ?? (() => undefined);
  let filename = file.name?.trim() || 'untitled';
  emit({ type: 'checking', filename });

  const check = checkImportCandidate(
    { name: filename, size: file.size, declaredType: file.type, head: await readHead(file) },
    deps.limits,
  );
  if (!check.ok) {
    emit({ type: 'rejected', filename, code: check.code, message: check.message });
    return { status: 'rejected', filename, code: check.code, message: check.message };
  }
  const refusal = deps.allowKind?.(check.detected.kind) ?? null;
  if (refusal !== null) {
    emit({ type: 'rejected', filename, code: 'KIND_NOT_ALLOWED', message: refusal });
    return { status: 'rejected', filename, code: 'KIND_NOT_ALLOWED', message: refusal };
  }
  if (check.detected.kind === 'image') {
    // The server's 50 MP rule (API §5), checked from the header before uploading.
    const dims = await readImageFileDimensions(file);
    if (dims && !isWithinImagePixelLimit(dims)) {
      const message = imageTooLargeMessage(filename, dims);
      emit({ type: 'rejected', filename, code: 'IMAGE_TOO_LARGE', message });
      return { status: 'rejected', filename, code: 'IMAGE_TOO_LARGE', message };
    }
  }
  if (!file.name?.trim()) filename = fallbackFilename(origin, check.detected);

  if (deps.signal?.aborted) {
    emit({ type: 'cancelled', filename });
    return { status: 'cancelled', filename };
  }

  emit({ type: 'uploading', filename, progress: 0 });
  try {
    const asset = await deps.uploader.upload(file, filename, {
      onProgress: (p) =>
        emit({ type: 'uploading', filename, progress: Math.min(1, Math.max(0, p)) }),
      ...(deps.signal ? { signal: deps.signal } : {}),
    });
    emit({ type: 'uploaded', filename, asset });
    return { status: 'uploaded', filename, detected: check.detected, asset };
  } catch (err) {
    if (isAbort(err) || deps.signal?.aborted) {
      emit({ type: 'cancelled', filename });
      return { status: 'cancelled', filename };
    }
    const code = err instanceof UploadError ? err.code : undefined;
    const message = err instanceof UploadError ? err.message : 'The upload failed. Try again.';
    emit({ type: 'failed', filename, code, message });
    return { status: 'failed', filename, code, message };
  }
}

/** Imports several files one after another, so one failure does not stop the rest. */
export async function importFiles(
  files: readonly (Blob & { name?: string })[],
  origin: ImportOrigin,
  deps: ImportDeps,
): Promise<ImportOutcome[]> {
  const out: ImportOutcome[] = [];
  for (const f of files) out.push(await importFile(f, origin, deps));
  return out;
}
