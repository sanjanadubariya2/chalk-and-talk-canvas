import { apiClient as defaultApiClient, type ApiClient } from '@cat/api-client';
import { I18nProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@cat/ui';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ApiClientContext } from './api/api-client-context';
import { FeaturesProvider, type FeaturesProviderProps } from './features/FeaturesProvider';
import { APP_CATALOGUES, detectAppLocale, reportMissingMessage } from './i18n/catalogues';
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
  /** BCP 47 locale. Defaults to the browser's languages matched to the shipped catalogues. */
  locale?: string;
  children: ReactNode;
}

/**
 * Global providers. Only apps/web mounts these (module-boundaries §2): language, appearance,
 * server state (TanStack Query), the API client, feature flags, the shell registry, tooltips and
 * toasts.
 */
export function AppProviders({
  queryClient,
  registry,
  apiClient = defaultApiClient,
  features,
  locale = detectAppLocale(),
  children,
}: AppProvidersProps) {
  return (
    <ApiClientContext value={apiClient}>
      <I18nProvider locale={locale} catalogues={APP_CATALOGUES} onMissing={reportMissingMessage}>
        <AccessAttributes />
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
      </I18nProvider>
    </ApiClientContext>
  );
}
