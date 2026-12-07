/**
 * The `curriculum/pdf-page` custom element (A5-T3; plugin-api.md §4 and §6).
 *
 * `render` is synchronous: it draws the best bitmap the rasteriser already has, or a loading
 * frame, and asks the rasteriser for a render at `zoom × resolution`. The rasteriser loads the PDF
 * only through `ctx.assetUrl(assetId)` (never a URL from `data`, plugin-api.md §1.6), ties the work
 * to `ctx.signal`, and calls `ctx.invalidate()` when the bitmap is ready. A missing, deleted or
 * unreadable asset is drawn as a labelled placeholder. Nothing here touches the DOM.
 *
 * Feature flag: this plugin is registered by the shell only when `capabilities.features.pdfImport`
 * is true. The backend keeps that flag false until the import UI exists (A1-T4).
 */
import type {
  BitmapSource,
  CanvasPlugin,
  CustomElementDefinition,
  RenderContext,
} from '@cat/canvas-engine/view';
import type { CustomElement } from '@cat/contracts';
import {
  PDF_PAGE_TYPE,
  PDF_PAGE_VERSION,
  pdfPageDataSchema,
  type PdfPageData,
} from './pdfPageData';
import type { PdfPageFailure, PdfPageRasteriser } from './pdfRasteriser';

/** The plugin that owns curriculum document elements. */
export const DOCUMENTS_PLUGIN_ID = 'curriculum/documents';

const FAILURE_LABELS: Record<PdfPageFailure, (page: number) => string> = {
  missing: () => 'PDF not available',
  unreadable: () => 'PDF could not be opened',
  'no-such-page': (page) => `Page ${page} is not in this PDF`,
};

const PAPER = '#FFFFFF';
const FRAME = '#94A3B8';
const LABEL = '#475569';

function drawLoading(el: CustomElement<PdfPageData>, ctx: RenderContext): void {
  const { width, height } = el;
  ctx.rect(
    { x: 0, y: 0, width, height },
    { fill: { color: PAPER }, stroke: { color: FRAME, width: 1, screenWidth: true } },
  );
  ctx.text(
    `Loading page ${el.data.pageNumber}…`,
    { x: width / 2, y: height / 2 },
    {
      fontFamily: 'sans',
      fontSize: Math.max(8, Math.min(48, width / 24)),
      color: LABEL,
      align: 'center',
      baseline: 'middle',
    },
  );
}

/** The `curriculum/pdf-page` definition, drawing through `rasteriser`. */
export function createPdfPageDefinition<C extends BitmapSource>(
  rasteriser: PdfPageRasteriser<C>,
): CustomElementDefinition<PdfPageData> {
  return {
    customType: PDF_PAGE_TYPE,
    version: PDF_PAGE_VERSION,
    dataSchema: pdfPageDataSchema,
    resize: 'keep-aspect',
    zoomDependent: true,
    describe: (el) => `PDF page ${el.data.pageNumber}`,
    // Board-file export and import (board-file-format.md §5, CR-AR-5). The data references one
    // asset and no elements. An asset the import could not upload has no entry in the map: the
    // element keeps its old id and draws the "PDF not available" placeholder.
    assetRefs: (data) => [data.assetId],
    remapRefs(data, map) {
      const assetId = map.assets.get(data.assetId);
      return assetId === undefined ? data : { ...data, assetId };
    },
    render(el, ctx) {
      const box = { x: 0, y: 0, width: el.width, height: el.height };
      // Pixels per PDF point for a sharp page at this zoom and backing resolution.
      const scale = (el.width / el.data.pageSize.width) * ctx.zoom * ctx.resolution;
      if (!(Number.isFinite(scale) && scale > 0)) {
        ctx.placeholder(box, 'PDF page could not be drawn');
        return;
      }
      const state = rasteriser.request(el.data.assetId, el.data.pageNumber, scale, {
        resolveUrl: (assetId) => ctx.assetUrl(assetId),
        signal: ctx.signal,
        onSettled: () => ctx.invalidate(),
      });
      if (state.status === 'ready') {
        ctx.bitmap(state.bitmap.canvas, box, { smoothing: true });
      } else if (state.status === 'failed') {
        ctx.placeholder(box, FAILURE_LABELS[state.reason](el.data.pageNumber));
      } else if (state.fallback) {
        ctx.bitmap(state.fallback.canvas, box, { smoothing: true });
      } else {
        drawLoading(el, ctx);
      }
    },
  };
}

/** The curriculum documents plugin: registers `curriculum/pdf-page`. */
export function createDocumentsPlugin<C extends BitmapSource>(
  rasteriser: PdfPageRasteriser<C>,
): CanvasPlugin {
  return { id: DOCUMENTS_PLUGIN_ID, elementTypes: [createPdfPageDefinition(rasteriser)] };
}
