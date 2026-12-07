import { screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { jsonResponse, problemResponse, renderApp, withFeatures } from '../test/render-app';

// The canvases need WebGL; these tests are about the page around them.
vi.mock('../board/canvas/SharedBoardCanvas', () => ({
  default: () => <div data-testid="shared-canvas" />,
}));
vi.mock('../board/canvas/BoardCanvas', () => ({ default: () => null }));

const TOKEN = 'b'.repeat(43);
const COPY_ID = '0193a1b2-0000-7000-8000-000000000077';
const SHARING_ON = withFeatures({ sharing: true });

const at = (router: { state: { location: { pathname: string; search: string } } }) =>
  `${router.state.location.pathname}${router.state.location.search}`;

function viewer(path: string, method: string): Response {
  if (path === `/shared/${TOKEN}` && method === 'GET') {
    return jsonResponse({ title: 'Fractions', revision: 3, updatedAt: '2026-12-07T09:00:00Z' });
  }
  if (path === `/shared/${TOKEN}/copy` && method === 'POST') {
    return jsonResponse({ id: COPY_ID, title: 'Copy of Fractions' }, 201);
  }
  if (path === `/boards/${COPY_ID}` && method === 'GET') {
    return jsonResponse({ id: COPY_ID, title: 'Copy of Fractions' });
  }
  return problemResponse(404, { code: 'NOT_FOUND' });
}

describe('shared board viewer /s/{token} (A1-T7)', () => {
  it('shows the board read-only to someone signed out, with Copy to my boards', async () => {
    renderApp({ path: `/s/${TOKEN}`, session: null, capabilities: SHARING_ON, other: viewer });
    expect(await screen.findByRole('heading', { name: 'Fractions' })).toBeVisible();
    expect(screen.getByText('View only')).toBeVisible();
    expect(await screen.findByTestId('shared-canvas')).toBeInTheDocument();
    expect(screen.getByText(/To copy this board, sign in/)).toBeVisible();
  });

  it('asks a signed-out visitor to sign in before copying, then comes back', async () => {
    const { router } = renderApp({
      path: `/s/${TOKEN}`,
      session: null,
      capabilities: SHARING_ON,
      other: viewer,
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Copy to my boards' }));
    await waitFor(() =>
      expect(at(router)).toBe(`/login?returnTo=${encodeURIComponent(`/s/${TOKEN}`)}`),
    );
  });

  it('copies the board for a signed-in teacher and opens the copy', async () => {
    const { router, backend } = renderApp({
      path: `/s/${TOKEN}`,
      capabilities: SHARING_ON,
      other: viewer,
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Copy to my boards' }));
    await waitFor(() => expect(at(router)).toBe(`/boards/${COPY_ID}`));
    expect(backend.state.calls).toContain(`POST /shared/${TOKEN}/copy`);
  });

  it('shows the same page for any link that does not work', async () => {
    for (const token of ['c'.repeat(43), 'too-short']) {
      const { unmount } = renderApp({
        path: `/s/${token}`,
        session: null,
        capabilities: SHARING_ON,
        other: viewer,
      });
      expect(await screen.findByRole('heading', { name: 'This link doesn’t work' })).toBeVisible();
      expect(screen.queryByText(/revoked|expired|deleted/i)).toBeNull();
      unmount();
    }
  });

  it('is not available while the server reports sharing off', async () => {
    renderApp({ path: `/s/${TOKEN}`, session: null, other: viewer });
    expect(await screen.findByRole('heading', { name: 'Not available' })).toBeVisible();
  });

  it('opens the Share dialog from a board when sharing is on', async () => {
    renderApp({
      path: `/boards/${COPY_ID}`,
      capabilities: SHARING_ON,
      other: (path, method) =>
        path === `/boards/${COPY_ID}/share-links` && method === 'GET'
          ? jsonResponse([])
          : viewer(path, method),
    });
    // Once capabilities load, Share opens the dialog instead of the 'not available' popover.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Share' })).not.toHaveAttribute('aria-haspopup'),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Share' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share' });
    expect(dialog).toHaveTextContent('View links for');
    expect(await within(dialog).findByText(/No links yet/)).toBeVisible();
  });
});
