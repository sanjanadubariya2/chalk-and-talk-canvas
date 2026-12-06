import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Root } from './Root';
import { CAPABILITIES_FIXTURE, TEST_USER } from './test/render-app';

describe('Root', () => {
  afterEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-density');
    window.history.replaceState(null, '', '/');
    vi.unstubAllGlobals();
  });

  it('mounts the providers and router, applies appearance and asks the server for capabilities and the session', async () => {
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const body = String(input).endsWith('/auth/me') ? TEST_USER : CAPABILITIES_FIXTURE;
      return new Response(JSON.stringify(body), {
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetch);
    localStorage.setItem('cat.ui.appearance', JSON.stringify({ theme: 'dark', density: 'auto' }));

    render(<Root />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Boards' })).toBeVisible();
    expect(window.location.pathname).toBe('/boards');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(document.documentElement.dataset['density']).toBe('compact');
    expect(fetch).toHaveBeenCalledWith('/api/v1/system/capabilities', expect.anything());
    expect(fetch).toHaveBeenCalledWith('/api/v1/auth/me', expect.anything());
    expect(
      await screen.findByRole('button', { name: `Account: ${TEST_USER.displayName}` }),
    ).toBeVisible();
  });
});
