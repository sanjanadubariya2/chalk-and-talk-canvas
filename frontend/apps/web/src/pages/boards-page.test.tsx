import { screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defined } from '../test/defined';
import { boardFixture, problemResponse, renderApp } from '../test/render-app';

// The board screen loads the renderer; these tests are about the list, so it stands in.
vi.mock('../board/canvas/BoardCanvas', () => ({ default: () => <p>Canvas stand-in</p> }));

afterEach(() => {
  localStorage.clear();
});

const list = () => screen.findByRole('list', { name: 'Your boards' });

describe('board list (A1-T4)', () => {
  it('shows a loading state while the boards load', async () => {
    renderApp({ path: '/boards', boardList: 'pending' });
    expect(await screen.findByText('Loading your boards')).toHaveAttribute('role', 'status');
  });

  it('shows an empty state that creates the first board', async () => {
    renderApp({ path: '/boards' });
    expect(await screen.findByText('No boards yet')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Create your first board' })).toBeVisible();
  });

  it('shows what failed and retries', async () => {
    const { backend } = renderApp({ path: '/boards', boardList: ['network-error', 'store'] });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Your boards couldn’t be loaded');
    expect(alert).toHaveTextContent('The server can’t be reached. Check the connection.');
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No boards yet')).toBeVisible();
    expect(backend.state.calls.filter((c) => c.startsWith('GET /boards?'))).toHaveLength(2);
  });

  it('lists the boards newest first, each linking to its board', async () => {
    const older = boardFixture(1, { title: 'Fractions' });
    const newer = boardFixture(2, { title: 'Photosynthesis' });
    renderApp({ path: '/boards', boards: [older, newer] });
    const items = within(await list()).getAllByRole('listitem');
    expect(items.map((li) => within(li).getByRole('link').textContent)).toEqual([
      'Photosynthesis',
      'Fractions',
    ]);
    expect(within(defined(items[1])).getByRole('link')).toHaveAttribute(
      'href',
      `/boards/${older.id}`,
    );
    expect(items[0]).toHaveTextContent(/Edited/);
  });

  it('searches by title and says when nothing matches', async () => {
    const user = userEvent.setup();
    renderApp({
      path: '/boards',
      boards: [boardFixture(1, { title: 'Fractions' }), boardFixture(2, { title: 'Volcanoes' })],
    });
    await list();
    const search = screen.getByRole('searchbox', { name: 'Search boards' });
    await user.type(search, 'volc');
    await waitFor(async () =>
      expect(
        within(await list())
          .getAllByRole('listitem')
          .map((li) => li.textContent),
      ).toEqual([expect.stringContaining('Volcanoes')]),
    );
    await user.clear(search);
    await user.type(search, 'zebra');
    expect(await screen.findByText('No boards match')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Clear the search' }));
    expect(within(await list()).getAllByRole('listitem')).toHaveLength(2);
  });

  it('creates a board and opens it', async () => {
    const user = userEvent.setup();
    const { router, backend } = renderApp({ path: '/boards' });
    await user.click(await screen.findByRole('button', { name: 'New board' }));
    const dialog = await screen.findByRole('dialog', { name: 'New board' });
    // The name is checked before anything is sent.
    await user.click(within(dialog).getByRole('button', { name: 'Create board' }));
    expect(within(dialog).getByText('Give the board a name.')).toBeVisible();
    await user.type(within(dialog).getByRole('textbox', { name: /Board name/ }), '  Fractions ');
    await user.click(within(dialog).getByRole('button', { name: 'Create board' }));

    const created = await waitFor(() => defined(backend.state.boards[0]));
    expect(created.title).toBe('Fractions');
    await waitFor(() => expect(router.state.location.pathname).toBe(`/boards/${created.id}`));
    expect(await screen.findByRole('heading', { level: 1, name: 'Fractions' })).toBeVisible();
  });

  it('shows the server’s reason when it refuses a name', async () => {
    const user = userEvent.setup();
    renderApp({
      path: '/boards',
      boardWrite: () =>
        problemResponse(400, {
          code: 'VALIDATION_FAILED',
          errors: [{ field: 'title', message: 'title must not be blank' }],
        }),
    });
    await user.click(await screen.findByRole('button', { name: 'New board' }));
    const dialog = await screen.findByRole('dialog', { name: 'New board' });
    await user.type(within(dialog).getByRole('textbox', { name: /Board name/ }), 'X');
    await user.click(within(dialog).getByRole('button', { name: 'Create board' }));
    expect(
      await within(dialog).findByText('The server did not accept this: title must not be blank.'),
    ).toBeVisible();
  });

  it('renames a board from its menu', async () => {
    const user = userEvent.setup();
    const board = boardFixture(1, { title: 'Fractions' });
    const { backend } = renderApp({ path: '/boards', boards: [board] });
    await list();
    await user.click(screen.getByRole('button', { name: 'Options for Fractions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Rename' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rename board' });
    const name = within(dialog).getByRole('textbox', { name: /Board name/ });
    expect(name).toHaveValue('Fractions');
    await user.clear(name);
    await user.type(name, 'Equivalent fractions');
    await user.click(within(dialog).getByRole('button', { name: 'Save name' }));

    expect(await screen.findByRole('link', { name: 'Equivalent fractions' })).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(backend.state.boards[0]?.title).toBe('Equivalent fractions');
  });

  it('deletes a board only after confirming', async () => {
    const user = userEvent.setup();
    const { backend } = renderApp({
      path: '/boards',
      boards: [boardFixture(1, { title: 'Fractions' }), boardFixture(2, { title: 'Volcanoes' })],
    });
    await list();
    await user.click(screen.getByRole('button', { name: 'Options for Fractions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    let dialog = await screen.findByRole('dialog', { name: 'Delete “Fractions”?' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(backend.state.boards).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: 'Options for Fractions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    dialog = await screen.findByRole('dialog', { name: 'Delete “Fractions”?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete board' }));
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Fractions' })).toBeNull());
    expect(backend.state.boards.map((b) => b.title)).toEqual(['Volcanoes']);
  });

  it('goes back a page after deleting the last board on a later page', async () => {
    const user = userEvent.setup();
    const boards = Array.from({ length: 49 }, (_, i) => boardFixture(i + 1));
    renderApp({ path: '/boards', boards });
    await list();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    // Board 1 is the oldest, so it is alone on page 2.
    await screen.findByRole('link', { name: 'Board 1' });
    await user.click(screen.getByRole('button', { name: 'Options for Board 1' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete “Board 1”?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete board' }));
    await waitFor(async () =>
      expect(within(await list()).getAllByRole('listitem')).toHaveLength(48),
    );
    expect(screen.queryByText('No boards yet')).toBeNull();
  });

  it('keeps the delete dialog open with the reason when the server refuses', async () => {
    const user = userEvent.setup();
    renderApp({
      path: '/boards',
      boards: [boardFixture(1, { title: 'Fractions' })],
      boardWrite: (method) =>
        method === 'DELETE' ? problemResponse(503, { code: 'INTERNAL_ERROR' }) : undefined,
    });
    await list();
    await user.click(screen.getByRole('button', { name: 'Options for Fractions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete “Fractions”?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete board' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Something went wrong on the server. Try again in a moment.',
    );
    // Still listed (behind the modal dialog).
    expect(screen.getByRole('link', { name: 'Fractions', hidden: true })).toBeInTheDocument();
  });
});

describe('/boards/new', () => {
  it('creates an untitled board and opens it in place of /boards/new', async () => {
    const { router, backend } = renderApp({ path: '/boards/new' });
    const created = await waitFor(() => defined(backend.state.boards[0]));
    expect(created.title).toBe('Untitled board');
    await waitFor(() => expect(router.state.location.pathname).toBe(`/boards/${created.id}`));
    expect(backend.state.calls.filter((c) => c === 'POST /boards')).toHaveLength(1);
  });
});

describe('board page', () => {
  it('names the board from the server and hosts the canvas', async () => {
    const board = boardFixture(7, { title: 'Volcanoes' });
    renderApp({ path: `/boards/${board.id}`, boards: [board] });
    expect(await screen.findByRole('heading', { level: 1, name: 'Volcanoes' })).toBeVisible();
    expect(await screen.findByText('Canvas stand-in')).toBeVisible();
  });

  it('says when the board does not exist', async () => {
    renderApp({ path: `/boards/${boardFixture(99).id}` });
    expect(await screen.findByRole('heading', { level: 1, name: 'Board not found' })).toBeVisible();
  });
});
