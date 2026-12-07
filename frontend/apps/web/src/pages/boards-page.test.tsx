import { screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { jsonResponse, problemResponse, renderApp } from '../test/render-app';

afterEach(() => {
  localStorage.clear();
});

const ID_A = '0193a1b2-0000-7000-8000-0000000000a1';
const ID_B = '0193a1b2-0000-7000-8000-0000000000b2';
const NEW_ID = '0193a1b2-0000-7000-8000-0000000000c3';

/** Test fixture: boards as the server lists them. */
const boardA = {
  id: ID_A,
  title: 'Fractions',
  createdAt: '2026-11-20T09:00:00Z',
  updatedAt: '2026-11-21T08:12:44Z',
  revision: 3,
  thumbnailUrl: null,
};
const boardB = { ...boardA, id: ID_B, title: 'Photosynthesis' };

/** A test-only in-memory boards endpoint behind the scripted API client. */
function boardsServer(initial: (typeof boardA)[]) {
  let boards = [...initial];
  const page = () => jsonResponse({ items: boards, page: 0, size: 48, totalItems: boards.length });
  return {
    other(path: string, method: string): Response {
      if (method === 'GET' && path.startsWith('/boards?')) return page();
      if (method === 'POST' && path === '/boards') {
        const created = { ...boardA, id: NEW_ID, title: 'Created', pageCount: 1 };
        boards = [created, ...boards];
        return jsonResponse(created, 201);
      }
      const id = /^\/boards\/([^/?]+)$/.exec(path)?.[1];
      const found = boards.find((b) => b.id === id);
      if (!found) return problemResponse(404, { code: 'NOT_FOUND' });
      if (method === 'PATCH') {
        const renamed = { ...found, title: 'Fractions, part 2' };
        boards = boards.map((b) => (b.id === id ? renamed : b));
        return jsonResponse({ ...renamed, pageCount: 1 });
      }
      if (method === 'DELETE') {
        boards = boards.filter((b) => b.id !== id);
        return new Response(null, { status: 204 });
      }
      return jsonResponse({ ...found, pageCount: 1 });
    },
  };
}

describe('board list (/boards)', () => {
  it('shows a loading state, then the boards newest first with links', async () => {
    renderApp({ path: '/boards', boards: [boardA, boardB] });
    expect(await screen.findByText('Loading your boards')).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: 'Your boards' });
    const links = within(list).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['Fractions', 'Photosynthesis']);
    expect(links[0]).toHaveAttribute('href', `/boards/${ID_A}`);
  });

  it('shows an empty state that offers to create a board', async () => {
    renderApp({ path: '/boards', boards: [] });
    expect(await screen.findByText('No boards yet')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Create your first board' })).toBeVisible();
  });

  it('shows the error and retries', async () => {
    let fail = true;
    renderApp({
      path: '/boards',
      other: (path) =>
        fail
          ? problemResponse(500, { code: 'INTERNAL_ERROR' })
          : path.startsWith('/boards?')
            ? jsonResponse({ items: [boardA], page: 0, size: 48, totalItems: 1 })
            : problemResponse(404, { code: 'NOT_FOUND' }),
    });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Your boards couldn’t be loaded');
    expect(alert).toHaveTextContent('Something went wrong on the server');
    fail = false;
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Fractions' })).toBeVisible();
  });

  it('creates a board and opens it', async () => {
    const server = boardsServer([]);
    const { router, backend } = renderApp({ path: '/boards', other: server.other });
    await userEvent.click(await screen.findByRole('button', { name: 'New board' }));
    const dialog = await screen.findByRole('dialog', { name: 'New board' });
    // The name is required, before anything is sent.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create board' }));
    expect(within(dialog).getByRole('textbox', { name: /Board name/ })).toHaveAccessibleDescription(
      'Give the board a name.',
    );
    expect(backend.state.calls).not.toContain('POST /boards');
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Board name/ }), 'Created');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create board' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/boards/${NEW_ID}`));
    expect(backend.state.calls).toContain('POST /boards');
  });

  it('renames a board from its options menu', async () => {
    const server = boardsServer([boardA]);
    renderApp({ path: '/boards', other: server.other });
    await userEvent.click(await screen.findByRole('button', { name: 'Options for Fractions' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rename board' });
    const input = within(dialog).getByRole('textbox', { name: /Board name/ });
    expect(input).toHaveValue('Fractions');
    await userEvent.clear(input);
    await userEvent.type(input, 'Fractions, part 2');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save name' }));
    expect(await screen.findByRole('link', { name: 'Fractions, part 2' })).toBeVisible();
    expect(screen.queryByRole('dialog', { name: 'Rename board' })).toBeNull();
  });

  it('deletes a board only after confirmation', async () => {
    const server = boardsServer([boardA, boardB]);
    const { backend } = renderApp({ path: '/boards', other: server.other });
    await userEvent.click(await screen.findByRole('button', { name: 'Options for Fractions' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete “Fractions”?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(backend.state.calls.some((c) => c.startsWith('DELETE'))).toBe(false);

    await userEvent.click(screen.getByRole('button', { name: 'Options for Fractions' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete board' }),
    );
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Fractions' })).toBeNull());
    expect(screen.getByRole('link', { name: 'Photosynthesis' })).toBeVisible();
    expect(backend.state.calls).toContain(`DELETE /boards/${ID_A}`);
  });
});
