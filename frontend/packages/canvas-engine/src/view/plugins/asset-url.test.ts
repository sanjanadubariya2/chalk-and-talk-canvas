// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { checkAssetUrl } from './asset-url';

const ORIGIN = 'https://board.example.test';
const ID = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e10';
const OTHER = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e11';

describe('checkAssetUrl (plugin-api.md §6, Architect 2026-12-06)', () => {
  it('accepts the owner and shared content routes for the requested asset, relative or absolute', () => {
    expect(checkAssetUrl(`/api/v1/assets/${ID}/content`, ID, ORIGIN)).toBe(
      `${ORIGIN}/api/v1/assets/${ID}/content`,
    );
    expect(checkAssetUrl(`${ORIGIN}/api/v1/assets/${ID}/content`, ID, ORIGIN)).toBe(
      `${ORIGIN}/api/v1/assets/${ID}/content`,
    );
    expect(checkAssetUrl(`/api/v1/shared/tok_EN-123/assets/${ID}/content`, ID, ORIGIN)).toBe(
      `${ORIGIN}/api/v1/shared/tok_EN-123/assets/${ID}/content`,
    );
  });

  it('rejects cross-origin and protocol-relative URLs', () => {
    expect(
      checkAssetUrl(`https://evil.example/api/v1/assets/${ID}/content`, ID, ORIGIN),
    ).toBeNull();
    expect(
      checkAssetUrl(`http://board.example.test/api/v1/assets/${ID}/content`, ID, ORIGIN),
    ).toBeNull();
    expect(
      checkAssetUrl(`https://board.example.test:8443/api/v1/assets/${ID}/content`, ID, ORIGIN),
    ).toBeNull();
    expect(checkAssetUrl(`//evil.example/api/v1/assets/${ID}/content`, ID, ORIGIN)).toBeNull();
    expect(checkAssetUrl(`/\\evil.example/api/v1/assets/${ID}/content`, ID, ORIGIN)).toBeNull();
    expect(
      checkAssetUrl(`https://user:pw@board.example.test/api/v1/assets/${ID}/content`, ID, ORIGIN),
    ).toBeNull();
  });

  it('rejects a URL for another asset than the one requested', () => {
    expect(checkAssetUrl(`/api/v1/assets/${OTHER}/content`, ID, ORIGIN)).toBeNull();
    expect(checkAssetUrl(`/api/v1/shared/tok/assets/${OTHER}/content`, ID, ORIGIN)).toBeNull();
  });

  it('rejects javascript:, data: and blob: URLs', () => {
    expect(checkAssetUrl('javascript:alert(1)', ID, ORIGIN)).toBeNull();
    expect(checkAssetUrl('JavaScript:alert(1)//api/v1/assets/x/content', ID, ORIGIN)).toBeNull();
    expect(checkAssetUrl('data:image/png;base64,AAAA', ID, ORIGIN)).toBeNull();
    expect(checkAssetUrl(`blob:${ORIGIN}/${ID}`, ID, ORIGIN)).toBeNull();
  });

  it('rejects path traversal, plain or encoded', () => {
    const bad = [
      `/api/v1/assets/../assets/${ID}/content`,
      `/api/v1/shared/tok/../../assets/${ID}/content`,
      `/api/v1/assets/${ID}/content/..`,
      `/api/v1/assets/%2e%2e/assets/${ID}/content`,
      `/api/v1/assets/%2E%2E/assets/${ID}/content`,
      `/api/v1/assets/${ID}%2fcontent`,
      `/api/v1/assets/${ID}%2Fcontent`,
      `/api/v1/assets/${ID}%5ccontent`,
      `/api/v1/assets/${ID}/content%00`,
      `/api/v1/assets/./${ID}/content`,
      `/api\\v1/assets/${ID}/content`,
    ];
    for (const url of bad) expect(checkAssetUrl(url, ID, ORIGIN), url).toBeNull();
  });

  it('rejects other routes, query strings, fragments, whitespace and non-strings', () => {
    expect(checkAssetUrl(`/api/v1/assets/${ID}`, ID, ORIGIN)).toBeNull();
    expect(checkAssetUrl(`/api/v1/assets/${ID}/content?x=1`, ID, ORIGIN)).toBeNull();
    expect(checkAssetUrl(`/api/v1/assets/${ID}/content#x`, ID, ORIGIN)).toBeNull();
    expect(checkAssetUrl(` /api/v1/assets/${ID}/content`, ID, ORIGIN)).toBeNull();
    expect(checkAssetUrl(`/files/${ID}/content`, ID, ORIGIN)).toBeNull();
    expect(checkAssetUrl(null, ID, ORIGIN)).toBeNull();
    expect(
      checkAssetUrl({ toString: () => `/api/v1/assets/${ID}/content` }, ID, ORIGIN),
    ).toBeNull();
    expect(checkAssetUrl('', ID, ORIGIN)).toBeNull();
  });
});
