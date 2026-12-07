import type { ApiClient } from './client';
import { ApiError, isApiError } from './problem';
import { queryKey } from './query';
import type { Schemas } from './schema';

/** `User` (API contract §3), from the generated `UserResponse`. */
export type User = Required<Schemas['UserResponse']>;
export type LoginRequest = Schemas['LoginRequest'];
export type RegisterRequest = Schemas['RegisterRequest'];

/** Input limits from the API contract §3. The server validates too; these give early feedback. */
export const AUTH_LIMITS = {
  emailMax: 320,
  passwordMin: 12,
  passwordMax: 128,
  displayNameMax: 100,
} as const;

export const currentUserQueryKey = queryKey('identity', 'me');

/**
 * `GET /auth/me`. Resolves `null` when there is no session (401). A 401 here is an answer, not an
 * expired session, so the global 401 handlers are not called.
 */
export async function fetchCurrentUser(
  client: ApiClient,
  signal?: AbortSignal,
): Promise<User | null> {
  let body: unknown;
  try {
    body = await client.fetch('/auth/me', {
      skipUnauthorizedHandler: true,
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    if (isApiError(error) && error.status === 401) return null;
    throw error;
  }
  return requireUser(body, 'GET', '/auth/me');
}

/** `POST /auth/login`. A wrong email or password rejects with a 401 `ApiError`. */
export async function login(client: ApiClient, request: LoginRequest): Promise<User> {
  const body = await client.fetch('/auth/login', {
    method: 'POST',
    json: request,
    skipUnauthorizedHandler: true,
  });
  return requireUser(body, 'POST', '/auth/login');
}

/** `POST /auth/register`. Starts a session. A taken email rejects with `409 CONFLICT`. */
export async function register(client: ApiClient, request: RegisterRequest): Promise<User> {
  const body = await client.fetch('/auth/register', {
    method: 'POST',
    json: request,
    skipUnauthorizedHandler: true,
  });
  return requireUser(body, 'POST', '/auth/register');
}

/** `POST /auth/logout`. A session that has already ended counts as signed out. */
export async function logout(client: ApiClient): Promise<void> {
  try {
    await client.fetch('/auth/logout', { method: 'POST', skipUnauthorizedHandler: true });
  } catch (error) {
    if (isApiError(error) && error.status === 401) return;
    throw error;
  }
}

export function parseUser(body: unknown): User | undefined {
  if (body === null || typeof body !== 'object') return undefined;
  const u = body as Record<string, unknown>;
  const strings = ['id', 'email', 'displayName', 'createdAt'] as const;
  if (!strings.every((key) => typeof u[key] === 'string')) return undefined;
  if (u['role'] !== 'TEACHER' && u['role'] !== 'ADMIN') return undefined;
  return {
    id: u['id'] as string,
    email: u['email'] as string,
    displayName: u['displayName'] as string,
    createdAt: u['createdAt'] as string,
    role: u['role'],
  };
}

function requireUser(body: unknown, method: string, path: string): User {
  const user = parseUser(body);
  if (!user) {
    throw new ApiError({ status: 200, code: 'UNEXPECTED_RESPONSE', method, path });
  }
  return user;
}
