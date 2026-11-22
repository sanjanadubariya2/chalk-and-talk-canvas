/**
 * One error model for the assistant (contract §5.6, §10.1, §10.2).
 * Every failure carries a fixed, user-facing message. Server or provider text is never shown,
 * except validation field messages, which the contract defines as user-facing.
 */
import type { AiStreamErrorCode, AiUsage, ProblemDetail } from './schemas';

export type ClientErrorCode =
  'STREAM_INTERRUPTED' | 'PROTOCOL_ERROR' | 'PROPOSAL_INVALID' | 'ABORTED';

export interface FieldError {
  readonly field: string;
  readonly message: string;
}

export type AiFailure =
  /** Raised by this package (§5.6). */
  | {
      readonly source: 'client';
      readonly code: ClientErrorCode;
      readonly userMessage: string;
      readonly retryable: boolean;
      /** Developer detail for logs. Never rendered. */
      readonly detail?: string;
    }
  /** The request was rejected before sending, by client-side validation. */
  | {
      readonly source: 'request';
      readonly code: 'REQUEST_INVALID';
      readonly userMessage: string;
      readonly retryable: false;
      readonly fieldErrors: readonly FieldError[];
    }
  /** A pre-stream HTTP problem response (§10.1). */
  | {
      readonly source: 'http';
      readonly status: number;
      readonly code: string;
      readonly userMessage: string;
      readonly retryable: boolean;
      readonly retryAfterSeconds?: number;
      readonly requestId?: string;
      readonly fieldErrors: readonly FieldError[];
    }
  /** A terminal `error` event inside the stream (§10.2). */
  | {
      readonly source: 'stream';
      readonly code: AiStreamErrorCode;
      readonly userMessage: string;
      readonly retryable: boolean;
      readonly requestId: string;
      readonly usage: AiUsage | null;
    }
  /** Something outside the AI request failed, for example the autosave flush (§4.4). */
  | {
      readonly source: 'precondition';
      readonly code: 'SAVE_FAILED';
      readonly userMessage: string;
      readonly retryable: true;
    };

/** Thrown by clients so that callers can `catch` one type. */
export class AiClientError extends Error {
  readonly failure: AiFailure;
  constructor(failure: AiFailure) {
    super(`${failure.source}:${failure.code}`);
    this.name = 'AiClientError';
    this.failure = failure;
  }
}

export const CLIENT_MESSAGES: Record<ClientErrorCode, string> = {
  STREAM_INTERRUPTED: 'The connection was lost before the answer finished. Please try again.',
  PROTOCOL_ERROR: 'The assistant sent a response this app could not read. Please try again.',
  PROPOSAL_INVALID: 'This suggestion could not be applied safely, so it was hidden.',
  ABORTED: 'Stopped',
};

export function clientFailure(code: ClientErrorCode, detail?: string): AiFailure {
  return {
    source: 'client',
    code,
    userMessage: CLIENT_MESSAGES[code],
    retryable: code === 'STREAM_INTERRUPTED' || code === 'PROTOCOL_ERROR',
    ...(detail === undefined ? {} : { detail }),
  };
}

export const SAVE_FAILED_MESSAGE =
  'Your latest changes are not saved yet, so the assistant cannot see them. Save the board and try again.';

export function saveFailed(): AiFailure {
  return {
    source: 'precondition',
    code: 'SAVE_FAILED',
    userMessage: SAVE_FAILED_MESSAGE,
    retryable: true,
  };
}

/** Fixed in-stream messages (§10.2). Used only if the server's message is empty. */
export const STREAM_FALLBACK_MESSAGES: Record<AiStreamErrorCode, string> = {
  AI_PROVIDER_UNAVAILABLE:
    'The AI service is not responding right now. Please try again in a minute.',
  AI_TIMEOUT: 'The answer took too long. Try a shorter or simpler request.',
  AI_CONTENT_BLOCKED: "The assistant can't help with this request. Try rephrasing it.",
  AI_OUTPUT_INVALID: "The assistant's answer couldn't be used. Please try again.",
  INTERNAL_ERROR: 'Something went wrong. Please try again.',
};

export const FEATURE_DISABLED_MESSAGE = 'AI assistant is not configured on this server.';
const GENERIC = 'Something went wrong. Please try again.';

export interface ProblemMappingOptions {
  /** Formats `resetsAt` for the daily-quota message in the user's local time. */
  readonly formatTime?: (iso: string) => string;
  /** The request that failed. `delete` changes the `STREAM_IN_PROGRESS` message (CC-4). */
  readonly operation?: 'send' | 'delete' | 'read';
}

const defaultFormatTime = (iso: string): string =>
  new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

/** Maps a pre-stream response to a failure with the §10.1 message. `problem` is null when the body was not problem+json. */
export function problemToFailure(
  status: number,
  problem: ProblemDetail | null,
  options: ProblemMappingOptions = {},
): AiFailure {
  const code = problem?.code ?? (status === 403 ? 'FORBIDDEN' : `HTTP_${status}`);
  const fieldErrors = problem?.errors ?? [];
  const retryAfter = problem?.retryAfterSeconds;
  const formatTime = options.formatTime ?? defaultFormatTime;

  let userMessage = GENERIC;
  let retryable = status >= 500;

  if (status === 401) {
    userMessage = 'Please sign in again to use the assistant.';
  } else if (status === 403 || code === 'CSRF_INVALID') {
    // CR-A3-1: `CSRF_INVALID`. `@cat/api-client` re-primes the token and retries once, so this
    // is reached only when the retry also failed.
    userMessage = 'Your session expired. Reload the page and try again.';
  } else if (code === 'FEATURE_DISABLED') {
    userMessage = FEATURE_DISABLED_MESSAGE;
    retryable = false;
  } else if (code === 'UNSUPPORTED_MEDIA_TYPE') {
    userMessage = 'Something went wrong sending your message.';
  } else if (code === 'PAYLOAD_TOO_LARGE') {
    userMessage = 'That message is too long.';
  } else if (code === 'NOT_FOUND') {
    userMessage = 'This conversation or board is no longer available.';
  } else if (code === 'VALIDATION_FAILED') {
    const selectionOrPage = fieldErrors.some(
      (e) => e.field.startsWith('context.selectedElementIds') || e.field === 'context.pageId',
    );
    if (selectionOrPage) {
      userMessage = 'Your selection changed before it was sent. Please try again.';
      retryable = true;
    } else if (fieldErrors.some((e) => e.field === 'context.boardId')) {
      userMessage = 'This conversation belongs to a different board.';
    } else {
      userMessage = fieldErrors[0]?.message ?? 'Please check your message and try again.';
    }
  } else if (code === 'CONFLICT') {
    switch (problem?.reason) {
      case 'STREAM_IN_PROGRESS':
        userMessage =
          options.operation === 'delete'
            ? 'Stop the current answer before deleting this conversation.'
            : 'Wait for the current answer to finish, or stop it.';
        retryable = true;
        break;
      case 'CONVERSATION_FULL':
        userMessage = 'This conversation is full. Start a new one to continue.';
        break;
      case 'BOARD_UNAVAILABLE':
        userMessage = 'The board for this conversation was deleted. You can still read it.';
        break;
      default:
        userMessage = GENERIC;
    }
  } else if (code === 'RATE_LIMITED') {
    retryable = true;
    switch (problem?.limit) {
      case 'REQUESTS_PER_MINUTE':
        userMessage = `You're sending messages quickly. Try again in ${Math.max(1, Math.ceil(retryAfter ?? 60))} seconds.`;
        break;
      case 'CONCURRENT_STREAMS':
        userMessage = 'Another answer is still being written in a different tab.';
        break;
      case 'DAILY_TOKENS':
        retryable = false;
        userMessage = problem.resetsAt
          ? `You've reached today's AI limit. It resets at ${formatTime(problem.resetsAt)}.`
          : "You've reached today's AI limit.";
        break;
      case 'SERVICE_DAILY_TOKENS':
        retryable = false;
        userMessage = 'The AI assistant has reached its limit for today. Try again tomorrow.';
        break;
      case 'CONVERSATIONS_PER_HOUR':
        userMessage = "You've started a lot of conversations. Try again later.";
        break;
      default:
        userMessage = 'Too many requests. Please wait a moment and try again.';
    }
  }

  return {
    source: 'http',
    status,
    code,
    userMessage,
    retryable,
    fieldErrors,
    ...(retryAfter === undefined ? {} : { retryAfterSeconds: retryAfter }),
    ...(problem?.requestId === undefined ? {} : { requestId: problem.requestId }),
  };
}
