/** TEST ONLY. The real providers, with the fake server as the API. */
import { createApiClient } from '@cat/api-client';
import { ToastProvider, TooltipProvider } from '@cat/ui';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router';
import { CurriculumApiContext } from '../../index';
import type { FakeCurriculumServer } from './fakeServer';

export function CurriculumProviders({
  server,
  queryClient,
  children,
}: {
  server: FakeCurriculumServer;
  queryClient: QueryClient;
  children: ReactNode;
}) {
  const client = createApiClient({ fetch: server.fetch, readCookie: () => 'test-csrf-token' });
  return (
    <QueryClientProvider client={queryClient}>
      <CurriculumApiContext.Provider value={client}>
        <TooltipProvider>
          <ToastProvider>{children}</ToastProvider>
        </TooltipProvider>
      </CurriculumApiContext.Provider>
    </QueryClientProvider>
  );
}

/** Shows the current path, so tests can check navigation. */
export function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname}</output>;
}
