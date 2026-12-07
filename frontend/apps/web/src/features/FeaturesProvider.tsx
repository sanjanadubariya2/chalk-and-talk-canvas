import { capabilitiesQueryKey, fetchCapabilities, type ApiClient } from '@cat/api-client';
import { useQuery } from '@tanstack/react-query';
import { useMemo, type ReactNode } from 'react';
import { useApiClient } from '../api/api-client-context';
import {
  FeaturesContext,
  clientFlagsFromEnv,
  resolveFlags,
  type ClientFlags,
  type FeaturesValue,
} from './features';

export interface FeaturesProviderProps {
  children: ReactNode;
  /** Defaults to the shell's API client (ApiClientContext). */
  client?: ApiClient;
  /** Defaults to the VITE_FEATURE_* build variables. */
  clientFlags?: ClientFlags;
}

/** Reads `GET /system/capabilities` once per session and exposes the feature flags. */
export function FeaturesProvider({
  children,
  client: clientProp,
  clientFlags,
}: FeaturesProviderProps) {
  const contextClient = useApiClient();
  const client = clientProp ?? contextClient;
  const query = useQuery({
    queryKey: capabilitiesQueryKey,
    queryFn: ({ signal }) => fetchCapabilities(client, signal),
    staleTime: Infinity,
  });
  const envFlags = useMemo(() => clientFlags ?? clientFlagsFromEnv(import.meta.env), [clientFlags]);
  const { data, status, error, refetch, fetchStatus } = query;

  const value = useMemo<FeaturesValue>(
    () => ({
      flags: resolveFlags(status === 'success' ? data : undefined, envFlags),
      status: status === 'success' ? 'ready' : status === 'error' ? 'error' : 'loading',
      capabilities: status === 'success' ? data : undefined,
      error: status === 'error' ? error : null,
      checking: fetchStatus === 'fetching',
      retry: () => void refetch(),
    }),
    [data, status, error, fetchStatus, refetch, envFlags],
  );

  return <FeaturesContext value={value}>{children}</FeaturesContext>;
}
