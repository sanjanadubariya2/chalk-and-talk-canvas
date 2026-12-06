/**
 * Incremental Server-Sent Events parser (WHATWG HTML "event stream interpretation").
 *
 * Accepts everything the specification allows (contract §5.1): chunk boundaries anywhere,
 * including inside a UTF-8 sequence and between `\r` and `\n`; `\r\n`, `\r` and `\n` line
 * endings; several `data:` lines joined with `\n`; an optional single space after the colon;
 * comments; and unknown fields, which are ignored. It knows nothing about the AI protocol.
 */

export type SseMessage =
  | {
      readonly kind: 'event';
      /** The `event:` field, or `"message"` when absent. */
      readonly event: string;
      readonly data: string;
      /** The `id:` field set inside this event block, if any. */
      readonly id: string | undefined;
    }
  | { readonly kind: 'comment'; readonly text: string };

export class SseParser {
  readonly #decoder = new TextDecoder('utf-8');
  #buffer = '';
  #sawFirstChunk = false;
  #eventType = '';
  #data: string[] = [];
  #id: string | undefined;
  #ended = false;

  /** Feeds a chunk and returns the messages it completed. */
  push(chunk: Uint8Array | string): SseMessage[] {
    if (this.#ended) return [];
    let text = typeof chunk === 'string' ? chunk : this.#decoder.decode(chunk, { stream: true });
    if (!this.#sawFirstChunk && text.length > 0) {
      this.#sawFirstChunk = true;
      if (text.startsWith('﻿')) text = text.slice(1);
    }
    this.#buffer += text;
    return this.#drain(false);
  }

  /**
   * Signals end of stream. A trailing event without its blank line is discarded, as the
   * specification requires, so a truncated stream never produces a half-received event.
   */
  end(): SseMessage[] {
    if (this.#ended) return [];
    this.#buffer += this.#decoder.decode();
    const out = this.#drain(true);
    this.#ended = true;
    this.#resetEvent();
    return out;
  }

  #drain(final: boolean): SseMessage[] {
    const out: SseMessage[] = [];
    let start = 0;
    const buf = this.#buffer;
    for (let i = 0; i < buf.length; i++) {
      const ch = buf.charCodeAt(i);
      if (ch !== 10 && ch !== 13) continue;
      if (ch === 13 && i === buf.length - 1 && !final) {
        // A lone CR at the end of the chunk may be the first half of CRLF: wait for more.
        break;
      }
      this.#processLine(buf.slice(start, i), out);
      if (ch === 13 && buf.charCodeAt(i + 1) === 10) i++;
      start = i + 1;
    }
    this.#buffer = buf.slice(start);
    if (final && this.#buffer.length > 0) {
      // A final line without a line ending is processed, but the event it belongs to is
      // only dispatched by a blank line, so it cannot complete an event on its own.
      this.#processLine(this.#buffer, out);
      this.#buffer = '';
    }
    return out;
  }

  #processLine(line: string, out: SseMessage[]): void {
    if (line === '') {
      this.#dispatch(out);
      return;
    }
    if (line.startsWith(':')) {
      out.push({ kind: 'comment', text: line.slice(1).replace(/^ /, '') });
      return;
    }
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);

    switch (field) {
      case 'event':
        this.#eventType = value;
        break;
      case 'data':
        this.#data.push(value);
        break;
      case 'id':
        if (!value.includes('\u0000')) this.#id = value;
        break;
      default:
        // `retry` and unknown fields are ignored (the server never sends `retry`, §5.1).
        break;
    }
  }

  #dispatch(out: SseMessage[]): void {
    if (this.#data.length > 0) {
      out.push({
        kind: 'event',
        event: this.#eventType === '' ? 'message' : this.#eventType,
        data: this.#data.join('\n'),
        id: this.#id,
      });
    }
    this.#resetEvent();
  }

  #resetEvent(): void {
    this.#eventType = '';
    this.#data = [];
    this.#id = undefined;
  }
}
