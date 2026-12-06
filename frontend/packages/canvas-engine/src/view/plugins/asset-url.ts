/**
 * The one check every asset URL passes before the engine or a plugin uses it (plugin-api.md §1.6,
 * §6, §8): image loading, `RenderContext.asset`, `RenderContext.assetUrl` and `OverlayHost.asset`.
 *
 * Accepted: a same-origin URL produced by the shell's `resolveAsset` for exactly the requested
 * asset, on one of the two API routes (Architect, 2026-12-06):
 *   /api/v1/assets/{assetId}/content
 *   /api/v1/shared/{token}/assets/{assetId}/content
 * Rejected: other origins (including protocol-relative `//host`), other schemes (`javascript:`,
 * `data:`, `blob:`), another asset's id, any path traversal or encoded separator, and query
 * strings or fragments. Returns the absolute URL, or null.
 */
const ID = '[0-9A-Za-z][0-9A-Za-z-]{0,63}';
const TOKEN = '[0-9A-Za-z_-]{1,256}';
const OWNER_ROUTE = new RegExp(`^/api/v1/assets/(${ID})/content$`, 'u');
const SHARED_ROUTE = new RegExp(`^/api/v1/shared/${TOKEN}/assets/(${ID})/content$`, 'u');

export function checkAssetUrl(url: unknown, assetId: string, origin: string): string | null {
  if (typeof url !== 'string' || url.length === 0 || url.length > 2048) return null;
  // Decide on the raw text first, so that nothing the URL parser normalises away can hide:
  // backslashes, dot segments and percent-encoded dots or separators.
  if (/[\\\s]|%(?:2e|2f|5c|00)|\/\.\.?(?:\/|$)|[?#]/iu.test(url)) return null;
  if (url.startsWith('//')) return null;
  let parsed: URL;
  let expected: string;
  try {
    expected = new URL(origin).origin;
    parsed = new URL(url, expected);
  } catch {
    return null;
  }
  if (expected === 'null' || parsed.origin !== expected) return null;
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (parsed.username || parsed.password) return null;
  const match = OWNER_ROUTE.exec(parsed.pathname) ?? SHARED_ROUTE.exec(parsed.pathname);
  if (!match || match[1] !== assetId) return null;
  return parsed.href;
}
