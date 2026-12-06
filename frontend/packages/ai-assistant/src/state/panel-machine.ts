/**
 * Assistant panel state model (A6-T0). Framework-free: a pure reducer.
 *
 *   disabled ──CONFIGURE(enabled)──▶ idle
 *   idle | done | cancelled | error ──SEND──▶ sending ──first item──▶ streaming
 *   sending | streaming ──done──▶ done
 *   sending | streaming ──error event / failure / FAILED──▶ error
 *   sending | streaming ──CANCEL──▶ cancelled   (text and proposals received so far are kept)
 *   error ──DISMISS_ERROR──▶ idle
 *   any enabled state ──CONFIGURE(disabled)──▶ disabled
 *
 * Items that arrive after CANCEL or after a terminal item are ignored.
 * This is ephemeral UI state for the turn in progress. Stored conversations are server data
 * and belong in TanStack Query (CLAUDE.md §4), not here.
 */
import type { AiClientMode } from '../client/types';
import type { AiFailure } from '../protocol/errors';
import type { AiFinishReason, AiIntent, AiQuota, CanvasProposal } from '../protocol/schemas';
import type { AiStreamItem } from '../sse/stream-decoder';

export type PanelStatus =
  'disabled' | 'idle' | 'sending' | 'streaming' | 'done' | 'cancelled' | 'error';

export type AssistantBlock =
  | { readonly type: 'text'; readonly blockIndex: number; readonly text: string }
  | { readonly type: 'proposal'; readonly blockIndex: number; readonly proposal: CanvasProposal }
  | {
      readonly type: 'proposal-rejected';
      readonly blockIndex: number;
      readonly userMessage: string;
    };

export interface UserThreadMessage {
  readonly role: 'user';
  readonly localId: string;
  readonly text: string;
  readonly intent: AiIntent;
}

export interface AssistantThreadMessage {
  readonly role: 'assistant';
  readonly localId: string;
  readonly intent: AiIntent;
  readonly messageId: string | null;
  readonly status: 'pending' | 'streaming' | 'complete' | 'cancelled' | 'failed';
  readonly blocks: readonly AssistantBlock[];
  readonly failure: AiFailure | null;
  readonly finishReason: AiFinishReason | null;
  readonly proposalsRejected: number;
  /** `demo` replies are recorded fixtures, never AI output; the UI must label them. */
  readonly origin: AiClientMode;
}

export type ThreadMessage = UserThreadMessage | AssistantThreadMessage;

export interface PanelState {
  readonly status: PanelStatus;
  readonly mode: AiClientMode;
  readonly conversationId: string | null;
  readonly thread: readonly ThreadMessage[];
  /** Failure of the last turn (status `error`). */
  readonly failure: AiFailure | null;
  /** Client-side validation problem with the composer input. Does not change `status`. */
  readonly composerError: AiFailure | null;
  readonly quota: AiQuota | null;
}

export type PanelEvent =
  | { readonly type: 'CONFIGURE'; readonly enabled: boolean; readonly mode: AiClientMode }
  | { readonly type: 'REQUEST_REJECTED'; readonly failure: AiFailure }
  | {
      readonly type: 'SEND';
      readonly userLocalId: string;
      readonly assistantLocalId: string;
      readonly text: string;
      readonly intent: AiIntent;
    }
  | { readonly type: 'CONVERSATION_READY'; readonly conversationId: string }
  | { readonly type: 'STREAM_ITEM'; readonly item: AiStreamItem }
  | { readonly type: 'FAILED'; readonly failure: AiFailure }
  | { readonly type: 'CANCEL' }
  | { readonly type: 'DISMISS_ERROR' }
  | { readonly type: 'NEW_CONVERSATION' };

export function initialPanelState(enabled: boolean, mode: AiClientMode): PanelState {
  return {
    status: enabled ? 'idle' : 'disabled',
    mode,
    conversationId: null,
    thread: [],
    failure: null,
    composerError: null,
    quota: null,
  };
}

export const isBusy = (status: PanelStatus): boolean =>
  status === 'sending' || status === 'streaming';
const canSend = (status: PanelStatus): boolean =>
  status === 'idle' || status === 'done' || status === 'cancelled' || status === 'error';

function updateLastAssistant(
  state: PanelState,
  update: (m: AssistantThreadMessage) => AssistantThreadMessage,
): readonly ThreadMessage[] {
  const thread = [...state.thread];
  for (let i = thread.length - 1; i >= 0; i--) {
    const m = thread[i];
    if (m?.role === 'assistant') {
      thread[i] = update(m);
      break;
    }
  }
  return thread;
}

function appendDelta(
  blocks: readonly AssistantBlock[],
  blockIndex: number,
  text: string,
): AssistantBlock[] {
  const next = [...blocks];
  const last = next[next.length - 1];
  if (last?.type === 'text' && last.blockIndex === blockIndex) {
    next[next.length - 1] = { ...last, text: last.text + text };
  } else {
    next.push({ type: 'text', blockIndex, text });
  }
  return next;
}

function applyItem(state: PanelState, item: AiStreamItem): PanelState {
  switch (item.kind) {
    case 'delta':
      return {
        ...state,
        status: 'streaming',
        thread: updateLastAssistant(state, (m) => ({
          ...m,
          status: 'streaming',
          messageId: item.messageId,
          blocks: appendDelta(m.blocks, item.blockIndex, item.text),
        })),
      };
    case 'proposal':
      return {
        ...state,
        status: 'streaming',
        thread: updateLastAssistant(state, (m) => ({
          ...m,
          status: 'streaming',
          messageId: item.messageId,
          blocks: [
            ...m.blocks,
            { type: 'proposal', blockIndex: item.blockIndex, proposal: item.proposal },
          ],
        })),
      };
    case 'proposal-rejected':
      return {
        ...state,
        status: 'streaming',
        thread: updateLastAssistant(state, (m) => ({
          ...m,
          status: 'streaming',
          messageId: item.messageId,
          proposalsRejected: m.proposalsRejected + 1,
          blocks: [
            ...m.blocks,
            {
              type: 'proposal-rejected',
              blockIndex: item.blockIndex,
              userMessage: item.failure.userMessage,
            },
          ],
        })),
      };
    case 'done':
      return {
        ...state,
        status: 'done',
        quota: item.event.quota,
        thread: updateLastAssistant(state, (m) => ({
          ...m,
          status: 'complete',
          messageId: item.event.messageId,
          finishReason: item.event.finishReason,
          proposalsRejected: m.proposalsRejected + item.event.proposalsRejected,
        })),
      };
    case 'error':
      return failTurn(state, item.failure);
    case 'failure':
      if (item.failure.code === 'ABORTED') return cancelTurn(state);
      return failTurn(state, item.failure);
  }
}

function failTurn(state: PanelState, failure: AiFailure): PanelState {
  return {
    ...state,
    status: 'error',
    failure,
    thread: updateLastAssistant(state, (m) => ({ ...m, status: 'failed', failure })),
  };
}

function cancelTurn(state: PanelState): PanelState {
  return {
    ...state,
    status: 'cancelled',
    thread: updateLastAssistant(state, (m) => ({ ...m, status: 'cancelled' })),
  };
}

export function panelReducer(state: PanelState, event: PanelEvent): PanelState {
  if (event.type === 'CONFIGURE') {
    if (!event.enabled) return { ...initialPanelState(false, event.mode) };
    if (state.status === 'disabled' || state.mode !== event.mode)
      return initialPanelState(true, event.mode);
    return state;
  }
  if (state.status === 'disabled') return state;

  switch (event.type) {
    case 'REQUEST_REJECTED':
      return { ...state, composerError: event.failure };

    case 'SEND':
      if (!canSend(state.status)) return state;
      return {
        ...state,
        status: 'sending',
        failure: null,
        composerError: null,
        thread: [
          ...state.thread,
          { role: 'user', localId: event.userLocalId, text: event.text, intent: event.intent },
          {
            role: 'assistant',
            localId: event.assistantLocalId,
            intent: event.intent,
            messageId: null,
            status: 'pending',
            blocks: [],
            failure: null,
            finishReason: null,
            proposalsRejected: 0,
            origin: state.mode,
          },
        ],
      };

    case 'CONVERSATION_READY':
      return isBusy(state.status) ? { ...state, conversationId: event.conversationId } : state;

    case 'STREAM_ITEM':
      return isBusy(state.status) ? applyItem(state, event.item) : state;

    case 'FAILED':
      return isBusy(state.status) ? failTurn(state, event.failure) : state;

    case 'CANCEL':
      return isBusy(state.status) ? cancelTurn(state) : state;

    case 'DISMISS_ERROR':
      return state.status === 'error' ? { ...state, status: 'idle', failure: null } : state;

    case 'NEW_CONVERSATION':
      return isBusy(state.status) ? state : initialPanelState(true, state.mode);
  }
}
