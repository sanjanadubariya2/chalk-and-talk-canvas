import { screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { NavLink } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppRegistry } from './shell/contributions';
import { renderApp, withFeatures } from './test/render-app';

afterEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});

/** A registry with a sharing-gated route and nav item, as a feature package would contribute. */
function registryWithSharing() {
  const registry = createAppRegistry();
  registry.registerRoute({
    id: 'test/shared',
    path: '/shared',
    component: () => <h1>Shared with me</h1>,
    requiresAuth: true,
    featureFlag: 'sharing',
  });
  registry.registerSlot({
    id: 'test/shared-nav',
    slot: 'app.nav',
    order: 10,
    featureFlag: 'sharing',
    component: () => <NavLink to="/shared">Shared</NavLink>,
  });
  return registry;
}

describe('app shell', () => {
  it('redirects / to the boards placeholder, which says it is not available yet', async () => {
    const { router } = renderApp({ path: '/' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Boards' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/boards');
    expect(screen.getByText('Not available yet')).toBeVisible();
    const main = screen.getByRole('main');
    expect(within(main).getByRole('heading', { level: 1 })).toBeVisible();
  });

  it('renders contributed routes inside the layout', async () => {
    renderApp({
      path: '/shared',
      registry: registryWithSharing(),
      capabilities: withFeatures({ sharing: true }),
    });
    const main = await screen.findByRole('main');
    expect(await within(main).findByRole('heading', { name: 'Shared with me' })).toBeVisible();
    expect(screen.getByRole('banner')).toContainElement(
      screen.getByRole('link', { name: /Chalk-and-Talk Canvas/ }),
    );
  });

  it('hides navigation for features whose capability is false, and shows it when true', async () => {
    renderApp({ registry: registryWithSharing(), capabilities: withFeatures({ sharing: false }) });
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    await screen.findByText('Not available yet');
    expect(within(nav).getByRole('link', { name: 'Boards' })).toBeVisible();
    expect(within(nav).queryByRole('link', { name: 'Shared' })).toBeNull();
  });

  it('shows the navigation item once the capability is true', async () => {
    renderApp({ registry: registryWithSharing(), capabilities: withFeatures({ sharing: true }) });
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(await within(nav).findByRole('link', { name: 'Shared' })).toBeVisible();
    expect(within(nav).getByRole('link', { name: 'Boards' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('shows an honest unavailable state on a route whose feature is off', async () => {
    renderApp({
      path: '/shared',
      registry: registryWithSharing(),
      capabilities: withFeatures({ sharing: false }),
    });
    expect(await screen.findByText('Not available')).toBeVisible();
    expect(screen.getByText('This feature is turned off on this server.')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Shared with me' })).toBeNull();
  });

  it('makes a capabilities failure visible, keeps features off and can retry', async () => {
    renderApp({
      registry: registryWithSharing(),
      capabilities: ['network-error', withFeatures({ sharing: true })],
    });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Server features are unavailable.');
    expect(alert).toHaveTextContent('The server could not be reached.');
    expect(screen.queryByRole('link', { name: 'Shared' })).toBeNull();

    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(screen.getByRole('link', { name: 'Shared' })).toBeVisible();
  });

  it('describes a server error status in the notice', async () => {
    renderApp({ capabilities: { status: 500 } });
    expect(await screen.findByRole('alert')).toHaveTextContent('INTERNAL_ERROR (status 500)');
  });

  it('shows a not-found page inside the layout for unknown paths', async () => {
    renderApp({ path: '/nope/here' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    expect(screen.getByText('/nope/here')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Go to boards' })).toHaveAttribute('href', '/boards');
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeVisible();
  });

  it('catches render errors in the error boundary', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const registry = createAppRegistry();
    registry.registerRoute({
      id: 'test/broken',
      path: '/broken',
      requiresAuth: false,
      component: () => {
        throw new Error('Kaboom');
      },
    });
    renderApp({ path: '/broken', registry });
    expect(await screen.findByRole('heading', { name: 'Something went wrong' })).toBeVisible();
    expect(screen.getByText('Kaboom')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeVisible();
  });

  it('offers a skip link and Light, Dark and Auto appearance from the keyboard', async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole('heading', { name: 'Boards' });
    await user.tab();
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main');

    const trigger = screen.getByRole('button', { name: 'Appearance: Auto' });
    trigger.focus();
    await user.keyboard('{Enter}');
    await user.click(await screen.findByRole('menuitemradio', { name: 'Dark' }));
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(screen.getByRole('button', { name: 'Appearance: Dark' })).toBeVisible();
  });
});
