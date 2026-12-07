import { createApiClient, createQueryClient, type Capabilities, type User } from '@cat/api-client';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AppProviders } from '../AppProviders';
import { installUnauthorizedRedirect } from '../auth/unauthorized-redirect';
import { resetBoardUi } from '../board/board-ui-store';
import type { ClientFlags } from '../features/features';
import { createAppRoutes } from '../router';
import { createAppRegistry } from '../shell/contributions';
import type { ShellRegistry } from '../shell/registry';
import { resetWindows } from '../windows/window-store';

/** Test fixture: capabilities with every server feature off. */
export const CAPABILITIES_FIXTURE: Capabilities = {
  canvasSchemaVersion: 1,
  features: {
    ai: false,
    curriculum: false,
    curriculumSearch: false,
    pdfImport: false,
    revisions: false,
    sharing: false,
  },
  limits: { maxDocumentBytes: 5242880, maxImageBytes: 20971520, maxPdfBytes: 52428800 },
};

export type CapabilitiesScript = Capabilities | 'network-error' | { status: number } | 'pending';

/** Test fixture: the signed-in teacher. */
export const TEST_USER: User = {
  id: '0193a1b2-0000-7000-8000-000000000001',
  email: 'teacher@example.test',
  displayName: 'Ms Rivera',
  role: 'TEACHER',
  createdAt: '2026-12-06T09:00:00Z',
};

export type SessionScript = User | null | 'network-error' | 'pending';

export interface BackendOptions {
  capabilities?: CapabilitiesScript | CapabilitiesScript[];
  /** What `GET /auth/me` answers. Defaults to a signed-in teacher. */
  session?: SessionScript;
  /** Answers for `POST /auth/login` and `/auth/register`; by default they succeed. */
  login?: (body: Record<string, unknown>) => Response;
  register?: (body: Record<string, unknown>) => Response;
  logout?: () => Response;
  /**
   * What `GET /boards` lists (A1-T4); `[]` by default, so the board list shows its empty state.
   * Search and paging are not scripted: every page answers with these.
   */
  boards?: readonly Record<string, unknown>[];
  /** Any other path. Defaults to 404. */
  other?: (path: string, method: string) => Response;
}

export const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export const problemResponse = (status: number, members: Record<string, unknown>): Response =>
  new Response(JSON.stringify({ status, ...members }), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });

/**
 * A scripted backend behind a real `ApiClient`: answers capabilities, the session and the auth
 * endpoints. Test-only; nothing here reaches production code.
 */
export function scriptedBackend(options: BackendOptions = {}) {
  const capabilities = Array.isArray(options.capabilities)
    ? options.capabilities
    : [options.capabilities ?? CAPABILITIES_FIXTURE];
  const state: { session: SessionScript; calls: string[] } = {
    session: options.session === undefined ? TEST_USER : options.session,
    calls: [],
  };
  let capabilityCalls = 0;
  const pending = () => new Promise<Response>(() => undefined);

  const fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const path = String(input).replace(/^\/api\/v1/, '');
    const method = init?.method ?? 'GET';
    state.calls.push(`${method} ${path}`);
    const body =
      typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};

    if (path === '/system/capabilities') {
      const step = capabilities[Math.min(capabilityCalls++, capabilities.length - 1)];
      if (step === 'pending') return pending();
      if (step === 'network-error' || step === undefined) throw new TypeError('Failed to fetch');
      if ('status' in step) return problemResponse(step.status, { code: 'INTERNAL_ERROR' });
      return jsonResponse(step);
    }
    if (path === '/auth/csrf') return new Response(null, { status: 204 });
    if (path === '/auth/me') {
      const session = state.session;
      if (session === 'pending') return pending();
      if (session === 'network-error') throw new TypeError('Failed to fetch');
      return session ? jsonResponse(session) : problemResponse(401, { code: 'UNAUTHENTICATED' });
    }
    if (path === '/auth/login' && method === 'POST') {
      const response = options.login?.(body) ?? jsonResponse(TEST_USER);
      if (response.ok) state.session = TEST_USER;
      return response;
    }
    if (path === '/auth/register' && method === 'POST') {
      const response = options.register?.(body) ?? jsonResponse(TEST_USER, 201);
      if (response.ok) state.session = TEST_USER;
      return response;
    }
    if (path === '/auth/logout' && method === 'POST') {
      const response = options.logout?.() ?? new Response(null, { status: 204 });
      if (response.ok) state.session = null;
      return response;
    }
    if (method === 'GET' && /^\/boards(\?|$)/.test(path) && !options.other) {
      const items = options.boards ?? [];
      return jsonResponse({ items, page: 0, size: 48, totalItems: items.length });
    }
    return options.other?.(path, method) ?? problemResponse(404, { code: 'NOT_FOUND' });
  };
  const client = createApiClient({
    fetch: fetch as typeof globalThis.fetch,
    readCookie: () => 't',
  });
  return { client, state };
}

/** An API client whose capabilities call answers as scripted. Test-only. */
export function capabilitiesClient(...script: CapabilitiesScript[]) {
  return scriptedBackend({ capabilities: script }).client;
}

export function withFeatures(features: Partial<Capabilities['features']>): Capabilities {
  return { ...CAPABILITIES_FIXTURE, features: { ...CAPABILITIES_FIXTURE.features, ...features } };
}

export interface RenderAppOptions extends BackendOptions {
  path?: string;
  clientFlags?: ClientFlags;
  registry?: ShellRegistry;
}

/** Renders the real route tree and providers at a path, with scripted capabilities. */
export function renderApp({
  path = '/',
  clientFlags = { speech: false, teachingTools: false },
  registry = createAppRegistry(),
  ...backendOptions
}: RenderAppOptions = {}) {
  // UI stores are module state: every render starts from a clean board screen.
  resetBoardUi();
  resetWindows();
  const queryClient = createQueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(createAppRoutes(registry), { initialEntries: [path] });
  const backend = scriptedBackend(backendOptions);
  const uninstall = installUnauthorizedRedirect(backend.client, queryClient, router);
  const result = render(
    <AppProviders
      queryClient={queryClient}
      registry={registry}
      apiClient={backend.client}
      features={{ clientFlags }}
    >
      <RouterProvider router={router} />
    </AppProviders>,
  );
  result.unmount = ((unmount) => () => {
    uninstall();
    unmount();
  })(result.unmount);
  return { ...result, router, queryClient, registry, backend };
}
