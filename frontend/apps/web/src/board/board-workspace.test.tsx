import { screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppRegistry } from '../shell/contributions';
import { renderApp, withFeatures } from '../test/render-app';
import { defined } from '../test/defined';

afterEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-density');
});

const BOARD = '/boards/demo-layout';

describe('board workspace', () => {
  it('renders full screen, without the app top bar, and says there is no such board', async () => {
    const { backend } = renderApp({ path: BOARD });
    expect(await screen.findByRole('heading', { level: 1, name: 'Board not found' })).toBeVisible();
    // Nothing is open, so nothing claims to be saved.
    expect(screen.getByRole('status', { name: '' })).toHaveTextContent('Not open');
    const main = screen.getByRole('main', { name: 'Board' });
    expect(
      within(main).getByRole('heading', { name: 'There’s no board at this address' }),
    ).toBeVisible();
    // Board ids are UUIDs: an address that cannot be one is never requested.
    expect(backend.state.calls.filter((c) => c.includes('/boards'))).toEqual([]);
    // Full screen: none of the app layout's navigation.
    expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to boards' })).toHaveAttribute('href', '/boards');
  });

  it('gives the canvas area a stable test id inside the board', async () => {
    renderApp({ path: BOARD });
    const host = await screen.findByTestId('board-canvas');
    expect(screen.getByRole('main', { name: 'Board' })).toContainElement(host);
    // No canvas for an address that is not a board.
    expect(screen.queryByRole('application', { name: 'Lesson board' })).toBeNull();
  });

  it('keeps /boards in the app layout', async () => {
    renderApp({ path: '/boards' });
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeVisible();
    expect(screen.queryByRole('toolbar', { name: 'Board dock' })).toBeNull();
  });

  it('shows the sidebar tabs in prototype order, with the Copilot tab fourth', async () => {
    renderApp({ path: BOARD });
    const sidebar = await screen.findByRole('complementary', { name: 'Sidebar' });
    const tabs = within(sidebar).getAllByRole('tab');
    expect(tabs.map((t) => t.getAttribute('aria-label'))).toEqual([
      'Properties',
      'Toolbox',
      'Library',
      'Copilot',
    ]);
    expect(within(sidebar).getByRole('tabpanel')).toHaveTextContent(
      'Changing the colour, size and style of selected items isn’t available yet.',
    );
    await userEvent.click(defined(tabs[2]));
    expect(within(sidebar).getByRole('tabpanel')).toHaveTextContent(/courses, units and lessons/);
  });

  it('shows an honest Copilot state while the ai capability is off', async () => {
    renderApp({ path: BOARD, capabilities: withFeatures({ ai: false }) });
    const sidebar = await screen.findByRole('complementary', { name: 'Sidebar' });
    await userEvent.click(within(sidebar).getByRole('tab', { name: 'Copilot' }));
    expect(
      await within(sidebar).findByText('The Copilot isn’t available on this server'),
    ).toBeVisible();
  });

  it('renders the contribution that fills the Copilot tab when ai is on', async () => {
    const registry = createAppRegistry();
    registry.registerSlot({
      id: 'test/copilot',
      slot: 'board.sidebar.right',
      tab: { id: 'copilot', label: 'Copilot', icon: 'Sparkles' },
      component: () => <p>Copilot panel</p>,
      order: 0,
      featureFlag: 'ai',
    });
    renderApp({ path: BOARD, registry, capabilities: withFeatures({ ai: true }) });
    const sidebar = await screen.findByRole('complementary', { name: 'Sidebar' });
    const copilot = defined(within(sidebar).getAllByRole('tab')[3]);
    expect(copilot).toHaveAccessibleName('Copilot');
    await userEvent.click(copilot);
    expect(await within(sidebar).findByText('Copilot panel')).toBeVisible();
  });

  it('collapses and reopens the sidebar from the action bar', async () => {
    renderApp({ path: BOARD });
    await screen.findByRole('complementary', { name: 'Sidebar' });
    const toggle = screen.getByRole('button', { name: 'Sidebar' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Close sidebar' }));
    expect(screen.queryByRole('complementary', { name: 'Sidebar' })).toBeNull();
    expect(toggle).toHaveFocus();
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(toggle);
    expect(screen.getByRole('complementary', { name: 'Sidebar' })).toBeVisible();
  });

  it('hides the microphone while the speech flag is off (ADR-024)', async () => {
    renderApp({ path: BOARD });
    await screen.findByRole('group', { name: 'Board actions' });
    expect(screen.queryByRole('button', { name: 'Voice commands' })).toBeNull();
  });

  it('shows the microphone, still unavailable, when the speech flag is on', async () => {
    renderApp({ path: BOARD, clientFlags: { speech: true, teachingTools: false } });
    const mic = await screen.findByRole('button', { name: 'Voice commands' });
    expect(mic).toHaveAttribute('aria-disabled', 'true');
  });

  it('says honestly that sharing is not available while the sharing capability is off', async () => {
    renderApp({ path: BOARD, capabilities: withFeatures({ sharing: false }) });
    await userEvent.click(await screen.findByRole('button', { name: 'Share' }));
    const popover = await screen.findByRole('dialog', { name: 'Share' });
    expect(popover).toHaveTextContent('Sharing isn’t available on this server yet.');
    expect(popover).toHaveTextContent('No link is created');
    expect(within(popover).queryByRole('textbox')).toBeNull();
  });

  it('explains disabled actions in their description and when they are pressed', async () => {
    renderApp({ path: BOARD });
    const undo = await screen.findByRole('button', { name: 'Undo' });
    expect(undo).toHaveAttribute('aria-disabled', 'true');
    expect(undo).toHaveAccessibleDescription('Not available yet. Works once the board is open.');
    await userEvent.click(undo);
    expect(await screen.findByText('Undo isn’t available yet')).toBeInTheDocument();
    for (const name of ['Redo', 'Split screen', 'Teach', 'Zoom in', 'Next page', 'Page list']) {
      expect(screen.getByRole('button', { name }), name).toHaveAttribute('aria-disabled', 'true');
    }
    // No zoom percentage or page count that would imply a working canvas.
    expect(screen.getByRole('button', { name: 'Zoom level' })).toHaveTextContent(/^–\s*%$/);
    expect(screen.getByRole('button', { name: 'Page list' })).toHaveTextContent(/^– \/ –$/);
  });

  it('searches the whole catalogue in the Toolbox tab, with status and reason', async () => {
    renderApp({ path: BOARD });
    const sidebar = await screen.findByRole('complementary', { name: 'Sidebar' });
    await userEvent.click(within(sidebar).getByRole('tab', { name: 'Toolbox' }));
    expect(within(sidebar).getByText(/151 features: 22 available/)).toBeVisible();
    await userEvent.type(
      within(sidebar).getByRole('searchbox', { name: 'Search the Toolbox' }),
      'protractor',
    );
    const list = within(sidebar).getByRole('list', { name: 'Features' });
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(1));
    const item = within(list).getByRole('listitem');
    expect(item).toHaveTextContent('Protractor');
    expect(item).toHaveTextContent('Not available yet');
    expect(item).toHaveTextContent('Not available until the board canvas supports the instruments');
  });

  it('runs an available Toolbox entry: appearance opens Settings', async () => {
    renderApp({ path: BOARD });
    const sidebar = await screen.findByRole('complementary', { name: 'Sidebar' });
    await userEvent.click(within(sidebar).getByRole('tab', { name: 'Toolbox' }));
    await userEvent.type(within(sidebar).getByRole('searchbox'), 'light dark');
    await userEvent.click(
      within(sidebar).getByRole('button', { name: 'Open Light, Dark and Auto' }),
    );
    expect(await screen.findByRole('dialog', { name: 'Settings' })).toBeVisible();
  });

  it('labels external services as opening in a new tab, and opens their window (A1-T10)', async () => {
    renderApp({ path: BOARD });
    const sidebar = await screen.findByRole('complementary', { name: 'Sidebar' });
    await userEvent.click(within(sidebar).getByRole('tab', { name: 'Toolbox' }));
    await userEvent.type(within(sidebar).getByRole('searchbox'), 'google search');
    const item = await within(sidebar).findByRole('listitem');
    expect(item).toHaveTextContent('Opens in a new tab');
    expect(item).toHaveTextContent('Available');
    await userEvent.click(within(item).getByRole('button', { name: /^Open/ }));
    expect(await screen.findByRole('dialog', { name: 'Google search' })).toBeVisible();
  });
});

describe('board workspace on a phone (below 768 px)', () => {
  function emulate(matching: (query: string) => boolean) {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: matching(query),
          media: query,
          onchange: null,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          addListener: () => undefined,
          removeListener: () => undefined,
          dispatchEvent: () => false,
        }) as unknown as MediaQueryList,
    );
  }

  it('puts the dock at the bottom, keeps the sidebar closed and drops secondary actions', async () => {
    emulate((q) => q.includes('max-width'));
    renderApp({ path: BOARD });
    const dock = await screen.findByRole('toolbar', { name: 'Board dock' });
    expect(dock).toHaveAttribute('aria-orientation', 'horizontal');
    expect(document.querySelector('[data-dock-side]')).toHaveAttribute('data-dock-side', 'bottom');
    // Icons only: the names stay, the visible labels go.
    expect(within(dock).getByRole('button', { name: 'Draw' })).toHaveTextContent('');
    expect(screen.queryByRole('complementary', { name: 'Sidebar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Find tools and actions' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Split screen' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Zoom' })).toBeNull();
    expect(screen.getByRole('group', { name: 'Pages' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Share' })).toHaveTextContent('');
  });

  it('opens the sidebar as a bottom sheet that Escape closes', async () => {
    emulate((q) => q.includes('max-width'));
    renderApp({ path: BOARD });
    const toggle = await screen.findByRole('button', { name: 'Sidebar' });
    await userEvent.click(toggle);
    const sheet = screen.getByRole('complementary', { name: 'Sidebar' });
    expect(sheet.className).toContain('bottom-0');
    defined(within(sheet).getAllByRole('tab')[0]).focus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('complementary', { name: 'Sidebar' })).toBeNull();
    expect(toggle).toHaveFocus();
  });

  it('puts the dock at the bottom on a tablet in portrait, with labels', async () => {
    emulate((q) => q.includes('1023.98') || q.includes('1279.98'));
    renderApp({ path: BOARD });
    const dock = await screen.findByRole('toolbar', { name: 'Board dock' });
    expect(dock).toHaveAttribute('aria-orientation', 'horizontal');
    expect(within(dock).getByRole('button', { name: 'Draw' })).toHaveTextContent('Draw');
    // Below 1280 px the sidebar starts closed and overlays the canvas when opened.
    expect(screen.queryByRole('complementary', { name: 'Sidebar' })).toBeNull();
  });
});
