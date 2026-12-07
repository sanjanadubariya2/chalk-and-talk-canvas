/**
 * Contract test against the real canvas engine (plugin-api.md §3, §4, §6, §7), public entry points
 * only: the documents plugin registers `curriculum/pdf-page`; an import batch inserts as one undo
 * step; data is validated fatally on commands; the real PixiRenderer drives `render`, and the
 * engine's asset URL check decides which URLs ever reach pdf.js.
 */
import {
  createDocument,
  createUuidV7Generator,
  EngineCore,
  type CustomElement,
} from '@cat/canvas-engine';
import { createPluginRegistry, PixiRenderer } from '@cat/canvas-engine/view';
import { describe, expect, it } from 'vitest';
import {
  buildPdfPageInserts,
  createDocumentsPlugin,
  PDF_PAGE_TYPE,
  PdfPageRasteriser,
  type PdfLoader,
} from '../../index';
import { defined } from '../helpers';

const BOARD = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01';
const PAGE = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02';
const ASSET = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b0001';
const sizes = [1, 2].map((pageNumber) => ({ pageNumber, width: 595, height: 842 }));

/** Records the URLs the rasteriser loads; never parses anything. */
function urlRecorder() {
  const urls: string[] = [];
  const loader: PdfLoader = {
    load(source) {
      if (!(source instanceof ArrayBuffer) && !(source instanceof Uint8Array))
        urls.push(source.url);
      return Promise.reject(new Error('not parsed in this test'));
    },
  };
  return { urls, loader };
}

function setup(loader: PdfLoader = urlRecorder().loader) {
  const plugins = createPluginRegistry();
  const rasteriser = new PdfPageRasteriser<HTMLCanvasElement>({
    loader: () => Promise.resolve(loader),
    createSurface: () => {
      throw new Error('nothing is rendered in this test');
    },
    defer: (fn) => fn(),
  });
  plugins.registerPlugin(createDocumentsPlugin(rasteriser));
  const doc = createDocument({
    boardId: BOARD,
    firstPageId: PAGE,
    now: '2026-12-06T00:00:00.000Z',
  });
  const engine = new EngineCore(
    doc,
    { measureText: () => ({ width: 0, height: 0 }), plugins },
    createUuidV7Generator(),
  );
  return { plugins, engine };
}

const pdfPages = (engine: EngineCore) =>
  Object.values(engine.doc.elements).filter(
    (e): e is CustomElement => e.type === 'custom' && e.customType === PDF_PAGE_TYPE,
  );

const flush = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('curriculum/pdf-page in the canvas engine', () => {
  it('an import batch inserts as one undo step, and the elements validate as known', () => {
    const { engine } = setup();
    const ops = buildPdfPageInserts(
      { doc: engine.doc, pageId: PAGE, newId: createUuidV7Generator() },
      ASSET,
      sizes,
    );
    engine.commands.insertElements(ops.map((o) => o.element));
    expect(pdfPages(engine)).toHaveLength(2);
    for (const el of pdfPages(engine))
      expect(engine.customStatus(el)).toMatchObject({ kind: 'ready' });
    engine.commands.undo();
    expect(pdfPages(engine)).toHaveLength(0);
    engine.commands.redo();
    expect(pdfPages(engine)).toHaveLength(2);
  });

  it('rejects data with a URL or any other extra field (fatal on commands)', () => {
    const { engine } = setup();
    const [op] = buildPdfPageInserts(
      { doc: engine.doc, pageId: PAGE, newId: createUuidV7Generator() },
      ASSET,
      sizes.slice(0, 1),
    );
    const el = defined(op).element as CustomElement;
    const tampered = { ...el, data: { ...(el.data as object), url: 'https://evil.example/x.pdf' } };
    expect(() => engine.commands.insertElements([tampered])).toThrow();
    expect(pdfPages(engine)).toHaveLength(0);
  });

  async function renderWith(resolveAsset: (id: string) => Promise<string | null>) {
    const recorder = urlRecorder();
    const { plugins, engine } = setup(recorder.loader);
    const ops = buildPdfPageInserts(
      { doc: engine.doc, pageId: PAGE, newId: createUuidV7Generator() },
      ASSET,
      sizes.slice(0, 1),
    );
    engine.commands.insertElements(ops.map((o) => o.element));

    const renderer = new PixiRenderer({
      geometry: engine.geometry,
      layoutText: () => ({ width: 0, height: 0, lineHeight: 0, lines: [] }),
      queryVisible: () => [],
      customStatus: (e) => engine.customStatus(e),
      plugins,
      resolveAsset,
      origin: 'https://board.example',
    });

    renderer.setDocument(engine.doc, PAGE);
    await flush();
    renderer.destroy();
    return recorder.urls;
  }

  it('render loads the PDF from the checked same-origin asset URL', async () => {
    const url = `/api/v1/assets/${ASSET}/content`;
    expect(await renderWith(() => Promise.resolve(url))).toEqual([`https://board.example${url}`]);
  });

  it('a URL that fails the engine asset check never reaches pdf.js', async () => {
    for (const bad of [
      'https://evil.example/api/v1/assets/' + ASSET + '/content',
      '/api/v1/assets/0193a0b2-7c1e-7a10-9a3e-2f6d1c7b0999/content',
      'javascript:alert(1)',
    ]) {
      expect(await renderWith(() => Promise.resolve(bad))).toEqual([]);
    }
  });
});
