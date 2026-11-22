/**
 * Context-aware assistant side panel (A6-T2, early). Intended for the `board.sidebar.right`
 * slot once the shell slot API exists (A1-T3); not mounted anywhere yet.
 *
 * Honest states: without a configured server it says so and offers nothing; demo mode shows a
 * permanent banner and labels every reply; there are no canned answers in live mode.
 */
import { useId, useState, type FormEvent } from 'react';
import type { AiAssistantClient } from '../client/types';
import { FEATURE_DISABLED_MESSAGE, type AiFailure } from '../protocol/errors';
import { LIMITS, type AiIntent, type PostAiMessageRequest } from '../protocol/schemas';
import type { ProposalCanvasPort } from '../proposal/proposal-review';
import { isBusy, type AssistantThreadMessage } from '../state/panel-machine';
import { DEFAULT_QUESTION_COUNT, QUICK_ACTIONS, questionRange } from './intents';
import { ProposalPreviewCard } from './ProposalPreviewCard';
import { SafeMarkdown } from './SafeMarkdown';
import { useAssistantPanel } from './use-assistant-panel';

/** What the composer's context chip shows, and the IDs that are sent (contract §3.2, §8.1). */
export interface AssistantContext {
  readonly boardId: string;
  readonly boardTitle: string;
  readonly pageId: string;
  /** For example "Page 2 of 5". */
  readonly pageLabel: string;
  readonly selectedElementIds: readonly string[];
  readonly lessonId: string | null;
  readonly lessonTitle: string | null;
}

export interface AssistantPanelProps {
  /** `null` when no client is available (for example, before the API client exists). */
  readonly client: AiAssistantClient | null;
  /** `capabilities.features.ai`. */
  readonly aiEnabled: boolean;
  readonly context: AssistantContext;
  readonly canvasPort?: ProposalCanvasPort;
  readonly flushPendingSave?: () => Promise<void>;
  /** World coordinates for inserted content, computed by the shell from the viewport. */
  readonly getPlacement?: () => { x: number; y: number } | undefined;
}

const STATUS_TEXT: Partial<Record<string, string>> = {
  sending: 'Sending…',
  streaming: 'Writing the answer…',
  cancelled: 'Stopped.',
};

export function AssistantPanel(props: AssistantPanelProps) {
  const { client, aiEnabled, context, canvasPort, flushPendingSave, getPlacement } = props;
  const { state, session, dispatch } = useAssistantPanel({
    client,
    aiEnabled,
    ...(flushPendingSave ? { flushPendingSave } : {}),
  });
  const headingId = useId();
  const textId = useId();
  const countId = useId();
  const [intent, setIntent] = useState<AiIntent>('GENERAL');
  const [text, setText] = useState('');
  const [questionCount, setQuestionCount] = useState<number | null>(null);
  const [lastRequest, setLastRequest] = useState<PostAiMessageRequest | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteFailure, setDeleteFailure] = useState<AiFailure | null>(null);

  if (state.status === 'disabled' || !session) {
    return (
      <section className="cat-ai-panel" aria-labelledby={headingId}>
        <h2 id={headingId}>Assistant</h2>
        <p role="status">{FEATURE_DISABLED_MESSAGE}</p>
      </section>
    );
  }

  const busy = isBusy(state.status);
  const action = QUICK_ACTIONS.find((a) => a.intent === intent);
  const range = questionRange(intent);
  const count = questionCount ?? DEFAULT_QUESTION_COUNT[intent];

  const buildRequest = (): PostAiMessageRequest => {
    const placement = getPlacement?.();
    const options = {
      ...(placement ? { placement } : {}),
      ...(range && count !== undefined ? { questionCount: count } : {}),
    };
    return {
      text: text.trim() === '' && action ? action.defaultText : text,
      intent,
      context: {
        boardId: context.boardId,
        pageId: context.pageId,
        selectedElementIds: [...context.selectedElementIds],
        lessonId: context.lessonId,
      },
      ...(Object.keys(options).length > 0 ? { options } : {}),
    };
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const request = buildRequest();
    setLastRequest(request);
    if (await session.send(request)) {
      setText('');
      setIntent('GENERAL');
      setQuestionCount(null);
    }
  };

  const selection = context.selectedElementIds.length;
  const chip = [
    `Board “${context.boardTitle}”`,
    context.pageLabel,
    selection === 0
      ? 'nothing selected'
      : `${selection} selected item${selection === 1 ? '' : 's'}`,
    ...(context.lessonTitle ? [`Lesson “${context.lessonTitle}”`] : []),
  ].join(' · ');

  return (
    <section className="cat-ai-panel" aria-labelledby={headingId}>
      <h2 id={headingId}>Assistant</h2>

      {state.mode === 'demo' ? (
        <p className="cat-ai-demo-banner" role="note">
          Demo mode: replies are fixed recordings from the AI contract. They are not AI answers and
          ignore what you type.
        </p>
      ) : null}

      <ol className="cat-ai-thread" aria-label="Conversation">
        {state.thread.map((m) =>
          m.role === 'user' ? (
            <li key={m.localId} className="cat-ai-user">
              <p className="cat-ai-plain">{m.text}</p>
            </li>
          ) : (
            <li key={m.localId} className="cat-ai-assistant">
              <AssistantMessage message={m} canvasPort={canvasPort} />
            </li>
          ),
        )}
      </ol>

      <p role="status" aria-live="polite" className="cat-ai-status">
        {STATUS_TEXT[state.status] ?? ''}
      </p>

      {state.status === 'error' && state.failure ? (
        <div role="alert" className="cat-ai-error">
          <p>{state.failure.userMessage}</p>
          {state.failure.retryable && lastRequest ? (
            <button type="button" onClick={() => void session.send(lastRequest)}>
              Try again
            </button>
          ) : null}
          <button type="button" onClick={() => dispatch({ type: 'DISMISS_ERROR' })}>
            Dismiss
          </button>
        </div>
      ) : null}

      <form onSubmit={(e) => void submit(e)} className="cat-ai-composer">
        <div role="group" aria-label="Quick actions" className="cat-ai-quick-actions">
          {QUICK_ACTIONS.map((a) => (
            <button
              key={a.intent}
              type="button"
              aria-pressed={intent === a.intent}
              disabled={busy}
              onClick={() => setIntent(intent === a.intent ? 'GENERAL' : a.intent)}
            >
              {a.label}
            </button>
          ))}
        </div>

        <p className="cat-ai-context-chip" aria-label={`Sent with your message: ${chip}`}>
          Sent with your message: {chip}
        </p>

        {range ? (
          <label htmlFor={countId}>
            Number of questions
            <input
              id={countId}
              type="number"
              min={range.min}
              max={range.max}
              value={count ?? range.min}
              onChange={(e) => setQuestionCount(Number(e.target.value))}
            />
          </label>
        ) : null}

        <label htmlFor={textId}>Message to the assistant</label>
        <textarea
          id={textId}
          value={text}
          maxLength={LIMITS.messageMaxChars + 500}
          placeholder={action?.placeholder ?? 'Ask about this board…'}
          onChange={(e) => setText(e.target.value)}
          aria-describedby={`${textId}-count`}
        />
        <p id={`${textId}-count`} className="cat-ai-count">
          {text.trim().length} / {LIMITS.messageMaxChars}
        </p>

        {state.composerError ? <p role="alert">{state.composerError.userMessage}</p> : null}

        {busy ? (
          <button type="button" onClick={() => session.cancel()}>
            Stop
          </button>
        ) : (
          <button type="submit" disabled={text.trim() === '' && !action}>
            Send
          </button>
        )}
        {!busy && state.thread.length > 0 ? (
          <button type="button" onClick={() => dispatch({ type: 'NEW_CONVERSATION' })}>
            New conversation
          </button>
        ) : null}
      </form>

      {!busy && state.conversationId !== null ? (
        <div className="cat-ai-delete">
          {confirmingDelete ? (
            <>
              <p id={`${headingId}-delete`}>
                Delete this conversation for good? This also removes what was sent to the AI service
                from this app.
              </p>
              <button
                type="button"
                aria-describedby={`${headingId}-delete`}
                onClick={() =>
                  void session.deleteConversation().then((failure) => {
                    setDeleteFailure(failure);
                    setConfirmingDelete(false);
                  })
                }
              >
                Delete conversation
              </button>
              <button type="button" onClick={() => setConfirmingDelete(false)}>
                Keep it
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setDeleteFailure(null);
                setConfirmingDelete(true);
              }}
            >
              Delete conversation…
            </button>
          )}
        </div>
      ) : null}
      {deleteFailure ? <p role="alert">{deleteFailure.userMessage}</p> : null}
    </section>
  );
}

function AssistantMessage({
  message,
  canvasPort,
}: {
  readonly message: AssistantThreadMessage;
  readonly canvasPort: ProposalCanvasPort | undefined;
}) {
  const demo = message.origin === 'demo';
  return (
    <article aria-label={demo ? 'Demo recording' : 'Assistant answer'}>
      {demo ? <p className="cat-ai-demo-badge">Demo recording, not AI</p> : null}
      {message.blocks.map((block) => {
        switch (block.type) {
          case 'text':
            return <SafeMarkdown key={block.blockIndex} source={block.text} />;
          case 'proposal':
            return (
              <ProposalPreviewCard
                key={block.blockIndex}
                proposal={block.proposal}
                canvasPort={canvasPort}
                demo={demo}
              />
            );
          case 'proposal-rejected':
            return (
              <p key={block.blockIndex} role="note">
                {block.userMessage}
              </p>
            );
        }
      })}
      {message.status === 'cancelled' ? <p className="cat-ai-stopped">Stopped</p> : null}
      {message.finishReason === 'MAX_TOKENS' ? <p role="note">The answer was cut short.</p> : null}
    </article>
  );
}
