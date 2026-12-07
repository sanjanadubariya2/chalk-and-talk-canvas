import {
  EngineCore,
  createDocument,
  createUuidV7Generator,
  type PersistenceSession,
  type SaveState,
} from '@cat/canvas-engine';
import { TooltipProvider } from '@cat/ui';
import { act, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BoardRuntimeContext,
  resetCanvasTool,
  useCanvasTool,
  type BoardRuntime,
} from '../board-runtime';
import { resetBoardUi, useBoardUi } from '../board-ui-store';
import { resetPageTrail } from '../pages/pages';
import { TeachMode } from './TeachMode';

const PAGE = '01938a4e-0000-7000-8000-000000000001';

afterEach(() => {
  resetBoardUi();
  resetCanvasTool();
  resetPageTrail();
});

function saveState(status: SaveState['status']): SaveState {
  return {
    status,
    revision: 3,
    lastSavedAt: null,
    hasUnsavedChanges: status !== 'saved',
    error: null,
    retryAt: null,
    conflict: null,
  };
}

function setup(status?: SaveState['status']) {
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
  engine.commands.addPage();
  engine.commands.addPage();
  useBoardUi.getState().setTeaching(true);
  // One state object, as the session gives: useSyncExternalStore needs a stable snapshot.
  const state = status ? saveState(status) : null;
  const runtime: BoardRuntime | null = state
    ? {
        engine,
        session: {
          getState: () => state,
          subscribe: () => () => undefined,
        } as unknown as PersistenceSession,
        localCopyWorks: true,
        showConflict: vi.fn(),
        retrySave: vi.fn(),
        currentPageId: () => PAGE,
        previewVisibility: () => () => undefined,
        visibleCentre: () => ({ x: 0, y: 0 }),
        reveal: vi.fn(),
        proposalPort: {} as BoardRuntime['proposalPort'],
      }
    : null;
  render(
    <MemoryRouter>
      <TooltipProvider>
        <BoardRuntimeContext value={{ phase: 'ready', runtime }}>
          <TeachMode engine={engine} />
        </BoardRuntimeContext>
      </TooltipProvider>
    </MemoryRouter>,
  );
  const bar = screen.getByRole('toolbar', { name: 'Teach mode' });
  return { engine, bar };
}

describe('Teach mode (A1-T14)', () => {
  it('shows only the pen, highlighter and eraser, starting on the pen with focus on it', () => {
    useCanvasTool.getState().setTool('select');
    const { bar } = setup();
    const tools = within(bar)
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label') ?? b.textContent);
    expect(tools).toEqual(['Pen', 'Highlighter', 'Eraser', 'Stop teaching']);
    expect(useCanvasTool.getState().tool).toBe('pen');
    expect(within(bar).getByRole('button', { name: 'Pen' })).toHaveFocus();
    expect(within(bar).getByRole('button', { name: 'Pen' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('keeps the highlighter or eraser if one was already chosen, and switches between them', async () => {
    useCanvasTool.getState().setTool('highlighter');
    const { bar } = setup();
    expect(useCanvasTool.getState().tool).toBe('highlighter');
    await userEvent.click(within(bar).getByRole('button', { name: 'Eraser' }));
    expect(useCanvasTool.getState().tool).toBe('eraser');
    expect(within(bar).getByRole('button', { name: 'Eraser' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('changes page with the big arrows, [ and ], and a clicker’s Page Up and Page Down', async () => {
    const { bar } = setup();
    const previous = screen.getByRole('button', { name: 'Previous page' });
    const next = screen.getByRole('button', { name: 'Next page' });
    expect(bar).toHaveTextContent('1 / 3');
    expect(previous).toBeDisabled();

    await userEvent.click(next);
    expect(bar).toHaveTextContent('2 / 3');
    await userEvent.keyboard('{PageDown}');
    expect(bar).toHaveTextContent('3 / 3');
    expect(next).toBeDisabled();
    await userEvent.keyboard('{PageUp}');
    expect(bar).toHaveTextContent('2 / 3');
    await userEvent.keyboard('[[');
    expect(bar).toHaveTextContent('1 / 3');
    await userEvent.keyboard(']');
    expect(bar).toHaveTextContent('2 / 3');
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
  });

  it('ends with Escape or Stop teaching', async () => {
    const { bar } = setup();
    await userEvent.keyboard('{Escape}');
    expect(useBoardUi.getState().teaching).toBe(false);

    act(() => useBoardUi.getState().setTeaching(true));
    await userEvent.click(within(bar).getByRole('button', { name: 'Stop teaching' }));
    expect(useBoardUi.getState().teaching).toBe(false);
  });

  it('shows the save status only when saving needs attention', () => {
    const saved = setup('saved');
    expect(within(saved.bar).queryByRole('status')).toBeNull();
  });

  it('shows the save status when the board is offline', () => {
    const { bar } = setup('offline');
    expect(within(bar).getByRole('status')).toHaveAttribute('data-save-status', 'offline');
  });

  it('closes the tray, the command bar and the page list when it starts', () => {
    useBoardUi.setState({ openTray: 'draw', commandBarOpen: true, pageListOpen: true });
    useBoardUi.getState().setTeaching(true);
    expect(useBoardUi.getState()).toMatchObject({
      teaching: true,
      openTray: null,
      commandBarOpen: false,
      pageListOpen: false,
    });
  });
});
