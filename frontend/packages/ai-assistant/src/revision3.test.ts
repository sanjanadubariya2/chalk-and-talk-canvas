// Tests for the revision 3 fixes: CR-A6-2(b), R1, R6 (CR-A3-1), CC-4.
import { describe, expect, it } from 'vitest';
import * as publicApi from './index';
import { createHttpAiClient } from './client/http-client';
import type { AiHttpTransport } from './client/types';
import { AiClientError, problemToFailure } from './protocol/errors';
import { fixtureJson } from './test-support/fixtures';
import { parseProposal } from './validation/proposal-validation';

describe('CR-A6-2(b): demo client is not in the public entry point', () => {
  it('index.ts exports no demo client', () => {
    expect(Object.keys(publicApi)).not.toContain('createDemoAiClient');
    expect(Object.keys(publicApi)).not.toContain('DEMO_NOTICE');
  });
});

describe('R1: at most one proposal per message', () => {
  it('applies without an intent too', () => {
    const p = fixtureJson('proposal.table');
    expect(parseProposal(p, { priorProposalCount: 0 }).ok).toBe(true);
    expect(parseProposal(p, { priorProposalCount: 1 }).ok).toBe(false);
  });
});

describe('R6 / CR-A3-1: CSRF_INVALID', () => {
  it('maps to the session-expired message', () => {
    const f = problemToFailure(403, {
      type: 'https://chalkandtalk.app/problems/csrf-invalid',
      status: 403,
      code: 'CSRF_INVALID',
    });
    expect(f.code).toBe('CSRF_INVALID');
    expect(f.userMessage).toBe('Your session expired. Reload the page and try again.');
    expect(f.retryable).toBe(false);
  });
});

describe('CC-4: deleteConversation over HTTP', () => {
  const transport = (response: Response) => {
    const calls: Parameters<AiHttpTransport['request']>[0][] = [];
    const t: AiHttpTransport = {
      request: async (init) => {
        calls.push(init);
        return response;
      },
    };
    return { t, calls };
  };

  it('sends DELETE and accepts 204', async () => {
    const { t, calls } = transport(new Response(null, { status: 204 }));
    await createHttpAiClient({ transport: t }).deleteConversation('abc');
    expect(calls[0]).toMatchObject({ method: 'DELETE', path: '/ai/conversations/abc' });
  });

  it('maps 409 STREAM_IN_PROGRESS to the delete-specific message', async () => {
    const body = JSON.stringify({ status: 409, code: 'CONFLICT', reason: 'STREAM_IN_PROGRESS' });
    const { t } = transport(
      new Response(body, { status: 409, headers: { 'content-type': 'application/problem+json' } }),
    );
    const err = await createHttpAiClient({ transport: t })
      .deleteConversation('abc')
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AiClientError);
    expect((err as AiClientError).failure.userMessage).toBe(
      'Stop the current answer before deleting this conversation.',
    );
  });

  it('maps the contract fixture problem.conflict.delete-streaming', async () => {
    const { t } = transport(
      new Response(JSON.stringify(fixtureJson('problem.conflict.delete-streaming')), {
        status: 409,
        headers: { 'content-type': 'application/problem+json' },
      }),
    );
    const err = await createHttpAiClient({ transport: t })
      .deleteConversation('abc')
      .catch((e: unknown) => e);
    expect((err as AiClientError).failure).toMatchObject({
      status: 409,
      userMessage: 'Stop the current answer before deleting this conversation.',
    });
  });

  it('maps a 404 to the not-available message', async () => {
    const body = JSON.stringify({ status: 404, code: 'NOT_FOUND' });
    const { t } = transport(
      new Response(body, { status: 404, headers: { 'content-type': 'application/problem+json' } }),
    );
    const err = await createHttpAiClient({ transport: t })
      .deleteConversation('abc')
      .catch((e: unknown) => e);
    expect((err as AiClientError).failure.userMessage).toBe(
      'This conversation or board is no longer available.',
    );
  });
});
