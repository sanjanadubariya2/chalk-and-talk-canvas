/**
 * problem+json (RFC 9457) errors as defined in the API contract §1
 * (docs/api-contracts/initial-api-contracts.md). Every non-2xx response becomes an `ApiError`
 * carrying the stable `code` and the CC-2 extension members.
 */

/** Stable server error codes and their HTTP status (API contract §1). */
export const PROBLEM_CODE_STATUS = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  CSRF_INVALID: 403,
  NOT_FOUND: 404,
  METHOD_NOT_ALLOWED: 405,
  CONFLICT: 409,
  REVISION_MISMATCH: 412,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  PRECONDITION_REQUIRED: 428,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
  FEATURE_DISABLED: 503,
} as const;

export type ProblemCode = keyof typeof PROBLEM_CODE_STATUS;
export const PROBLEM_CODES = Object.keys(PROBLEM_CODE_STATUS) as ProblemCode[];

/**
 * Codes the client produces itself. They never come from the server.
 * - `NETWORK_ERROR`: the request did not reach the server or no response arrived (status 0).
 * - `UNEXPECTED_RESPONSE`: the server answered with something the contract does not describe.
 * - `CSRF_UNAVAILABLE`: `GET /auth/csrf` succeeded but no `XSRF-TOKEN` cookie is readable.
 */
export type ClientErrorCode = 'NETWORK_ERROR' | 'UNEXPECTED_RESPONSE' | 'CSRF_UNAVAILABLE';

export type ApiErrorCode = ProblemCode | ClientErrorCode;

export interface FieldError {
  field: string;
  message: string;
}

/** The problem document as sent by the server. Unknown members are kept. */
export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  code?: string;
  errors?: FieldError[];
  requestId?: string;
  /** CC-2, 429: the limit that was exceeded. */
  limit?: number;
  /** CC-2, 429: seconds until a retry can succeed. */
  retryAfterSeconds?: number;
  /** CC-2, 429: ISO-8601 time at which the limit resets. */
  resetsAt?: string;
  /** CC-2, 409: why the request conflicts. */
  reason?: string;
  /** CC-2, 412: the revision currently stored on the server. */
  currentRevision?: number;
  [member: string]: unknown;
}

export function isProblemCode(value: unknown): value is ProblemCode {
  return typeof value === 'string' && Object.hasOwn(PROBLEM_CODE_STATUS, value);
}

/** The documented code for a status when the body carries none (`422` is the one extra use of VALIDATION_FAILED). */
export function codeForStatus(status: number): ApiErrorCode {
  if (status === 422) return 'VALIDATION_FAILED';
  for (const code of PROBLEM_CODES) {
    // 403 is only documented as CSRF_INVALID, which the server always names explicitly.
    if (PROBLEM_CODE_STATUS[code] === status && code !== 'CSRF_INVALID') return code;
  }
  return 'UNEXPECTED_RESPONSE';
}

interface ApiErrorInit {
  status: number;
  code: ApiErrorCode;
  method: string;
  path: string;
  problem?: ProblemDetails | undefined;
  retryAfterHeader?: string | null | undefined;
  cause?: unknown;
  now?: number;
}

export class ApiError extends Error {
  override readonly name = 'ApiError';
  /** HTTP status, or 0 when no response arrived. */
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly method: string;
  /** Path relative to the API base, for example `/boards`. */
  readonly path: string;
  /** The problem document, when the server sent one. */
  readonly problem: ProblemDetails | undefined;
  readonly fieldErrors: readonly FieldError[];
  readonly requestId: string | undefined;
  /** CC-2 (429): from the body, or from the `Retry-After` header when the body has none. */
  readonly retryAfterSeconds: number | undefined;
  readonly limit: number | undefined;
  readonly resetsAt: string | undefined;
  /** CC-2 (409). */
  readonly reason: string | undefined;
  /** CC-2 (412). */
  readonly currentRevision: number | undefined;

  constructor(init: ApiErrorInit) {
    const problem = init.problem;
    super(problem?.detail ?? problem?.title ?? defaultMessage(init), { cause: init.cause });
    this.status = init.status;
    this.code = init.code;
    this.method = init.method;
    this.path = init.path;
    this.problem = problem;
    this.fieldErrors = Array.isArray(problem?.errors) ? problem.errors.filter(isFieldError) : [];
    this.requestId = asString(problem?.requestId);
    this.limit = asNumber(problem?.limit);
    this.resetsAt = asString(problem?.resetsAt);
    this.reason = asString(problem?.reason);
    this.currentRevision = asNumber(problem?.currentRevision);
    this.retryAfterSeconds =
      asNumber(problem?.retryAfterSeconds) ??
      parseRetryAfter(init.retryAfterHeader, init.now ?? Date.now());
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/** Builds the error for a non-2xx response. Never throws, whatever the body contains. */
export async function apiErrorFromResponse(
  response: Response,
  method: string,
  path: string,
): Promise<ApiError> {
  const problem = await readProblem(response);
  const code = isProblemCode(problem?.code) ? problem.code : codeForStatus(response.status);
  return new ApiError({
    status: response.status,
    code,
    method,
    path,
    problem,
    retryAfterHeader: response.headers.get('Retry-After'),
  });
}

async function readProblem(response: Response): Promise<ProblemDetails | undefined> {
  const type = response.headers.get('Content-Type') ?? '';
  if (!/\bjson\b/i.test(type)) return undefined;
  try {
    const body: unknown = await response.json();
    return body !== null && typeof body === 'object' && !Array.isArray(body)
      ? (body as ProblemDetails)
      : undefined;
  } catch {
    return undefined;
  }
}

/** `Retry-After` is either delta-seconds or an HTTP date (RFC 9110 §10.2.3). */
export function parseRetryAfter(value: string | null | undefined, now: number): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const at = Date.parse(trimmed);
  if (Number.isNaN(at)) return undefined;
  return Math.max(0, Math.ceil((at - now) / 1000));
}

function defaultMessage(init: ApiErrorInit): string {
  if (init.code === 'NETWORK_ERROR')
    return `Could not reach the server (${init.method} ${init.path})`;
  if (init.code === 'CSRF_UNAVAILABLE') return 'The server did not provide a CSRF token';
  return `${init.method} ${init.path} failed with status ${init.status}`;
}

function isFieldError(value: unknown): value is FieldError {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof (value as FieldError).field === 'string' &&
    typeof (value as FieldError).message === 'string'
  );
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}
