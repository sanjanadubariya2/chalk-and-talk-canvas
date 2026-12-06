import { screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { renderApp } from '../test/render-app';
import { defined } from '../test/defined';

afterEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});

async function renderBoard() {
  renderApp({ path: '/boards/demo-layout' });
  await screen.findByRole('toolbar', { name: 'Board dock' });
}

describe('command bar', () => {
  it('opens with Ctrl K, focuses the search, and closes with Escape', async () => {
    await renderBoard();
    const dock = screen.getByRole('toolbar', { name: 'Board dock' });
    const draw = within(dock).getByRole('button', { name: 'Draw' });
    draw.focus();
    await userEvent.keyboard('{Control>}k{/Control}');
    const dialog = await screen.findByRole('dialog', { name: 'Find tools and actions' });
    const input = within(dialog).getByRole('combobox', { name: 'Search tools and actions' });
    await waitFor(() => expect(input).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(draw).toHaveFocus());
  });

  it('also opens with Cmd K and from the find button', async () => {
    await renderBoard();
    await userEvent.keyboard('{Meta>}k{/Meta}');
    expect(await screen.findByRole('dialog', { name: 'Find tools and actions' })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await userEvent.click(screen.getByRole('button', { name: 'Find tools and actions' }));
    expect(await screen.findByRole('dialog', { name: 'Find tools and actions' })).toBeVisible();
  });

  it('searches the catalogue and explains a feature that is not available', async () => {
    await renderBoard();
    await userEvent.keyboard('{Control>}k{/Control}');
    const dialog = await screen.findByRole('dialog', { name: 'Find tools and actions' });
    const input = within(dialog).getByRole('combobox');
    await waitFor(() => expect(input).toHaveFocus());
    await userEvent.type(input, 'periodic');
    const options = within(dialog).getAllByRole('option');
    expect(options[0]).toHaveTextContent('Periodic table');
    expect(options[0]).toHaveTextContent('Not available yet');
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    expect(input).toHaveAttribute('aria-activedescendant', defined(options[0]).id);
    await userEvent.keyboard('{Enter}');
    // It explains instead of pretending, and stays open.
    expect(within(dialog).getByRole('status')).toHaveTextContent(
      'Periodic table: not available yet. This tool isn’t built yet.',
    );
    expect(screen.getByRole('dialog', { name: 'Find tools and actions' })).toBeVisible();
  });

  it('moves through results with the arrow keys and runs shell actions', async () => {
    await renderBoard();
    await userEvent.keyboard('{Control>}k{/Control}');
    const dialog = await screen.findByRole('dialog', { name: 'Find tools and actions' });
    const input = within(dialog).getByRole('combobox');
    await waitFor(() => expect(input).toHaveFocus());
    await userEvent.type(input, 'appearance');
    const options = within(dialog).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining('Appearance: Dark')]),
    );
    const dark = options.findIndex((o) => o.textContent?.startsWith('Appearance: Dark'));
    for (let i = 0; i < dark; i++) await userEvent.keyboard('{ArrowDown}');
    expect(options[dark]).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.documentElement).toHaveAttribute('data-theme', 'dark'));
  });

  it('opens a tray from the command bar, and the tray takes focus', async () => {
    await renderBoard();
    await userEvent.keyboard('{Control>}k{/Control}');
    const dialog = await screen.findByRole('dialog', { name: 'Find tools and actions' });
    await userEvent.type(within(dialog).getByRole('combobox'), 'insert tray');
    await userEvent.click(within(dialog).getByRole('option', { name: /Open the Insert tray/ }));
    const tray = await screen.findByRole('region', { name: 'Insert' });
    await waitFor(() => expect(tray).toHaveFocus());
  });

  it('opens Settings in a tool window', async () => {
    await renderBoard();
    await userEvent.keyboard('{Control>}k{/Control}');
    const dialog = await screen.findByRole('dialog', { name: 'Find tools and actions' });
    await userEvent.type(within(dialog).getByRole('combobox'), 'settings');
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByRole('dialog', { name: 'Settings' })).toBeVisible();
  });
});
