import { createQueryClient } from '@cat/api-client';
import { TooltipProvider } from '@cat/ui';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClientContext } from '../../api/api-client-context';
import { jsonResponse, problemResponse, scriptedBackend } from '../../test/render-app';
import { expiresAtFor } from './expiry';
import { ShareDialog } from './ShareDialog';

const BOARD_ID = '0193a1b2-0000-7000-8000-000000000042';
const TOKEN = 'A'.repeat(43);
const LINK = {
  id: '0193a1b2-0000-7000-8000-0000000000aa',
  createdAt: '2026-12-07T09:00:00Z',
  expiresAt: null,
  revokedAt: null,
  lastAccessedAt: null,
  status: 'ACTIVE',
};

afterEach(() => vi.restoreAllMocks());

/** Test fixture: a backend that keeps the board's links in memory (sharing.md §3). */
function sharingBackend(initial: Record<string, unknown>[] = []) {
  let links = [...initial];
  const backend = scriptedBackend({
    other: (path, method) => {
      const base = `/boards/${BOARD_ID}/share-links`;
      if (path === base && method === 'GET') return jsonResponse(links);
      if (path === base && method === 'POST') {
        if (links.filter((l) => l['status'] === 'ACTIVE').length >= 20) {
          return problemResponse(409, { code: 'CONFLICT', reason: 'SHARE_LINK_LIMIT' });
        }
        const link = { ...LINK, id: `0193a1b2-0000-7000-8000-0000000001${links.length}0` };
        links = [link, ...links];
        return jsonResponse({ ...link, url: `https://app.example/s/${TOKEN}` }, 201);
      }
      if (path === base && method === 'DELETE') {
        links = links.map((l) => ({ ...l, status: 'REVOKED', revokedAt: '2026-12-07T10:00:00Z' }));
        return new Response(null, { status: 204 });
      }
      if (path.startsWith(`${base}/`) && method === 'DELETE') {
        const id = path.slice(base.length + 1);
        links = links.map((l) =>
          l['id'] === id ? { ...l, status: 'REVOKED', revokedAt: '2026-12-07T10:00:00Z' } : l,
        );
        return new Response(null, { status: 204 });
      }
      return problemResponse(404, { code: 'NOT_FOUND' });
    },
  });
  return backend;
}

function renderDialog(backend = sharingBackend()) {
  const queryClient = createQueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <ApiClientContext value={backend.client}>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <ShareDialog
            boardId={BOARD_ID}
            boardTitle="Fractions"
            open
            onOpenChange={() => undefined}
          />
        </TooltipProvider>
      </QueryClientProvider>
    </ApiClientContext>,
  );
  return { backend, dialog: screen.getByRole('dialog', { name: 'Share' }) };
}

describe('Share dialog (A1-T7, sharing.md §9)', () => {
  it('says no link exists until one is created', async () => {
    const { dialog } = renderDialog();
    expect(
      await within(dialog).findByText('No links yet. Nobody else can open this board.'),
    ).toBeVisible();
    expect(within(dialog).queryByRole('textbox')).toBeNull();
  });

  it('creates a link, shows its URL once with Copy, and lists it as active', async () => {
    // user-event provides the clipboard in tests; the copied text is read back from it.
    const user = userEvent.setup();
    const { dialog, backend } = renderDialog();
    await user.click(within(dialog).getByRole('button', { name: 'Create view link' }));
    const url = await within(dialog).findByRole('textbox', { name: 'Your new view link' });
    expect(url).toHaveValue(`https://app.example/s/${TOKEN}`);
    expect(dialog).toHaveTextContent('it can’t be shown again');
    await user.click(within(dialog).getByRole('button', { name: 'Copy link' }));
    await expect(navigator.clipboard.readText()).resolves.toBe(`https://app.example/s/${TOKEN}`);
    expect(await within(dialog).findByText(/^Copied\./)).toBeVisible();
    expect(await within(dialog).findByText('Active')).toBeVisible();
    expect(backend.state.calls).toContain(`POST /boards/${BOARD_ID}/share-links`);
  });

  it('lists links with status and last access, and revokes one or all', async () => {
    const { dialog, backend } = renderDialog(
      sharingBackend([
        { ...LINK, lastAccessedAt: '2026-12-07T09:30:00Z' },
        {
          ...LINK,
          id: '0193a1b2-0000-7000-8000-0000000000ab',
          status: 'EXPIRED',
          expiresAt: '2026-12-01T00:00:00Z',
        },
      ]),
    );
    const items = await within(dialog).findAllByRole('listitem');
    expect(items[0]).toHaveTextContent(/Active.*last opened/);
    expect(items[1]).toHaveTextContent(/Expired.*expired/);
    expect(within(items[1] as HTMLElement).queryByRole('button')).toBeNull();
    await userEvent.click(
      within(items[0] as HTMLElement).getByRole('button', { name: /^Revoke the link/ }),
    );
    await waitFor(() => expect(within(dialog).queryByText('Active')).toBeNull());
    expect(backend.state.calls).toContain(`DELETE /boards/${BOARD_ID}/share-links/${LINK.id}`);
    expect(within(dialog).queryByRole('button', { name: 'Revoke all' })).toBeNull();
  });

  it('revokes every active link at once', async () => {
    const { dialog, backend } = renderDialog(
      sharingBackend([LINK, { ...LINK, id: '0193a1b2-0000-7000-8000-0000000000ac' }]),
    );
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Revoke all' }));
    await waitFor(() => expect(within(dialog).getAllByText('Revoked')).toHaveLength(2));
    expect(backend.state.calls).toContain(`DELETE /boards/${BOARD_ID}/share-links`);
  });

  it('explains the 20-link limit instead of creating a link', async () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      ...LINK,
      id: `0193a1b2-0000-7000-8000-0000000002${String(i).padStart(2, '0')}`,
    }));
    const { dialog } = renderDialog(sharingBackend(many));
    await within(dialog).findAllByRole('listitem');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create view link' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('20 active links');
    expect(within(dialog).queryByRole('textbox', { name: 'Your new view link' })).toBeNull();
  });
});

describe('expiresAtFor', () => {
  it('counts days from now, and never means no expiry', () => {
    const now = Date.parse('2026-12-07T09:00:00Z');
    expect(expiresAtFor('never', now)).toBeNull();
    expect(expiresAtFor('7', now)).toBe('2026-12-14T09:00:00.000Z');
    expect(expiresAtFor('90', now)).toBe('2027-03-07T09:00:00.000Z');
  });
});
