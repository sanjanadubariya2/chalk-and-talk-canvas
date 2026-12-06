import { describe, expect, it, vi } from 'vitest';
import type { AiAssistantClient } from '../client/types';
import { AiClientError, clientFailure, problemToFailure } from '../protocol/errors';
import type { PostAiMessageRequest } from '../protocol/schemas';
import type { AiStreamItem } from '../sse/stream-decoder';
import { fixtureJson } from '../test-support/fixtures';
import { createAssistantSession } from './assistant-session';
import { initialPanelState, panelReducer, type PanelEvent, type PanelState } from './panel-machine';

const MSG = '0193a0c0-5a00-7c00-8a00-000000000011';
const delta = (text: string, blockIndex = 0): AiStreamItem => ({
  kind: 'delta',
  messageId: MSG,
  blockIndex,
  text,
});
const done: AiStreamItem = { kind: 'done', event: fixtureJson('event.done') as never };
const send: PanelEvent = {
  type: 'SEND',
  userLocalId: 'u1',
  assistantLocalId: 'a1',
  text: 'Hi',
  intent: 'EXPLAIN',
};
const run = (events: PanelEvent[], from: PanelState = initialPanelState(true, 'live')) =>
  events.reduce(panelReducer, from);
const lastAssistant = (s: PanelState) => s.thread.findLast((m) => m.role === 'assistant');

describe('panelReducer', () => {
  it('starts disabled when AI is off and ignores everything but CONFIGURE', () => {
    const s = run(
      [send, { type: 'STREAM_ITEM', item: delta('x') }],
      initialPanelState(false, 'live'),
    );
    expect(s.status).toBe('disabled');
    expect(s.thread).toEqual([]);
    expect(run([{ type: 'CONFIGURE', enabled: true, mode: 'live' }], s).status).toBe('idle');
  });

  it('goes idle → sending → streaming → done, assembling blocks', () => {
    const proposal = fixtureJson('proposal.table') as never;
    const s1 = run([send]);
    expect(s1.status).toBe('sending');
    const s2 = run(
      [
        { type: 'STREAM_ITEM', item: delta('Hello ') },
        { type: 'STREAM_ITEM', item: delta('world') },
      ],
      s1,
    );
    expect(s2.status).toBe('streaming');
    const s3 = run(
      [
        {
          type: 'STREAM_ITEM',
          item: { kind: 'proposal', messageId: MSG, blockIndex: 1, proposal },
        },
        { type: 'STREAM_ITEM', item: done },
      ],
      s2,
    );
    expect(s3.status).toBe('done');
    expect(s3.quota?.dailyTokenLimit).toBe(300000);
    expect(lastAssistant(s3)).toMatchObject({
      status: 'complete',
      finishReason: 'END_TURN',
      blocks: [
        { type: 'text', text: 'Hello world' },
        { type: 'proposal', proposal },
      ],
    });
  });

  it('cancels during streaming, keeps partial text, and ignores late items', () => {
    const s = run([
      send,
      { type: 'STREAM_ITEM', item: delta('Part') },
      { type: 'CANCEL' },
      { type: 'STREAM_ITEM', item: delta('late') },
      { type: 'STREAM_ITEM', item: done },
    ]);
    expect(s.status).toBe('cancelled');
    expect(lastAssistant(s)).toMatchObject({ status: 'cancelled', blocks: [{ text: 'Part' }] });
  });

  it('cancels while still sending', () => {
    expect(run([send, { type: 'CANCEL' }]).status).toBe('cancelled');
  });

  it.each<[string, PanelEvent]>([
    [
      'a stream error event',
      {
        type: 'STREAM_ITEM',
        item: {
          kind: 'error',
          event: fixtureJson('event.error') as never,
          failure: clientFailure('PROTOCOL_ERROR'),
        },
      },
    ],
    [
      'a client failure',
      {
        type: 'STREAM_ITEM',
        item: { kind: 'failure', failure: clientFailure('STREAM_INTERRUPTED') },
      },
    ],
    ['a pre-stream HTTP failure', { type: 'FAILED', failure: problemToFailure(503, null) }],
  ])('goes to error on %s, and DISMISS_ERROR returns to idle', (_: string, event: PanelEvent) => {
    const s = run([send, event]);
    expect(s.status).toBe('error');
    expect(lastAssistant(s)?.status).toBe('failed');
    expect(run([{ type: 'DISMISS_ERROR' }], s).status).toBe('idle');
  });

  it('treats an ABORTED failure item as cancelled', () => {
    expect(
      run([
        send,
        { type: 'STREAM_ITEM', item: { kind: 'failure', failure: clientFailure('ABORTED') } },
      ]).status,
    ).toBe('cancelled');
  });

  it('refuses a second SEND while busy, and allows one after done, cancelled or error', () => {
    const busy = run([send, send]);
    expect(busy.thread).toHaveLength(2);
    for (const end of [
      { type: 'STREAM_ITEM', item: done },
      { type: 'CANCEL' },
      { type: 'FAILED', failure: clientFailure('PROTOCOL_ERROR') },
    ] as PanelEvent[]) {
      expect(run([send, end, send]).status).toBe('sending');
    }
  });

  it('records composer validation errors without changing status, and tags demo replies', () => {
    const rejected = run([{ type: 'REQUEST_REJECTED', failure: clientFailure('PROTOCOL_ERROR') }]);
    expect(rejected.status).toBe('idle');
    expect(rejected.composerError).not.toBeNull();
    expect(lastAssistant(run([send], initialPanelState(true, 'demo')))?.origin).toBe('demo');
  });

  it('CONFIGURE(disabled) from any state disables and clears the panel', () => {
    expect(run([send, { type: 'CONFIGURE', enabled: false, mode: 'live' }])).toEqual(
      initialPanelState(false, 'live'),
    );
  });
});

// ---------------------------------------------------------------------------------------------

const request = fixtureJson('post-message.request.explain') as PostAiMessageRequest;
const noEvents = async function* (): AsyncGenerator<AiStreamItem> {
  // A stream that ends without events.
};

function fakeClient(
  stream: (signal: AbortSignal) => AsyncIterable<AiStreamItem>,
): AiAssistantClient & {
  createConversation: ReturnType<typeof vi.fn>;
} {
  return {
    mode: 'live',
    createConversation: vi.fn(async () => fixtureJson('create-conversation.response') as never),
    listConversations: vi.fn(),
    getConversation: vi.fn(),
    deleteConversation: vi.fn(async () => undefined),
    sendMessage: (_id, _req, opts) => stream(opts.signal ?? new AbortController().signal),
  };
}

function harness(client: AiAssistantClient, flush?: () => Promise<void>) {
  let state = initialPanelState(true, 'live');
  const session = createAssistantSession({
    client,
    getState: () => state,
    dispatch: (e) => (state = panelReducer(state, e)),
    ...(flush ? { flushPendingSave: flush } : {}),
  });
  return {
    session,
    get state() {
      return state;
    },
  };
}

describe('createAssistantSession', () => {
  it('creates the conversation on first send, then streams to done', async () => {
    const client = fakeClient(async function* () {
      yield delta('Hi');
      yield done;
    });
    const h = harness(client);
    expect(await h.session.send(request)).toBe(true);
    expect(h.state.status).toBe('done');
    expect(h.state.conversationId).toBe('0193a0c0-5a00-7c00-8a00-000000000001');
    await h.session.send(request);
    expect(client.createConversation).toHaveBeenCalledTimes(1);
  });

  it('does not send invalid input', async () => {
    const h = harness(fakeClient(noEvents));
    expect(await h.session.send({ ...request, text: '' })).toBe(false);
    expect(h.state.status).toBe('idle');
    expect(h.state.composerError?.userMessage).toBe('Type a message first.');
  });

  it('does not send when the autosave flush fails', async () => {
    const stream = vi.fn();
    const h = harness(fakeClient(stream), () => Promise.reject(new Error('offline')));
    await h.session.send(request);
    expect(h.state.status).toBe('error');
    expect(h.state.failure?.code).toBe('SAVE_FAILED');
    expect(stream).not.toHaveBeenCalled();
  });

  it('maps a pre-stream AiClientError to the error state', async () => {
    const failure = problemToFailure(429, {
      status: 429,
      code: 'RATE_LIMITED',
      limit: 'CONCURRENT_STREAMS',
    });
    const client = fakeClient(() => ({
      [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(new AiClientError(failure)) }),
    }));
    const h = harness(client);
    await h.session.send(request);
    expect(h.state.failure?.userMessage).toBe(
      'Another answer is still being written in a different tab.',
    );
  });

  it('cancel aborts the request signal immediately and keeps partial text', async () => {
    let seen: AbortSignal | undefined;
    let release!: () => void;
    const client = fakeClient(async function* (signal) {
      seen = signal;
      yield delta('Partial');
      await new Promise<void>((r) => (release = r));
      yield delta('never shown');
    });
    const h = harness(client);
    const sending = h.session.send(request);
    await vi.waitFor(() => expect(h.state.status).toBe('streaming'));
    h.session.cancel();
    expect(seen?.aborted).toBe(true);
    expect(h.state.status).toBe('cancelled');
    release();
    await sending;
    expect(lastAssistant(h.state)).toMatchObject({
      status: 'cancelled',
      blocks: [{ text: 'Partial' }],
    });
  });

  it('deleteConversation deletes on the server, then resets', async () => {
    const client = fakeClient(async function* () {
      yield done;
    });
    const h = harness(client);
    expect(await h.session.deleteConversation()).toBeNull(); // nothing to delete yet
    expect(client.deleteConversation).not.toHaveBeenCalled();
    await h.session.send(request);
    expect(await h.session.deleteConversation()).toBeNull();
    expect(client.deleteConversation).toHaveBeenCalledWith('0193a0c0-5a00-7c00-8a00-000000000001');
    expect(h.state.conversationId).toBeNull();
    expect(h.state.thread).toEqual([]);
  });

  it('deleteConversation reports a server failure and keeps the conversation', async () => {
    const client = fakeClient(async function* () {
      yield done;
    });
    const failure = problemToFailure(
      409,
      { status: 409, code: 'CONFLICT', reason: 'STREAM_IN_PROGRESS' },
      { operation: 'delete' },
    );
    client.deleteConversation = vi.fn(() => Promise.reject(new AiClientError(failure)));
    const h = harness(client);
    await h.session.send(request);
    expect((await h.session.deleteConversation())?.userMessage).toBe(
      'Stop the current answer before deleting this conversation.',
    );
    expect(h.state.conversationId).not.toBeNull();
  });
});
