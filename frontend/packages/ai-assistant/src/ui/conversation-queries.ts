/**
 * Stored conversations are server data, so they live in TanStack Query (CLAUDE.md §4), never in
 * the panel reducer. Keys follow `[module, resource, ...params]` (module-boundaries §2).
 */
import { queryKey } from '@cat/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AiAssistantClient } from '../client/types';
import { AiClientError } from '../protocol/errors';

/** How many past conversations the tab lists for one board. */
export const HISTORY_PAGE_SIZE = 20;

export const aiQueryKeys = {
  all: () => queryKey('ai', 'conversations'),
  conversations: (boardId: string) => queryKey('ai', 'conversations', { boardId }),
};

/**
 * Past conversations for one board. Listing is exempt from the AI feature gate on the server
 * (contract revision 4, CR-A6-6), so this works while AI is off.
 */
export function useBoardConversations(client: AiAssistantClient | null, boardId: string | null) {
  return useQuery({
    queryKey: aiQueryKeys.conversations(boardId ?? ''),
    queryFn: ({ signal }) => {
      if (!client || !boardId) throw new Error('No client or board');
      return client.listConversations({ boardId, page: 0, size: HISTORY_PAGE_SIZE }, { signal });
    },
    enabled: client !== null && boardId !== null,
  });
}

/** Hard delete (CC-4). Also exempt from the feature gate. Refreshes every AI conversation list. */
export function useDeleteConversation(client: AiAssistantClient | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (conversationId: string) => {
      if (!client) throw new Error('No client');
      await client.deleteConversation(conversationId);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: aiQueryKeys.all() }),
  });
}

const GENERIC_FAILURE = 'Your past conversations could not be loaded. Please try again.';

/** A fixed user-facing message for a failed query or mutation: never server or provider text. */
export function failureMessage(error: unknown, fallback = GENERIC_FAILURE): string {
  return error instanceof AiClientError ? error.failure.userMessage : fallback;
}
