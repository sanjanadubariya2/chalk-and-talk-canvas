/**
 * @cat/api-client public API: the only way any package talks to the backend (module-boundaries §2).
 */
export {
  API_BASE_PATH,
  CSRF_COOKIE,
  CSRF_HEADER,
  CSRF_PRIME_PATH,
  createApiClient,
  readDocumentCookie,
  type ApiClient,
  type ApiClientOptions,
  type ApiRequestInit,
  type ApiResponse,
  type UnauthorizedHandler,
} from './client';
export {
  ApiError,
  PROBLEM_CODES,
  PROBLEM_CODE_STATUS,
  apiErrorFromResponse,
  codeForStatus,
  isApiError,
  isProblemCode,
  parseRetryAfter,
  type ApiErrorCode,
  type ClientErrorCode,
  type FieldError,
  type ProblemCode,
  type ProblemDetails,
} from './problem';
export { createQueryClient, queryKey, shouldRetryQuery, type QueryKeyParam } from './query';
export {
  CAPABILITIES_PATH,
  CAPABILITY_FEATURES,
  capabilitiesQueryKey,
  fetchCapabilities,
  parseCapabilities,
  type Capabilities,
  type CapabilityFeature,
} from './system';
export {
  BOARDS_PATH,
  BOARD_TITLE_MAX,
  assetContentPath,
  boardListQueryKey,
  boardQueryKey,
  boardsQueryKey,
  createBoard,
  deleteBoard,
  fetchBoard,
  fetchBoardDocument,
  fetchBoards,
  isUuid,
  parseBoard,
  parseBoardSummary,
  parseRevisionEtag,
  putBoardDocument,
  renameBoard,
  type Board,
  type BoardDocumentResponse,
  type BoardListParams,
  type BoardSummary,
  type CreateBoardRequest,
  type DocumentSaveResult,
  type PageOf,
  type UpdateBoardRequest,
} from './boards';

export {
  AUTH_LIMITS,
  currentUserQueryKey,
  fetchCurrentUser,
  login,
  logout,
  parseUser,
  register,
  type LoginRequest,
  type RegisterRequest,
  type User,
} from './auth';
export type { Schemas, components, paths } from './schema';

import { createApiClient } from './client';

/** The app's API client. Packages use `apiFetch`; only the shell registers 401 handlers. */
export const apiClient = createApiClient();
export const apiFetch = apiClient.fetch;
export const apiRequest = apiClient.request;
/** The raw streaming helper (CR-A6-1): resolves with the unread 2xx `Response`. */
export const apiRequestStream = apiClient.requestStream;
export const primeCsrf = apiClient.primeCsrf;
export const onUnauthorized = apiClient.onUnauthorized;
