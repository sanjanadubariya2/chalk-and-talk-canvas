import { TooltipProvider } from '@cat/ui';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WindowHost } from '../windows/WindowHost';
import { resetWindows, useWindows } from '../windows/window-store';
import { runCatalogueAction } from './run-action';

afterEach(() => resetWindows());

describe('runCatalogueAction', () => {
  it('opens the external-service windows', () => {
    const showSidebarTab = vi.fn();
    for (const action of [
      'open-youtube',
      'open-search',
      'open-translate',
      'open-meeting',
    ] as const) {
      runCatalogueAction(action, { showSidebarTab });
    }
    expect(useWindows.getState().windows.map((w) => [w.kind, w.title])).toEqual([
      ['youtube', 'YouTube video'],
      ['search', 'Google search'],
      ['translate', 'Translate'],
      ['meeting', 'Join a meeting'],
    ]);
    expect(showSidebarTab).not.toHaveBeenCalled();
  });

  it('opens the Copilot tab and settings, keeping the focus return target', () => {
    const showSidebarTab = vi.fn();
    runCatalogueAction('open-copilot-tab', { showSidebarTab });
    expect(showSidebarTab).toHaveBeenCalledWith('copilot');
    runCatalogueAction('open-settings', { showSidebarTab, returnFocusId: 'dock-x' });
    expect(useWindows.getState().windows[0]).toMatchObject({
      kind: 'settings',
      returnFocusId: 'dock-x',
    });
  });
});

describe('shell windows with initial text', () => {
  it('starts the content again when reopened with new text', () => {
    const bounds = { width: 1000, height: 700 };
    const spec = { id: 'youtube', kind: 'youtube' as const, title: 'YouTube video', width: 560 };
    const { open } = useWindows.getState();
    open({ ...spec, initial: 'a' }, bounds);
    open({ ...spec, initial: 'a' }, bounds);
    expect(useWindows.getState().windows[0]).toMatchObject({ initial: 'a', revision: 0 });
    open({ ...spec, initial: 'https://youtu.be/dQw4w9WgXcQ' }, bounds);
    expect(useWindows.getState().windows[0]).toMatchObject({ revision: 1 });
    open(spec, bounds);
    expect(useWindows.getState().windows[0]).toMatchObject({ revision: 1 });

    render(
      <TooltipProvider>
        <WindowHost />
      </TooltipProvider>,
    );
    expect(screen.getByRole('dialog', { name: 'YouTube video' })).toBeInTheDocument();
    expect(screen.getByTitle('YouTube video player')).toBeInTheDocument();
  });
});
