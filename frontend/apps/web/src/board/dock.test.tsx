import { screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { entriesInTray } from '../catalogue/query';
import { renderApp } from '../test/render-app';
import { defined } from '../test/defined';

afterEach(() => {
  localStorage.clear();
});

async function renderBoard() {
  renderApp({ path: '/boards/demo-layout' });
  return screen.findByRole('toolbar', { name: 'Board dock' });
}

describe('board dock', () => {
  it('lists Select, Pan, the Pen, the eight trays and the Toolbox, in prototype order', async () => {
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

  it('explains that Select and the Pen need an open board, and Pan the canvas', async () => {
    const dock = await renderBoard();
    for (const name of ['Select', 'Pen']) {
      const button = within(dock).getByRole('button', { name });
      expect(button, name).toHaveAttribute('aria-disabled', 'true');
      expect(button, name).toHaveAccessibleDescription(
        'Not available yet. Works once the board is open.',
      );
    }
    const pan = within(dock).getByRole('button', { name: 'Pan' });
    expect(pan).toHaveAccessibleDescription(
      'Not available yet. Not connected to the board canvas yet.',
    );
    await userEvent.click(within(dock).getByRole('button', { name: 'Select' }));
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

  it('lists unavailable entries under a "Not available yet" fold, each with its reason', async () => {
    const dock = await renderBoard();
    await userEvent.click(within(dock).getByRole('button', { name: 'Draw' }));
    const tray = await screen.findByRole('region', { name: 'Draw' });
    const entries = entriesInTray('draw');
    const count = entries.filter((e) => e.status !== 'available').length;
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThan(entries.length);
    // The pen, highlighter, eraser, select and undo work; they are listed first, with Use.
    expect(within(tray).getByRole('button', { name: 'Use Pen' })).toBeVisible();
    const summary = within(tray).getByText(`Not available yet (${count})`);
    const details = summary.closest('details');
    await userEvent.click(summary);
    await waitFor(() => expect(details).toHaveAttribute('open'));
    const items = within(defined(details)).getAllByRole('listitem');
    expect(items).toHaveLength(count);
    const laser = items.find((li) => li.textContent?.startsWith('Laser pointer'));
    expect(laser).toHaveTextContent('Not available yet');
    expect(laser).toHaveTextContent('Not connected to the board canvas yet.');
    const deferred = items.find((li) => li.textContent?.startsWith('Smart shape recognition'));
    expect(deferred).toHaveTextContent('Deferred');
    // Nothing unavailable can be pressed.
    expect(within(defined(details)).queryAllByRole('button')).toHaveLength(0);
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
