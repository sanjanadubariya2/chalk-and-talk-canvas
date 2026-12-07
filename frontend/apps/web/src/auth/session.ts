import { currentUserQueryKey, fetchCurrentUser, logout, type User } from '@cat/api-client';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useApiClient } from '../api/api-client-context';
import { clearLocalRecovery } from '../board/local-recovery';

/** The signed-in teacher (server state, TanStack Query). `null` means no session. */
export function useCurrentUser() {
  const client = useApiClient();
  return useQuery<User | null>({
    queryKey: currentUserQueryKey,
    queryFn: ({ signal }) => fetchCurrentUser(client, signal),
    staleTime: 5 * 60_000,
  });
}

/** After sign-in or registration: the response is the session's user. */
export function setSignedIn(queryClient: QueryClient, user: User): void {
  queryClient.setQueryData(currentUserQueryKey, user);
}

/**
 * Forgets everything cached for the previous session. Server data of one teacher must never be
 * shown to the next person at the same panel.
 */
export function clearSession(queryClient: QueryClient): void {
  queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'system' });
  queryClient.setQueryData(currentUserQueryKey, null);
}

export function useSignOut() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => logout(client),
    onSuccess: () => {
      clearSession(queryClient);
      // Local board recovery is per browser, not per teacher (persistence.md §7): shared
      // classroom computers must not keep the previous teacher's unsaved changes.
      void clearLocalRecovery().catch(() => undefined);
    },
  });
}
