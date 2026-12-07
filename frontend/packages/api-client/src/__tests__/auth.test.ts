import { describe, expect, it, vi } from 'vitest';
import {
  AUTH_LIMITS,
  createApiClient,
  currentUserQueryKey,
  fetchCurrentUser,
  login,
  logout,
  register,
} from '../index';
import { json, noContent, problem, scriptedFetch } from './helpers';

const user = {
  id: '0193a1b2-0000-7000-8000-000000000001',
  email: 'teacher@example.test',
  displayName: 'Ms Rivera',
  role: 'TEACHER',
  createdAt: '2026-12-06T09:00:00Z',
};

function client(...responders: Parameters<typeof scriptedFetch>) {
  const scripted = scriptedFetch(...responders);
  const c = createApiClient({ fetch: scripted.fetch, readCookie: () => 'tok' });
  const onUnauthorized = vi.fn();
  c.onUnauthorized(onUnauthorized);
  return { c, calls: scripted.calls, onUnauthorized };
}

describe('auth API (API contract §3)', () => {
  it('fetchCurrentUser returns the user, or null on 401 without calling the 401 handlers', async () => {
    const signedIn = client(() => json(user));
    await expect(fetchCurrentUser(signedIn.c)).resolves.toEqual(user);
    expect(signedIn.calls[0]?.url).toBe('/api/v1/auth/me');

    const signedOut = client(() => problem(401, { code: 'UNAUTHENTICATED' }));
    await expect(fetchCurrentUser(signedOut.c)).resolves.toBeNull();
    expect(signedOut.onUnauthorized).not.toHaveBeenCalled();
    expect(currentUserQueryKey).toEqual(['identity', 'me']);
  });

  it('fetchCurrentUser rethrows other failures', async () => {
    const { c } = client(() => problem(500, { code: 'INTERNAL_ERROR' }));
    await expect(fetchCurrentUser(c)).rejects.toMatchObject({ code: 'INTERNAL_ERROR' });
  });

  it('login posts the credentials with CSRF and returns the user', async () => {
    const { c, calls } = client(() => json(user));
    await expect(
      login(c, { email: user.email, password: 'correct horse battery' }),
    ).resolves.toEqual(user);
    expect(calls[0]).toMatchObject({ method: 'POST', url: '/api/v1/auth/login' });
    expect(calls[0]?.headers.get('X-XSRF-TOKEN')).toBe('tok');
    expect(JSON.parse(calls[0]?.body ?? '{}')).toEqual({
      email: user.email,
      password: 'correct horse battery',
    });
  });

  it('a failed login rejects with 401 and does not trigger the expired-session handlers', async () => {
    const { c, onUnauthorized } = client(() => problem(401, { code: 'UNAUTHENTICATED' }));
    await expect(login(c, { email: 'a@b.test', password: 'x' })).rejects.toMatchObject({
      status: 401,
    });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('register returns the user and surfaces 409 CONFLICT', async () => {
    const ok = client(() => json(user, 201));
    const request = { email: user.email, password: 'twelve chars!', displayName: 'Ms Rivera' };
    await expect(register(ok.c, request)).resolves.toEqual(user);
    expect(ok.calls[0]).toMatchObject({ method: 'POST', url: '/api/v1/auth/register' });

    const taken = client(() => problem(409, { code: 'CONFLICT', reason: 'EMAIL_TAKEN' }));
    await expect(register(taken.c, request)).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('rejects a user document that does not match the contract', async () => {
    const { c } = client(() => json({ ...user, role: 'STUDENT' }));
    await expect(login(c, { email: 'a@b.test', password: 'x' })).rejects.toMatchObject({
      code: 'UNEXPECTED_RESPONSE',
      method: 'POST',
      path: '/auth/login',
    });
  });

  it('logout posts and treats an already-ended session as signed out', async () => {
    const ok = client(noContent);
    await expect(logout(ok.c)).resolves.toBeUndefined();
    expect(ok.calls[0]).toMatchObject({ method: 'POST', url: '/api/v1/auth/logout' });

    const ended = client(() => problem(401, { code: 'UNAUTHENTICATED' }));
    await expect(logout(ended.c)).resolves.toBeUndefined();
    expect(ended.onUnauthorized).not.toHaveBeenCalled();

    const broken = client(() => problem(500, { code: 'INTERNAL_ERROR' }));
    await expect(logout(broken.c)).rejects.toMatchObject({ code: 'INTERNAL_ERROR' });
  });

  it('exposes the contract input limits', () => {
    expect(AUTH_LIMITS).toEqual({
      emailMax: 320,
      passwordMin: 12,
      passwordMax: 128,
      displayNameMax: 100,
    });
  });
});
