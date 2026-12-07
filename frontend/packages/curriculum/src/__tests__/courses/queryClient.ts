/** TEST ONLY. */
import { createQueryClient } from '@cat/api-client';
import type { QueryClient } from '@tanstack/react-query';

export function testQueryClient(): QueryClient {
  return createQueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  });
}
