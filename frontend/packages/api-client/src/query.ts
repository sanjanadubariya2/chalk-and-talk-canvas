import { QueryClient, type QueryClientConfig } from '@tanstack/query-core';
import { isApiError } from './problem';

/** A query key segment: identifiers and simple filter values. */
export type QueryKeyParam = string | number | boolean | null | Readonly<Record<string, unknown>>;

/**
 * Builds a query key following the convention `[module, resource, ...params]`
 * (module-boundaries §2), for example `queryKey('curriculum', 'course', id)`.
 */
export function queryKey<
  const M extends string,
  const R extends string,
  const P extends readonly QueryKeyParam[],
>(module: M, resource: R, ...params: P): readonly [M, R, ...P] {
  if (!module || !resource) throw new TypeError('A query key needs a module and a resource');
  return [module, resource, ...params] as const;
}

const MAX_RETRIES = 2;

/**
 * Retries only failures that can succeed on their own: no response at all, or a 5xx other than
 * `FEATURE_DISABLED`. Client errors (4xx, including 429) and programming errors are not retried.
 */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= MAX_RETRIES || !isApiError(error)) return false;
  if (error.code === 'NETWORK_ERROR') return true;
  return error.status >= 500 && error.code !== 'FEATURE_DISABLED';
}

/** The app's QueryClient. Server data lives here only (CLAUDE.md §4, state placement). */
export function createQueryClient(config: QueryClientConfig = {}): QueryClient {
  return new QueryClient({
    ...config,
    defaultOptions: {
      ...config.defaultOptions,
      queries: { retry: shouldRetryQuery, staleTime: 30_000, ...config.defaultOptions?.queries },
      mutations: { retry: false, ...config.defaultOptions?.mutations },
    },
  });
}
