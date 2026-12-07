// @vitest-environment node
/**
 * `curriculum/pdf-page` rendering through a recording RenderContext, with real pdf.js (Node build)
 * rasterising generated PDFs. Public entry point only.
 */
import type { CustomElement } from '@cat/contracts';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  createDocumentsPlugin,
  createPdfPageDefinition,
  DOCUMENTS_PLUGIN_ID,
  PDF_PAGE_TYPE,
  WORLD_UNITS_PER_POINT,
  type PdfPageData,
} from '../../index';
import { defined } from '../helpers';
import {
  A4,
  asCanvas,
  assetUrl,
  fakeNetworkLoader,
  generatePdf,
  LANDSCAPE,
  nodeRasteriser,
  recordingContext,
} from './support';

const ASSET = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b0001';
const OTHER = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b0002';

let files: Map<string, Uint8Array>;

beforeAll(async () => {
  files = new Map([[assetUrl(ASSET), await generatePdf([A4, LANDSCAPE, A4])]]);
});

function pdfPage(pageNumber: number, size: readonly [number, number] = A4, assetId = ASSET) {
  const [w, h] = size;
  return {
    id: `0193a0b2-7c1e-7a10-9a3e-2f6d1c7b1${String(pageNumber).padStart(3, '0')}`,
    type: 'custom',
    pageId: '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02',
    index: 'a0',
    x: 0,
    y: 0,
    rotation: 0,
    opacity: 1,
    locked: false,
    customType: PDF_PAGE_TYPE,
    customVersion: 1,
    width: w * WORLD_UNITS_PER_POINT,
    height: h * WORLD_UNITS_PER_POINT,
    data: { assetId, pageNumber, pageSize: { width: w, height: h } },
  } satisfies CustomElement<PdfPageData>;
}

describe('curriculum/pdf-page rendering', () => {
  it('is registered by the documents plugin as a zoom-dependent, keep-aspect element', () => {
    const { loader } = fakeNetworkLoader(files);
    const plugin = createDocumentsPlugin(nodeRasteriser(loader));
    expect(plugin.id).toBe(DOCUMENTS_PLUGIN_ID);
    const def = defined(plugin.elementTypes?.[0]);
    expect(def).toMatchObject({
      customType: 'curriculum/pdf-page',
      version: 1,
      zoomDependent: true,
      resize: 'keep-aspect',
    });
    expect(def.describe?.(pdfPage(2) as CustomElement)).toBe('PDF page 2');
  });

  it('draws a loading frame, rasterises off the render call, then draws the page bitmap', async () => {
    const { loader, stats } = fakeNetworkLoader(files);
    const def = createPdfPageDefinition(nodeRasteriser(loader));
    const el = pdfPage(1);

    const first = recordingContext({ zoom: 1, resolution: 2 });
    def.render(el, first.ctx);
    expect(first.calls.map((c) => c.kind)).toEqual(['rect', 'text']);
    expect(first.calls[1]).toEqual({ kind: 'text', value: 'Loading page 1…' });

    await first.invalidated;
    // The URL came from assetUrl(assetId), never from the element data.
    expect(first.requestedAssets).toEqual([ASSET]);
    expect(stats.loads).toEqual([assetUrl(ASSET)]);

    const second = recordingContext({ zoom: 1, resolution: 2 });
    def.render(el, second.ctx);
    const call = defined(second.calls[0]);
    expect(call.kind).toBe('bitmap');
    if (call.kind !== 'bitmap') return;
    expect(call.box).toMatchObject({ width: el.width, height: el.height });
    // zoom × resolution pixels per world unit, rounded up to the next quarter scale step.
    const canvas = asCanvas(call.source);
    expect(canvas.width).toBeGreaterThanOrEqual(Math.floor(el.width * 2));
    expect(canvas.width).toBeLessThanOrEqual(Math.ceil(el.width * 2 * 1.2));
    // Page 1's marker bar is 4 pt wide: black at the top-left, white beyond it.
    const px = canvas.getContext('2d').getImageData(0, 5, canvas.width, 1).data;
    expect(px[0]).toBeLessThan(50);
    expect(px[(40 * 4) | 0]).toBeGreaterThan(200);
  });

  it('re-rasterises for a new zoom bucket and shows the old bitmap meanwhile', async () => {
    const { loader, stats } = fakeNetworkLoader(files);
    const def = createPdfPageDefinition(nodeRasteriser(loader));
    const el = pdfPage(2, LANDSCAPE);

    const a = recordingContext({ zoom: 1 });
    def.render(el, a.ctx);
    await a.invalidated;

    const b = recordingContext({ zoom: 2 });
    def.render(el, b.ctx);
    expect(b.calls.map((c) => c.kind)).toEqual(['bitmap']); // the zoom-1 fallback
    await b.invalidated;

    const c = recordingContext({ zoom: 2 });
    def.render(el, c.ctx);
    const call = defined(c.calls[0]);
    expect(call.kind === 'bitmap' && asCanvas(call.source).width).toBeGreaterThanOrEqual(
      Math.floor(el.width * 2),
    );
    expect(stats.renders).toBe(2);
    expect(stats.loads).toHaveLength(1); // one parsed document, reused
  });

  it('shows "PDF not available" when the asset URL is missing or rejected', async () => {
    const { loader, stats } = fakeNetworkLoader(files);
    const def = createPdfPageDefinition(nodeRasteriser(loader));
    const el = pdfPage(1);
    const a = recordingContext({ resolve: () => Promise.resolve(null) });
    def.render(el, a.ctx);
    await a.invalidated;
    const b = recordingContext();
    def.render(el, b.ctx);
    expect(b.calls).toEqual([{ kind: 'placeholder', label: 'PDF not available' }]);
    expect(stats.loads).toEqual([]);
  });

  it('shows "PDF not available" when the server answers 404 (deleted or foreign asset)', async () => {
    const { loader } = fakeNetworkLoader(files);
    const def = createPdfPageDefinition(nodeRasteriser(loader));
    const el = pdfPage(1, A4, OTHER);
    const a = recordingContext();
    def.render(el, a.ctx);
    await a.invalidated;
    const b = recordingContext();
    def.render(el, b.ctx);
    expect(b.calls).toEqual([{ kind: 'placeholder', label: 'PDF not available' }]);
  });

  it('shows "PDF could not be opened" for a file that is not a PDF', async () => {
    const broken = new Map([[assetUrl(OTHER), new TextEncoder().encode('%PDF-1.7 not really')]]);
    const { loader } = fakeNetworkLoader(broken);
    const def = createPdfPageDefinition(nodeRasteriser(loader));
    const el = pdfPage(1, A4, OTHER);
    const a = recordingContext();
    def.render(el, a.ctx);
    await a.invalidated;
    const b = recordingContext();
    def.render(el, b.ctx);
    expect(b.calls).toEqual([{ kind: 'placeholder', label: 'PDF could not be opened' }]);
  });

  it('shows a placeholder for a page the PDF does not have', async () => {
    const { loader } = fakeNetworkLoader(files);
    const def = createPdfPageDefinition(nodeRasteriser(loader));
    const el = pdfPage(9);
    const a = recordingContext();
    def.render(el, a.ctx);
    await a.invalidated;
    const b = recordingContext();
    def.render(el, b.ctx);
    expect(b.calls).toEqual([{ kind: 'placeholder', label: 'Page 9 is not in this PDF' }]);
  });

  it('draws plain-text labels only: data is never turned into markup or a URL', () => {
    const { loader } = fakeNetworkLoader(files);
    const def = createPdfPageDefinition(nodeRasteriser(loader));
    const el = pdfPage(1);
    const tampered = { ...el, data: { ...el.data, url: 'javascript:alert(1)' } };
    expect(def.dataSchema.safeParse(tampered.data).success).toBe(false);
  });
});
