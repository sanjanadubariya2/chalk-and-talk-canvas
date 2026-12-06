// @vitest-environment node
/**
 * Document import pipeline tests with a fake uploader. The fake lives only in
 * this test file. The package ships no uploader implementation.
 */
import { describe, expect, it } from 'vitest';
import {
  checkImportCandidate,
  detectFileType,
  fallbackFilename,
  importFile,
  importFiles,
  UploadError,
  type AssetUploader,
  type ImportEvent,
  type ImportedAsset,
} from '../../index';

const MB = 1024 * 1024;
const limits = { maxPdfBytes: 50 * MB, maxImageBytes: 20 * MB };

const SIG = {
  pdf: [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37],
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  jpeg: [0xff, 0xd8, 0xff, 0xe0],
  webp: [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50],
  gif: [...'GIF89a'].map((c) => c.charCodeAt(0)),
  svg: [...'<svg xmlns'].map((c) => c.charCodeAt(0)),
};

function file(bytes: number[], name: string, type = ''): File {
  return new File([new Uint8Array([...bytes, ...new Array(32).fill(0)])], name, { type });
}

function fakeAsset(filename: string, overrides: Partial<ImportedAsset> = {}): ImportedAsset {
  return {
    id: '0193a0b0-0000-7000-8000-0000000000aa',
    kind: 'PDF',
    mimeType: 'application/pdf',
    byteSize: 40,
    originalFilename: filename,
    pageCount: 1,
    width: null,
    height: null,
    ...overrides,
  };
}

function fakeUploader(
  behaviour: 'ok' | 'server-error' | 'network' | 'abort' = 'ok',
): AssetUploader & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async upload(_blob, filename, { onProgress }) {
      calls.push(filename);
      onProgress?.(0.5);
      if (behaviour === 'server-error')
        throw new UploadError('PDF is encrypted', 'UNSUPPORTED_MEDIA_TYPE');
      if (behaviour === 'network') throw new TypeError('Failed to fetch');
      if (behaviour === 'abort') throw new DOMException('aborted', 'AbortError');
      onProgress?.(1);
      return fakeAsset(filename);
    },
  };
}

describe('detectFileType', () => {
  it('detects allowed types by magic bytes, whatever the extension says', () => {
    expect(detectFileType(new Uint8Array(SIG.pdf))).toEqual({
      kind: 'pdf',
      mimeType: 'application/pdf',
    });
    expect(detectFileType(new Uint8Array(SIG.png))?.mimeType).toBe('image/png');
    expect(detectFileType(new Uint8Array(SIG.jpeg))?.mimeType).toBe('image/jpeg');
    expect(detectFileType(new Uint8Array(SIG.webp))?.mimeType).toBe('image/webp');
    expect(detectFileType(new Uint8Array(SIG.gif))?.mimeType).toBe('image/gif');
  });

  it('rejects SVG, truncated headers and unknown data', () => {
    expect(detectFileType(new Uint8Array(SIG.svg))).toBeNull();
    expect(detectFileType(new Uint8Array([0x25, 0x50]))).toBeNull();
    expect(
      detectFileType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x41, 0x56, 0x49, 0x20])),
    ).toBeNull(); // RIFF AVI
    expect(detectFileType(new Uint8Array())).toBeNull();
  });
});

describe('checkImportCandidate', () => {
  const head = new Uint8Array(SIG.pdf);
  it('enforces per-type size limits from capabilities', () => {
    expect(
      checkImportCandidate({ name: 'a.pdf', size: 50 * MB, declaredType: '', head }, limits).ok,
    ).toBe(true);
    const tooBig = checkImportCandidate(
      { name: 'a.pdf', size: 50 * MB + 1, declaredType: '', head },
      limits,
    );
    expect(tooBig).toMatchObject({ ok: false, code: 'TOO_LARGE' });
    const img = checkImportCandidate(
      { name: 'i.png', size: 21 * MB, declaredType: 'image/png', head: new Uint8Array(SIG.png) },
      limits,
    );
    expect(img).toMatchObject({
      ok: false,
      code: 'TOO_LARGE',
      message: expect.stringContaining('20 MB'),
    });
  });

  it('rejects empty files and unsupported types', () => {
    expect(
      checkImportCandidate({ name: 'e.pdf', size: 0, declaredType: '', head }, limits),
    ).toMatchObject({ code: 'EMPTY' });
    expect(
      checkImportCandidate(
        { name: 'x.svg', size: 10, declaredType: 'image/svg+xml', head: new Uint8Array(SIG.svg) },
        limits,
      ),
    ).toMatchObject({ code: 'UNSUPPORTED_TYPE' });
  });
});

describe('importFile', () => {
  it('checks, uploads with progress, and returns the asset', async () => {
    const events: ImportEvent[] = [];
    const uploader = fakeUploader();
    const out = await importFile(file(SIG.pdf, 'worksheet.pdf'), 'picker', {
      uploader,
      limits,
      onEvent: (e) => events.push(e),
    });
    expect(out).toMatchObject({
      status: 'uploaded',
      filename: 'worksheet.pdf',
      detected: { kind: 'pdf' },
    });
    expect(
      events.map((e) => (e.type === 'uploading' ? `uploading:${e.progress}` : e.type)),
    ).toEqual(['checking', 'uploading:0', 'uploading:0.5', 'uploading:1', 'uploaded']);
  });

  it('never uploads a rejected file', async () => {
    const uploader = fakeUploader();
    const out = await importFile(file(SIG.svg, 'diagram.svg'), 'drop', { uploader, limits });
    expect(out).toMatchObject({ status: 'rejected', code: 'UNSUPPORTED_TYPE' });
    expect(uploader.calls).toEqual([]);
  });

  it('names pasted images that have no filename', async () => {
    const uploader = fakeUploader();
    const pasted = new Blob([new Uint8Array([...SIG.png, ...new Array(8).fill(0)])], {
      type: 'image/png',
    });
    const out = await importFile(pasted, 'paste', { uploader, limits });
    expect(out.filename).toMatch(/^pasted-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.png$/);
    expect(uploader.calls).toEqual([out.filename]);
    expect(
      fallbackFilename(
        'drop',
        { kind: 'image', mimeType: 'image/jpeg' },
        new Date('2026-11-21T10:00:00Z'),
      ),
    ).toBe('imported-2026-11-21T10-00-00.jpg');
  });

  it('surfaces the server problem message on failure', async () => {
    const out = await importFile(file(SIG.pdf, 'locked.pdf'), 'picker', {
      uploader: fakeUploader('server-error'),
      limits,
    });
    expect(out).toEqual({
      status: 'failed',
      filename: 'locked.pdf',
      code: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'PDF is encrypted',
    });
  });

  it('uses a generic message for unexpected errors', async () => {
    const out = await importFile(file(SIG.pdf, 'a.pdf'), 'picker', {
      uploader: fakeUploader('network'),
      limits,
    });
    expect(out).toMatchObject({
      status: 'failed',
      code: undefined,
      message: 'The upload failed. Try again.',
    });
  });

  it('reports cancellation, before and during upload', async () => {
    const ac = new AbortController();
    ac.abort();
    const uploader = fakeUploader();
    expect(
      await importFile(file(SIG.pdf, 'a.pdf'), 'picker', { uploader, limits, signal: ac.signal }),
    ).toMatchObject({
      status: 'cancelled',
    });
    expect(uploader.calls).toEqual([]);
    expect(
      await importFile(file(SIG.pdf, 'b.pdf'), 'picker', {
        uploader: fakeUploader('abort'),
        limits,
      }),
    ).toMatchObject({
      status: 'cancelled',
    });
  });

  it('imports several files, continuing after a failure', async () => {
    const uploader = fakeUploader();
    const out = await importFiles(
      [file(SIG.svg, 'bad.svg'), file(SIG.gif, 'ok.gif'), file(SIG.jpeg, 'ok.jpg')],
      'drop',
      {
        uploader,
        limits,
      },
    );
    expect(out.map((o) => o.status)).toEqual(['rejected', 'uploaded', 'uploaded']);
    expect(uploader.calls).toEqual(['ok.gif', 'ok.jpg']);
  });
});
