// @vitest-environment node
/**
 * The real asset uploader over `@cat/api-client` (API §5), with a scripted `fetch` standing in
 * for the server. Test-only responses; public entry points only.
 */
import { createApiClient } from '@cat/api-client';
import { describe, expect, it, vi } from 'vitest';
import { ASSET_READY_POLL, createApiAssetUploader, UploadError } from '../../index';

const ASSET_ID = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b0001';

const asset = (status: 'PENDING' | 'READY' | 'FAILED', extra: Record<string, unknown> = {}) => ({
  id: ASSET_ID,
  kind: 'IMAGE',
  mimeType: 'image/png',
  byteSize: 1234,
  originalFilename: 'diagram.png',
  status,
  width: 640,
  height: 480,
  pageCount: null,
  contentUrl: `/api/v1/assets/${ASSET_ID}/content`,
  createdAt: '2026-12-07T09:00:00Z',
  ...extra,
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': status < 400 ? 'application/json' : 'application/problem+json' },
  });

function setup(...responses: Response[]) {
  const calls: { url: string; method: string; headers: Headers; body: unknown }[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: String(input),
      method: init?.method ?? 'GET',
      headers: new Headers(init?.headers),
      body: init?.body,
    });
    init?.signal?.throwIfAborted();
    const next = responses[Math.min(calls.length - 1, responses.length - 1)];
    if (!next) throw new Error('no response scripted');
    return next.clone();
  });
  const client = createApiClient({
    fetch: fetch as unknown as typeof globalThis.fetch,
    readCookie: () => 'csrf-token',
  });
  const uploader = createApiAssetUploader(client, { wait: () => Promise.resolve() });
  return { uploader, calls };
}

const file = () => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });

describe('createApiAssetUploader', () => {
  it('posts the file as multipart form data with the CSRF header', async () => {
    const { uploader, calls } = setup(json(asset('READY'), 201));
    const progress: number[] = [];
    const result = await uploader.upload(file(), 'diagram.png', {
      onProgress: (p) => progress.push(p),
    });

    expect(result).toMatchObject({ id: ASSET_ID, kind: 'IMAGE', width: 640, status: 'READY' });
    expect(progress).toEqual([0, 1]);
    const [call] = calls;
    expect(call).toMatchObject({ url: '/api/v1/assets', method: 'POST' });
    expect(call?.headers.get('X-XSRF-TOKEN')).toBe('csrf-token');
    // The browser sets the multipart boundary; the client must not set a JSON content type.
    expect(call?.headers.get('Content-Type')).toBeNull();
    const body = call?.body as FormData;
    expect(body).toBeInstanceOf(FormData);
    expect((body.get('file') as File).name).toBe('diagram.png');
  });

  it('waits for a pending asset to become ready', async () => {
    const { uploader, calls } = setup(
      json(asset('PENDING', { width: null, height: null }), 201),
      json(asset('PENDING', { width: null, height: null })),
      json(asset('READY')),
    );
    await expect(uploader.upload(file(), 'diagram.png', {})).resolves.toMatchObject({
      status: 'READY',
      width: 640,
    });
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'POST /api/v1/assets',
      `GET /api/v1/assets/${ASSET_ID}`,
      `GET /api/v1/assets/${ASSET_ID}`,
    ]);
  });

  it('gives up on an asset that stays pending', async () => {
    const { uploader, calls } = setup(json(asset('PENDING'), 201));
    await expect(uploader.upload(file(), 'diagram.png', {})).rejects.toMatchObject({
      code: 'ASSET_PENDING',
    });
    expect(calls).toHaveLength(1 + ASSET_READY_POLL.attempts);
  });

  it('reports a failed asset', async () => {
    const { uploader } = setup(json(asset('FAILED'), 201));
    await expect(uploader.upload(file(), 'diagram.png', {})).rejects.toMatchObject({
      code: 'ASSET_FAILED',
    });
  });

  it("turns the server's refusals into upload errors", async () => {
    const tooLarge = setup(
      json(
        {
          status: 413,
          code: 'PAYLOAD_TOO_LARGE',
          detail: 'Images may have at most 50 megapixels.',
        },
        413,
      ),
    );
    const error = await tooLarge.uploader.upload(file(), 'huge.png', {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UploadError);
    expect(error).toMatchObject({
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Images may have at most 50 megapixels.',
    });

    const unsupported = setup(json({ status: 415, code: 'UNSUPPORTED_MEDIA_TYPE' }, 415));
    await expect(unsupported.uploader.upload(file(), 'x.svg', {})).rejects.toMatchObject({
      code: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'This kind of file cannot be uploaded.',
    });
  });

  it('refuses a response that is not an Asset', async () => {
    const { uploader } = setup(json({ id: ASSET_ID }, 201));
    await expect(uploader.upload(file(), 'diagram.png', {})).rejects.toMatchObject({
      code: 'UNEXPECTED_RESPONSE',
    });
  });

  it('passes cancellation through unchanged', async () => {
    const { uploader } = setup(json(asset('READY'), 201));
    const controller = new AbortController();
    controller.abort();
    const error = await uploader
      .upload(file(), 'diagram.png', { signal: controller.signal })
      .catch((e: unknown) => e);
    expect((error as Error).name).toBe('AbortError');
  });
});
