import { screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DOCK_STORAGE_KEY } from '../board/board-ui-store';
import { renderApp, withFeatures } from '../test/render-app';
import { openSettingsWindow } from '../windows/open-window';
import { defined } from '../test/defined';

afterEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-density');
});

async function openSettings(options: Parameters<typeof renderApp>[0] = {}) {
  renderApp({ path: '/boards/demo-layout', ...options });
  await screen.findByRole('toolbar', { name: 'Board dock' });
  openSettingsWindow();
  return screen.findByRole('dialog', { name: 'Settings' });
}

describe('settings window', () => {
  it('changes the app appearance', async () => {
    const win = await openSettings();
    const group = within(win).getByRole('group', { name: 'App appearance' });
    await userEvent.click(within(group).getByRole('radio', { name: 'Dark' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(within(group).getByRole('radio', { name: 'Dark' })).toBeChecked();
    // Arrow keys move the choice, like any radio group.
    await userEvent.keyboard('{ArrowRight}');
    expect(within(group).getByRole('radio', { name: 'Auto' })).toBeChecked();
  });

  it('changes the UI size, and touch density puts the board actions at the bottom', async () => {
    const win = await openSettings();
    const group = within(win).getByRole('group', { name: 'UI size' });
    expect(group).toHaveAccessibleDescription(/Now: Laptop/);
    // The action bar starts at the top (it comes before the dock).
    const actions = screen.getByRole('group', { name: 'Board actions' });
    const dock = screen.getByRole('toolbar', { name: 'Board dock' });
    expect(actions.compareDocumentPosition(dock) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await userEvent.click(within(group).getByRole('radio', { name: 'Flat panel' }));
    expect(document.documentElement).toHaveAttribute('data-density', 'touch');
    expect(screen.getByRole('group', { name: 'UI size' })).toHaveAccessibleDescription(
      /Now: Flat panel/,
    );
    // Within reach: the actions now sit in the bottom row, after the dock, beside the pages.
    const moved = screen.getByRole('group', { name: 'Board actions' });
    expect(moved.parentElement).toContainElement(screen.getByRole('group', { name: 'Pages' }));
    expect(
      screen.getByRole('toolbar', { name: 'Board dock' }).compareDocumentPosition(moved) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('moves the dock to the right and remembers it', async () => {
    const win = await openSettings();
    const group = within(win).getByRole('group', { name: 'Dock position' });
    await userEvent.click(within(group).getByRole('radio', { name: 'Right' }));
    expect(document.querySelector('[data-dock-side]')).toHaveAttribute('data-dock-side', 'right');
    expect(JSON.parse(localStorage.getItem(DOCK_STORAGE_KEY) ?? '{}')).toEqual({
      dockSide: 'right',
    });
    await userEvent.click(within(group).getByRole('radio', { name: 'Bottom' }));
    expect(document.querySelector('[data-dock-side]')).toHaveAttribute('data-dock-side', 'bottom');
    expect(screen.getByRole('toolbar', { name: 'Board dock' })).toHaveAttribute(
      'aria-orientation',
      'horizontal',
    );
  });

  it('still applies the dock position when the browser blocks storage', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const win = await openSettings();
    await userEvent.click(
      within(within(win).getByRole('group', { name: 'Dock position' })).getByRole('radio', {
        name: 'Right',
      }),
    );
    expect(document.querySelector('[data-dock-side]')).toHaveAttribute('data-dock-side', 'right');
    expect(within(win).getByRole('status')).toHaveTextContent('This browser blocks storage');
  });

  it('lists which server features are on', async () => {
    const win = await openSettings({ capabilities: withFeatures({ ai: true }) });
    const status = await within(win).findByText('Teaching Copilot (AI)');
    expect(status.nextElementSibling).toHaveTextContent('On');
    expect(within(win).getByText('Share links').nextElementSibling).toHaveTextContent('Off');
    expect(within(win).getByText(/Speech features/).nextElementSibling).toHaveTextContent('Off');
  });

  it('says when the server features could not be checked', async () => {
    const win = await openSettings({ capabilities: 'network-error' });
    expect(
      await within(win).findByText(/The server could not be reached\. Features that need/),
    ).toBeVisible();
    expect(within(win).getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  it('shows planned settings as not available, with a reason and no control', async () => {
    const win = await openSettings();
    for (const label of ['Language', 'Low-power mode', 'Draw with stylus only']) {
      const item = within(win).getByText(label).closest('li');
      expect(item, label).toHaveTextContent('Not available yet.');
      expect(within(defined(item)).queryByRole('checkbox')).toBeNull();
      expect(within(defined(item)).queryByRole('switch')).toBeNull();
    }
  });
});
