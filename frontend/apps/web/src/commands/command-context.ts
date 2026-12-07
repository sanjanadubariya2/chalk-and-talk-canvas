import { createContext, use, useSyncExternalStore } from 'react';
import type { CommandIntent, CommandRegistry } from './registry';

export const CommandRegistryContext = createContext<CommandRegistry | null>(null);

/** The app's command registry (A1-T10). Mounted by AppProviders. */
export function useCommandRegistry(): CommandRegistry {
  const registry = use(CommandRegistryContext);
  if (!registry) throw new Error('useCommandRegistry needs <AppProviders>');
  return registry;
}

/** The registered intents; re-renders when intents are added or removed. */
export function useCommandIntents(): readonly CommandIntent[] {
  const registry = useCommandRegistry();
  return useSyncExternalStore(registry.subscribe, registry.intents, registry.intents);
}
