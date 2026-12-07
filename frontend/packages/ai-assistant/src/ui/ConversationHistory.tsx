/**
 * Past conversations on the open board (A6-T2, CR-A6-6). Read and delete only: the server keeps
 * listing and deleting outside the AI feature gate, so a teacher can remove stored conversations
 * even while the Copilot is off. Titles are user or model text and are rendered as plain text.
 */
import { Button, Icons, Spinner, cn } from '@cat/ui';
import { useId, useState } from 'react';
import type { AiAssistantClient } from '../client/types';
import type { AiConversationSummary } from '../protocol/schemas';
import {
  failureMessage,
  useBoardConversations,
  useDeleteConversation,
} from './conversation-queries';

export interface ConversationHistoryProps {
  readonly client: AiAssistantClient;
  readonly boardId: string;
  /** The conversation open in the panel, which is marked and cannot be deleted from here. */
  readonly activeConversationId?: string | null;
  readonly className?: string;
}

const DELETE_FAILED = 'The conversation could not be deleted. Please try again.';

export function ConversationHistory({
  client,
  boardId,
  activeConversationId = null,
  className,
}: ConversationHistoryProps) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  return (
    <section className={cn('border-t border-border', className)} aria-label="Past conversations">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-control w-full items-center gap-2 px-4 text-left text-sm font-semibold text-text hover:bg-hover focus-visible:outline-2 focus-visible:outline-focus"
      >
        <Icons.History aria-hidden className="size-4 text-text-muted" />
        <span className="flex-1">Past conversations on this board</span>
        {open ? (
          <Icons.ChevronUp aria-hidden className="size-4" />
        ) : (
          <Icons.ChevronDown aria-hidden className="size-4" />
        )}
      </button>
      {open ? (
        <div id={listId} className="px-4 pb-3">
          <HistoryList
            client={client}
            boardId={boardId}
            activeConversationId={activeConversationId}
          />
        </div>
      ) : null}
    </section>
  );
}

function HistoryList({
  client,
  boardId,
  activeConversationId,
}: {
  readonly client: AiAssistantClient;
  readonly boardId: string;
  readonly activeConversationId: string | null;
}) {
  const query = useBoardConversations(client, boardId);
  const remove = useDeleteConversation(client);
  const [confirming, setConfirming] = useState<string | null>(null);

  if (query.isPending) {
    return (
      <div className="grid place-items-center py-3">
        <Spinner size="sm" label="Loading past conversations" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <div role="alert" className="grid gap-2 text-sm text-text-muted">
        <p>{failureMessage(query.error)}</p>
        <Button size="sm" className="justify-self-start" onClick={() => void query.refetch()}>
          Try again
        </Button>
      </div>
    );
  }
  const items = query.data.items;
  if (items.length === 0) {
    return (
      <>
        {remove.isSuccess ? (
          <p role="status" className="mb-1 text-sm text-text-muted">
            Conversation deleted.
          </p>
        ) : null}
        <p className="text-sm text-text-muted">No past conversations on this board.</p>
      </>
    );
  }

  return (
    <>
      <ul className="grid gap-2" aria-label="Past conversations on this board">
        {items.map((item) => (
          <li key={item.id} className="rounded-md border border-border bg-surface-raised p-2.5">
            <HistoryItem
              item={item}
              active={item.id === activeConversationId}
              confirming={confirming === item.id}
              deleting={remove.isPending && remove.variables === item.id}
              onAskDelete={() => {
                remove.reset();
                setConfirming(item.id);
              }}
              onCancel={() => setConfirming(null)}
              onDelete={() => remove.mutate(item.id, { onSettled: () => setConfirming(null) })}
            />
          </li>
        ))}
      </ul>
      {remove.isError ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {failureMessage(remove.error, DELETE_FAILED)}
        </p>
      ) : null}
      {remove.isSuccess ? (
        <p role="status" className="mt-2 text-sm text-text-muted">
          Conversation deleted.
        </p>
      ) : null}
    </>
  );
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

function HistoryItem({
  item,
  active,
  confirming,
  deleting,
  onAskDelete,
  onCancel,
  onDelete,
}: {
  readonly item: AiConversationSummary;
  readonly active: boolean;
  readonly confirming: boolean;
  readonly deleting: boolean;
  readonly onAskDelete: () => void;
  readonly onCancel: () => void;
  readonly onDelete: () => void;
}) {
  const descId = useId();
  const updated = new Date(item.updatedAt);
  const messages = `${item.messageCount} message${item.messageCount === 1 ? '' : 's'}`;
  return (
    <div className="grid gap-2">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-text">{item.title}</p>
        <p id={descId} className="text-xs text-text-subtle">
          {messages} · updated {dateFormat.format(updated)}
          {active ? ' · open now' : ''}
        </p>
      </div>
      {confirming ? (
        <div className="grid gap-2">
          <p className="text-xs text-text">
            Delete “{item.title}” for good? Chalk-and-Talk removes its stored copy. The AI service
            may keep its own copy for a limited time under its terms.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="danger" loading={deleting} onClick={onDelete}>
              Delete conversation
            </Button>
            <Button size="sm" variant="ghost" onClick={onCancel} disabled={deleting}>
              Keep it
            </Button>
          </div>
        </div>
      ) : active ? null : (
        <Button
          size="sm"
          variant="ghost"
          className="justify-self-start"
          icon={<Icons.Trash2 />}
          aria-describedby={descId}
          onClick={onAskDelete}
        >
          Delete…
        </Button>
      )}
    </div>
  );
}
