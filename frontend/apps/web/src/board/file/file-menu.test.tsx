import { createQueryClient } from '@cat/api-client';
import { ToastProvider, TooltipProvider } from '@cat/ui';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoardRuntimeContext, type BoardRuntime } from '../board-runtime';
import { resetBoardUi, useBoardUi } from '../board-ui-store';
import type { BoardFileApi } from '../canvas/board-files';
import { downloadBlob, fileBaseName } from './download';
import { FileMenu } from './FileMenu';
import { PRINT_ROOT_CLASS, PRINT_SHEET_CLASS, printSheets } from './print-sheets';

const NEW_BOARD = '0193a1b2-0000-7000-8000-0000000000d1';

let objectUrls: string[] = [];
let revoked: string[] = [];
const realCreate = URL.createObjectURL;
const realRevoke = URL.revokeObjectURL;
const realDecode = HTMLImageElement.prototype.decode;

beforeEach(() => {
  objectUrls = [];
  revoked = [];
  // jsdom has neither object URLs nor image decoding.
  URL.createObjectURL = (blob: Blob) => {
    const url = `blob:test/${objectUrls.length}-${blob.size}`;
    objectUrls.push(url);
    return url;
  };
  URL.revokeObjectURL = (url: string) => void revoked.push(url);
  HTMLImageElement.prototype.decode = () => Promise.resolve();
});

afterEach(() => {
  URL.createObjectURL = realCreate;
  URL.revokeObjectURL = realRevoke;
  HTMLImageElement.prototype.decode = realDecode;
  resetBoardUi();
  document.querySelector(`.${PRINT_ROOT_CLASS}`)?.remove();
});

describe('file names', () => {
  it('makes a safe file name from the board title', () => {
    expect(fileBaseName('Fractions: week 3 / part 2')).toBe('Fractions week 3 part 2');
    expect(fileBaseName('  ..hidden\u0007 ')).toBe('hidden');
    expect(fileBaseName('x'.repeat(300))).toHaveLength(100);
    expect(fileBaseName('')).toBe('board');
    expect(fileBaseName(undefined)).toBe('board');
    expect(fileBaseName('???')).toBe('board');
  });
});

describe('downloadBlob', () => {
  it('clicks a download link for the blob and lets the URL go later', () => {
    vi.useFakeTimers();
    try {
      const clicked: { href: string; download: string }[] = [];
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
        this: HTMLAnchorElement,
      ) {
        clicked.push({ href: this.href, download: this.download });
      });
      downloadBlob(new Blob(['abc']), 'Fractions.png');
      expect(click).toHaveBeenCalledTimes(1);
      expect(clicked).toEqual([{ href: objectUrls[0], download: 'Fractions.png' }]);
      expect(document.querySelector('a[download]')).toBeNull();
      expect(revoked).toEqual([]);
      vi.advanceTimersByTime(10_000);
      expect(revoked).toEqual(objectUrls);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('printSheets', () => {
  it('puts one picture on each sheet, prints, and cleans up after printing', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {
      const root = document.querySelector(`.${PRINT_ROOT_CLASS}`);
      expect(root?.querySelectorAll(`.${PRINT_SHEET_CLASS} img`)).toHaveLength(2);
      expect(root).toHaveAttribute('aria-hidden', 'true');
    });
    await printSheets([new Blob(['1']), new Blob(['2'])]);
    expect(print).toHaveBeenCalledTimes(1);
    expect(document.querySelector(`.${PRINT_ROOT_CLASS}`)).not.toBeNull();
    window.dispatchEvent(new Event('afterprint'));
    expect(document.querySelector(`.${PRINT_ROOT_CLASS}`)).toBeNull();
    expect(revoked).toEqual(objectUrls);
  });
});

function fakeFiles(overrides: Partial<BoardFileApi> = {}): BoardFileApi {
  return {
    pagePngs: vi.fn(() => Promise.resolve([new Blob(['p1']), new Blob(['p2'])])),
    pagePng: vi.fn(() => Promise.resolve(new Blob(['png']))),
    pageSvg: vi.fn(() => Promise.resolve(new Blob(['<svg/>']))),
    boardFile: vi.fn(() =>
      Promise.resolve({ ok: true as const, blob: new Blob(['{}']), missing: 0 }),
    ),
    openBoardFile: vi.fn(() =>
      Promise.resolve({ ok: true as const, boardId: NEW_BOARD, title: 'Fractions', unresolved: 0 }),
    ),
    ...overrides,
  };
}

function renderMenu(files: BoardFileApi | null, title = 'Fractions') {
  const runtime = files ? ({ files } as unknown as BoardRuntime) : null;
  const downloads: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push(this.download);
  });
  const router = createMemoryRouter(
    [
      {
        path: '/boards/:id',
        element: (
          <BoardRuntimeContext value={{ phase: runtime ? 'ready' : 'loading', runtime }}>
            <FileMenu title={title} side="top" />
          </BoardRuntimeContext>
        ),
      },
    ],
    { initialEntries: ['/boards/current'] },
  );
  render(
    <QueryClientProvider client={createQueryClient()}>
      <TooltipProvider>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </TooltipProvider>
    </QueryClientProvider>,
  );
  return { router, downloads };
}

async function choose(item: RegExp) {
  await userEvent.click(screen.getByRole('button', { name: 'File' }));
  await userEvent.click(await screen.findByRole('menuitem', { name: item }));
}

describe('File menu', () => {
  it('explains itself until the board is open', () => {
    renderMenu(null);
    const button = screen.getByRole('button', { name: 'File' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription('Not available yet. Works once the board is open.');
  });

  it('lists print, export and board files', async () => {
    renderMenu(fakeFiles());
    await userEvent.click(screen.getByRole('button', { name: 'File' }));
    expect((await screen.findAllByRole('menuitem')).map((i) => i.textContent)).toEqual([
      'Print or save as PDF…',
      'Export page as PNG',
      'Export page as SVG',
      'Save board file',
      'Save board file without pictures',
      'Open board file…',
    ]);
  });

  it('exports the page on screen as a picture named after the board', async () => {
    const files = fakeFiles();
    const { downloads } = renderMenu(files);
    await choose(/PNG/);
    expect(await screen.findByText('Picture exported')).toBeInTheDocument();
    expect(screen.getByText('Fractions.png is in your downloads.')).toBeInTheDocument();
    await choose(/SVG/);
    await waitFor(() => expect(downloads).toEqual(['Fractions.png', 'Fractions.svg']));
    expect(files.pagePng).toHaveBeenCalledTimes(1);
    expect(files.pageSvg).toHaveBeenCalledTimes(1);
  });

  it('prints every page through the print dialog', async () => {
    const files = fakeFiles();
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    renderMenu(files);
    await choose(/Print or save as PDF/);
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    expect(document.querySelectorAll(`.${PRINT_SHEET_CLASS}`)).toHaveLength(2);
  });

  it('says so when a picture cannot be made, and changes nothing', async () => {
    renderMenu(fakeFiles({ pagePng: () => Promise.reject(new Error('webgl lost')) }));
    await choose(/PNG/);
    expect(await screen.findByText('The picture couldn’t be exported')).toBeInTheDocument();
    expect(useBoardUi.getState().fileTask).toBeNull();
  });

  it('saves a board file, and offers it without pictures when it would be too big', async () => {
    const boardFile = vi
      .fn<BoardFileApi['boardFile']>()
      .mockResolvedValueOnce({ ok: false, reason: 'too-large' })
      .mockResolvedValue({ ok: true, blob: new Blob(['{}']), missing: 0 });
    const { downloads } = renderMenu(fakeFiles({ boardFile }));
    await choose(/^Save board file$/);
    expect(await screen.findByText('The board file would be too big')).toBeInTheDocument();
    expect(downloads).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Save without pictures' }));
    await waitFor(() => expect(downloads).toEqual(['Fractions.board.json']));
    expect(boardFile.mock.calls).toEqual([
      [{ title: 'Fractions', withAssets: true }],
      [{ title: 'Fractions', withAssets: false }],
    ]);
  });

  it('opens a board file as a new board and goes to it', async () => {
    const files = fakeFiles();
    const { router } = renderMenu(files);
    await choose(/Open board file/);
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('no file input');
    expect(input).toHaveAttribute('accept', '.json,application/json');
    const file = new File(['{}'], 'lesson.board.json', { type: 'application/json' });
    await userEvent.upload(input, file);
    await waitFor(() => expect(router.state.location.pathname).toBe(`/boards/${NEW_BOARD}`));
    expect(files.openBoardFile).toHaveBeenCalledWith(file);
  });

  it('says which pictures did not come through before opening the new board', async () => {
    const files = fakeFiles({
      openBoardFile: () =>
        Promise.resolve({ ok: true, boardId: NEW_BOARD, title: 'Fractions', unresolved: 2 }),
    });
    const { router } = renderMenu(files);
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('no file input');
    await userEvent.upload(input, new File(['{}'], 'lesson.board.json'));
    const dialog = await screen.findByRole('dialog', {
      name: 'Some pictures couldn’t be imported',
    });
    expect(router.state.location.pathname).toBe('/boards/current');
    await userEvent.click(screen.getByRole('button', { name: 'Open the board' }));
    expect(dialog).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/boards/${NEW_BOARD}`);
  });

  it('explains a file that is not a board file', async () => {
    const files = fakeFiles({
      openBoardFile: () => Promise.resolve({ ok: false, reason: 'not-a-board-file' }),
    });
    renderMenu(files);
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('no file input');
    await userEvent.upload(input, new File(['nope'], 'notes.json'));
    expect(await screen.findByText('The board file couldn’t be opened')).toBeInTheDocument();
  });
});
