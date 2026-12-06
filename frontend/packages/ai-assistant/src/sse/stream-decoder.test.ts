import { describe, expect, it } from 'vitest';
import { fixtureJson, fixtureText, randomByteChunks } from '../test-support/fixtures';
import { SseParser } from './sse-parser';
import { decodeCompleteStream, type AiStreamItem } from './stream-decoder';

const MSG = '0193a0c0-5a00-7c00-8a00-000000000011';
const decode = (text: string | Uint8Array[], intent?: Parameters<typeof decodeCompleteStream>[2]) =>
  decodeCompleteStream(typeof text === 'string' ? [text] : text, new SseParser(), intent);
const kinds = (items: AiStreamItem[]) => items.map((i) => i.kind);
const ev = (id: number, event: string, data: unknown) =>
  `id: ${id}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
const done = fixtureJson('event.done');

describe('AiStreamDecoder', () => {
  it('decodes the worked-example stream, and the proposal equals the §7.7 fixture', () => {
    const items = decode(fixtureText('stream.worked-example'), { intent: 'WORKED_EXAMPLE' });
    expect(kinds(items)).toEqual(['delta', 'delta', 'proposal', 'done']);
    const proposal = items[2];
    expect(proposal?.kind === 'proposal' && proposal.proposal).toEqual(
      fixtureJson('proposal.worked-example'),
    );
  });

  it('produces the same items for 100 random byte splits', () => {
    const text = fixtureText('stream.worked-example');
    const whole = decode(text);
    for (let seed = 1; seed <= 100; seed++)
      expect(decode(randomByteChunks(text, seed))).toEqual(whole);
  });

  it('turns a provider error event into a typed stream failure', () => {
    const items = decode(fixtureText('stream.provider-error'));
    expect(kinds(items)).toEqual(['delta', 'error']);
    const last = items[1];
    expect(last?.kind === 'error' && last.failure).toMatchObject({
      source: 'stream',
      code: 'AI_PROVIDER_UNAVAILABLE',
      retryable: true,
    });
  });

  it('ignores unknown event types and joins multi-line data', () => {
    const items = decode(fixtureText('stream.unknown-event-and-multiline'));
    expect(kinds(items)).toEqual(['delta', 'done']);
    expect(items[0]).toMatchObject({ text: 'Hello' });
  });

  it('rejects a known event that fails its schema with PROTOCOL_ERROR', () => {
    const items = decode(fixtureText('stream.invalid.delta-missing-text'));
    expect(items).toEqual([
      { kind: 'failure', failure: expect.objectContaining({ code: 'PROTOCOL_ERROR' }) },
    ]);
  });

  it('reports a stream with no terminal event as STREAM_INTERRUPTED', () => {
    const items = decode(fixtureText('stream.invalid.truncated'));
    expect(kinds(items)).toEqual(['delta', 'failure']);
    expect(items[1]).toMatchObject({ failure: { code: 'STREAM_INTERRUPTED', retryable: true } });
  });

  it.each([
    ['non-JSON data', 'id: 1\nevent: delta\ndata: {not json\n\n'],
    [
      'decreasing id',
      ev(2, 'delta', { messageId: MSG, blockIndex: 0, text: 'a' }) +
        ev(1, 'delta', { messageId: MSG, blockIndex: 0, text: 'b' }),
    ],
    [
      'decreasing blockIndex',
      ev(1, 'delta', { messageId: MSG, blockIndex: 1, text: 'a' }) +
        ev(2, 'delta', { messageId: MSG, blockIndex: 0, text: 'b' }),
    ],
    [
      'changed messageId',
      ev(1, 'delta', { messageId: MSG, blockIndex: 0, text: 'a' }) +
        ev(2, 'delta', { messageId: crypto.randomUUID(), blockIndex: 0, text: 'b' }),
    ],
    [
      'proposal on a text block',
      ev(1, 'delta', { messageId: MSG, blockIndex: 0, text: 'a' }) +
        ev(2, 'proposal', {
          messageId: MSG,
          blockIndex: 0,
          proposal: fixtureJson('proposal.table'),
        }),
    ],
  ])('raises PROTOCOL_ERROR for %s', (_: string, body: string) => {
    const items = decode(body);
    expect(items.at(-1)).toMatchObject({ kind: 'failure', failure: { code: 'PROTOCOL_ERROR' } });
  });

  it('hides an invalid proposal as PROPOSAL_INVALID and continues the stream', () => {
    const body =
      ev(1, 'delta', { messageId: MSG, blockIndex: 0, text: 'Here.' }) +
      ev(2, 'proposal', {
        messageId: MSG,
        blockIndex: 1,
        proposal: fixtureJson('proposal.invalid.bad-colour'),
      }) +
      ev(3, 'done', done);
    const items = decode(body);
    expect(kinds(items)).toEqual(['delta', 'proposal-rejected', 'done']);
  });

  it('applies the per-intent proposal rules (§9.10)', () => {
    const body = (proposal: unknown) =>
      ev(1, 'proposal', { messageId: MSG, blockIndex: 0, proposal }) + ev(2, 'done', done);
    expect(kinds(decode(body(fixtureJson('proposal.mind-map')), { intent: 'EXPLAIN' }))).toEqual([
      'proposal-rejected',
      'done',
    ]);
    expect(kinds(decode(body(fixtureJson('proposal.mind-map')), { intent: 'MIND_MAP' }))).toEqual([
      'proposal',
      'done',
    ]);
  });

  it('ignores anything after the terminal event', () => {
    const items = decode(
      ev(1, 'done', done) + ev(2, 'delta', { messageId: MSG, blockIndex: 0, text: 'late' }),
    );
    expect(kinds(items)).toEqual(['done']);
  });
});
