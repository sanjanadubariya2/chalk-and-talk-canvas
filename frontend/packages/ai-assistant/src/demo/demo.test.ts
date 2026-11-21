import { describe, expect, it } from 'vitest';
import type { PostAiMessageRequest } from '../protocol/schemas';
import type { AiStreamItem } from '../sse/stream-decoder';
import { fixtureJson, fixtureText } from '../test-support/fixtures';
import {
  RECORDED_DONE_EVENT,
  RECORDED_PROPOSALS,
  RECORDED_PROVIDER_ERROR_STREAM,
  RECORDED_WORKED_EXAMPLE_STREAM,
} from './recordings.generated';
import { DEMO_NOTICE, createDemoAiClient } from './demo-client';

const OTHER_BOARD = '0193b000-0000-7000-8000-000000000001';
const OTHER_PAGE = '0193b000-0000-7000-8000-000000000002';

async function reply(intent: PostAiMessageRequest['intent']): Promise<AiStreamItem[]> {
  const base = fixtureJson('post-message.request.general') as PostAiMessageRequest;
  const client = createDemoAiClient({ chunkDelayMs: 0, currentRevision: () => 5 });
  const req = {
    ...base,
    intent,
    context: { ...base.context, boardId: OTHER_BOARD, pageId: OTHER_PAGE },
  };
  const out: AiStreamItem[] = [];
  for await (const item of client.sendMessage('c', req, {})) out.push(item);
  return out;
}

describe('demo recordings', () => {
  // Compared by value, so formatting of the generated file does not matter.
  // On failure, run: node scripts/generate-demo-recordings.mjs
  it('match the contract fixtures', () => {
    expect(RECORDED_WORKED_EXAMPLE_STREAM).toBe(fixtureText('stream.worked-example'));
    expect(RECORDED_PROVIDER_ERROR_STREAM).toBe(fixtureText('stream.provider-error'));
    expect(RECORDED_DONE_EVENT).toEqual(fixtureJson('event.done'));
    expect(RECORDED_PROPOSALS).toEqual({
      PRACTICE_QUESTIONS: fixtureJson('proposal.practice-questions'),
      MIND_MAP: fixtureJson('proposal.mind-map'),
      TABLE: fixtureJson('proposal.table'),
    });
  });
});

describe('createDemoAiClient', () => {
  it('always reports demo mode', () => {
    expect(createDemoAiClient().mode).toBe('demo');
  });

  it('starts every reply with the demo notice', async () => {
    for (const intent of ['WORKED_EXAMPLE', 'EXPLAIN', 'TABLE'] as const) {
      const first = (await reply(intent))[0];
      expect(first?.kind === 'delta' && first.text.startsWith(DEMO_NOTICE)).toBe(true);
    }
  });

  it('says it has no recording rather than inventing an answer', async () => {
    const items = await reply('SUMMARIZE');
    expect(items.map((i) => i.kind)).toEqual(['delta', 'done']);
    expect(items[0]?.kind === 'delta' && items[0].text).toMatch(/no recording for summaries/);
  });

  it('retargets recorded proposals to the open board with fresh IDs', async () => {
    const proposal = (await reply('MIND_MAP')).find((i) => i.kind === 'proposal');
    if (proposal?.kind !== 'proposal') throw new Error('expected a proposal');
    expect(proposal.proposal).toMatchObject({
      boardId: OTHER_BOARD,
      pageId: OTHER_PAGE,
      baseRevision: 5,
    });
    const original = fixtureJson('proposal.mind-map') as { id: string };
    expect(proposal.proposal.id).not.toBe(original.id);
    for (const op of proposal.proposal.operations) {
      if (op.op === 'insert') expect(op.element.pageId).toBe(OTHER_PAGE);
    }
  });

  it('can replay the recorded provider error', async () => {
    const client = createDemoAiClient({ chunkDelayMs: 0, simulateProviderError: true });
    const items: AiStreamItem[] = [];
    for await (const i of client.sendMessage(
      'c',
      fixtureJson('post-message.request.explain') as never,
      {},
    ))
      items.push(i);
    expect(items.at(-1)?.kind).toBe('error');
  });
});
