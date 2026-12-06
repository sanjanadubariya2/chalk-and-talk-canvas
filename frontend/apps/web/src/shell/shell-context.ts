import { createContext, useContext } from 'react';
import type { ShellRegistry } from './registry';

export const ShellRegistryContext = createContext<ShellRegistry | null>(null);

export function useShellRegistry(): ShellRegistry {
  const registry = useContext(ShellRegistryContext);
  if (!registry) throw new Error('useShellRegistry must be used inside the app shell');
  return registry;
}
