/**
 * Turns raw SSE messages into validated AI stream items (contract §5.2, §5.4, §5.6).
 *
 * - Known events are validated with Zod. Invalid data is a terminal PROTOCOL_ERROR.
 * - Unknown event names are ignored (forward compatibility).
 * - `id` must increase, `blockIndex` must not decrease, `messageId` must not change, a block
 *   is either text or one proposal. Violations are PROTOCOL_ERROR.
 * - An invalid proposal is PROPOSAL_INVALID for that block only; the stream continues.
 * - Exactly one terminal event; anything after it is ignored. No terminal event at the end of
 *   the stream is STREAM_INTERRUPTED.
 */
import type { z } from 'zod';
import { clientFailure, type AiFailure } from '../protocol/errors';
import {
  DeltaEventSchema,
  DoneEventSchema,
  ErrorEventSchema,
  ProposalEventSchema,
  type AiIntent,
  type CanvasProposal,
  type DoneEvent,
  type ErrorEvent,
} from '../protocol/schemas';
import { parseProposal, type ProposalIssue } from '../validation/proposal-validation';
import type { SseMessage } from './sse-parser';

export type AiStreamItem =
  | {
      readonly kind: 'delta';
      readonly messageId: string;
      readonly blockIndex: number;
      readonly text: string;
    }
  | {
      readonly kind: 'proposal';
      readonly messageId: string;
      readonly blockIndex: number;
      readonly proposal: CanvasProposal;
    }
  | {
      readonly kind: 'proposal-rejected';
      readonly messageId: string;
      readonly blockIndex: number;
      readonly failure: AiFailure;
      readonly issues: readonly ProposalIssue[];
    }
  | { readonly kind: 'done'; readonly event: DoneEvent }
  | { readonly kind: 'error'; readonly event: ErrorEvent; readonly failure: AiFailure }
  /** A client-side terminal failure (PROTOCOL_ERROR or STREAM_INTERRUPTED). */
  | { readonly kind: 'failure'; readonly failure: AiFailure };

export interface StreamDecoderOptions {
  /** Intent of the message being answered; enables the per-intent proposal rules (§9.10). */
  readonly intent?: AiIntent;
}

type BlockKind = 'text' | 'proposal';

export class AiStreamDecoder {
  readonly #intent: AiIntent | undefined;
  #terminated = false;
  #lastId = 0;
  #lastBlockIndex = -1;
  #messageId: string | undefined;
  readonly #blocks = new Map<number, BlockKind>();
  #validProposals = 0;

  constructor(options: StreamDecoderOptions = {}) {
    this.#intent = options.intent;
  }

  /** True once a terminal item (done, error or failure) has been produced. */
  get terminated(): boolean {
    return this.#terminated;
  }

  accept(messages: readonly SseMessage[]): AiStreamItem[] {
    const out: AiStreamItem[] = [];
    for (const message of messages) {
      if (this.#terminated) break;
      if (message.kind === 'comment') continue;
      const item = this.#acceptEvent(message);
      if (item) out.push(item);
    }
    return out;
  }

  /** Call when the byte stream ends. */
  finish(): AiStreamItem[] {
    if (this.#terminated) return [];
    return [this.#fail('STREAM_INTERRUPTED', 'stream ended without a terminal event')];
  }

  #fail(code: 'PROTOCOL_ERROR' | 'STREAM_INTERRUPTED', detail: string): AiStreamItem {
    this.#terminated = true;
    return { kind: 'failure', failure: clientFailure(code, detail) };
  }

  #acceptEvent(message: Extract<SseMessage, { kind: 'event' }>): AiStreamItem | null {
    const { event } = message;
    if (event !== 'delta' && event !== 'proposal' && event !== 'done' && event !== 'error') {
      return null;
    }

    if (message.id !== undefined) {
      const id = /^\d+$/.test(message.id) ? Number(message.id) : Number.NaN;
      if (!Number.isSafeInteger(id) || id <= this.#lastId) {
        return this.#fail('PROTOCOL_ERROR', `event id "${message.id}" is not increasing`);
      }
      this.#lastId = id;
    }

    let json: unknown;
    try {
      json = JSON.parse(message.data);
    } catch {
      return this.#fail('PROTOCOL_ERROR', `${event} data is not JSON`);
    }

    switch (event) {
      case 'delta': {
        const parsed = this.#parse(DeltaEventSchema, json, event);
        if ('failure' in parsed) return parsed.failure;
        const data = parsed.data;
        const err = this.#checkBlock(data.messageId, data.blockIndex, 'text');
        if (err) return err;
        return {
          kind: 'delta',
          messageId: data.messageId,
          blockIndex: data.blockIndex,
          text: data.text,
        };
      }
      case 'proposal': {
        const parsed = this.#parse(ProposalEventSchema, json, event);
        if ('failure' in parsed) return parsed.failure;
        const data = parsed.data;
        const err = this.#checkBlock(data.messageId, data.blockIndex, 'proposal');
        if (err) return err;
        const checked = parseProposal(data.proposal, {
          ...(this.#intent === undefined ? {} : { intent: this.#intent }),
          priorProposalCount: this.#validProposals,
        });
        if (!checked.ok) {
          return {
            kind: 'proposal-rejected',
            messageId: data.messageId,
            blockIndex: data.blockIndex,
            failure: clientFailure('PROPOSAL_INVALID'),
            issues: checked.issues,
          };
        }
        this.#validProposals++;
        return {
          kind: 'proposal',
          messageId: data.messageId,
          blockIndex: data.blockIndex,
          proposal: checked.value,
        };
      }
      case 'done': {
        const parsed = this.#parse(DoneEventSchema, json, event);
        if ('failure' in parsed) return parsed.failure;
        const data = parsed.data;
        if (this.#messageId !== undefined && data.messageId !== this.#messageId) {
          return this.#fail('PROTOCOL_ERROR', 'messageId changed');
        }
        this.#terminated = true;
        return { kind: 'done', event: data };
      }
      case 'error': {
        const parsed = this.#parse(ErrorEventSchema, json, event);
        if ('failure' in parsed) return parsed.failure;
        const data = parsed.data;
        this.#terminated = true;
        return {
          kind: 'error',
          event: data,
          failure: {
            source: 'stream',
            code: data.code,
            userMessage: data.message,
            retryable: data.retryable,
            requestId: data.requestId,
            usage: data.usage,
          },
        };
      }
    }
  }

  #parse<S extends z.ZodType>(
    schema: S,
    json: unknown,
    event: string,
  ): { readonly data: z.infer<S> } | { readonly failure: AiStreamItem } {
    const result = schema.safeParse(json);
    if (result.success) return { data: result.data };
    const first = result.error.issues[0];
    const where = first ? ` at ${first.path.join('.')}: ${first.message}` : '';
    return { failure: this.#fail('PROTOCOL_ERROR', `${event} data failed validation${where}`) };
  }

  #checkBlock(messageId: string, blockIndex: number, kind: BlockKind): AiStreamItem | null {
    if (this.#messageId === undefined) this.#messageId = messageId;
    else if (messageId !== this.#messageId)
      return this.#fail('PROTOCOL_ERROR', 'messageId changed');

    if (blockIndex < this.#lastBlockIndex) {
      return this.#fail('PROTOCOL_ERROR', `blockIndex decreased to ${blockIndex}`);
    }
    const existing = this.#blocks.get(blockIndex);
    if (existing === 'proposal' || (existing === 'text' && kind === 'proposal')) {
      return this.#fail('PROTOCOL_ERROR', `block ${blockIndex} already holds ${existing}`);
    }
    this.#blocks.set(blockIndex, kind);
    this.#lastBlockIndex = blockIndex;
    return null;
  }
}

/** Convenience for tests and the demo client: decode a complete stream body. */
export function decodeCompleteStream(
  chunks: Iterable<Uint8Array | string>,
  parser: { push(c: Uint8Array | string): SseMessage[]; end(): SseMessage[] },
  options: StreamDecoderOptions = {},
): AiStreamItem[] {
  const decoder = new AiStreamDecoder(options);
  const items: AiStreamItem[] = [];
  for (const chunk of chunks) items.push(...decoder.accept(parser.push(chunk)));
  items.push(...decoder.accept(parser.end()));
  items.push(...decoder.finish());
  return items;
}
