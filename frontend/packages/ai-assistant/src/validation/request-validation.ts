/**
 * Client-side request validation. It applies the same rules as the server's `400
 * VALIDATION_FAILED` (contract §3.4), so the composer can explain a problem without a round
 * trip. The server remains the authority; this is a convenience, not a security control.
 */
import type { z } from 'zod';
import type { AiFailure, FieldError } from '../protocol/errors';
import {
  CreateAiConversationRequestSchema,
  PostAiMessageRequestSchema,
  type CreateAiConversationRequest,
  type PostAiMessageRequest,
} from '../protocol/schemas';

export type RequestCheck<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly failure: AiFailure & { source: 'request' } };

const FRIENDLY: Record<string, string> = {
  'context.selectedElementIds':
    'You can send at most 200 selected items. Select fewer and try again.',
  'context.boardId': 'Open a board to use the assistant.',
  'context.pageId': 'Open a page to use the assistant.',
  intent: 'Choose what you want the assistant to do.',
};

function toFieldErrors(error: z.ZodError): FieldError[] {
  return error.issues.map((issue) => {
    const field = issue.path
      .map((p, i) => (typeof p === 'number' ? `[${p}]` : `${i === 0 ? '' : '.'}${String(p)}`))
      .join('');
    const friendlyKey = Object.keys(FRIENDLY).find((k) => field === k || field.startsWith(`${k}[`));
    const message =
      issue.code === 'custom'
        ? issue.message
        : friendlyKey
          ? (FRIENDLY[friendlyKey] ?? issue.message)
          : issue.message;
    return { field, message };
  });
}

function invalid(error: z.ZodError): { ok: false; failure: AiFailure & { source: 'request' } } {
  const fieldErrors = toFieldErrors(error);
  return {
    ok: false,
    failure: {
      source: 'request',
      code: 'REQUEST_INVALID',
      userMessage: fieldErrors[0]?.message ?? 'Please check your message and try again.',
      retryable: false,
      fieldErrors,
    },
  };
}

/** Validates and normalises (trims `text`) a message request. */
export function validatePostMessageRequest(input: unknown): RequestCheck<PostAiMessageRequest> {
  const result = PostAiMessageRequestSchema.safeParse(input);
  if (!result.success) return invalid(result.error);
  return { ok: true, value: { ...result.data, text: result.data.text.trim() } };
}

/** Validates and normalises (trims `title`) a create-conversation request. */
export function validateCreateConversationRequest(
  input: unknown,
): RequestCheck<CreateAiConversationRequest> {
  const result = CreateAiConversationRequestSchema.safeParse(input);
  if (!result.success) return invalid(result.error);
  const { title, ...rest } = result.data;
  return { ok: true, value: title === undefined ? rest : { ...rest, title: title.trim() } };
}
