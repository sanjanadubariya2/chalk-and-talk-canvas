import { apiClient as defaultApiClient, type ApiClient } from '@cat/api-client';
import { CurriculumApiContext } from '@cat/curriculum';
import { ThemeProvider, ToastProvider, TooltipProvider } from '@cat/ui';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ApiClientContext } from './api/api-client-context';
import { FeaturesProvider, type FeaturesProviderProps } from './features/FeaturesProvider';
import { AccessAttributes } from './settings/AccessAttributes';
import type { ShellRegistry } from './shell/registry';
import { ShellRegistryContext } from './shell/shell-context';

export interface AppProvidersProps {
  queryClient: QueryClient;
  registry: ShellRegistry;
  /** Defaults to the app's API client; tests pass a scripted one. */
  apiClient?: ApiClient;
  /** Test seam for the capabilities client and client flags. */
  features?: Omit<FeaturesProviderProps, 'children'>;
  children: ReactNode;
}

/**
 * Global providers. Only apps/web mounts these (module-boundaries §2): appearance, server state
 * (TanStack Query), the API client, feature flags, the shell registry, tooltips and toasts.
 */
export function AppProviders({
  queryClient,
  registry,
  apiClient = defaultApiClient,
  features,
  children,
}: AppProvidersProps) {
  return (
    <ApiClientContext value={apiClient}>
      {/* Feature packages that talk to the server use the shell's client too. */}
      <AccessAttributes />
      <CurriculumApiContext value={apiClient}>
        <ThemeProvider>
          <QueryClientProvider client={queryClient}>
            <FeaturesProvider {...features}>
              <ShellRegistryContext value={registry}>
                <TooltipProvider>
                  <ToastProvider>{children}</ToastProvider>
                </TooltipProvider>
              </ShellRegistryContext>
            </FeaturesProvider>
          </QueryClientProvider>
        </ThemeProvider>
      </CurriculumApiContext>
    </ApiClientContext>
  );
}
