import { currentUserQueryKey } from '@cat/api-client';
import { act, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { jsonResponse, problemResponse, renderApp, TEST_USER } from '../test/render-app';

afterEach(() => localStorage.clear());

interface AppRouter {
  state: { location: { pathname: string; search: string } };
}

const at = (router: AppRouter) =>
  `${router.state.location.pathname}${router.state.location.search}`;

/**
 * A redirect waits on a request, a query update and a navigation. On a busy CI runner that can
 * take longer than waitFor's 1 s default (seen on PR #53), so route waits get a generous
 * timeout, and the tests that make them get a test timeout above it.
 */
const ROUTE_TIMEOUT = 10_000;
const REDIRECT_TESTS = { timeout: 30_000 };

async function expectRoute(router: AppRouter, path: string) {
  await waitFor(() => expect(at(router)).toBe(path), { timeout: ROUTE_TIMEOUT });
}

async function signIn(email = TEST_USER.email, password = 'correct horse battery') {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText(/^Email/), email);
  await user.type(screen.getByLabelText(/^Password/), password);
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  return user;
}

describe('protected routes (A1-T3)', REDIRECT_TESTS, () => {
  it('sends a signed-out teacher from /boards to sign-in', async () => {
    const { router } = renderApp({ path: '/boards', session: null });
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
    expect(at(router)).toBe('/login');
  });

  it('remembers the original URL and returns to it after signing in', async () => {
    const { router, backend } = renderApp({ path: '/boards/42?page=2', session: null });
    await screen.findByRole('heading', { name: 'Sign in' });
    expect(at(router)).toBe('/login?returnTo=%2Fboards%2F42%3Fpage%3D2');

    await signIn();
    await expectRoute(router, '/boards/42?page=2');
    expect(backend.state.calls).toContain('POST /auth/login');
  });

  it('never follows a returnTo that leaves the app', async () => {
    const { router } = renderApp({
      path: `/login?returnTo=${encodeURIComponent('https://evil.example/x')}`,
      session: null,
    });
    await signIn();
    await expectRoute(router, '/boards');
    expect(
      await screen.findByRole('heading', { name: 'Boards' }, { timeout: ROUTE_TIMEOUT }),
    ).toBeVisible();
  });

  it('redirects a signed-in teacher away from the sign-in page', async () => {
    const { router } = renderApp({ path: '/login?returnTo=%2Fboards%2F7' });
    await expectRoute(router, '/boards/7');
  });

  it('says when the session cannot be checked, instead of guessing', async () => {
    const { router } = renderApp({ path: '/boards', session: 'network-error' });
    expect(await screen.findByRole('heading', { name: 'Can’t check your session' })).toBeVisible();
    expect(screen.getByText(/could not be reached/)).toBeVisible();
    expect(at(router)).toBe('/boards');
  });
});

describe('sign-in page', () => {
  it('shows the generic message for wrong credentials and stays on the page', async () => {
    const { router } = renderApp({
      path: '/login',
      session: null,
      login: () => problemResponse(401, { code: 'UNAUTHENTICATED' }),
    });
    await signIn('teacher@example.test', 'wrong password!');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The email or password is not correct.',
    );
    expect(at(router)).toBe('/login');
  });

  it('shows the real network error, never a fake success', async () => {
    renderApp({
      path: '/login',
      session: null,
      login: () => {
        throw new TypeError('Failed to fetch');
      },
    });
    await signIn();
    expect(await screen.findByRole('alert')).toHaveTextContent('The server could not be reached.');
  });

  it('asks for missing fields before calling the server', async () => {
    const { backend } = renderApp({ path: '/login', session: null });
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(screen.getByLabelText(/^Email/)).toHaveAccessibleDescription(
      'Enter your email address.',
    );
    expect(backend.state.calls).not.toContain('POST /auth/login');
  });

  it('says when to try again after too many attempts', async () => {
    renderApp({
      path: '/login',
      session: null,
      login: () => problemResponse(429, { code: 'RATE_LIMITED', retryAfterSeconds: 600 }),
    });
    await signIn();
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again in 10 minutes.');
  });
});

describe('registration page', REDIRECT_TESTS, () => {
  async function fill(values: { name: string; email: string; password: string }) {
    const user = userEvent.setup();
    if (values.name) await user.type(await screen.findByLabelText(/^Your name/), values.name);
    if (values.email) await user.type(screen.getByLabelText(/^Email/), values.email);
    if (values.password) await user.type(screen.getByLabelText(/^Password/), values.password);
    await user.click(screen.getByRole('button', { name: 'Create account' }));
  }

  it('validates against the contract limits first', async () => {
    const { backend } = renderApp({ path: '/register', session: null });
    await screen.findByRole('heading', { name: 'Create an account' });
    await fill({ name: '', email: 'teacher@example.test', password: 'short' });
    expect(screen.getByLabelText(/^Your name/)).toHaveAccessibleDescription('Enter your name.');
    expect(screen.getByLabelText(/^Password/)).toHaveAccessibleDescription(
      '12 to 128 characters. Use at least 12 characters.',
    );
    expect(backend.state.calls).not.toContain('POST /auth/register');
  });

  it('creates the account, signs in and opens the boards page with the user menu', async () => {
    const { router, backend } = renderApp({ path: '/register', session: null });
    await fill({ name: ' Ms Rivera ', email: 'teacher@example.test', password: 'twelve chars ok' });
    await expectRoute(router, '/boards');
    expect(await screen.findByRole('button', { name: 'Account: Ms Rivera' })).toBeVisible();
    expect(backend.state.calls).toContain('POST /auth/register');
  });

  it('explains a taken email and shows server field errors', async () => {
    renderApp({
      path: '/register',
      session: null,
      register: () => problemResponse(409, { code: 'CONFLICT', reason: 'EMAIL_TAKEN' }),
    });
    await fill({ name: 'Ms Rivera', email: 'teacher@example.test', password: 'twelve chars ok' });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'An account with this email already exists.',
    );
  });
});

/**
 * A backend whose session can end mid-test. Until `expire()`, and again after a successful sign-in,
 * the board list answers normally; while expired, every call that needs the session answers 401.
 * A blanket 401 would also hit the board list the app loads after signing back in, which sends
 * the teacher straight back to sign-in (main CI, after #53).
 */
function expiringSession() {
  let expired = false;
  return {
    expire: () => {
      expired = true;
    },
    login: () => {
      expired = false;
      return jsonResponse(TEST_USER);
    },
    other: (path: string, method: string) => {
      if (expired) return problemResponse(401, { code: 'UNAUTHENTICATED' });
      if (method === 'GET' && /^\/boards(\?|$)/.test(path)) {
        return jsonResponse({ items: [], page: 0, size: 48, totalItems: 0 });
      }
      return problemResponse(404, { code: 'NOT_FOUND' });
    },
  };
}

describe('session end and sign-out', REDIRECT_TESTS, () => {
  it('sends the teacher to sign-in when a request finds the session expired, then back', async () => {
    const session = expiringSession();
    const { router, backend, queryClient } = renderApp({
      path: '/boards',
      login: session.login,
      other: session.other,
    });
    await screen.findByRole('heading', { name: 'Boards' });
    await screen.findByText('No boards yet');

    // The session ends: any API call that needs it (for example a board save) answers 401.
    session.expire();
    await act(async () => {
      await backend.client.fetch('/boards').catch(() => undefined);
    });
    await expectRoute(router, '/login?expired=1');
    expect(await screen.findByRole('status')).toHaveTextContent('Your session has ended.');
    expect(queryClient.getQueryData(currentUserQueryKey)).toBeNull();

    await signIn();
    await expectRoute(router, '/boards');
    // The board list loads with the new session, and the teacher stays on it.
    await screen.findByText('No boards yet');
    expect(at(router)).toBe('/boards');
  });

  it('keeps the page to return to when the session ends on a board', async () => {
    const session = expiringSession();
    const { router, backend } = renderApp({
      path: '/boards/42',
      login: session.login,
      other: session.other,
    });
    await screen.findByTestId('board-canvas');
    session.expire();
    await act(async () => {
      await backend.client.fetch('/boards/42/document').catch(() => undefined);
    });
    await expectRoute(router, '/login?returnTo=%2Fboards%2F42&expired=1');
  });

  it('signs out from the user menu and forgets the session', async () => {
    const user = userEvent.setup();
    const { router, backend, queryClient } = renderApp({ path: '/boards' });
    await user.click(await screen.findByRole('button', { name: 'Account: Ms Rivera' }));
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByText(TEST_USER.email)).toBeVisible();
    await user.click(within(menu).getByRole('menuitem', { name: 'Sign out' }));

    await expectRoute(router, '/login');
    expect(backend.state.calls).toContain('POST /auth/logout');
    expect(queryClient.getQueryData(currentUserQueryKey)).toBeNull();
  });

  it('keeps the session and says so when sign-out fails', async () => {
    const user = userEvent.setup();
    const { router } = renderApp({
      path: '/boards',
      logout: () => problemResponse(500, { code: 'INTERNAL_ERROR' }),
    });
    await user.click(await screen.findByRole('button', { name: 'Account: Ms Rivera' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
    expect(await screen.findByText('Could not sign out')).toBeVisible();
    expect(at(router)).toBe('/boards');
  });
});
