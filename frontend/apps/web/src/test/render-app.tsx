import {
  createApiClient,
  createQueryClient,
  type ApiClient,
  type Capabilities,
} from '@cat/api-client';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AppProviders } from '../AppProviders';
import { resetBoardUi } from '../board/board-ui-store';
import type { ClientFlags } from '../features/features';
import { createAppRoutes } from '../router';
import { createAppRegistry } from '../shell/contributions';
import type { ShellRegistry } from '../shell/registry';
import { resetWindows } from '../windows/window-store';

/** Test fixture: capabilities with every server feature off. */
export const CAPABILITIES_FIXTURE: Capabilities = {
  canvasSchemaVersion: 1,
  features: { ai: false, curriculum: false, pdfImport: false, revisions: false, sharing: false },
  limits: { maxDocumentBytes: 5242880, maxImageBytes: 20971520, maxPdfBytes: 52428800 },
};

export type CapabilitiesScript = Capabilities | 'network-error' | { status: number } | 'pending';

/** An API client whose capabilities call answers as scripted. Test-only. */
export function capabilitiesClient(...script: CapabilitiesScript[]) {
  let call = 0;
  const fetch = async () => {
    const step = script[Math.min(call++, script.length - 1)];
    if (step === 'pending') return new Promise<Response>(() => undefined);
    if (step === 'network-error' || step === undefined) throw new TypeError('Failed to fetch');
    if ('status' in step) {
      return new Response(JSON.stringify({ status: step.status, code: 'INTERNAL_ERROR' }), {
        status: step.status,
        headers: { 'Content-Type': 'application/problem+json' },
      });
    }
    return new Response(JSON.stringify(step), { headers: { 'Content-Type': 'application/json' } });
  };
  return createApiClient({ fetch: fetch as typeof globalThis.fetch, readCookie: () => 't' });
}

export function withFeatures(features: Partial<Capabilities['features']>): Capabilities {
  return { ...CAPABILITIES_FIXTURE, features: { ...CAPABILITIES_FIXTURE.features, ...features } };
}

export interface RenderAppOptions {
  path?: string;
  capabilities?: CapabilitiesScript | CapabilitiesScript[];
  clientFlags?: ClientFlags;
  registry?: ShellRegistry;
  /** The shell's API client (boards, documents); capabilities keep their own script. */
  apiClient?: ApiClient;
}

/** Renders the real route tree and providers at a path, with scripted capabilities. */
export function renderApp({
  path = '/',
  capabilities = CAPABILITIES_FIXTURE,
  clientFlags = { speech: false, teachingTools: false },
  registry = createAppRegistry(),
  apiClient,
}: RenderAppOptions = {}) {
  // UI stores are module state: every render starts from a clean board screen.
  resetBoardUi();
  resetWindows();
  const queryClient = createQueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(createAppRoutes(registry), { initialEntries: [path] });
  const client = capabilitiesClient(
    ...(Array.isArray(capabilities) ? capabilities : [capabilities]),
  );
  const result = render(
    <AppProviders
      queryClient={queryClient}
      registry={registry}
      features={{ client, clientFlags }}
      {...(apiClient ? { apiClient } : {})}
    >
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { ...result, router, queryClient, registry };
}
