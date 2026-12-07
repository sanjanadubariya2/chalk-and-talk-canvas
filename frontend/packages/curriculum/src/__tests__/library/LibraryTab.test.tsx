/**
 * The Library sidebar tab: honest states, the teacher's courses from the (fake) curriculum API,
 * and the PDF reader adding chosen pages through `importFileIntoBoard`. The PDF loader and the
 * uploader are TEST-ONLY stand-ins; the curriculum API goes through the real `@cat/api-client`.
 */
import { createDocument, createUuidV7Generator } from '@cat/canvas-engine';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import {
  LibraryHostContext,
  LibraryTab,
  librarySidebarContribution,
  PDF_PAGE_TYPE,
  UploadError,
  type AssetUploader,
  type LibraryBoardPort,
  type LibraryHost,
  type PdfDocumentHandle,
  type PdfLoader,
} from '../../index';
import { createFakeCurriculumServer, type FakeCurriculumServer } from '../courses/fakeServer';
import { CurriculumProviders } from '../courses/providers';
import { testQueryClient } from '../courses/queryClient';

const BOARD = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01';
const PAGE = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02';
const ASSET = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b0001';
const LIMITS = { maxImageBytes: 10_000_000, maxPdfBytes: 50_000_000 };

/** TEST ONLY: a pdf.js stand-in for a PDF with `pageCount` A4 pages. */
function fakePdfLoader(pageCount: number): PdfLoader {
  const handle: PdfDocumentHandle = {
    info: {
      pageCount,
      title: undefined,
      author: undefined,
      subject: undefined,
      pdfFormatVersion: '1.7',
    },
    getPageSize: (pageNumber) => Promise.resolve({ pageNumber, width: 595, height: 842 }),
    renderPage: () => Promise.reject(new Error('not rendered in tests')),
    destroy: () => Promise.resolve(),
  };
  return { load: vi.fn(() => Promise.resolve(handle)) };
}

/** TEST ONLY: bytes that pass the PDF magic-byte check. */
const pdfFile = (name = 'worksheet.pdf') =>
  new File(['%PDF-1.7\n% test file\n'], name, { type: 'application/pdf' });

function uploader(fail?: UploadError) {
  const upload = vi.fn<AssetUploader['upload']>(async (_file, filename) => {
    if (fail) throw fail;
    return {
      id: ASSET,
      kind: 'PDF',
      mimeType: 'application/pdf',
      byteSize: 20,
      originalFilename: filename,
      pageCount: 5,
      width: null,
      height: null,
      status: 'READY',
    };
  });
  return { upload };
}

function boardPort(options: { upload?: AssetUploader; pageCount?: number } = {}) {
  const apply = vi.fn<LibraryBoardPort['apply']>();
  const upload = options.upload ?? uploader();
  const port: LibraryBoardPort = {
    importDeps: () => ({
      uploader: upload,
      limits: LIMITS,
      target: {
        doc: createDocument({ boardId: BOARD, firstPageId: PAGE, now: '2026-12-07T00:00:00.000Z' }),
        pageId: PAGE,
        newId: createUuidV7Generator(),
      },
      viewport: { x: 0, y: 0, width: 1000, height: 800 },
      pdfLoader: () => Promise.resolve(fakePdfLoader(options.pageCount ?? 5)),
    }),
    apply,
  };
  return { port, apply, upload };
}

function renderTab(
  host: LibraryHost | null,
  server: FakeCurriculumServer = createFakeCurriculumServer(),
) {
  return render(
    <CurriculumProviders server={server} queryClient={testQueryClient()}>
      <MemoryRouter>
        <LibraryHostContext.Provider value={host}>
          <LibraryTab />
        </LibraryHostContext.Provider>
      </MemoryRouter>
    </CurriculumProviders>,
  );
}

const section = (name: string) => screen.getByRole('region', { name });

describe('Library tab contribution', () => {
  it('fills the fixed library tab of the right sidebar', () => {
    expect(librarySidebarContribution.slot).toBe('board.sidebar.right');
    expect(librarySidebarContribution.tab).toEqual({
      id: 'library',
      label: 'Library',
      icon: 'BookOpen',
    });
    expect(librarySidebarContribution.component).toBe(LibraryTab);
  });
});

describe('Library tab: honest states', () => {
  it('says notebook search is not available yet and offers no search box', async () => {
    renderTab(null);
    const search = section('Search notebooks');
    expect(within(search).getByText('Not available yet')).toBeInTheDocument();
    expect(within(search).queryByRole('textbox')).not.toBeInTheDocument();
    expect(await screen.findByText('No courses yet')).toBeInTheDocument();
  });

  it('says the reader is not connected when the shell provides no host', () => {
    renderTab(null);
    expect(
      within(section('PDF reader')).getByText(
        'Opening PDFs from the Library is not connected to the board yet.',
      ),
    ).toBeInTheDocument();
  });

  it('says PDF pages are not available while pdfImport is off', () => {
    renderTab({ pdfImport: false, board: boardPort().port });
    const reader = section('PDF reader');
    expect(within(reader).getByText('Not available yet')).toBeInTheDocument();
    expect(within(reader).queryByRole('button', { name: 'Open a PDF' })).not.toBeInTheDocument();
  });

  it('asks for a board when none is open', () => {
    renderTab({ pdfImport: true, board: null });
    expect(screen.getByText('Open a board to add PDF pages')).toBeInTheDocument();
  });

  it('says courses are not available when the server has no curriculum', async () => {
    renderTab(null, createFakeCurriculumServer({ curriculum: false }));
    expect(
      await screen.findByText('Courses, units and lessons are not available on this server yet.'),
    ).toBeInTheDocument();
  });
});

describe('Library tab: courses', () => {
  it("lists the teacher's courses and expands one into units and lessons with board links", async () => {
    const user = userEvent.setup();
    const server = createFakeCurriculumServer();
    const course = server.seed.course('Algebra');
    server.seed.course('Geometry');
    const unit = server.seed.unit(course.id, 'Numbers');
    server.seed.unit(course.id, 'Equations');
    const board = server.seed.board('Integers board');
    const linked = server.seed.lesson(unit.id, 'Integers', { boardId: board.id });
    server.seed.lesson(unit.id, 'Fractions');
    renderTab(null, server);

    const courses = await screen.findByRole('list', { name: 'Your courses' });
    const toggle = within(courses).getByRole('button', { name: /Algebra/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    const lessons = await screen.findByRole('list', { name: 'Lessons in Numbers' });
    expect(within(lessons).getByRole('link', { name: 'Integers' })).toHaveAttribute(
      'href',
      `/lessons/${linked.id}`,
    );
    expect(within(lessons).getByRole('link', { name: 'Open board for Integers' })).toHaveAttribute(
      'href',
      `/boards/${board.id}`,
    );
    expect(within(lessons).getByText('No board')).toBeInTheDocument();
    expect(screen.getByText('Equations')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Manage courses' })).toHaveAttribute(
      'href',
      '/courses',
    );
  });

  it('shows the server error and retries', async () => {
    const user = userEvent.setup();
    const server = createFakeCurriculumServer();
    server.seed.course('Algebra');
    server.failNext('GET', /^\/courses\?/, 500, 'INTERNAL');
    renderTab(null, server);
    expect(await screen.findByText('Courses could not be loaded')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: /Algebra/ })).toBeInTheDocument();
  });
});

describe('Library tab: PDF reader', () => {
  async function openPdf(host: LibraryHost) {
    const user = userEvent.setup();
    renderTab(host);
    await user.upload(screen.getByTestId('library-pdf-input'), pdfFile());
    expect(await screen.findByText('Page 1 of 5')).toBeInTheDocument();
    return user;
  }

  it('opens a PDF, pages through it and builds the selection', async () => {
    const { port } = boardPort();
    const user = await openPdf({ pdfImport: true, board: port });
    const pages = screen.getByRole('textbox', { name: /Pages to add/ });
    expect(pages).toHaveValue('1');
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByText('Page 2 of 5')).toBeInTheDocument();
    const include = screen.getByRole('checkbox', { name: 'Include page 2' });
    expect(include).not.toBeChecked();
    await user.click(include);
    expect(pages).toHaveValue('1-2');
    expect(screen.getByRole('button', { name: 'Add 2 pages to the board' })).toBeEnabled();

    await user.clear(pages);
    await user.type(pages, '1-9');
    expect(screen.getByText('Page 9 is past the last page (5)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add .* to the board/ })).toBeDisabled();
  });

  it('adds the chosen pages to the open board as one batch', async () => {
    const { port, apply, upload } = boardPort();
    const user = await openPdf({ pdfImport: true, board: port });
    const pages = screen.getByRole('textbox', { name: /Pages to add/ });
    await user.clear(pages);
    await user.type(pages, '1-3, 5');
    await user.click(screen.getByRole('button', { name: 'Add 4 pages to the board' }));

    expect(await screen.findByText('Added 4 pages to the board')).toBeInTheDocument();
    expect(upload.upload).toHaveBeenCalledOnce();
    expect(apply).toHaveBeenCalledOnce();
    const [pageId, operations] = apply.mock.calls[0] ?? [];
    expect(pageId).toBe(PAGE);
    expect(operations?.map((o) => o.element)).toEqual(
      [1, 2, 3, 5].map((pageNumber) =>
        expect.objectContaining({
          type: 'custom',
          customType: PDF_PAGE_TYPE,
          data: expect.objectContaining({ assetId: ASSET, pageNumber }),
        }),
      ),
    );
  });

  it('shows the upload error and changes nothing on the board', async () => {
    const { port, apply } = boardPort({
      upload: uploader(
        new UploadError('This file is too large for the server.', 'PAYLOAD_TOO_LARGE'),
      ),
    });
    const user = await openPdf({ pdfImport: true, board: port });
    await user.click(screen.getByRole('button', { name: 'Add 1 page to the board' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This file is too large for the server.',
    );
    expect(apply).not.toHaveBeenCalled();
  });

  it('refuses a PDF over the server limit before reading it', async () => {
    const user = userEvent.setup();
    const { port } = boardPort();
    const small: LibraryBoardPort = {
      ...port,
      importDeps: () => {
        const deps = port.importDeps();
        return deps && { ...deps, limits: { ...LIMITS, maxPdfBytes: 10 } };
      },
    };
    renderTab({ pdfImport: true, board: small });
    await user.upload(screen.getByTestId('library-pdf-input'), pdfFile('big.pdf'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '"big.pdf" is larger than 1 KB, the largest PDF this server accepts.',
    );
  });
});
