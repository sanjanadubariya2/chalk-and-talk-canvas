/**
 * Drives one assistant panel: validates, flushes autosave, creates the conversation on first
 * send, streams the reply into the reducer, and cancels through an AbortController.
 * Framework-free; the React hook in `ui/` is a thin wrapper.
 */
import type { AiAssistantClient } from '../client/types';
import { AiClientError, clientFailure, saveFailed } from '../protocol/errors';
import type { PostAiMessageRequest } from '../protocol/schemas';
import { validatePostMessageRequest } from '../validation/request-validation';
import { isBusy, type PanelEvent, type PanelState } from './panel-machine';

export interface AssistantSessionDeps {
  readonly client: AiAssistantClient;
  readonly getState: () => PanelState;
  readonly dispatch: (event: PanelEvent) => void;
  /**
   * Contract §4.4 "flush before send": resolves once pending autosave has reached the server,
   * so the page and selection the user sees exist there. Rejects if saving failed.
   * Provided by the shell from the engine's persistence adapter (A1-T4).
   */
  readonly flushPendingSave?: () => Promise<void>;
  readonly newLocalId?: () => string;
}

export interface AssistantSession {
  /** Returns false when nothing was sent (invalid input or a turn already running). */
  send(request: PostAiMessageRequest): Promise<boolean>;
  /** Stops the running turn immediately; the network request is aborted. */
  cancel(): void;
  /** Cancels any running turn (for unmount or navigation). */
  dispose(): void;
}

const defaultId = (): string => crypto.randomUUID();

export function createAssistantSession(deps: AssistantSessionDeps): AssistantSession {
  const newId = deps.newLocalId ?? defaultId;
  let controller: AbortController | null = null;

  const cancel = () => {
    if (!controller) return;
    controller.abort();
    controller = null;
    deps.dispatch({ type: 'CANCEL' });
  };

  return {
    cancel,
    dispose: cancel,

    async send(request) {
      const state = deps.getState();
      if (state.status === 'disabled' || isBusy(state.status)) return false;

      const checked = validatePostMessageRequest(request);
      if (!checked.ok) {
        deps.dispatch({ type: 'REQUEST_REJECTED', failure: checked.failure });
        return false;
      }
      const valid = checked.value;

      const own = new AbortController();
      controller = own;
      deps.dispatch({
        type: 'SEND',
        userLocalId: newId(),
        assistantLocalId: newId(),
        text: valid.text,
        intent: valid.intent,
      });

      const stillOwn = () => controller === own && !own.signal.aborted;

      try {
        if (deps.flushPendingSave) {
          try {
            await deps.flushPendingSave();
          } catch {
            if (stillOwn()) deps.dispatch({ type: 'FAILED', failure: saveFailed() });
            return true;
          }
        }
        if (!stillOwn()) return true;

        let conversationId = deps.getState().conversationId;
        if (conversationId === null) {
          const conversation = await deps.client.createConversation(
            { boardId: valid.context.boardId, lessonId: valid.context.lessonId },
            { signal: own.signal },
          );
          conversationId = conversation.id;
          if (!stillOwn()) return true;
          deps.dispatch({ type: 'CONVERSATION_READY', conversationId });
        }

        for await (const item of deps.client.sendMessage(conversationId, valid, {
          signal: own.signal,
        })) {
          if (!stillOwn()) break;
          deps.dispatch({ type: 'STREAM_ITEM', item });
        }
      } catch (error) {
        if (stillOwn()) {
          const failure =
            error instanceof AiClientError
              ? error.failure
              : clientFailure('STREAM_INTERRUPTED', String(error));
          deps.dispatch({ type: 'FAILED', failure });
        }
      } finally {
        if (controller === own) controller = null;
      }
      return true;
    },
  };
}
