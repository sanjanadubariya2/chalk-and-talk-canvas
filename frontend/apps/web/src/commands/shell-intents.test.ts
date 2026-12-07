import { describe, expect, it, vi } from 'vitest';
import { createCommandRegistry } from './registry';
import { createShellIntents, type ShellIntentDeps } from './shell-intents';

function setup() {
  const deps = {
    openWindow: vi.fn(),
    openInNewTab: vi.fn(),
    setTheme: vi.fn(),
    openTray: vi.fn(),
    showSidebarTab: vi.fn(),
    setSidebarOpen: vi.fn(),
    sidebarTabs: {
      properties: { label: 'Properties' },
      toolbox: { label: 'Toolbox' },
      library: { label: 'Library' },
      copilot: { label: 'Copilot' },
    },
  } satisfies ShellIntentDeps;
  const registry = createCommandRegistry();
  createShellIntents(deps).forEach((i) => registry.register(i));
  return { deps, registry };
}

const YT = 'https://youtu.be/dQw4w9WgXcQ';

describe('shell intents', () => {
  it('searches Google in a new tab', () => {
    const { deps, registry } = setup();
    registry.execute('search for the water cycle');
    expect(deps.openInNewTab).toHaveBeenCalledWith(
      'https://www.google.com/search?q=the+water+cycle',
    );
    registry.execute('pictures of volcanoes');
    expect(deps.openInNewTab).toHaveBeenLastCalledWith(
      'https://www.google.com/search?q=volcanoes&tbm=isch',
    );
    registry.execute('open google search');
    expect(deps.openWindow).toHaveBeenCalledWith('search');
  });

  it('translates into a known language in a new tab, or opens the window', () => {
    const { deps, registry } = setup();
    registry.execute('translate good morning into Hindi');
    expect(deps.openInNewTab).toHaveBeenCalledWith(
      expect.stringContaining('tl=hi&text=good+morning'),
    );
    registry.execute('translate good morning');
    expect(deps.openWindow).toHaveBeenCalledWith('translate', { initial: 'good morning' });
    expect(registry.execute('translate hello into Klingon')).toMatchObject({
      kind: 'refused',
      message: expect.stringContaining('Klingon'),
    });
  });

  it('plays YouTube links in the YouTube window and refuses other links', () => {
    const { deps, registry } = setup();
    registry.execute(`play ${YT}`);
    expect(deps.openWindow).toHaveBeenCalledWith('youtube', { initial: YT });
    registry.execute(`play video ${YT}`);
    expect(deps.openWindow).toHaveBeenLastCalledWith('youtube', { initial: YT });
    expect(registry.execute('play https://vimeo.com/1').kind).toBe('refused');
    registry.execute('open youtube');
    expect(deps.openWindow).toHaveBeenLastCalledWith('youtube', {});
  });

  it('joins only real meeting links, in a new tab', () => {
    const { deps, registry } = setup();
    registry.execute('join https://meet.google.com/abc-defg-hij');
    expect(deps.openInNewTab).toHaveBeenCalledWith('https://meet.google.com/abc-defg-hij');
    expect(registry.execute('join https://example.org/x').kind).toBe('refused');
    registry.execute('join a meeting');
    expect(deps.openWindow).toHaveBeenCalledWith('meeting');
  });

  it('opens settings, trays and sidebar tabs, and sets the appearance', () => {
    const { deps, registry } = setup();
    registry.execute('open settings');
    expect(deps.openWindow).toHaveBeenCalledWith('settings');
    registry.execute('open the draw tray');
    expect(deps.openTray).toHaveBeenCalledWith('draw');
    registry.execute('open media & web');
    expect(deps.openTray).toHaveBeenLastCalledWith('media-web');
    registry.execute('show copilot');
    expect(deps.showSidebarTab).toHaveBeenCalledWith('copilot');
    registry.execute('hide the sidebar');
    expect(deps.setSidebarOpen).toHaveBeenCalledWith(false);
    registry.execute('dark mode');
    expect(deps.setTheme).toHaveBeenCalledWith('dark');
    expect(registry.execute('purple mode').kind).toBe('refused');
    expect(registry.execute('open the kitchen tray').kind).toBe('refused');
  });

  it('refuses phrases nobody registered', () => {
    const { deps, registry } = setup();
    expect(registry.execute('make it better').kind).toBe('refused');
    expect(
      Object.values(deps).filter((d) => typeof d === 'function' && d.mock.calls.length),
    ).toEqual([]);
  });

  it('marks every shell intent as a shell effect', () => {
    const { registry } = setup();
    expect(registry.intents().every((i) => i.effect === 'shell')).toBe(true);
  });
});
