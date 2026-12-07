import { screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderApp } from '../test/render-app';
import { defined } from '../test/defined';
import { resetWindows } from '../windows/window-store';

afterEach(() => {
  resetWindows();
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});

async function renderBoard() {
  renderApp({ path: '/boards/demo-layout' });
  await screen.findByRole('toolbar', { name: 'Board dock' });
}

describe('command bar', () => {
  it('Ctrl F opens Find on board instead of the browser’s find, which can’t see the canvas', async () => {
    await renderBoard();
    await userEvent.keyboard('{Control>}f{/Control}');
    const win = await screen.findByRole('dialog', { name: 'Find on board' });
    expect(
      within(win).getByText('Not available yet. Find on board works once the board has opened.'),
    ).toBeVisible();
  });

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

  it('runs a typed phrase through the command registry, offered first (A1-T10)', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await renderBoard();
    await userEvent.keyboard('{Control>}k{/Control}');
    const dialog = await screen.findByRole('dialog', { name: 'Find tools and actions' });
    await userEvent.type(within(dialog).getByRole('combobox'), 'search for volcanoes');
    const first = defined(within(dialog).getAllByRole('option')[0]);
    expect(first).toHaveTextContent('Search Google (opens in a new tab)');
    expect(first).toHaveTextContent('Run “search for volcanoes”');
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(
        'https://www.google.com/search?q=volcanoes',
        '_blank',
        'noopener,noreferrer',
      ),
    );
  });

  it('plays a YouTube link in a tool window from a typed phrase', async () => {
    await renderBoard();
    await userEvent.keyboard('{Control>}k{/Control}');
    const dialog = await screen.findByRole('dialog', { name: 'Find tools and actions' });
    await userEvent.type(within(dialog).getByRole('combobox'), 'play https://youtu.be/dQw4w9WgXcQ');
    await userEvent.keyboard('{Enter}');
    const win = await screen.findByRole('dialog', { name: 'YouTube video' });
    expect(within(win).getByTitle('YouTube video player')).toHaveAttribute(
      'src',
      expect.stringContaining('youtube-nocookie.com/embed/dQw4w9WgXcQ'),
    );
  });

  it('says why a phrase it understood can’t run, instead of guessing', async () => {
    await renderBoard();
    await userEvent.keyboard('{Control>}k{/Control}');
    const dialog = await screen.findByRole('dialog', { name: 'Find tools and actions' });
    await userEvent.type(within(dialog).getByRole('combobox'), 'translate hello into Klingon');
    expect(within(dialog).getByText(/Klingon/)).toBeVisible();
    expect(within(dialog).queryByRole('option', { name: /Translate/ })).toBeNull();
  });

  it('opens the external-service windows from their catalogue entries', async () => {
    await renderBoard();
    await userEvent.keyboard('{Control>}k{/Control}');
    const dialog = await screen.findByRole('dialog', { name: 'Find tools and actions' });
    await userEvent.type(within(dialog).getByRole('combobox'), 'meeting');
    await userEvent.click(within(dialog).getByRole('option', { name: /^Join a meeting/ }));
    expect(await screen.findByRole('dialog', { name: 'Join a meeting' })).toBeVisible();

    await userEvent.keyboard('{Control>}k{/Control}');
    const again = await screen.findByRole('dialog', { name: 'Find tools and actions' });
    await userEvent.type(within(again).getByRole('combobox'), 'youtube');
    await userEvent.click(within(again).getByRole('option', { name: /^YouTube video/ }));
    expect(await screen.findByRole('dialog', { name: 'YouTube video' })).toBeVisible();
  });
});
