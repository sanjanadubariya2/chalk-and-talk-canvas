import { checkAssetUrl } from '../plugins/asset-url';
import type { BitmapSource } from '../plugins/plugin-api';
import type { AssetResolver } from '../renderer';
import type { EmbeddedImage } from './svg-export';

/** Raster types an export embeds. SVG and anything else is refused (active content). */
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
/** Larger files are not embedded (the upload cap is lower; this bounds memory). */
export const MAX_EMBED_BYTES = 32 * 1024 * 1024;

export interface AssetEmbedderOptions {
  /** Page origin for `checkAssetUrl`. Default `location.origin`. */
  origin?: string;
  /** Default `globalThis.fetch`. */
  fetch?: typeof fetch;
  /** Pixel size and bitmap of an image file. Default `createImageBitmap`. */
  decode?(blob: Blob): Promise<{ width: number; height: number; bitmap?: BitmapSource }>;
}

export interface AssetEmbedder {
  /** For `PageExportOptions.embedAsset`: the file as a `data:` URL with its pixel size. */
  embedAsset(assetId: string): Promise<EmbeddedImage | null>;
  /** For `PageExportOptions.loadBitmap`: the decoded image, for plugin `RenderContext.asset`. */
  loadBitmap(assetId: string): Promise<BitmapSource | null>;
}

/**
 * Loads uploaded images for an export through the app's `resolveAsset` (A1-T4). Only same-origin
 * URLs for that asset id are fetched (`checkAssetUrl`, plugin-api.md §1.6), only PNG, JPEG, GIF
 * and WebP are embedded, and every failure is `null` (the export shows a placeholder instead).
 * Each asset is fetched once per embedder.
 */
export function createAssetEmbedder(
  resolveAsset: AssetResolver,
  options: AssetEmbedderOptions = {},
): AssetEmbedder {
  const files = new Map<string, Promise<Blob | null>>();
  const decoded = new Map<
    string,
    Promise<{ width: number; height: number; bitmap?: BitmapSource } | null>
  >();
  const origin = () => options.origin ?? globalThis.location?.origin ?? '';
  const decode =
    options.decode ??
    (async (blob: Blob) => {
      const bitmap = await createImageBitmap(blob);
      return { width: bitmap.width, height: bitmap.height, bitmap };
    });

  const file = (assetId: string): Promise<Blob | null> => {
    let p = files.get(assetId);
    if (!p) {
      p = (async () => {
        try {
          const url = checkAssetUrl(await resolveAsset(assetId), assetId, origin());
          if (!url) return null;
          const res = await (options.fetch ?? fetch)(url, { credentials: 'same-origin' });
          if (!res.ok) return null;
          const blob = await res.blob();
          const type = blob.type.split(';')[0]?.trim().toLowerCase() ?? '';
          if (!IMAGE_TYPES.has(type) || blob.size > MAX_EMBED_BYTES) return null;
          return blob;
        } catch {
          return null;
        }
      })();
      files.set(assetId, p);
    }
    return p;
  };
  const info = (assetId: string) => {
    let p = decoded.get(assetId);
    if (!p) {
      p = file(assetId).then(async (blob) => {
        if (!blob) return null;
        try {
          const d = await decode(blob);
          return d.width > 0 && d.height > 0 ? d : null;
        } catch {
          return null;
        }
      });
      decoded.set(assetId, p);
    }
    return p;
  };

  return {
    async embedAsset(assetId) {
      const [blob, size] = await Promise.all([file(assetId), info(assetId)]);
      if (!blob || !size) return null;
      return { href: await dataUrl(blob), width: size.width, height: size.height };
    },
    async loadBitmap(assetId) {
      return (await info(assetId))?.bitmap ?? null;
    },
  };
}

/** `data:<type>;base64,…` for a blob, without DOM APIs. */
async function dataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK)
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  const type = blob.type.split(';')[0]?.trim().toLowerCase() ?? '';
  return `data:${type};base64,${btoa(binary)}`;
}
