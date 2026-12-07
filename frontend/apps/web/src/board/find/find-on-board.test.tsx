import {
  EngineCore,
  createDocument,
  createUuidV7Generator,
  plainTextToRichText,
  type PersistenceSession,
} from '@cat/canvas-engine';
import type { ShapeElement, StrokeElement, TextElement } from '@cat/contracts';
import { TooltipProvider } from '@cat/ui';
import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BoardRuntimeContext,
  resetCanvasTool,
  useCanvasTool,
  type BoardRuntime,
} from '../board-runtime';
import { resetPageTrail } from '../pages/pages';
import { FindPanel } from './FindPanel';
import { findOnBoard, foldForSearch } from './find-on-board';

const PAGE = '01938a4e-0000-7000-8000-000000000001';
const id = (n: number) => `01938a4e-0000-7000-8000-${String(n).padStart(12, '0')}`;

afterEach(() => {
  resetCanvasTool();
  resetPageTrail();
});

const base = (n: number, pageId: string, x: number, y: number) => ({
  id: id(n),
  pageId,
  index: `a${String(n)}`,
  x,
  y,
  rotation: 0,
  opacity: 1,
  locked: false,
});

const text = (n: number, pageId: string, x: number, y: number, s: string): TextElement => ({
  ...base(n, pageId, x, y),
  type: 'text',
  text: plainTextToRichText(s),
  width: null,
  fontFamily: 'sans',
  fontSize: 24,
  color: '#1E1E1E',
  align: 'left',
});

const note = (n: number, pageId: string, x: number, y: number, s: string): ShapeElement => ({
  ...base(n, pageId, x, y),
  type: 'shape',
  shape: 'sticky-note',
  width: 160,
  height: 160,
  stroke: null,
  fill: { color: '#FFF3A3' },
  label: plainTextToRichText(s),
});

const ink = (n: number, pageId: string): StrokeElement =>
  ({
    ...base(n, pageId, 0, 0),
    type: 'stroke',
    tool: 'pen',
    color: '#1E1E1E',
    width: 4,
    points: [0, 0, 0.5, 10, 10, 0.5],
  }) as unknown as StrokeElement;

function board() {
  const engine = new EngineCore(
    createDocument({
      boardId: '01938a4e-0000-7000-8000-0000000000b0',
      firstPageId: PAGE,
      now: '2026-12-07T09:00:00.000Z',
      background: { color: '#ffffff', pattern: 'none' },
    }),
    { measureText: () => ({ width: 100, height: 24 }) },
    createUuidV7Generator(),
  );
  const second = engine.commands.addPage();
  engine.commands.insertElements([
    text(11, PAGE, 400, 300, 'Photosynthesis\nLight + water'),
    note(12, PAGE, 50, 100, 'Plants need light'),
    text(13, second, 10, 10, 'Élève: light reading'),
  ]);
  return { engine, second };
}

describe('findOnBoard', () => {
  it('ignores case and accents', () => {
    expect(foldForSearch('Élève')).toBe('eleve');
  });

  it('finds typed text and labels on every page, in page and reading order', () => {
    const { engine, second } = board();
    expect(findOnBoard(engine.doc, 'LIGHT')).toEqual([
      { elementId: id(12), pageId: PAGE, pageIndex: 0, line: 'Plants need light' },
      { elementId: id(11), pageId: PAGE, pageIndex: 0, line: 'Light + water' },
      { elementId: id(13), pageId: second, pageIndex: 1, line: 'Élève: light reading' },
    ]);
    expect(findOnBoard(engine.doc, 'eleve').map((r) => r.elementId)).toEqual([id(13)]);
    expect(findOnBoard(engine.doc, '   ')).toEqual([]);
    expect(findOnBoard(engine.doc, 'volcano')).toEqual([]);
  });

  it('does not search handwriting, which is ink and not text', () => {
    const doc = { ...board().engine.doc };
    const withInk = { ...doc, elements: { ...doc.elements, [id(14)]: ink(14, PAGE) } };
    expect(findOnBoard(withInk, 'pen')).toEqual([]);
  });
});

describe('Find on board window (A1-T14)', () => {
  function setup(open = true) {
    const { engine, second } = board();
    const reveal = vi.fn();
    const location = { search: '' };
    function LocationProbe() {
      location.search = useLocation().search;
      return null;
    }
    const runtime: BoardRuntime | null = open
      ? {
          engine,
          session: {} as PersistenceSession,
          localCopyWorks: true,
          showConflict: vi.fn(),
          retrySave: vi.fn(),
          currentPageId: () => PAGE,
          previewVisibility: () => () => undefined,
          visibleCentre: () => ({ x: 0, y: 0 }),
          reveal,
          proposalPort: {} as BoardRuntime['proposalPort'],
        }
      : null;
    render(
      <MemoryRouter>
        <TooltipProvider>
          <BoardRuntimeContext value={{ phase: open ? 'ready' : 'loading', runtime }}>
            <FindPanel />
          </BoardRuntimeContext>
        </TooltipProvider>
        <LocationProbe />
      </MemoryRouter>,
    );
    return { second, reveal, pageInUrl: () => new URLSearchParams(location.search).get('page') };
  }

  it('lists matches with their page and shows the chosen one on its page, selected', async () => {
    const { second, reveal, pageInUrl } = setup();
    const field = await screen.findByRole('searchbox', { name: /Find on board/ });
    await userEvent.type(field, 'light');
    expect(screen.getByRole('status')).toHaveTextContent('3 results on 2 pages.');
    const results = within(screen.getByRole('list', { name: 'Results' })).getAllByRole('button');
    expect(results.map((b) => b.textContent)).toEqual([
      'Plants need lightPage 1',
      'Light + waterPage 1',
      'Élève: light readingPage 2',
    ]);

    await userEvent.click(results[2] as HTMLElement);
    expect(reveal).toHaveBeenCalledWith(id(13));
    expect(pageInUrl()).toBe(second);
    expect(useCanvasTool.getState().tool).toBe('select');
  });

  it('goes to the first match on Enter, and says when nothing matches', async () => {
    const { reveal } = setup();
    const field = await screen.findByRole('searchbox', { name: /Find on board/ });
    await userEvent.type(field, 'photo{Enter}');
    expect(reveal).toHaveBeenCalledWith(id(11));
    await userEvent.clear(field);
    await userEvent.type(field, 'volcano');
    expect(screen.getByRole('status')).toHaveTextContent(
      'Nothing on this board matches “volcano”.',
    );
    expect(screen.queryByRole('list', { name: 'Results' })).toBeNull();
  });

  it('says it works once the board has opened', () => {
    setup(false);
    expect(
      screen.getByText('Not available yet. Find on board works once the board has opened.'),
    ).toBeVisible();
  });
});
