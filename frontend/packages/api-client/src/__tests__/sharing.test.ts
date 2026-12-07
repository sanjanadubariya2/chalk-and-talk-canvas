import { describe, expect, it, vi } from 'vitest';
import {
  copySharedBoard,
  createApiClient,
  createShareLink,
  fetchSharedBoard,
  fetchSharedDocument,
  isShareToken,
  listShareLinks,
  revokeAllShareLinks,
  revokeShareLink,
  shareLinksQueryKey,
  sharedAssetContentPath,
} from '../index';
import { json, noContent, problem, scriptedFetch } from './helpers';

const TOKEN = 'a'.repeat(40) + '_-Z';
const link = {
  id: '0193a1b2-0000-7000-8000-0000000000aa',
  createdAt: '2026-12-07T09:00:00Z',
  expiresAt: null,
  revokedAt: null,
  lastAccessedAt: null,
  status: 'ACTIVE',
};

function client(...responders: Parameters<typeof scriptedFetch>) {
  const scripted = scriptedFetch(...responders);
  const c = createApiClient({ fetch: scripted.fetch, readCookie: () => 'tok' });
  const onUnauthorized = vi.fn();
  c.onUnauthorized(onUnauthorized);
  return { c, calls: scripted.calls, onUnauthorized };
}

describe('sharing API (sharing.md)', () => {
  it('lists, creates and revokes links on the owner endpoints', async () => {
    const { c, calls } = client(
      () =>
        json([link, { ...link, id: 'x', status: 'REVOKED', revokedAt: '2026-12-07T10:00:00Z' }]),
      () => json({ ...link, url: `https://app.example/s/${TOKEN}` }, 201),
      () => noContent(),
      () => noContent(),
    );
    await expect(listShareLinks(c, 'b/1')).resolves.toHaveLength(2);
    expect(calls[0]?.url).toBe('/api/v1/boards/b%2F1/share-links');

    const created = await createShareLink(c, 'b1', '2027-01-01T00:00:00Z');
    expect(created.url).toBe(`https://app.example/s/${TOKEN}`);
    expect(calls[1]).toMatchObject({
      method: 'POST',
      body: '{"expiresAt":"2027-01-01T00:00:00Z"}',
    });
    expect(calls[1]?.headers.get('X-XSRF-TOKEN')).toBe('tok');

    await revokeShareLink(c, 'b1', link.id);
    expect(calls[2]).toMatchObject({
      method: 'DELETE',
      url: `/api/v1/boards/b1/share-links/${link.id}`,
    });
    await revokeAllShareLinks(c, 'b1');
    expect(calls[3]).toMatchObject({ method: 'DELETE', url: '/api/v1/boards/b1/share-links' });
    expect(shareLinksQueryKey('b1')).toEqual(['sharing', 'links', 'b1']);
  });

  it('sends no expiry as null', async () => {
    const { c, calls } = client(() => json({ ...link, url: 'https://app.example/s/x' }, 201));
    await createShareLink(c, 'b1');
    expect(calls[0]?.body).toBe('{"expiresAt":null}');
  });

  it('rejects malformed bodies instead of trusting them', async () => {
    await expect(
      listShareLinks(client(() => json([{ ...link, status: 'LIVE' }])).c, 'b1'),
    ).rejects.toMatchObject({
      code: 'UNEXPECTED_RESPONSE',
    });
    await expect(createShareLink(client(() => json(link, 201)).c, 'b1')).rejects.toMatchObject({
      code: 'UNEXPECTED_RESPONSE',
    });
  });

  it('surfaces the 20-link limit as a 409 with its reason', async () => {
    const { c } = client(() => problem(409, { code: 'CONFLICT', reason: 'SHARE_LINK_LIMIT' }));
    await expect(createShareLink(c, 'b1')).rejects.toMatchObject({
      status: 409,
      reason: 'SHARE_LINK_LIMIT',
    });
  });

  it('reads a shared board, and treats every broken link the same', async () => {
    const ok = client(() =>
      json({ title: 'Fractions', revision: 3, updatedAt: '2026-12-07T09:00:00Z' }),
    );
    await expect(fetchSharedBoard(ok.c, TOKEN)).resolves.toEqual({
      title: 'Fractions',
      revision: 3,
      updatedAt: '2026-12-07T09:00:00Z',
    });
    expect(ok.calls[0]?.url).toBe(`/api/v1/shared/${TOKEN}`);

    const gone = client(() => problem(404, { code: 'NOT_FOUND' }));
    await expect(fetchSharedBoard(gone.c, TOKEN)).resolves.toBeNull();

    const never = client(() => json({}));
    await expect(fetchSharedBoard(never.c, 'not-a-token')).resolves.toBeNull();
    expect(never.calls).toHaveLength(0);
    expect(isShareToken(TOKEN)).toBe(true);
    expect(isShareToken(`${TOKEN}x`)).toBe(false);
  });

  it('copies a shared board, and leaves a signed-out 401 to the caller', async () => {
    const ok = client(() => json({ id: 'new', title: 'Copy of Fractions', revision: 1 }, 201));
    await expect(copySharedBoard(ok.c, TOKEN)).resolves.toEqual({
      id: 'new',
      title: 'Copy of Fractions',
    });
    expect(ok.calls[0]).toMatchObject({ method: 'POST', url: `/api/v1/shared/${TOKEN}/copy` });

    const signedOut = client(() => problem(401, { code: 'UNAUTHENTICATED' }));
    await expect(copySharedBoard(signedOut.c, TOKEN)).rejects.toMatchObject({ status: 401 });
    expect(signedOut.onUnauthorized).not.toHaveBeenCalled();
  });

  it('reads the shared document with its revision, and treats a dead link as null', async () => {
    const doc = { schemaVersion: 1, pages: [] };
    const { c, calls, onUnauthorized } = client(
      () => json(doc, 200, { ETag: '"7"' }),
      () => problem(404, { code: 'NOT_FOUND' }),
    );
    await expect(fetchSharedDocument(c, TOKEN)).resolves.toEqual({ doc, revision: 7 });
    expect(calls[0]?.url).toBe(`/api/v1/shared/${TOKEN}/document`);
    await expect(fetchSharedDocument(c, TOKEN)).resolves.toBeNull();
    await expect(fetchSharedDocument(c, 'not-a-token')).resolves.toBeNull();
    expect(calls).toHaveLength(2);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('builds shared asset paths only for real tokens and asset ids', () => {
    const asset = '0193a1b2-0000-7000-8000-0000000000bb';
    expect(sharedAssetContentPath(TOKEN, asset)).toBe(
      `/api/v1/shared/${TOKEN}/assets/${asset}/content`,
    );
    expect(sharedAssetContentPath(TOKEN, '../x')).toBeNull();
    expect(sharedAssetContentPath('bad', asset)).toBeNull();
  });
});
