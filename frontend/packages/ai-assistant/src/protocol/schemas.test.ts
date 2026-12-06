import { describe, expect, it } from 'vitest';
import { fixtureJson, fixtureNames, isInvalidFixture } from '../test-support/fixtures';
import { problemToFailure } from './errors';
import {
  AiConversationPageSchema,
  AiConversationSchema,
  CreateAiConversationRequestSchema,
  DeltaEventSchema,
  DoneEventSchema,
  ErrorEventSchema,
  PostAiMessageRequestSchema,
  ProblemDetailSchema,
} from './schemas';

describe('contract fixtures', () => {
  it('include every fixture family from contract §17', () => {
    const names = fixtureNames();
    for (const prefix of ['post-message.request.', 'event.', 'stream.', 'proposal.', 'problem.']) {
      expect(names.some((n) => n.startsWith(prefix))).toBe(true);
    }
    expect(names).toContain('proposal.mind-map');
    expect(names).toContain('proposal.table');
  });

  it.each(fixtureNames().filter((n) => n.startsWith('post-message.request.')))(
    '%s',
    (name: string) => {
      expect(PostAiMessageRequestSchema.safeParse(fixtureJson(name)).success).toBe(
        !isInvalidFixture(name),
      );
    },
  );

  it('parse the conversation DTOs', () => {
    expect(
      CreateAiConversationRequestSchema.parse(fixtureJson('create-conversation.request')),
    ).toBeTruthy();
    expect(
      AiConversationSchema.parse(fixtureJson('create-conversation.response')).messages,
    ).toEqual([]);
    expect(
      AiConversationPageSchema.parse(fixtureJson('list-conversations.response')).items,
    ).toHaveLength(2);
    expect(
      AiConversationSchema.parse(fixtureJson('get-conversation.response')).messages,
    ).toHaveLength(2);
  });

  it('parse the event payloads', () => {
    expect(DeltaEventSchema.parse(fixtureJson('event.delta')).blockIndex).toBe(0);
    expect(DoneEventSchema.parse(fixtureJson('event.done')).finishReason).toBe('END_TURN');
    expect(ErrorEventSchema.parse(fixtureJson('event.error')).retryable).toBe(true);
  });

  it.each(fixtureNames().filter((n) => n.startsWith('problem.')))(
    '%s parses as problem details',
    (name: string) => {
      expect(ProblemDetailSchema.safeParse(fixtureJson(name)).success).toBe(true);
    },
  );
});

describe('PostAiMessageRequestSchema', () => {
  const base = fixtureJson('post-message.request.explain') as Record<string, unknown>;

  it('rejects unknown fields, as the server does', () => {
    expect(PostAiMessageRequestSchema.safeParse({ ...base, documentContent: 'x' }).success).toBe(
      false,
    );
  });

  it('rejects empty, whitespace-only and over-long text', () => {
    expect(PostAiMessageRequestSchema.safeParse({ ...base, text: '   ' }).success).toBe(false);
    expect(PostAiMessageRequestSchema.safeParse({ ...base, text: 'a'.repeat(4001) }).success).toBe(
      false,
    );
    expect(
      PostAiMessageRequestSchema.safeParse({ ...base, text: ` ${'a'.repeat(4000)} ` }).success,
    ).toBe(true);
  });

  it('enforces questionCount ranges per intent', () => {
    const withCount = (intent: string, questionCount: number) =>
      PostAiMessageRequestSchema.safeParse({ ...base, intent, options: { questionCount } }).success;
    expect(withCount('PRACTICE_QUESTIONS', 10)).toBe(true);
    expect(withCount('PRACTICE_QUESTIONS', 11)).toBe(false);
    expect(withCount('WORKSHEET', 20)).toBe(true);
    expect(withCount('WORKSHEET', 0)).toBe(false);
    expect(withCount('TABLE', 3)).toBe(false);
  });

  it('rejects duplicate or too many selected IDs and out-of-range placement', () => {
    const ctx = base.context as Record<string, unknown>;
    const id = '0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e11';
    const withCtx = (patch: Record<string, unknown>) =>
      PostAiMessageRequestSchema.safeParse({ ...base, context: { ...ctx, ...patch } }).success;
    expect(withCtx({ selectedElementIds: [id, id] })).toBe(false);
    expect(
      withCtx({ selectedElementIds: Array.from({ length: 201 }, () => crypto.randomUUID()) }),
    ).toBe(false);
    expect(
      PostAiMessageRequestSchema.safeParse({
        ...base,
        options: { placement: { x: 1_000_001, y: 0 } },
      }).success,
    ).toBe(false);
  });
});

describe('problemToFailure (§10.1 messages)', () => {
  const problem = (name: string) => ProblemDetailSchema.parse(fixtureJson(name));

  it('maps rate limits with the retry time', () => {
    const f = problemToFailure(429, problem('problem.rate-limited.per-minute'));
    expect(f.userMessage).toBe("You're sending messages quickly. Try again in 23 seconds.");
    expect(f.retryable).toBe(true);
  });

  it('maps the daily quota with a local reset time', () => {
    const f = problemToFailure(429, problem('problem.rate-limited.daily'), {
      formatTime: () => '01:00',
    });
    expect(f.userMessage).toBe("You've reached today's AI limit. It resets at 01:00.");
    expect(f.retryable).toBe(false);
  });

  it('maps feature-disabled, conflict, selection and not-found problems', () => {
    expect(problemToFailure(503, problem('problem.feature-disabled')).userMessage).toBe(
      'AI assistant is not configured on this server.',
    );
    expect(problemToFailure(409, problem('problem.conflict.stream-in-progress')).userMessage).toBe(
      'Wait for the current answer to finish, or stop it.',
    );
    expect(problemToFailure(400, problem('problem.validation.selection')).userMessage).toBe(
      'Your selection changed before it was sent. Please try again.',
    );
    expect(problemToFailure(404, problem('problem.not-found')).userMessage).toBe(
      'This conversation or board is no longer available.',
    );
  });

  it('never shows server detail text for unknown problems', () => {
    const f = problemToFailure(500, { status: 500, detail: 'NullPointerException at Foo.java:12' });
    expect(f.userMessage).toBe('Something went wrong. Please try again.');
    expect(problemToFailure(403, null).userMessage).toBe(
      'Your session expired. Reload the page and try again.',
    );
  });
});
