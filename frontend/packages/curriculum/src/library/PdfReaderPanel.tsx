/**
 * The Library tab's PDF reader. The teacher opens a PDF from their device, pages through it,
 * chooses pages and adds them to the open board through `importFileIntoBoard`. That call uploads
 * the PDF as the teacher's own asset, and the shell applies the batch as one undo step. Nothing is
 * shown or inserted that the teacher did not pick.
 *
 * The preview renders with the same pdf.js loader the import uses (`pdfLoader`, a module Worker
 * in the browser). Shown only while `capabilities.features.pdfImport` is true.
 */
import { Button, Checkbox, EmptyState, Field, Icons, Input, Spinner, useToast } from '@cat/ui';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { BOARD_IMPORT_ACCEPT, importFileIntoBoard } from '../board/boardImport';
import { MAX_PDF_IMPORT_PAGES } from '../canvas/pdfImport';
import { offscreenSurfaceFactory, PdfLoadError, type PdfDocumentHandle } from '../pdf/loader';
import { useLibraryHost, type LibraryBoardPort } from './libraryHost';
import { readPageSelection, togglePage } from './pageSelection';

/** Preview width in CSS pixels; the bitmap is rendered at the device pixel ratio. */
const PREVIEW_WIDTH = 240;

export function PdfReaderPanel() {
  const host = useLibraryHost();
  if (!host || !host.pdfImport) {
    return (
      <EmptyState
        tone="unavailable"
        icon={<Icons.FileText />}
        title="Not available yet"
        description={
          host
            ? 'Adding PDF pages to a board is not available on this server yet.'
            : 'Opening PDFs from the Library is not connected to the board yet.'
        }
      />
    );
  }
  if (!host.board) {
    return (
      <EmptyState
        icon={<Icons.FileText />}
        title="Open a board to add PDF pages"
        description="Pages you choose are added to the board and page you have open."
      />
    );
  }
  return <PdfReader board={host.board} />;
}

type DocState =
  | { status: 'empty' }
  | { status: 'loading'; file: File }
  | { status: 'ready'; id: number; file: File; handle: PdfDocumentHandle }
  | { status: 'error'; message: string };

type InsertState =
  | { phase: 'idle' }
  | { phase: 'uploading'; progress: number }
  | { phase: 'placing' }
  | { phase: 'failed'; message: string };

function loadErrorMessage(error: unknown): string {
  if (error instanceof PdfLoadError) {
    if (error.reason === 'password-required') return 'This PDF is password-protected.';
    if (error.reason === 'invalid-pdf') return 'This file is not a PDF that can be opened.';
  }
  return 'The PDF could not be opened.';
}

const MIB = 1024 * 1024;
const fileSize = (bytes: number) =>
  bytes >= MIB ? `${Math.floor(bytes / MIB)} MB` : `${Math.max(1, Math.ceil(bytes / 1024))} KB`;

function PdfReader({ board }: { board: LibraryBoardPort }) {
  const [doc, setDoc] = useState<DocState>({ status: 'empty' });
  const inputRef = useRef<HTMLInputElement>(null);
  const loadId = useRef(0);

  // Release the open document when it is replaced or the tab goes away.
  const handle = doc.status === 'ready' ? doc.handle : null;
  useEffect(() => () => void handle?.destroy(), [handle]);

  async function open(file: File) {
    const id = ++loadId.current;
    const deps = board.importDeps();
    if (!deps?.pdfLoader) {
      setDoc({ status: 'error', message: 'PDFs cannot be added to this board right now.' });
      return;
    }
    if (file.size > deps.limits.maxPdfBytes) {
      setDoc({
        status: 'error',
        message: `"${file.name}" is larger than ${fileSize(deps.limits.maxPdfBytes)}, the largest PDF this server accepts.`,
      });
      return;
    }
    setDoc({ status: 'loading', file });
    try {
      const loader = await deps.pdfLoader();
      const opened = await loader.load(await file.arrayBuffer());
      if (id !== loadId.current) {
        void opened.destroy();
        return;
      }
      setDoc({ status: 'ready', id, file, handle: opened });
    } catch (error) {
      if (id === loadId.current) setDoc({ status: 'error', message: loadErrorMessage(error) });
    }
  }

  function onPick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void open(file);
  }

  return (
    <div className="grid gap-3">
      <input
        ref={inputRef}
        type="file"
        accept={BOARD_IMPORT_ACCEPT.pdf}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={onPick}
        data-testid="library-pdf-input"
      />
      <Button
        variant="secondary"
        size="sm"
        icon={<Icons.FolderOpen aria-hidden />}
        onClick={() => inputRef.current?.click()}
      >
        {doc.status === 'ready' ? 'Open another PDF' : 'Open a PDF'}
      </Button>
      {doc.status === 'empty' && (
        <p className="text-sm text-text-muted">
          Open a PDF from your device, choose pages and add them to the board to write on.
        </p>
      )}
      {doc.status === 'loading' && <Spinner label={`Opening ${doc.file.name}`} />}
      {doc.status === 'error' && (
        <p role="alert" className="text-sm text-danger">
          {doc.message}
        </p>
      )}
      {doc.status === 'ready' && (
        <OpenPdf key={doc.id} board={board} file={doc.file} handle={doc.handle} />
      )}
    </div>
  );
}

function OpenPdf({
  board,
  file,
  handle,
}: {
  board: LibraryBoardPort;
  file: File;
  handle: PdfDocumentHandle;
}) {
  const toast = useToast();
  const pageCount = handle.info.pageCount;
  const [page, setPage] = useState(1);
  const [selection, setSelection] = useState('1');
  const [insert, setInsert] = useState<InsertState>({ phase: 'idle' });
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const selected = readPageSelection(selection, pageCount);
  const includesPage = selected.pages.includes(page);
  const busy = insert.phase === 'uploading' || insert.phase === 'placing';

  async function addToBoard() {
    if (!selected.ok) return;
    const deps = board.importDeps();
    if (!deps) {
      setInsert({ phase: 'failed', message: 'The board cannot take new items right now.' });
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    setInsert({ phase: 'uploading', progress: 0 });
    const result = await importFileIntoBoard(file, 'picker', {
      ...deps,
      accept: ['pdf'],
      pages: selection,
      signal: controller.signal,
      onEvent: (event) => {
        if (event.type === 'uploading') setInsert({ phase: 'uploading', progress: event.progress });
        if (event.type === 'uploaded') setInsert({ phase: 'placing' });
      },
    });
    if (controller.signal.aborted && result.status !== 'ready') {
      setInsert({ phase: 'idle' });
      return;
    }
    switch (result.status) {
      case 'ready': {
        board.apply(deps.target.pageId, result.operations);
        setInsert({ phase: 'idle' });
        const count = result.operations.length;
        toast({
          title: count === 1 ? 'Added 1 page to the board' : `Added ${count} pages to the board`,
          tone: 'success',
        });
        break;
      }
      case 'cancelled':
        setInsert({ phase: 'idle' });
        break;
      default:
        setInsert({ phase: 'failed', message: result.message });
    }
  }

  const count = selected.pages.length;
  return (
    <section className="grid gap-3" aria-label={`PDF reader: ${file.name}`}>
      <p className="truncate text-sm font-medium" title={file.name}>
        {file.name}
      </p>
      <PagePreview handle={handle} page={page} filename={file.name} />
      <div className="flex items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="sm"
          icon={<Icons.ChevronLeft aria-hidden />}
          disabled={page <= 1}
          onClick={() => setPage((p) => Math.max(1, p - 1))}
        >
          Previous page
        </Button>
        <span className="text-xs text-text-muted" aria-live="polite">
          Page {page} of {pageCount}
        </span>
        <Button
          variant="ghost"
          size="sm"
          icon={<Icons.ChevronRight aria-hidden />}
          disabled={page >= pageCount}
          onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
        >
          Next page
        </Button>
      </div>
      <Checkbox
        checked={includesPage}
        label={`Include page ${page}`}
        disabled={busy}
        onCheckedChange={(on) => setSelection((s) => togglePage(s, pageCount, page, on))}
      />
      <Field
        label="Pages to add"
        hint={`For example 1-3, 5, or all. At most ${MAX_PDF_IMPORT_PAGES} pages at a time.`}
        error={selected.ok ? undefined : selected.error}
      >
        {(control) => (
          <Input
            {...control}
            value={selection}
            disabled={busy}
            onChange={(e) => setSelection(e.target.value)}
          />
        )}
      </Field>
      {insert.phase === 'failed' && (
        <p role="alert" className="text-sm text-danger">
          {insert.message}
        </p>
      )}
      {busy ? (
        <div className="flex items-center gap-2">
          <span className="flex-1 text-sm text-text-muted" role="status">
            {insert.phase === 'uploading'
              ? `Uploading… ${Math.round(insert.progress * 100)}%`
              : 'Adding pages to the board…'}
          </span>
          <Button variant="ghost" size="sm" onClick={() => abort.current?.abort()}>
            Cancel
          </Button>
        </div>
      ) : (
        <Button
          icon={<Icons.Plus aria-hidden />}
          disabled={!selected.ok}
          onClick={() => void addToBoard()}
        >
          {selected.ok && count === 1
            ? 'Add 1 page to the board'
            : `Add ${count} pages to the board`}
        </Button>
      )}
    </section>
  );
}

/** The last page drawn into the preview canvas, or the page that could not be drawn. */
interface PreviewResult {
  readonly page: number;
  readonly ok: boolean;
}

/** One page, rasterised off the main thread by pdf.js and copied into a visible canvas. */
function PagePreview({
  handle,
  page,
  filename,
}: {
  handle: PdfDocumentHandle;
  page: number;
  filename: string;
}) {
  if (typeof OffscreenCanvas === 'undefined') {
    return (
      <div className="grid min-h-24 place-items-center rounded-md border border-border bg-surface-sunken p-2">
        <p className="text-xs text-text-muted">This browser cannot show a preview.</p>
      </div>
    );
  }
  return <RenderedPreview handle={handle} page={page} filename={filename} />;
}

function RenderedPreview({
  handle,
  page,
  filename,
}: {
  handle: PdfDocumentHandle;
  page: number;
  filename: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [result, setResult] = useState<PreviewResult | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const size = await handle.getPageSize(page);
        const pixelRatio = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
        const scale = (PREVIEW_WIDTH * pixelRatio) / size.width;
        const rendered = await handle.renderPage(page, scale, {
          createSurface: offscreenSurfaceFactory,
          signal: controller.signal,
        });
        const canvas = canvasRef.current;
        const context = canvas?.getContext('2d');
        if (controller.signal.aborted) return;
        if (!canvas || !context) throw new Error('No 2D context for the preview');
        canvas.width = rendered.width;
        canvas.height = rendered.height;
        context.drawImage(rendered.canvas, 0, 0);
        setResult({ page, ok: true });
      } catch {
        if (!controller.signal.aborted) setResult({ page, ok: false });
      }
    })();
    return () => controller.abort();
  }, [handle, page]);

  const current = result?.page === page ? result : null;
  return (
    <div className="grid min-h-24 place-items-center rounded-md border border-border bg-surface-sunken p-2">
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={`Page ${page} of ${filename}`}
        className={current?.ok ? 'h-auto max-w-full bg-white' : 'hidden'}
        style={{ width: PREVIEW_WIDTH }}
      />
      {!current && <Spinner label={`Showing page ${page}`} />}
      {current && !current.ok && (
        <p className="text-xs text-text-muted">Page {page} could not be shown.</p>
      )}
    </div>
  );
}
