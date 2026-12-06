/**
 * TEST FIXTURE: DEMO MODE CLIENT. NOT AI.
 *
 * Replays recorded fixtures from the AI contract (generated into `recordings.generated.ts`)
 * through the real SSE parser and stream decoder, so tests can drive the panel, validation and
 * preview flow without an AI server. It is not exported from the package (CR-A6-2(b)); no
 * application code can import it.
 *
 * Honesty rules (CLAUDE.md §4 "No fake functionality"):
 * - `mode` is always `'demo'`; the panel shows a permanent demo banner and labels every reply.
 * - Every reply text starts with a "Demo recording" notice.
 * - Replies never depend on what the user typed. For intents without a recording, the reply
 *   says so instead of inventing content.
 * - A demo client never enables the panel by itself; `features.ai` must be `true`.
 */
import type { AiAssistantClient } from '../../client/types';
import { AiClientError, clientFailure } from '../../protocol/errors';
import {
  CanvasProposalSchema,
  type AiConversation,
  type AiIntent,
  type CanvasProposal,
} from '../../protocol/schemas';
import { SseParser } from '../../sse/sse-parser';
import { AiStreamDecoder, type AiStreamItem } from '../../sse/stream-decoder';
import {
  validateCreateConversationRequest,
  validatePostMessageRequest,
} from '../../validation/request-validation';
import {
  RECORDED_DONE_EVENT,
  RECORDED_PROPOSALS,
  RECORDED_PROVIDER_ERROR_STREAM,
  RECORDED_WORKED_EXAMPLE_STREAM,
} from './recordings.generated';

export const DEMO_NOTICE =
  '**Demo recording.** This is a fixed example from the AI contract, not an AI answer.';

export interface DemoAiClientOptions {
  /** Delay between chunks, to make streaming visible. Default 40 ms; tests use 0. */
  readonly chunkDelayMs?: number;
  /** Current document revision, so demo proposals are built against it. Default 0. */
  readonly currentRevision?: () => number;
  readonly newId?: () => string;
  readonly now?: () => Date;
  /** Replays the recorded provider error instead, to demonstrate the error state. */
  readonly simulateProviderError?: boolean;
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (ms <= 0 || signal.aborted) return resolve();
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(t), resolve()), { once: true });
  });

function sseEvent(id: number, event: string, data: unknown): string {
  return `id: ${id}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

const NO_RECORDING: Partial<Record<AiIntent, string>> = {
  EXPLAIN: 'explanations',
  LESSON_NOTES: 'lesson notes',
  SUMMARIZE: 'summaries',
  WORKSHEET: 'worksheets',
  GENERAL: 'follow-up questions',
};

/** Builds the recorded stream for an intent. Message IDs come from the recordings. */
function recordingFor(intent: AiIntent, simulateError: boolean): string {
  if (simulateError) return RECORDED_PROVIDER_ERROR_STREAM;
  const done = RECORDED_DONE_EVENT as { messageId: string };
  const messageId = done.messageId;
  if (intent === 'WORKED_EXAMPLE') {
    return `: open\n\n${sseEvent(1, 'delta', { messageId, blockIndex: 0, text: `${DEMO_NOTICE}\n\n` })}${RECORDED_WORKED_EXAMPLE_STREAM.replace(
      /^: open\n\n/,
      '',
    ).replace(/^id: (\d+)$/gm, (_, n: string) => `id: ${Number(n) + 1}`)}`;
  }
  const proposal = RECORDED_PROPOSALS[intent];
  const text = proposal
    ? `${DEMO_NOTICE}\n\nThe recorded suggestion below shows how this action places content on the board.`
    : `${DEMO_NOTICE}\n\nDemo mode has no recording for ${NO_RECORDING[intent] ?? 'this action'}. Connect a server with a configured AI provider to use it.`;
  const events: [string, unknown][] = [['delta', { messageId, blockIndex: 0, text }]];
  if (proposal) events.push(['proposal', { messageId, blockIndex: 1, proposal }]);
  events.push(['done', RECORDED_DONE_EVENT]);
  return ': open\n\n' + events.map(([name, data], i) => sseEvent(i + 1, name, data)).join('');
}

/** Points a recorded proposal at the open board and page, with fresh IDs. */
function retarget(
  proposal: CanvasProposal,
  boardId: string,
  pageId: string,
  baseRevision: number,
  newId: () => string,
): CanvasProposal {
  return CanvasProposalSchema.parse({
    ...proposal,
    id: newId(),
    boardId,
    pageId,
    baseRevision,
    operations: proposal.operations.map((op) =>
      op.op === 'insert' ? { ...op, element: { ...op.element, id: newId(), pageId } } : op,
    ),
  });
}

export function createDemoAiClient(options: DemoAiClientOptions = {}): AiAssistantClient {
  const delay = options.chunkDelayMs ?? 40;
  const newId = options.newId ?? (() => crypto.randomUUID());
  const now = options.now ?? (() => new Date());
  const conversations = new Map<string, AiConversation>();

  return {
    mode: 'demo',

    async createConversation(request) {
      const checked = validateCreateConversationRequest(request);
      if (!checked.ok) throw new AiClientError(checked.failure);
      const at = now().toISOString();
      const conversation: AiConversation = {
        id: newId(),
        title: checked.value.title ?? 'Demo conversation',
        boardId: checked.value.boardId,
        lessonId: checked.value.lessonId ?? null,
        messageCount: 0,
        createdAt: at,
        updatedAt: at,
        messages: [],
      };
      conversations.set(conversation.id, conversation);
      return conversation;
    },

    async listConversations() {
      const items = [...conversations.values()].map((c) => ({
        id: c.id,
        title: c.title,
        boardId: c.boardId,
        lessonId: c.lessonId,
        messageCount: c.messageCount,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      }));
      return { items, page: 0, size: 20, totalItems: items.length };
    },

    async getConversation(id) {
      const conversation = conversations.get(id);
      if (!conversation)
        throw new AiClientError(clientFailure('PROTOCOL_ERROR', 'unknown demo conversation'));
      return conversation;
    },

    async deleteConversation(id) {
      conversations.delete(id);
    },

    sendMessage(_conversationId, request, opts) {
      return (async function* (): AsyncGenerator<AiStreamItem> {
        const checked = validatePostMessageRequest(request);
        if (!checked.ok) throw new AiClientError(checked.failure);
        const { intent, context } = checked.value;
        const signal = opts.signal ?? new AbortController().signal;

        const body = recordingFor(intent, options.simulateProviderError ?? false);
        const parser = new SseParser();
        const decoder = new AiStreamDecoder({ intent });
        // Replay in small chunks through the real parser, like a network stream.
        for (let i = 0; i < body.length; i += 64) {
          await sleep(delay, signal);
          if (signal.aborted) {
            yield { kind: 'failure', failure: clientFailure('ABORTED') };
            return;
          }
          for (const item of decoder.accept(parser.push(body.slice(i, i + 64)))) {
            yield item.kind === 'proposal'
              ? {
                  ...item,
                  proposal: retarget(
                    item.proposal,
                    context.boardId,
                    context.pageId,
                    options.currentRevision?.() ?? 0,
                    newId,
                  ),
                }
              : item;
          }
          if (decoder.terminated) return;
        }
        yield* decoder.accept(parser.end());
        yield* decoder.finish();
      })();
    },
  };
}
