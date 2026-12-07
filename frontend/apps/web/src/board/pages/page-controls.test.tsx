import {
  EngineCore,
  createDocument,
  createUuidV7Generator,
  type PersistenceSession,
} from '@cat/canvas-engine';
import type { ShapeElement } from '@cat/contracts';
import { ToastProvider, TooltipProvider } from '@cat/ui';
import { act, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageBar } from '../BoardBottomBars';
import { BoardRuntimeContext, type BoardRuntime } from '../board-runtime';
import { resetBoardUi, useBoardUi } from '../board-ui-store';
import { resetPageTrail, resolvePageOnScreen } from './pages';

const PAGE = '01938a4e-0000-7000-8000-000000000001';

afterEach(() => {
  resetBoardUi();
  resetPageTrail();
});

function makeEngine() {
  return new EngineCore(
    createDocument({
      boardId: '01938a4e-0000-7000-8000-0000000000b0',
      firstPageId: PAGE,
      now: '2026-12-07T09:00:00.000Z',
      background: { color: '#ffffff', pattern: 'none' },
    }),
    { measureText: () => ({ width: 100, height: 24 }) },
    createUuidV7Generator(),
  );
}

const square = (id: string, pageId: string): ShapeElement => ({
  id,
  type: 'shape',
  pageId,
  index: 'a0',
  x: 10,
  y: 20,
  rotation: 0,
  opacity: 1,
  locked: false,
  shape: 'rectangle',
  width: 100,
  height: 80,
  stroke: { color: '#1E1E1E', width: 2, dash: 'solid' },
  fill: null,
});

function setup(engine: EngineCore | null = makeEngine(), url = '/boards/b') {
  const location = { search: '' };
  function LocationProbe() {
    location.search = useLocation().search;
    return null;
  }
  const runtime: BoardRuntime | null = engine && {
    engine,
    session: {} as PersistenceSession,
    localCopyWorks: true,
    showConflict: vi.fn(),
    retrySave: vi.fn(),
    currentPageId: () => PAGE,
    previewVisibility: () => () => undefined,
    visibleCentre: () => ({ x: 0, y: 0 }),
    importDeps: () => null,
    importFile: vi.fn(),
    proposalPort: {} as BoardRuntime['proposalPort'],
  };
  render(
    <MemoryRouter initialEntries={[url]}>
      <ToastProvider>
        <TooltipProvider>
          <BoardRuntimeContext value={{ phase: runtime ? 'ready' : 'loading', runtime }}>
            <PageBar />
            <input aria-label="Some field" />
          </BoardRuntimeContext>
        </TooltipProvider>
      </ToastProvider>
      <LocationProbe />
    </MemoryRouter>,
  );
  const bar = screen.getByRole('group', { name: 'Pages' });
  const pageInUrl = () => new URLSearchParams(location.search).get('page');
  const pageList = () => within(bar).getByRole('button', { name: /^Page list/ });
  return { engine, bar, pageInUrl, pageList };
}

describe('page bar (A1-T14)', () => {
  it('says the page controls work once the board is open', () => {
    const { bar } = setup(null);
    for (const name of ['Previous page', 'Page list', 'Next page', 'Add page']) {
      expect(within(bar).getByRole('button', { name })).toHaveAccessibleDescription(
        'Not available yet. Works once the board is open.',
      );
    }
  });

  it('adds a page after the one on screen and shows it; Previous, Next and [ ] move', async () => {
    const { engine, bar, pageInUrl, pageList } = setup();
    if (!engine) throw new Error('no engine');
    expect(pageList()).toHaveAccessibleName('Page list, page 1 of 1');
    expect(within(bar).getByRole('button', { name: 'Previous page' })).toBeDisabled();
    expect(within(bar).getByRole('button', { name: 'Next page' })).toBeDisabled();

    await userEvent.click(within(bar).getByRole('button', { name: 'Add page' }));
    const second = engine.doc.pageOrder[1];
    expect(engine.doc.pageOrder).toHaveLength(2);
    expect(pageInUrl()).toBe(second);
    expect(pageList()).toHaveAccessibleName('Page list, page 2 of 2');

    await userEvent.click(within(bar).getByRole('button', { name: 'Previous page' }));
    expect(pageInUrl()).toBe(PAGE);
    await userEvent.keyboard(']');
    expect(pageInUrl()).toBe(second);
    await userEvent.keyboard('[[');
    expect(pageInUrl()).toBe(PAGE);

    // Keys typed into a field stay there.
    await userEvent.click(screen.getByRole('textbox', { name: 'Some field' }));
    await userEvent.keyboard(']');
    expect(pageInUrl()).toBe(PAGE);
    expect(screen.getByRole('textbox', { name: 'Some field' })).toHaveValue(']');
  });

  it('falls back to the first page when the URL names a page that does not exist', () => {
    const { pageList } = setup(makeEngine(), '/boards/b?page=gone');
    expect(pageList()).toHaveAccessibleName('Page list, page 1 of 1');
  });

  it('follows undo: undoing Add page goes back to the page you were on', async () => {
    const { engine, bar, pageInUrl, pageList } = setup();
    if (!engine) throw new Error('no engine');
    let second = '';
    act(() => {
      second = engine.commands.addPage();
      engine.commands.addPage();
    });
    await userEvent.keyboard(']');
    expect(pageInUrl()).toBe(second);

    await userEvent.click(within(bar).getByRole('button', { name: 'Add page' }));
    expect(pageList()).toHaveAccessibleName('Page list, page 3 of 4');
    act(() => engine.commands.undo());
    // Page 2, where the teacher was, not page 1.
    expect(pageList()).toHaveAccessibleName('Page list, page 2 of 3');
    expect(screen.getByText('Page 2 of 3: Page 2')).toBeInTheDocument();

    // Redo shows the added page again, since the URL still names it.
    act(() => engine.commands.redo());
    expect(pageList()).toHaveAccessibleName('Page list, page 3 of 4');
  });

  it('falls back to the most recent page left that still exists, then to the first page', () => {
    const engine = makeEngine();
    const a = engine.commands.addPage();
    const b = engine.commands.addPage();
    const doc = engine.doc;
    expect(resolvePageOnScreen(doc, a, [b])).toBe(a);
    expect(resolvePageOnScreen(doc, 'gone', [a, b])).toBe(b);
    expect(resolvePageOnScreen(doc, 'gone', [a, b, 'also-gone'])).toBe(b);
    expect(resolvePageOnScreen(doc, null, ['also-gone'])).toBe(PAGE);
    expect(resolvePageOnScreen(doc, 'gone', [])).toBe(PAGE);
  });

  it('lists the pages, and renames, duplicates and moves the page on screen, each undoable', async () => {
    const { engine, pageInUrl, pageList } = setup();
    if (!engine) throw new Error('no engine');
    act(() => {
      engine.commands.addPage({ title: 'Warm-up' });
    });

    await userEvent.click(pageList());
    const menu = screen.getByRole('menu');
    expect(
      within(menu)
        .getAllByRole('menuitemradio')
        .map((i) => i.textContent),
    ).toEqual(['Page 1', 'Warm-up']);
    expect(within(menu).getByRole('menuitemradio', { name: 'Page 1' })).toBeChecked();
    await userEvent.click(within(menu).getByRole('menuitemradio', { name: 'Warm-up' }));
    expect(pageInUrl()).toBe(engine.doc.pageOrder[1]);

    // Rename, then undo.
    await userEvent.click(pageList());
    await userEvent.click(screen.getByRole('menuitem', { name: 'Rename…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rename page' });
    const name = within(dialog).getByRole('textbox', { name: /Page name/ });
    expect(name).toHaveValue('Warm-up');
    await userEvent.clear(name);
    await userEvent.type(name, 'Starter{Enter}');
    const warmUp = engine.doc.pageOrder[1] ?? '';
    expect(engine.doc.pages[warmUp]?.title).toBe('Starter');
    act(() => engine.commands.undo());
    expect(engine.doc.pages[warmUp]?.title).toBe('Warm-up');

    // Move earlier.
    await userEvent.click(pageList());
    expect(screen.getByRole('menuitem', { name: 'Move later' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await userEvent.click(screen.getByRole('menuitem', { name: 'Move earlier' }));
    expect(engine.doc.pageOrder).toEqual([warmUp, PAGE]);
    expect(pageList()).toHaveAccessibleName('Page list, page 1 of 2');

    // Duplicate goes straight after and is shown.
    await userEvent.click(pageList());
    await userEvent.click(screen.getByRole('menuitem', { name: 'Duplicate' }));
    expect(engine.doc.pageOrder).toHaveLength(3);
    expect(pageInUrl()).toBe(engine.doc.pageOrder[1]);
    expect(engine.doc.pages[engine.doc.pageOrder[1] ?? '']?.title).toBe('Warm-up (copy)');
  });

  it('deletes an empty page at once, asks first when it has content, and keeps the last page', async () => {
    const { engine, pageInUrl, pageList } = setup();
    if (!engine) throw new Error('no engine');
    let second = '';
    act(() => {
      second = engine.commands.addPage();
      engine.commands.insertElements([square('01938a4e-0000-7000-8000-0000000000e1', PAGE)]);
    });

    // The empty second page goes at once; the page before it is shown.
    await userEvent.keyboard(']');
    expect(pageInUrl()).toBe(second);
    await userEvent.click(pageList());
    await userEvent.click(screen.getByRole('menuitem', { name: 'Delete page' }));
    expect(engine.doc.pageOrder).toEqual([PAGE]);
    expect(pageInUrl()).toBe(PAGE);

    // The last page cannot be deleted.
    await userEvent.click(pageList());
    expect(screen.getByRole('menuitem', { name: 'Delete page' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await userEvent.keyboard('{Escape}');

    // A page with content asks first, and undo brings it back.
    act(() => {
      engine.commands.undo();
    });
    expect(engine.doc.pageOrder).toEqual([PAGE, second]);
    await userEvent.click(pageList());
    await userEvent.click(screen.getByRole('menuitem', { name: 'Delete page' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete this page?' });
    expect(confirm).toHaveAccessibleDescription(
      '“Page 1” and the item on it are removed. Undo brings them back.',
    );
    await userEvent.click(within(confirm).getByRole('button', { name: 'Delete page' }));
    expect(engine.doc.pageOrder).toEqual([second]);
    expect(Object.keys(engine.doc.elements)).toHaveLength(0);
    act(() => engine.commands.undo());
    expect(engine.doc.pageOrder).toEqual([PAGE, second]);
    expect(Object.keys(engine.doc.elements)).toHaveLength(1);
  });

  it('opens the page list from the catalogue action', async () => {
    setup();
    act(() => useBoardUi.getState().setPageListOpen(true));
    expect(await screen.findByRole('menu')).toBeVisible();
  });
});
