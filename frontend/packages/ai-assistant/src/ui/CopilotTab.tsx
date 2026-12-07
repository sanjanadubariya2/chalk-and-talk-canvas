/**
 * The Copilot sidebar tab (A6-T2, ADR-023). The shell mounts it in `board.sidebar.right`, tab
 * `copilot`, and provides a `CopilotHost`. Every state is honest: while the shell has not
 * connected the Copilot, while capabilities load, when they fail, and when `features.ai` is false,
 * the tab says so and sends nothing. Past conversations stay listable and deletable while AI is
 * off (CR-A6-6).
 */
import { EmptyState, Icons, Spinner } from '@cat/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { AssistantPanel, CopilotNotConfigured } from './AssistantPanel';
import { ConversationHistory } from './ConversationHistory';
import { aiQueryKeys } from './conversation-queries';
import { useCopilotHost } from './copilot-host';

export function CopilotTab() {
  const host = useCopilotHost();
  const queryClient = useQueryClient();
  const [openConversation, setOpenConversation] = useState<string | null>(null);

  if (!host) {
    return (
      <EmptyState
        tone="unavailable"
        icon={<Icons.Sparkles />}
        title="Not available yet"
        description="The Copilot isn’t connected to the board screen yet. Nothing is sent anywhere."
      />
    );
  }

  const { capabilities, client, context } = host;
  if (capabilities.status === 'loading') {
    return (
      <div className="grid place-items-center p-8">
        <Spinner label="Checking whether the Copilot is available" />
      </div>
    );
  }
  if (capabilities.status === 'error') {
    return (
      <EmptyState
        tone="unavailable"
        icon={<Icons.TriangleAlert />}
        title="The Copilot couldn’t be checked"
        description="Server features could not be checked, so the Copilot is off. Nothing is sent anywhere."
      />
    );
  }

  const history =
    client && context ? (
      <ConversationHistory
        client={client}
        boardId={context.boardId}
        activeConversationId={openConversation}
      />
    ) : null;

  if (!capabilities.aiEnabled || !client) {
    return <CopilotNotConfigured>{history}</CopilotNotConfigured>;
  }
  if (!context) {
    return (
      <EmptyState
        icon={<Icons.Layers />}
        title="Open a board to use the Copilot"
        description="The Copilot works with the board and page you have open."
      />
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1">
        <AssistantPanel
          client={client}
          aiEnabled
          context={context}
          {...(host.canvasPort ? { canvasPort: host.canvasPort } : {})}
          {...(host.flushPendingSave ? { flushPendingSave: host.flushPendingSave } : {})}
          {...(host.getPlacement ? { getPlacement: host.getPlacement } : {})}
          onConversationChanged={(id) => {
            setOpenConversation(id);
            void queryClient.invalidateQueries({ queryKey: aiQueryKeys.all() });
          }}
        />
      </div>
      {history}
    </div>
  );
}
