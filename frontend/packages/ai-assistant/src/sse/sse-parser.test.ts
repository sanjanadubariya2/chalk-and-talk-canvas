import { describe, expect, it } from 'vitest';
import { fixtureText, randomByteChunks, randomChunks } from '../test-support/fixtures';
import { SseParser, type SseMessage } from './sse-parser';

function parseAll(chunks: (string | Uint8Array)[]): SseMessage[] {
  const p = new SseParser();
  return [...chunks.flatMap((c) => p.push(c)), ...p.end()];
}

describe('SseParser', () => {
  it('parses the worked-example transcript', () => {
    const msgs = parseAll([fixtureText('stream.worked-example')]);
    const events = msgs.filter((m) => m.kind === 'event');
    expect(events.map((e) => (e.kind === 'event' ? e.event : ''))).toEqual([
      'delta',
      'delta',
      'proposal',
      'done',
    ]);
    expect(
      msgs.filter((m) => m.kind === 'comment').map((m) => (m.kind === 'comment' ? m.text : '')),
    ).toEqual(['open', 'keep-alive']);
  });

  it.each(['stream.worked-example', 'stream.provider-error', 'stream.unknown-event-and-multiline'])(
    'gives identical output for %s however the bytes are split',
    (name: string) => {
      const text = fixtureText(name);
      const whole = parseAll([text]);
      for (let seed = 1; seed <= 50; seed++) {
        expect(parseAll(randomChunks(text, seed))).toEqual(whole);
        expect(parseAll(randomByteChunks(text, seed))).toEqual(whole);
      }
    },
  );

  it('joins multiple data lines with a newline', () => {
    const [event] = parseAll(['data: a\ndata: b\n\n']);
    expect(event).toEqual({ kind: 'event', event: 'message', data: 'a\nb', id: undefined });
  });

  it('accepts CRLF and CR line endings, including CRLF split across chunks', () => {
    const expected = [{ kind: 'event', event: 'delta', data: 'x', id: '1' }];
    expect(parseAll(['id: 1\r\nevent: delta\r\ndata: x\r\n\r\n'])).toEqual(expected);
    expect(parseAll(['id: 1\revent: delta\rdata: x\r\r'])).toEqual(expected);
    expect(parseAll(['id: 1\r', '\nevent: delta\r', '\ndata: x\r', '\n\r', '\n'])).toEqual(
      expected,
    );
  });

  it('decodes UTF-8 split inside a multi-byte character', () => {
    const bytes = new TextEncoder().encode('data: ½ × ✓\n\n');
    const chunks = Array.from(bytes, (b) => Uint8Array.of(b));
    expect(parseAll(chunks)).toEqual([
      { kind: 'event', event: 'message', data: '½ × ✓', id: undefined },
    ]);
  });

  it('strips a leading BOM, an optional single space, and ignores unknown fields and retry', () => {
    expect(parseAll(['﻿data:no-space\nretry: 10\nfoo: bar\n\n'])).toEqual([
      { kind: 'event', event: 'message', data: 'no-space', id: undefined },
    ]);
    expect(parseAll(['data:  two\n\n'])[0]).toMatchObject({ data: ' two' });
  });

  it('discards an event without its terminating blank line at end of stream', () => {
    expect(parseAll(['id: 1\nevent: delta\ndata: partial\n'])).toEqual([]);
    expect(parseAll(['event: delta\n\n'])).toEqual([]);
  });
});
