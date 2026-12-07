/**
 * The Copilot panel (A6-T2), built on @cat/ui. It fills the sidebar's Copilot tab (ADR-023)
 * through `CopilotTab`; the layout follows the approved prototype's Copilot design, which is a
 * reference only (CLAUDE.md §4): context chips, quick actions, thread, Stop, honest states.
 *
 * Honest states: without a configured server it says so and offers nothing; demo mode (tests
 * only) shows a permanent banner and labels every reply; there are no canned answers.
 */
import { Button, EmptyState, Icons, Input, TextArea, cn } from '@cat/ui';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { AiAssistantClient } from '../client/types';
import { FEATURE_DISABLED_MESSAGE, type AiFailure } from '../protocol/errors';
import { LIMITS, type AiIntent, type PostAiMessageRequest } from '../protocol/schemas';
import type { ProposalCanvasPort } from '../proposal/proposal-review';
import { isBusy, type AssistantThreadMessage } from '../state/panel-machine';
import { DEFAULT_QUESTION_COUNT, QUICK_ACTIONS, questionRange } from './intents';
import { ProposalPreviewCard } from './ProposalPreviewCard';
import { SafeMarkdown } from './SafeMarkdown';
import { NEVER_SENT, describeSentContext, type SentContextInput } from './sent-context';
import { useAssistantPanel } from './use-assistant-panel';

/** What the composer's context chips show, and the IDs that are sent (contract §3.2, §8.1). */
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
  /**
   * Called when a turn ends or the open conversation is deleted, so server lists can refresh.
   * Receives the open conversation's id, or `null` after a delete or a new conversation.
   */
  readonly onConversationChanged?: (conversationId: string | null) => void;
}

const STATUS_TEXT: Partial<Record<string, string>> = {
  sending: 'Sending…',
  streaming: 'Writing the answer…',
  cancelled: 'Stopped.',
};

/** The not-configured state (`features.ai === false`, or no client). Never shows sample content. */
export function CopilotNotConfigured({ children }: { readonly children?: ReactNode }) {
  return (
    <div className="grid content-start">
      <EmptyState
        tone="unavailable"
        icon={<Icons.PlugZap />}
        title="The Copilot isn’t available"
        description={
          <p role="status">
            {FEATURE_DISABLED_MESSAGE} Nothing on your boards is sent to an AI service.
          </p>
        }
      />
      {children}
    </div>
  );
}

export function AssistantPanel(props: AssistantPanelProps) {
  const {
    client,
    aiEnabled,
    context,
    canvasPort,
    flushPendingSave,
    getPlacement,
    onConversationChanged,
  } = props;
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
  const [deleted, setDeleted] = useState(false);
  const [includeSelection, setIncludeSelection] = useState(true);
  const [includeLesson, setIncludeLesson] = useState(true);
  const threadEnd = useRef<HTMLDivElement>(null);

  // Tell the host when a turn has ended, so its conversation list can refresh.
  const changed = useRef(onConversationChanged);
  useEffect(() => {
    changed.current = onConversationChanged;
  }, [onConversationChanged]);
  const ended = state.status === 'done' || state.status === 'cancelled' || state.status === 'error';
  useEffect(() => {
    if (ended && state.conversationId) changed.current?.(state.conversationId);
  }, [ended, state.conversationId]);

  const lastMessage = state.thread.at(-1);
  const lastLength =
    lastMessage?.role === 'assistant'
      ? lastMessage.blocks.reduce((n, b) => n + (b.type === 'text' ? b.text.length : 1), 0)
      : 0;
  useEffect(() => {
    threadEnd.current?.scrollIntoView?.({ block: 'end' });
  }, [state.thread.length, lastLength]);

  if (state.status === 'disabled' || !session) return <CopilotNotConfigured />;

  const busy = isBusy(state.status);
  const action = QUICK_ACTIONS.find((a) => a.intent === intent);
  const range = questionRange(intent);
  const count = questionCount ?? DEFAULT_QUESTION_COUNT[intent];
  const selection = context.selectedElementIds.length;
  const sendSelection = includeSelection && selection > 0;
  const sendLesson = includeLesson && context.lessonId !== null;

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
        selectedElementIds: sendSelection ? [...context.selectedElementIds] : [],
        lessonId: sendLesson ? context.lessonId : null,
      },
      ...(Object.keys(options).length > 0 ? { options } : {}),
    };
  };

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (busy || (text.trim() === '' && !action)) return;
    const request = buildRequest();
    setLastRequest(request);
    setDeleted(false);
    if (await session.send(request)) {
      setText('');
      setIntent('GENERAL');
      setQuestionCount(null);
    }
  };

  const startNew = () => {
    dispatch({ type: 'NEW_CONVERSATION' });
    onConversationChanged?.(null);
  };

  return (
    <section aria-labelledby={headingId} className="flex h-full min-h-0 flex-col bg-surface">
      <h2 id={headingId} className="sr-only">
        Copilot
      </h2>

      {state.mode === 'demo' ? (
        <p
          role="note"
          className="m-3 mb-0 rounded-md border border-dashed border-border-strong p-2.5 text-xs text-text-muted"
        >
          Demo mode: replies are fixed recordings from the AI contract. They are not AI answers and
          ignore what you type.
        </p>
      ) : null}

      <div className="grid min-h-0 flex-1 content-start gap-4 overflow-auto p-4">
        {state.thread.length === 0 ? (
          <p className="text-sm text-text-muted">
            Ask for an explanation, an example or questions. Anything that changes your board
            arrives as a suggestion you can preview first.
          </p>
        ) : null}
        <ol aria-label="Conversation" className="grid gap-4">
          {state.thread.map((m) =>
            m.role === 'user' ? (
              <li key={m.localId} className="grid justify-items-end">
                <p className="max-w-[85%] rounded-lg rounded-br-xs bg-primary px-3 py-2 text-sm whitespace-pre-wrap text-on-primary">
                  {m.text}
                </p>
              </li>
            ) : (
              <li key={m.localId}>
                <AssistantMessage message={m} canvasPort={canvasPort} />
              </li>
            ),
          )}
        </ol>
        <div ref={threadEnd} />
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {deleted ? 'Conversation deleted.' : (STATUS_TEXT[state.status] ?? '')}
      </p>

      {state.status === 'error' && state.failure ? (
        <div
          role="alert"
          className="mx-3 mb-2 grid gap-2 rounded-md bg-danger-subtle p-3 text-sm text-text"
        >
          <p className="flex items-start gap-2">
            <Icons.TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />
            {state.failure.userMessage}
          </p>
          <div className="flex flex-wrap gap-2">
            {state.failure.retryable && lastRequest ? (
              <Button
                size="sm"
                icon={<Icons.RefreshCw />}
                onClick={() => void session.send(lastRequest)}
              >
                Try again
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={() => dispatch({ type: 'DISMISS_ERROR' })}>
              Dismiss
            </Button>
          </div>
        </div>
      ) : null}

      <form
        onSubmit={(e) => void submit(e)}
        className="grid shrink-0 gap-2 border-t border-border bg-surface p-3"
      >
        <div role="group" aria-label="Quick actions" className="flex flex-wrap gap-1.5">
          {QUICK_ACTIONS.map((a) => (
            <Button
              key={a.intent}
              size="sm"
              variant={intent === a.intent ? 'primary' : 'secondary'}
              aria-pressed={intent === a.intent}
              disabled={busy}
              onClick={() => setIntent(intent === a.intent ? 'GENERAL' : a.intent)}
            >
              {a.label}
            </Button>
          ))}
        </div>

        <ContextChips
          context={context}
          includeSelection={includeSelection}
          includeLesson={includeLesson}
          onToggleSelection={() => setIncludeSelection((v) => !v)}
          onToggleLesson={() => setIncludeLesson((v) => !v)}
        />

        <SentContextDetails
          input={{
            intent,
            boardTitle: context.boardTitle,
            pageLabel: context.pageLabel,
            selectedCount: selection,
            selectionSent: sendSelection,
            lessonTitle: sendLesson ? context.lessonTitle : null,
            hasEarlierMessages: state.conversationId !== null,
          }}
        />

        {range ? (
          <div className="flex items-center gap-2">
            <label htmlFor={countId} className="text-sm text-text">
              Number of questions
            </label>
            <Input
              id={countId}
              type="number"
              min={range.min}
              max={range.max}
              value={count ?? range.min}
              onChange={(e) => setQuestionCount(Number(e.target.value))}
              className="w-20"
            />
          </div>
        ) : null}

        <label htmlFor={textId} className="sr-only">
          Message to the assistant
        </label>
        <TextArea
          id={textId}
          rows={2}
          value={text}
          maxLength={LIMITS.messageMaxChars + 500}
          placeholder={action?.placeholder ?? 'Ask about this board…'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void submit();
            }
          }}
          aria-describedby={`${textId}-count ${textId}-note`}
          className="min-h-0"
        />
        <div className="flex items-center gap-2">
          <p id={`${textId}-count`} className="flex-1 text-xs text-text-subtle">
            {text.trim().length} / {LIMITS.messageMaxChars}
          </p>
          {!busy && state.thread.length > 0 ? (
            <Button size="sm" variant="ghost" icon={<Icons.Plus />} onClick={startNew}>
              New conversation
            </Button>
          ) : null}
          {busy ? (
            <Button icon={<Icons.Square />} onClick={() => session.cancel()}>
              Stop
            </Button>
          ) : (
            <Button
              type="submit"
              variant="primary"
              icon={<Icons.ArrowUp />}
              disabled={text.trim() === '' && !action}
            >
              Send
            </Button>
          )}
        </div>

        {state.composerError ? (
          <p role="alert" className="text-sm text-danger">
            {state.composerError.userMessage}
          </p>
        ) : null}

        <p id={`${textId}-note`} className="text-xs text-text-subtle">
          Nothing is sent until you press Send. Do not include pupils’ names or other personal
          information.
        </p>
      </form>

      {!busy && state.conversationId !== null ? (
        <div className="shrink-0 border-t border-border px-3 py-2">
          {confirmingDelete ? (
            <div className="grid gap-2">
              <p id={`${headingId}-delete`} className="text-sm text-text">
                Delete this conversation for good? Chalk-and-Talk removes its stored copy. The AI
                service may keep its own copy for a limited time under its terms.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="danger"
                  aria-describedby={`${headingId}-delete`}
                  onClick={() =>
                    void session.deleteConversation().then((failure) => {
                      setDeleteFailure(failure);
                      setConfirmingDelete(false);
                      setDeleted(!failure);
                      if (!failure) onConversationChanged?.(null);
                    })
                  }
                >
                  Delete conversation
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmingDelete(false)}>
                  Keep it
                </Button>
              </div>
            </div>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              icon={<Icons.Trash2 />}
              onClick={() => {
                setDeleteFailure(null);
                setDeleted(false);
                setConfirmingDelete(true);
              }}
            >
              Delete conversation…
            </Button>
          )}
        </div>
      ) : null}
      {deleteFailure ? (
        <p role="alert" className="px-3 pb-2 text-sm text-danger">
          {deleteFailure.userMessage}
        </p>
      ) : null}
      {deleted ? (
        <p aria-hidden className="px-3 pb-2 text-sm text-text-muted">
          Conversation deleted.
        </p>
      ) : null}
    </section>
  );
}

const chipBase =
  'inline-flex max-w-[12rem] min-h-control-sm items-center gap-1.5 rounded-full border px-2.5 text-xs [&_svg]:size-3.5 [&_svg]:shrink-0';

/**
 * The context that goes with the message (contract §8.1). The board and page are always sent.
 * The lesson can be left out. The selection can be "not singled out": its items are then still
 * sent as part of the page (§8.2), which `SentContextDetails` says. A chip that is off is struck
 * through.
 */
function ContextChips({
  context,
  includeSelection,
  includeLesson,
  onToggleSelection,
  onToggleLesson,
}: {
  readonly context: AssistantContext;
  readonly includeSelection: boolean;
  readonly includeLesson: boolean;
  readonly onToggleSelection: () => void;
  readonly onToggleLesson: () => void;
}) {
  const selection = context.selectedElementIds.length;
  const selectionLabel = `${selection} selected item${selection === 1 ? '' : 's'}`;
  const toggleClass = (on: boolean) =>
    cn(
      chipBase,
      'cursor-pointer focus-visible:outline-2 focus-visible:outline-focus',
      on
        ? 'border-transparent bg-primary-subtle text-primary-text'
        : 'border-dashed border-border-strong bg-transparent text-text-muted line-through',
    );
  return (
    <div
      role="group"
      aria-label="Sent with your message"
      className="flex flex-wrap items-center gap-1.5"
    >
      <span className="text-xs text-text-subtle">Sent with your message:</span>
      <span className={cn(chipBase, 'border-transparent bg-primary-subtle text-primary-text')}>
        <Icons.Layers aria-hidden />
        <span className="truncate">Board “{context.boardTitle}”</span>
      </span>
      <span className={cn(chipBase, 'border-transparent bg-primary-subtle text-primary-text')}>
        <Icons.FileText aria-hidden />
        <span className="truncate">{context.pageLabel}</span>
      </span>
      {selection > 0 ? (
        <button
          type="button"
          aria-pressed={includeSelection}
          aria-label={`${selectionLabel}${includeSelection ? '' : ', not singled out'}`}
          title={
            includeSelection
              ? 'Singled out for the Copilot. Select to stop singling it out.'
              : 'Not singled out, but still sent as part of this page. Select to single it out.'
          }
          onClick={onToggleSelection}
          className={toggleClass(includeSelection)}
        >
          <Icons.MousePointer2 aria-hidden />
          <span className="truncate">{selectionLabel}</span>
        </button>
      ) : (
        <span className={cn(chipBase, 'border-border text-text-muted')}>
          <Icons.MousePointer2 aria-hidden />
          nothing selected
        </span>
      )}
      {context.lessonId && context.lessonTitle ? (
        <button
          type="button"
          aria-pressed={includeLesson}
          aria-label={`Lesson “${context.lessonTitle}”${includeLesson ? '' : ', left out'}`}
          title={
            includeLesson ? 'Included. Select to leave it out.' : 'Left out. Select to include.'
          }
          onClick={onToggleLesson}
          className={toggleClass(includeLesson)}
        >
          <Icons.NotebookPen aria-hidden />
          <span className="truncate">Lesson “{context.lessonTitle}”</span>
        </button>
      ) : null}
    </div>
  );
}

/**
 * "What exactly is sent?": every source the server extracts for this message (contract §8.2 to
 * §8.5) and what is never sent (§8.6), for the current intent and chip settings.
 */
function SentContextDetails({ input }: { readonly input: SentContextInput }) {
  const [open, setOpen] = useState(false);
  const regionId = useId();
  const items = describeSentContext(input);
  return (
    <div className="grid gap-1.5">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={regionId}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex min-h-control-sm items-center gap-1 justify-self-start rounded-sm text-xs font-medium text-primary-text underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-focus"
      >
        {open ? (
          <Icons.ChevronUp aria-hidden className="size-3.5" />
        ) : (
          <Icons.ChevronDown aria-hidden className="size-3.5" />
        )}
        What exactly is sent?
      </button>
      {open ? (
        <div
          id={regionId}
          role="region"
          aria-label="What is sent with this message"
          className="grid gap-2 rounded-md border border-border bg-surface-raised p-2.5 text-xs text-text"
        >
          <p className="text-text-muted">
            When you press Send, Chalk-and-Talk reads these from your saved board and sends them to
            the AI service:
          </p>
          <ul className="grid list-disc gap-1 pl-4">
            {items.map((item) => (
              <li key={item.id}>
                <span className="font-semibold">{item.label}.</span> {item.detail}
              </li>
            ))}
          </ul>
          <p className="font-semibold">Never sent</p>
          <ul className="grid list-disc gap-1 pl-4">
            {NEVER_SENT.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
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
  // `done.proposalsRejected` (contract §9.10, revision 5) counts suggestions the server discarded.
  // Suggestions this client rejected already show their own note, so only the rest is reported.
  const shownRejections = message.blocks.filter((b) => b.type === 'proposal-rejected').length;
  const serverRejected = message.proposalsRejected - shownRejections > 0;
  const hasProposal = message.blocks.some((b) => b.type === 'proposal');
  return (
    <article aria-label={demo ? 'Demo recording' : 'Assistant answer'} className="grid gap-2">
      <p className="flex items-center gap-2 text-xs font-semibold text-text-subtle">
        <Icons.Sparkles aria-hidden className="size-3.5 text-accent" />
        Copilot
        {message.status === 'streaming' || message.status === 'pending' ? (
          <span className="rounded-full bg-accent-subtle px-2 py-0.5 text-text">Writing…</span>
        ) : null}
        {message.status === 'cancelled' ? (
          <span className="rounded-full bg-warning-subtle px-2 py-0.5 text-text">Stopped</span>
        ) : null}
        {demo ? (
          <span className="rounded-full border border-dashed border-border-strong px-2 py-0.5 text-text">
            Demo recording, not AI
          </span>
        ) : null}
      </p>
      {/* AI text is untrusted: SafeMarkdown builds React elements and never injects HTML. */}
      <div className="grid max-w-[62ch] gap-2 text-sm leading-relaxed">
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
                <p key={block.blockIndex} role="note" className="text-text-muted">
                  {block.userMessage}
                </p>
              );
          }
        })}
      </div>
      {serverRejected ? (
        <p role="note" className="text-xs text-text-muted">
          {hasProposal
            ? 'Another board suggestion couldn’t be used, so it isn’t shown.'
            : 'The board suggestion couldn’t be used, so this answer is text only.'}
        </p>
      ) : null}
      {message.finishReason === 'MAX_TOKENS' ? (
        <p role="note" className="text-xs text-text-muted">
          The answer was cut short.
        </p>
      ) : null}
    </article>
  );
}
