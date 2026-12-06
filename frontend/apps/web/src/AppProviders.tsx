import { ThemeProvider, ToastProvider, TooltipProvider } from '@cat/ui';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { FeaturesProvider, type FeaturesProviderProps } from './features/FeaturesProvider';
import type { ShellRegistry } from './shell/registry';
import { ShellRegistryContext } from './shell/shell-context';

export interface AppProvidersProps {
  queryClient: QueryClient;
  registry: ShellRegistry;
  /** Test seam for the capabilities client and client flags. */
  features?: Omit<FeaturesProviderProps, 'children'>;
  children: ReactNode;
}

/**
 * Global providers. Only apps/web mounts these (module-boundaries §2): appearance, server state
 * (TanStack Query), feature flags, the shell registry, tooltips and toasts.
 */
export function AppProviders({ queryClient, registry, features, children }: AppProvidersProps) {
  return (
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
  );
}
