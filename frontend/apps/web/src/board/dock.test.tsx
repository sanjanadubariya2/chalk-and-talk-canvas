import { ToastProvider, TooltipProvider } from '@cat/ui';
import { render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { entriesInTray } from '../catalogue/query';
import { renderApp } from '../test/render-app';
import {
  BoardRuntimeContext,
  resetCanvasTool,
  useCanvasTool,
  type BoardRuntime,
} from './board-runtime';
import { Dock } from './Dock';
import { defined } from '../test/defined';

afterEach(() => {
  localStorage.clear();
});

async function renderBoard() {
  renderApp({ path: '/boards/demo-layout' });
  return screen.findByRole('toolbar', { name: 'Board dock' });
}

describe('board dock', () => {
  it('lists Select, Pan and Pen, the eight trays and the Toolbox, in prototype order', async () => {
    const dock = await renderBoard();
    expect(
      within(dock)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label')),
    ).toEqual([
      'Select',
      'Pan',
      'Pen',
      'Draw',
      'Text',
      'Shapes',
      'Insert',
      'Tools',
      'Classroom',
      'Media & web',
      'Live lesson',
      'Open the Toolbox',
    ]);
    // Visible labels under the tray icons.
    expect(within(dock).getByRole('button', { name: 'Draw' })).toHaveTextContent('Draw');
    expect(dock).toHaveAttribute('aria-orientation', 'vertical');
  });

  it('is a single tab stop with arrow-key roving focus', async () => {
    const dock = await renderBoard();
    const buttons = within(dock).getAllByRole('button');
    expect(buttons.filter((b) => b.tabIndex === 0)).toHaveLength(1);
    defined(buttons[0]).focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(within(dock).getByRole('button', { name: 'Pan' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(within(dock).getByRole('button', { name: 'Pen' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(within(dock).getByRole('button', { name: 'Draw' })).toHaveFocus();
    expect(within(dock).getByRole('button', { name: 'Draw' })).toHaveAttribute('tabindex', '0');
    expect(within(dock).getByRole('button', { name: 'Select' })).toHaveAttribute('tabindex', '-1');
    await userEvent.keyboard('{End}');
    expect(within(dock).getByRole('button', { name: 'Open the Toolbox' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(within(dock).getByRole('button', { name: 'Select' })).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}');
    expect(within(dock).getByRole('button', { name: 'Open the Toolbox' })).toHaveFocus();
    await userEvent.keyboard('{Home}');
    expect(within(dock).getByRole('button', { name: 'Select' })).toHaveFocus();
  });

  it('explains that Select and the Pen need an open board, instead of doing nothing', async () => {
    const dock = await renderBoard();
    const select = within(dock).getByRole('button', { name: 'Select' });
    expect(select).toHaveAttribute('aria-disabled', 'true');
    expect(select).toHaveAccessibleDescription('Not available yet. Works once the board is open.');
    expect(within(dock).getByRole('button', { name: 'Pan' })).toHaveAccessibleDescription(
      'Not available yet. Not connected to the board canvas yet.',
    );
    await userEvent.click(select);
    expect(await screen.findByText('Select isn’t available yet')).toBeInTheDocument();
  });

  it('opens a tray with Enter, moves focus into it, and Escape returns focus', async () => {
    const dock = await renderBoard();
    const draw = within(dock).getByRole('button', { name: 'Draw' });
    expect(draw).toHaveAttribute('aria-expanded', 'false');
    draw.focus();
    await userEvent.keyboard('{Enter}');
    const tray = await screen.findByRole('region', { name: 'Draw' });
    expect(draw).toHaveAttribute('aria-expanded', 'true');
    expect(draw).toHaveAttribute('aria-controls', tray.id);
    await waitFor(() => expect(tray).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Draw' })).toBeNull();
    expect(draw).toHaveFocus();
    expect(draw).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens with Space, switches trays, and closes with its close button', async () => {
    const dock = await renderBoard();
    within(dock).getByRole('button', { name: 'Shapes' }).focus();
    await userEvent.keyboard(' ');
    expect(await screen.findByRole('region', { name: 'Shapes' })).toBeVisible();
    await userEvent.click(within(dock).getByRole('button', { name: 'Classroom' }));
    expect(screen.queryByRole('region', { name: 'Shapes' })).toBeNull();
    const tray = screen.getByRole('region', { name: 'Classroom' });
    await userEvent.click(within(tray).getByRole('button', { name: 'Close Classroom' }));
    expect(screen.queryByRole('region', { name: 'Classroom' })).toBeNull();
    expect(within(dock).getByRole('button', { name: 'Classroom' })).toHaveFocus();
  });

  it('lists the working Draw tools first and folds the rest under "Not available yet"', async () => {
    const dock = await renderBoard();
    await userEvent.click(within(dock).getByRole('button', { name: 'Draw' }));
    const tray = await screen.findByRole('region', { name: 'Draw' });
    const unavailable = entriesInTray('draw').filter((e) => e.status !== 'available');
    const summary = within(tray).getByText(`Not available yet (${unavailable.length})`);
    const details = summary.closest('details');
    // Some Draw tools work, so the fold starts closed; it opens and closes again.
    expect(details).not.toHaveAttribute('open');
    await userEvent.click(summary);
    expect(details).toHaveAttribute('open');
    const items = within(defined(details)).getAllByRole('listitem');
    expect(items).toHaveLength(unavailable.length);
    const laser = items.find((li) => li.textContent?.startsWith('Laser pointer'));
    expect(laser).toHaveTextContent('Not available yet');
    expect(laser).toHaveTextContent('Not connected to the board canvas yet.');
    const deferred = items.find((li) => li.textContent?.startsWith('Smart shape recognition'));
    expect(deferred).toHaveTextContent('Deferred');
    // Nothing unavailable can be pressed.
    expect(within(defined(details)).queryAllByRole('button')).toHaveLength(0);

    // A working tool is chosen from the tray, which then gets out of the way.
    const use = within(tray).getByRole('button', { name: 'Use Highlighter' });
    expect(use).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(use);
    expect(useCanvasTool.getState().tool).toBe('highlighter');
    expect(screen.queryByRole('region', { name: 'Draw' })).toBeNull();
  });

  it('has the Maths, Geometry, Science and Geography tabs and a search in the Tools tray', async () => {
    const dock = await renderBoard();
    await userEvent.click(within(dock).getByRole('button', { name: 'Tools' }));
    const tray = await screen.findByRole('region', { name: 'Tools' });
    const tabs = within(tray).getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Maths', 'Geometry', 'Science', 'Geography']);
    await userEvent.click(within(tray).getByRole('tab', { name: 'Geometry' }));
    expect(within(tray).getByRole('tabpanel')).toHaveTextContent(
      'Instruments, measuring, triangles, area and volume, nets',
    );
    await userEvent.type(
      within(tray).getByRole('searchbox', {
        name: 'Search maths, geometry, science and geography',
      }),
      'globe',
    );
    const results = within(tray).getByRole('region', { name: 'Search results' });
    expect(within(results).getAllByRole('listitem')).toHaveLength(1);
    expect(results).toHaveTextContent('3D globe');
    expect(results).toHaveTextContent('Interactive 3D models aren’t available yet.');
  });

  it('opens the sidebar Toolbox from the grid button', async () => {
    const dock = await renderBoard();
    await userEvent.click(screen.getByRole('button', { name: 'Close sidebar' }));
    await userEvent.click(within(dock).getByRole('button', { name: 'Open the Toolbox' }));
    const sidebar = screen.getByRole('complementary', { name: 'Sidebar' });
    expect(within(sidebar).getByRole('tab', { name: 'Toolbox' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
});

describe('board dock with an open board', () => {
  afterEach(() => resetCanvasTool());

  it('switches between Select and the Pen, showing which one is in use', async () => {
    // The dock only needs to know that a board is open; it never reads the engine.
    const runtime = {} as BoardRuntime;
    render(
      <TooltipProvider>
        <ToastProvider>
          <BoardRuntimeContext value={{ phase: 'ready', runtime }}>
            <Dock side="left" phone={false} />
          </BoardRuntimeContext>
        </ToastProvider>
      </TooltipProvider>,
    );
    const select = screen.getByRole('button', { name: 'Select' });
    const pen = screen.getByRole('button', { name: 'Pen' });
    expect(pen).toHaveAttribute('aria-pressed', 'true');
    expect(select).toHaveAttribute('aria-pressed', 'false');
    expect(select).not.toHaveAttribute('aria-disabled');
    await userEvent.click(select);
    expect(useCanvasTool.getState().tool).toBe('select');
    expect(select).toHaveAttribute('aria-pressed', 'true');
    expect(pen).toHaveAttribute('aria-pressed', 'false');
    // Pan is not a canvas tool yet: it still explains itself.
    expect(screen.getByRole('button', { name: 'Pan' })).toHaveAttribute('aria-disabled', 'true');
  });
});
