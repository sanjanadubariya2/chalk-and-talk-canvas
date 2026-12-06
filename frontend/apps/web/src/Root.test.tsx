import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Root } from './Root';

describe('Root', () => {
  afterEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-density');
    window.history.replaceState(null, '', '/');
  });

  it('mounts the providers and router, applies appearance and asks the server for capabilities', async () => {
    const fetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            canvasSchemaVersion: 1,
            features: {
              ai: false,
              curriculum: false,
              pdfImport: false,
              revisions: false,
              sharing: false,
            },
            limits: { maxDocumentBytes: 1, maxImageBytes: 1, maxPdfBytes: 1 },
          }),
          { headers: { 'Content-Type': 'application/json' } },
        ),
    );
    vi.stubGlobal('fetch', fetch);
    localStorage.setItem('cat.ui.appearance', JSON.stringify({ theme: 'dark', density: 'auto' }));

    render(<Root />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Boards' })).toBeVisible();
    expect(window.location.pathname).toBe('/boards');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(document.documentElement.dataset['density']).toBe('compact');
    expect(fetch).toHaveBeenCalledWith('/api/v1/system/capabilities', expect.anything());
    vi.unstubAllGlobals();
  });
});
