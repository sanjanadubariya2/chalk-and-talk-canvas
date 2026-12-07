// @vitest-environment node
/**
 * `curriculum/pdf-page` board-file hooks (board-file-format.md §5, CR-AR-5): `assetRefs` names the
 * PDF asset for export, and `remapRefs` rewrites it on import. Public entry point only.
 */
import type { RefMap } from '@cat/canvas-engine';
import { describe, expect, it } from 'vitest';
import { createPdfPageDefinition, type PdfPageData } from '../../index';
import { defined } from '../helpers';
import { fakeNetworkLoader, nodeRasteriser } from './support';

const OLD_ASSET = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b0001';
const NEW_ASSET = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b0101';
const OTHER_OLD = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b0002';
const OTHER_NEW = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b0102';
const OLD_ELEMENT = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b1001';
const NEW_ELEMENT = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b2001';

function definition() {
  const { loader } = fakeNetworkLoader(new Map());
  return createPdfPageDefinition(nodeRasteriser(loader));
}

function data(assetId = OLD_ASSET): PdfPageData {
  return { assetId, pageNumber: 3, pageSize: { width: 595, height: 842 } };
}

function refMap(assets: [string, string][], elements: [string, string][] = []): RefMap {
  return { assets: new Map(assets), elements: new Map(elements) };
}

describe('curriculum/pdf-page board-file hooks (CR-AR-5)', () => {
  it('assetRefs names the one PDF asset the page needs', () => {
    const assetRefs = defined(definition().assetRefs);
    expect(assetRefs(data())).toEqual([OLD_ASSET]);
    expect(assetRefs(data(OTHER_OLD))).toEqual([OTHER_OLD]);
  });

  it('remapRefs replaces the asset id and keeps the page number and size', () => {
    const def = definition();
    const remapRefs = defined(def.remapRefs);
    const remapped = remapRefs(
      data(),
      refMap(
        [
          [OTHER_OLD, OTHER_NEW],
          [OLD_ASSET, NEW_ASSET],
        ],
        [[OLD_ELEMENT, NEW_ELEMENT]],
      ),
    );
    expect(remapped).toEqual({
      assetId: NEW_ASSET,
      pageNumber: 3,
      pageSize: { width: 595, height: 842 },
    });
    // The engine validates the result with dataSchema again; it must pass.
    expect(def.dataSchema.safeParse(remapped).success).toBe(true);
  });

  it('does not change the input data', () => {
    const remapRefs = defined(definition().remapRefs);
    const input = data();
    const before = structuredClone(input);
    remapRefs(input, refMap([[OLD_ASSET, NEW_ASSET]]));
    expect(input).toEqual(before);
  });

  it('keeps an unresolved asset id unchanged, so the page draws the missing-asset placeholder', () => {
    const remapRefs = defined(definition().remapRefs);
    const input = data();
    expect(remapRefs(input, refMap([[OTHER_OLD, OTHER_NEW]]))).toEqual(input);
    expect(remapRefs(input, refMap([]))).toEqual(input);
  });

  it('ignores the element map: pdf-page data holds no element ids', () => {
    const remapRefs = defined(definition().remapRefs);
    const input = data();
    // Even an element map entry that happens to match the asset id does not touch the asset.
    expect(remapRefs(input, refMap([], [[OLD_ASSET, NEW_ELEMENT]]))).toEqual(input);
  });

  it('export then import round-trips through the hooks', () => {
    const def = definition();
    const assetRefs = defined(def.assetRefs);
    const remapRefs = defined(def.remapRefs);
    const pages = [data(), { ...data(OTHER_OLD), pageNumber: 1 }];
    // Export: collect asset ids. Import: upload each, giving a fresh id, then remap.
    const exported = [...new Set(pages.flatMap((d) => assetRefs(d)))];
    expect(exported.sort()).toEqual([OLD_ASSET, OTHER_OLD].sort());
    const uploaded = refMap([
      [OLD_ASSET, NEW_ASSET],
      [OTHER_OLD, OTHER_NEW],
    ]);
    const imported = pages.map((d) => remapRefs(d, uploaded));
    expect(imported.map((d) => d.assetId)).toEqual([NEW_ASSET, OTHER_NEW]);
    expect(imported.map((d) => d.pageNumber)).toEqual([3, 1]);
    for (const d of imported) expect(def.dataSchema.safeParse(d).success).toBe(true);
  });
});
