/**
 * Image import (A5-T2): an uploaded image asset becomes one core `image` element (schema §4.5),
 * returned as an insert batch, scaled to fit the visible part of the board and centred in it.
 *
 * The size comes from the server's `Asset.width` and `Asset.height` (read from the header at
 * upload), and the same 50-megapixel rule is checked again here. The element holds only the asset
 * id: the canvas resolves the bytes through its `resolveAsset` and URL check (plugin-api.md §6).
 */
import type { Vec2 } from '@cat/contracts';
import type { ImportedAsset } from '../import/importer';
import { MAX_IMAGE_PIXELS } from '../import/imageDimensions';
import {
  buildInsertBatch,
  DocumentImportError,
  type InsertOperation,
  type InsertTarget,
} from './insertBatch';

/** How much of the visible area an imported image may cover at most. */
export const IMAGE_VIEWPORT_FILL = 0.8;

export interface ImageImportInput extends InsertTarget {
  /** The asset `POST /assets` returned for the file. */
  readonly asset: Pick<ImportedAsset, 'id' | 'kind' | 'width' | 'height'> & {
    readonly status?: 'PENDING' | 'READY' | 'FAILED';
  };
  /**
   * The visible part of the board, in world units. The image is scaled down (never up) to fit
   * `IMAGE_VIEWPORT_FILL` of it, and centred in it. Without it, the image is placed at its pixel
   * size (1 px = 1 world unit) with its top-left corner at `origin`.
   */
  readonly viewport?: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  /** Top-left corner when there is no viewport. Default (0, 0). */
  readonly origin?: Vec2;
}

/**
 * Builds the insert batch for one uploaded image. Throws `DocumentImportError` for a wrong or
 * unfinished asset, missing or invalid dimensions, an image over 50 MP, or a batch over `LIMITS`.
 */
export function buildImageInsert(input: ImageImportInput): InsertOperation[] {
  const { asset } = input;
  if (asset.kind !== 'IMAGE') {
    throw new DocumentImportError('wrong-asset-kind', 'This file is not an image.');
  }
  if (asset.status !== undefined && asset.status !== 'READY') {
    throw new DocumentImportError('asset-not-ready', 'The image is still being processed.');
  }
  const { width, height } = asset;
  if (
    width === null ||
    height === null ||
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1
  ) {
    throw new DocumentImportError('invalid-size', 'The image size is not known.');
  }
  if (width * height > MAX_IMAGE_PIXELS) {
    throw new DocumentImportError(
      'image-too-large',
      `The image is ${width} × ${height} pixels. The limit is 50 megapixels.`,
    );
  }

  let box = { x: input.origin?.x ?? 0, y: input.origin?.y ?? 0, width, height };
  const vp = input.viewport;
  if (vp) {
    if (!(vp.width > 0 && vp.height > 0 && Number.isFinite(vp.x) && Number.isFinite(vp.y))) {
      throw new DocumentImportError('invalid-size', 'The visible board area is empty.');
    }
    const scale = Math.min(
      1,
      (vp.width * IMAGE_VIEWPORT_FILL) / width,
      (vp.height * IMAGE_VIEWPORT_FILL) / height,
    );
    const w = width * scale;
    const h = height * scale;
    box = { x: vp.x + (vp.width - w) / 2, y: vp.y + (vp.height - h) / 2, width: w, height: h };
  }

  return buildInsertBatch(input, [
    {
      type: 'image',
      assetId: asset.id,
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      crop: null,
      rotation: 0,
      opacity: 1,
      locked: false,
    },
  ]);
}
