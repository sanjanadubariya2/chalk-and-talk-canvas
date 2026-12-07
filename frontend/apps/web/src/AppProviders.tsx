import { apiClient as defaultApiClient, type ApiClient } from '@cat/api-client';
import { CurriculumApiContext } from '@cat/curriculum';
import { I18nProvider, ThemeProvider, ToastProvider, TooltipProvider } from '@cat/ui';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { ApiClientContext } from './api/api-client-context';
import { CommandRegistryContext } from './commands/command-context';
import { createCommandRegistry, type CommandRegistry } from './commands/registry';
import { ShellIntents } from './commands/ShellIntents';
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
  /** Defaults to a new registry with the shell intents; tests may pass their own. */
  commands?: CommandRegistry;
  /** Test seam for the capabilities client and client flags. */
  features?: Omit<FeaturesProviderProps, 'children'>;
  /** BCP 47 locale. Defaults to the browser's languages matched to the shipped catalogues. */
  locale?: string;
  children: ReactNode;
}

/**
 * Global providers. Only apps/web mounts these (module-boundaries §2): language, appearance,
 * server state (TanStack Query), the API client, feature flags, the shell and command registries,
 * tooltips and toasts.
 */
export function AppProviders({
  queryClient,
  registry,
  apiClient = defaultApiClient,
  features,
  commands,
  locale = detectAppLocale(),
  children,
}: AppProvidersProps) {
  const [ownCommands] = useState(createCommandRegistry);
  const commandRegistry = commands ?? ownCommands;
  return (
    <ApiClientContext value={apiClient}>
      <I18nProvider locale={locale} catalogues={APP_CATALOGUES} onMissing={reportMissingMessage}>
        <AccessAttributes />
        {/* Feature packages that talk to the server use the shell's client too. */}
        <CurriculumApiContext value={apiClient}>
          <ThemeProvider>
            <QueryClientProvider client={queryClient}>
              <FeaturesProvider {...features}>
                <ShellRegistryContext value={registry}>
                  <CommandRegistryContext value={commandRegistry}>
                    <ShellIntents />
                    <TooltipProvider>
                      <ToastProvider>{children}</ToastProvider>
                    </TooltipProvider>
                  </CommandRegistryContext>
                </ShellRegistryContext>
              </FeaturesProvider>
            </QueryClientProvider>
          </ThemeProvider>
        </CurriculumApiContext>
      </I18nProvider>
    </ApiClientContext>
  );
}
